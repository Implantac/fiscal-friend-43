/**
 * AUDITORIA DE XML FISCAL — ORQUESTRADOR
 *
 * Recebe o texto do XML, extrai o documento e roda as famílias de verificação
 * na ordem em que o suporte precisa delas:
 *
 *   1. estrutura      — o arquivo abre? a chave fecha?
 *   2. presença       — o grupo IBS/CBS existe? (calendário da obrigação)
 *   3. classificação  — CST existe? cClassTrib combina com o CST? (1024)
 *   4. configuração   — alíquotas do ano conferem? (UB18/37/56-10)
 *   5. cálculo        — valor = base DO XML × alíquota? (1041/1052/1069)
 *   6. base           — a base foi composta pela lei? (UB16-10) ← diferencial
 *   7. totalização    — totais da nota = soma dos itens? (W35/W47-10)
 *   8. arredondamento — classifica diferença de exatamente 1 centavo
 *   9. vNF            — conferência informativa pela fórmula do MOC
 *
 * Cada achado sai com linha, caminho, regra, rejeição (quando afirmável),
 * impacto em R$ e o que fazer. Nenhum achado afirma código oficial que não
 * esteja catalogado.
 */

import { ZERO, absoluto, comparar, deTexto, formatar, subtrair, type Money } from "@/lib/money";
import { parseXml, descendentes, filho, textoDe, type ElementoXml } from "./parser";
import { CCLASSTRIB, CST_IBS_CBS, VERSAO_TABELAS, cstDoCclasstrib } from "./tabelas";
import { aliquotasReferencia, divergenciaTotal, moneyDe, recalcularItem } from "./motor";
import { diagnosticar } from "./padroes";
import { extrairCte, extrairNfse, baseNfseEsperada } from "./extracao-cte-nfse";
import { verificarNfse } from "./regras-nfse";
import type {
  AchadoAuditoria,
  BlocoIbsCbs,
  BlocoIcms,
  BlocoIpi,
  BlocoPisCofins,
  DocumentoAuditado,
  ItemAuditado,
  ItemRecalculado,
  RelatorioAuditoria,
  ResumoAuditoria,
  TotaisIbsCbs,
} from "./tipos";

const FONTE_NT = VERSAO_TABELAS.leiaute;
const FONTE_LC = "LC 214/2025, art. 12";

/* ================================================================ extração */

function blocoIcms(el: ElementoXml | null): BlocoIcms | null {
  const icms = filho(el, "ICMS");
  if (!icms) return null;
  const grupo = icms.filhos[0];
  if (!grupo) return null;
  const t = (tag: string) => textoDe(grupo, tag);
  return {
    grupo: grupo.nome,
    cst: t("CST"),
    csosn: t("CSOSN"),
    vBC: t("vBC"),
    pICMS: t("pICMS"),
    vICMS: t("vICMS"),
    pRedBC: t("pRedBC"),
    vICMSDeson: t("vICMSDeson"),
    vBCST: t("vBCST"),
    pICMSST: t("pICMSST"),
    vICMSST: t("vICMSST"),
    pFCP: t("pFCP"),
    vFCP: t("vFCP"),
    vBCFCPST: t("vBCFCPST"),
    pFCPST: t("pFCPST"),
    vFCPST: t("vFCPST"),
    qBCMono: t("qBCMono"),
    vICMSMono: t("vICMSMono"),
    vICMSMonoRet: t("vICMSMonoRet"),
    vICMSMonoReten: t("vICMSMonoReten"),
    vBCUFDest: t("vBCUFDest"),
    pICMSUFDest: t("pICMSUFDest"),
    pICMSInter: t("pICMSInter"),
    pICMSInterPart: t("pICMSInterPart"),
    vICMSUFDest: t("vICMSUFDest"),
    vICMSUFRemet: t("vICMSUFRemet"),
    vFCPUFDest: t("vFCPUFDest"),
    linha: grupo.linha,
  };
}

function blocoPisCofins(el: ElementoXml | null, raizTag: "PIS" | "COFINS"): BlocoPisCofins | null {
  const raiz = filho(el, raizTag);
  const grupo = raiz?.filhos[0] ?? null;
  const tagST = raizTag === "PIS" ? "PISST" : "COFINSST";
  const tagValorST = raizTag === "PIS" ? "vPIS" : "vCOFINS";
  const tagSomaST = raizTag === "PIS" ? "indSomaPISST" : "indSomaCOFINSST";
  const grupoST = filho(el, tagST);
  if (!grupo && !grupoST) return null;
  const t = (tag: string) => (grupo ? textoDe(grupo, tag) : null);
  return {
    grupo: grupo?.nome ?? null,
    cst: t("CST"),
    vBC: t("vBC"),
    aliq: t("pPIS") ?? t("pCOFINS"),
    valor: t("vPIS") ?? t("vCOFINS"),
    valorST: grupoST ? textoDe(grupoST, tagValorST) : null,
    somaST: grupoST ? textoDe(grupoST, tagSomaST) : null,
    linha: grupo?.linha ?? grupoST?.linha ?? null,
  };
}

function blocoIpi(el: ElementoXml | null): BlocoIpi | null {
  const raiz = filho(el, "IPI");
  if (!raiz) return null;
  const grupo = raiz.filhos.find((f) => f.nome.startsWith("IPITrib")) ?? null;
  if (!grupo) return null;
  return {
    grupo: grupo.nome,
    cst: textoDe(grupo, "CST"),
    vBC: textoDe(grupo, "vBC"),
    pIPI: textoDe(grupo, "pIPI"),
    vIPI: textoDe(grupo, "vIPI"),
    linha: grupo.linha,
  };
}

function blocoReducao(
  el: ElementoXml | null,
): { pRedAliq: string | null; pAliqEfet: string | null; linha: number | null } | null {
  if (!el) return null;
  return {
    pRedAliq: textoDe(el, "pRedAliq"),
    pAliqEfet: textoDe(el, "pAliqEfet"),
    linha: el.linha,
  };
}

function blocoIbs(el: ElementoXml | null): BlocoIbsCbs | null {
  if (!el) return null;
  const g = filho(el, "gIBSCBS");
  const gUF = g ? filho(g, "gIBSUF") : null;
  const gMun = g ? filho(g, "gIBSMun") : null;
  const gCBS = g ? filho(g, "gCBS") : null;
  const is = filho(el, "IS");

  return {
    linha: el.linha,
    cst: textoDe(el, "CST"),
    cClassTrib: textoDe(el, "cClassTrib"),
    temCalculo: g != null,
    gLinha: g?.linha ?? null,
    vBC: g ? textoDe(g, "vBC") : null,
    vBCLinha: g ? (filho(g, "vBC")?.linha ?? null) : null,
    pIBSUF: gUF ? textoDe(gUF, "pIBSUF") : null,
    vIBSUF: gUF ? textoDe(gUF, "vIBSUF") : null,
    dif: {
      vDif: gUF ? (textoDe(gUF, "vDif") ?? (gMun ? textoDe(gMun, "vDif") : null)) : null,
      vDevTrib: gUF
        ? (textoDe(gUF, "vDevTrib") ?? (gMun ? textoDe(gMun, "vDevTrib") : null))
        : null,
    },
    gRedUF: gUF ? blocoReducao(filho(gUF, "gRed")) : null,
    pIBSMun: gMun ? textoDe(gMun, "pIBSMun") : null,
    vIBSMun: gMun ? textoDe(gMun, "vIBSMun") : null,
    gRedMun: gMun ? blocoReducao(filho(gMun, "gRed")) : null,
    vIBS: g ? textoDe(g, "vIBS") : null,
    pCBS: gCBS ? textoDe(gCBS, "pCBS") : null,
    vCBS: gCBS ? textoDe(gCBS, "vCBS") : null,
    gRedCBS: gCBS ? blocoReducao(filho(gCBS, "gRed")) : null,
    vCredPres: g ? textoDe(g, "vCredPres") : null,
    temIS: is != null,
    cstIS: is ? textoDe(is, "CSTIS") : null,
    cClassTribIS: is ? textoDe(is, "cClassTribIS") : null,
    vBCIS: is ? textoDe(is, "vBCIS") : null,
    pIS: is ? textoDe(is, "pIS") : null,
    vIS: is ? textoDe(is, "vIS") : null,
    temTribRegular: g != null && filho(g, "gTribRegular") != null,
  };
}

export function extrairDocumento(doc: ElementoXml): DocumentoAuditado {
  const inf = descendentes(doc, "infNFe")[0] ?? null;
  const ide = inf ? filho(inf, "ide") : null;
  const emit = inf ? filho(inf, "emit") : null;
  const dest = inf ? filho(inf, "dest") : null;
  const total = inf ? filho(inf, "total") : null;
  const icmsTot = total ? filho(total, "ICMSTot") : null;
  const ibsTotEl = total ? filho(total, "IBSCBSTot") : null;

  const chaveBruta = inf?.atributos["Id"]?.replace(/^NFe/, "") ?? null;
  const chave = chaveBruta && /^\d{44}$/.test(chaveBruta) ? chaveBruta : null;

  const dhEmi = ide ? textoDe(ide, "dhEmi") : null;
  const ano = dhEmi ? Number(dhEmi.slice(0, 4)) : null;
  const mod = ide ? textoDe(ide, "mod") : null;

  const dets = inf ? descendentes(inf, "det") : [];
  const itens: ItemAuditado[] = dets.map((det, i) => {
    const prod = filho(det, "prod");
    const imposto = filho(det, "imposto");
    const nItem = Number(det.atributos["nItem"] ?? i + 1);
    const issqn = imposto ? filho(imposto, "ISSQN") : null;
    return {
      nItem: Number.isFinite(nItem) ? nItem : i + 1,
      linha: det.linha,
      cProd: prod ? textoDe(prod, "cProd") : null,
      xProd: prod ? textoDe(prod, "xProd") : null,
      NCM: prod ? textoDe(prod, "NCM") : null,
      CFOP: prod ? textoDe(prod, "CFOP") : null,
      qCom: prod ? textoDe(prod, "qCom") : null,
      vUnCom: prod ? textoDe(prod, "vUnCom") : null,
      vProd: prod ? textoDe(prod, "vProd") : null,
      vDesc: prod ? textoDe(prod, "vDesc") : null,
      vFrete: prod ? textoDe(prod, "vFrete") : null,
      vSeg: prod ? textoDe(prod, "vSeg") : null,
      vOutro: prod ? textoDe(prod, "vOutro") : null,
      indTot: prod ? textoDe(prod, "indTot") : null,
      icms: blocoIcms(imposto),
      pis: blocoPisCofins(imposto, "PIS"),
      cofins: blocoPisCofins(imposto, "COFINS"),
      ipi: blocoIpi(imposto),
      vII: imposto ? textoDe(imposto, "vII") : null,
      vServ: prod ? textoDe(prod, "vServ") : null,
      vISSQN: issqn ? textoDe(issqn, "vISSQN") : null,
      ibs: blocoIbs(imposto ? filho(imposto, "IBSCBS") : null),
    };
  });

  const gIbs = ibsTotEl ? filho(ibsTotEl, "gIBS") : null;
  const gIbsUFTot = gIbs ? filho(gIbs, "gIBSUF") : null;
  const gIbsMunTot = gIbs ? filho(gIbs, "gIBSMun") : null;
  const gCbsTot = ibsTotEl ? filho(ibsTotEl, "gCBS") : null;

  return {
    tipo: mod === "55" ? "nfe" : mod === "65" ? "nfce" : "desconhecido",
    modelo: mod,
    versao: doc.atributos["versao"] ?? null,
    chave,
    chaveValida: null,
    dhEmi,
    anoEmissao: ano != null && Number.isFinite(ano) ? ano : null,
    finNFe: ide ? textoDe(ide, "finNFe") : null,
    tpAmb: ide ? textoDe(ide, "tpAmb") : null,
    tpNF: ide ? textoDe(ide, "tpNF") : null,
    indFinal: ide ? textoDe(ide, "indFinal") : null,
    indPres: ide ? textoDe(ide, "indPres") : null,
    refNFeCabecalho: (() => {
      const nfref = ide ? filho(ide, "NFref") : null;
      return nfref ? textoDe(nfref, "refNFe") : null;
    })(),
    emit: {
      cnpj: emit ? textoDe(emit, "CNPJ") : null,
      cpf: emit ? textoDe(emit, "CPF") : null,
      nome: emit ? textoDe(emit, "xNome") : null,
      crt: emit ? textoDe(emit, "CRT") : null,
      uf: emit ? (filho(emit, "enderEmit") ? textoDe(filho(emit, "enderEmit"), "UF") : null) : null,
    },
    dest: {
      documento: dest
        ? (textoDe(dest, "CNPJ") ?? textoDe(dest, "CPF") ?? textoDe(dest, "idEstrangeiro"))
        : null,
      nome: dest ? textoDe(dest, "xNome") : null,
      uf: dest ? (filho(dest, "enderDest") ? textoDe(filho(dest, "enderDest"), "UF") : null) : null,
      indIEDest: dest ? textoDe(dest, "indIEDest") : null,
    },
    itens,
    totais: {
      linha: icmsTot?.linha ?? null,
      vBC: icmsTot ? textoDe(icmsTot, "vBC") : null,
      vICMS: icmsTot ? textoDe(icmsTot, "vICMS") : null,
      vICMSDeson: icmsTot ? textoDe(icmsTot, "vICMSDeson") : null,
      vFCP: icmsTot ? textoDe(icmsTot, "vFCP") : null,
      vBCST: icmsTot ? textoDe(icmsTot, "vBCST") : null,
      vST: icmsTot ? textoDe(icmsTot, "vST") : null,
      vFCPST: icmsTot ? textoDe(icmsTot, "vFCPST") : null,
      vProd: icmsTot ? textoDe(icmsTot, "vProd") : null,
      vFrete: icmsTot ? textoDe(icmsTot, "vFrete") : null,
      vSeg: icmsTot ? textoDe(icmsTot, "vSeg") : null,
      vOutro: icmsTot ? textoDe(icmsTot, "vOutro") : null,
      vDesc: icmsTot ? textoDe(icmsTot, "vDesc") : null,
      vII: icmsTot ? textoDe(icmsTot, "vII") : null,
      vIPI: icmsTot ? textoDe(icmsTot, "vIPI") : null,
      vPIS: icmsTot ? textoDe(icmsTot, "vPIS") : null,
      vCOFINS: icmsTot ? textoDe(icmsTot, "vCOFINS") : null,
      vNF: icmsTot ? textoDe(icmsTot, "vNF") : null,
      vTotTrib: icmsTot ? textoDe(icmsTot, "vTotTrib") : null,
      ibs: ibsTotEl
        ? {
            linha: ibsTotEl.linha,
            vBCIBSCBS: textoDe(ibsTotEl, "vBCIBSCBS"),
            vIBSUF: gIbsUFTot ? textoDe(gIbsUFTot, "vIBSUF") : null,
            vIBSMun: gIbsMunTot ? textoDe(gIbsMunTot, "vIBSMun") : null,
            vIBS: gIbs ? textoDe(gIbs, "vIBS") : null,
            vCBS: gCbsTot ? textoDe(gCbsTot, "vCBS") : null,
            vIS: ibsTotEl ? textoDe(ibsTotEl, "vIS") : null,
            vIBSCBSMono: ibsTotEl ? textoDe(ibsTotEl, "vIBSCBSMono") : null,
            vCBSMono: ibsTotEl ? textoDe(ibsTotEl, "vCBSMono") : null,
            vNFTot: ibsTotEl ? textoDe(ibsTotEl, "vNFTot") : null,
          }
        : null,
    },
  };
}

/* =========================================================== verificações */

function criarAchado(a: Omit<AchadoAuditoria, "fonte"> & { fonte?: string }): AchadoAuditoria {
  return { fonte: a.fonte ?? FONTE_NT, ...a };
}

function caminhoItem(nItem: number, resto: string): string {
  return `det[${nItem}]/imposto/${resto}`;
}

function reais(v: Money): string {
  return `R$ ${formatar(v)}`;
}

/* ---- 1. estrutura ------------------------------------------------------- */

type Familia = "nfe" | "cte" | "nfse";

function verificarEstrutura(
  doc: DocumentoAuditado,
  raiz: ElementoXml,
  familia: Familia = "nfe",
): AchadoAuditoria[] {
  const achados: AchadoAuditoria[] = [];
  // DPS/NFSe só ganham chave de 44 dígitos na autorização — ausência aqui não é erro.
  if (!doc.chave && familia !== "nfse") {
    achados.push(
      criarAchado({
        id: "ESTRUTURA-CHAVE-AUSENTE",
        severidade: "erro",
        categoria: "estrutura",
        titulo: "Chave de acesso ausente ou fora do padrão",
        caminho: "infNFe/@Id",
        linha: raiz.linha,
        encontrado: null,
        esperado: "44 dígitos após o prefixo NFe",
        explicacao:
          "Sem chave válida o documento não é identificável e nada mais pode ser conferido.",
        correcao: "Conferir por que o ERP não gravou o atributo Id do infNFe.",
        suporte: "Pedir o XML gerado diretamente pelo ERP, sem edição manual.",
        regra: null,
        rejeicao: null,
      }),
    );
  }
  const modeloAuditavel =
    doc.modelo === "55" ||
    doc.modelo === "65" ||
    doc.modelo === "57" ||
    doc.modelo === "67" ||
    doc.modelo === "NFS-e";
  if (!modeloAuditavel) {
    achados.push(
      criarAchado({
        id: "ESTRUTURA-MODELO",
        severidade: "info",
        categoria: "estrutura",
        titulo: `Modelo ${doc.modelo ?? "desconhecido"} fora do escopo desta análise`,
        caminho: "ide/mod",
        linha: raiz.linha,
        encontrado: doc.modelo,
        esperado: "55, 65, 57, 67 ou NFS-e",
        explicacao:
          "O auditor cobre NF-e (55), NFC-e (65), CT-e (57), CT-e OS (67) e NFS-e (DPS) — cada família com o leiaute e a nota técnica próprios.",
        correcao: "MDF-e (58) e outros modelos ainda não são auditados.",
        suporte: "Para esses modelos, usar a conferência específica.",
        regra: null,
        rejeicao: null,
      }),
    );
  }
  if (!doc.totais.ibs && doc.itens.some((i) => i.ibs != null)) {
    achados.push(
      criarAchado({
        id: "ESTRUTURA-SEM-TOTAL-IBSCBS",
        severidade: "risco",
        categoria: "presenca",
        titulo: "Grupo de totais IBSCBSTot ausente",
        caminho: "total/IBSCBSTot",
        linha: doc.totais.linha,
        encontrado: "ausente",
        esperado: "presente quando há itens com IBS/CBS",
        explicacao:
          "O total de IBS/CBS é o que abre as regras de totalização (W35/W47-10). Sem ele, a soma dos itens não é conferível contra o rodapé da nota.",
        correcao: "Verificar se o ERP grava IBSCBSTot quando monta o grupo no item.",
        suporte: "Comparar com uma nota de mesmo emitente que tenha o grupo completo.",
        regra: "W03",
        rejeicao: null,
      }),
    );
  }
  return achados;
}

/* ---- 2. presença do grupo ----------------------------------------------- */

function verificarPresenca(doc: DocumentoAuditado): AchadoAuditoria[] {
  const achados: AchadoAuditoria[] = [];
  const ano = doc.anoEmissao ?? 0;
  if (ano < 2026) return achados;
  const regimeNormal = doc.emit.crt === "3" || doc.emit.crt == null;

  const semGrupo = doc.itens.filter((i) => i.ibs == null);
  if (semGrupo.length > 0) {
    achados.push(
      criarAchado({
        id: "PRESENCA-IBSCBS-AUSENTE",
        severidade: regimeNormal ? "risco" : "alerta",
        categoria: "presenca",
        titulo: `Grupo IBSCBS ausente em ${semGrupo.length} item(ns)`,
        caminho: `det[${semGrupo[0]!.nItem}]/imposto/IBSCBS`,
        linha: semGrupo[0]!.linha,
        encontrado: "ausente",
        esperado: "IBSCBS/CST + cClassTrib (e gIBSCBS quando o CST exigir cálculo)",
        explicacao:
          "O preenchimento decorre da LC 214/2025 e do cronograma aplicável. A NT 2025.002 v1.60 consultada marca UB12-10 (rejeição 1115) como implementação futura; este achado registra a ausência para revisão, mas não prevê o resultado de autorização. Confira modelo, versão, ambiente e data de implantação.",
        correcao:
          "Verificar o cadastro de produto (CST/cClassTrib de IBS/CBS) e o parâmetro de versão de leiaute do emissor.",
        suporte:
          "Registrar separadamente a obrigação legal e o comportamento de validação da versão do autorizador; não inferir autorização ou rejeição só por este achado.",
        regra: "UB12-10",
        rejeicao: "1115",
      }),
    );
  }

  const indevidos = doc.itens.filter((i) => {
    const cst = i.ibs?.cst;
    if (!cst) return false;
    const reg = CST_IBS_CBS[cst];
    return i.ibs?.temCalculo === true && reg?.admiteCalculo === false;
  });
  if (indevidos.length > 0) {
    achados.push(
      criarAchado({
        id: "PRESENCA-CALCULO-INDEVIDO",
        severidade: "erro",
        categoria: "presenca",
        titulo: `gIBSCBS presente em item com CST que não admite cálculo (${indevidos.length})`,
        caminho: caminhoItem(indevidos[0]!.nItem, "IBSCBS/gIBSCBS"),
        linha: indevidos[0]!.ibs?.gLinha ?? null,
        encontrado: `CST ${indevidos[0]!.ibs?.cst} com gIBSCBS`,
        esperado: "CST 400/410/800/810/811/820/830 sem grupo de cálculo",
        explicacao:
          "A tabela de CST tem indicador (ind_gIBSCBS) que veda o detalhamento de cálculo para CST de isenção, imunidade e ajustes. Grupo indevido não é autorizado.",
        correcao: "Não montar gIBSCBS quando o CST não admitir cálculo.",
        suporte: "Se o enquadramento está certo, o ajuste é no emissor; se não, rever o CST.",
        regra: "UB15-10",
        rejeicao: "1021",
      }),
    );
  }
  return achados;
}

/* ---- 3. classificação --------------------------------------------------- */

function verificarClassificacao(doc: DocumentoAuditado): AchadoAuditoria[] {
  const achados: AchadoAuditoria[] = [];
  for (const item of doc.itens) {
    const ibs = item.ibs;
    if (!ibs) continue;
    const { cst, cClassTrib } = ibs;

    if (cst == null) {
      achados.push(
        criarAchado({
          id: `CLASSIF-CST-AUSENTE-${item.nItem}`,
          severidade: "erro",
          categoria: "classificacao",
          titulo: `Item ${item.nItem} sem CST de IBS/CBS`,
          caminho: caminhoItem(item.nItem, "IBSCBS/CST"),
          linha: ibs.linha,
          encontrado: "ausente",
          esperado: "3 dígitos (tabela CST IBS/CBS)",
          explicacao: "O CST é obrigatório dentro do grupo IBSCBS.",
          correcao: "Preencher no cadastro do item/regra fiscal do ERP.",
          suporte: "Solicitar ao cliente o par CST/cClassTrib de cada item.",
          regra: "UB13-10",
          rejeicao: null,
        }),
      );
      continue;
    }

    if (!CST_IBS_CBS[cst]) {
      achados.push(
        criarAchado({
          id: `CLASSIF-CST-INEXISTENTE-${item.nItem}`,
          severidade: "erro",
          categoria: "classificacao",
          titulo: `Item ${item.nItem}: CST ${cst} não existe na tabela de IBS/CBS`,
          caminho: caminhoItem(item.nItem, "IBSCBS/CST"),
          linha: ibs.linha,
          encontrado: cst,
          esperado: "um dos 18 CST da tabela oficial",
          explicacao:
            "O CST do IBS/CBS é uma tabela própria, diferente do CST de ICMS. Usar código de ICMS no lugar do de IBS/CBS é o erro mais comum de cadastro.",
          correcao: "Trocar o campo: grupo IBSCBS/CST usa a tabela de IBS/CBS.",
          suporte: "Conferir se o ERP tem campo separado para CST de IBS/CBS.",
          regra: "UB13-10",
          rejeicao: null,
        }),
      );
      continue;
    }

    if (cClassTrib == null) {
      achados.push(
        criarAchado({
          id: `CLASSIF-CCLASSTRIB-AUSENTE-${item.nItem}`,
          severidade: "erro",
          categoria: "classificacao",
          titulo: `Item ${item.nItem} sem cClassTrib`,
          caminho: caminhoItem(item.nItem, "IBSCBS/cClassTrib"),
          linha: ibs.linha,
          encontrado: "ausente",
          esperado: "6 dígitos (tabela cClassTrib)",
          explicacao: "O cClassTrib liga o item à hipótese legal da LC 214/2025.",
          correcao: "Preencher no cadastro fiscal do produto/serviço.",
          suporte: "Pedir ao cliente o cClassTrib de cada item.",
          regra: null,
          rejeicao: null,
        }),
      );
      continue;
    }

    const esperado = cstDoCclasstrib(cClassTrib);
    if (esperado && esperado !== cst) {
      achados.push(
        criarAchado({
          id: `CLASSIF-CST-X-CCLASSTRIB-${item.nItem}`,
          severidade: "erro",
          categoria: "classificacao",
          titulo: `Item ${item.nItem}: cClassTrib ${cClassTrib} não pertence ao CST ${cst}`,
          caminho: caminhoItem(item.nItem, "IBSCBS/cClassTrib"),
          linha: ibs.linha,
          encontrado: `CST ${cst} + cClassTrib ${cClassTrib}`,
          esperado: `CST ${esperado} para este cClassTrib`,
          explicacao:
            "Os três primeiros dígitos do cClassTrib são o CST dono do código. Par incompatível é rejeitado (rejeição 1024).",
          correcao: `Corrigir um dos dois: o CST para ${esperado} ou o cClassTrib para um código de ${cst}00xxx.`,
          suporte: "Se o produto tem benefício, o CST acompanha o cClassTrib do benefício.",
          regra: "UB14-10",
          rejeicao: "1024",
        }),
      );
    }

    const conhecido = CCLASSTRIB[cClassTrib];
    if (!conhecido) {
      achados.push(
        criarAchado({
          id: `CLASSIF-CCLASSTRIB-NAO-CATALOGADO-${item.nItem}`,
          severidade: "info",
          categoria: "classificacao",
          titulo: `Item ${item.nItem}: cClassTrib ${cClassTrib} não consta da tabela v1.71 carregada`,
          caminho: caminhoItem(item.nItem, "IBSCBS/cClassTrib"),
          linha: ibs.linha,
          encontrado: cClassTrib,
          esperado: "código existente na tabela local IT 2025.002 v1.71",
          explicacao:
            "O código não foi encontrado no snapshot local da versão 1.71. Pode ser código de versão posterior, erro de digitação ou informação fora da tabela consultada; este achado não decide validade jurídica.",
          correcao:
            "Conferir o código e sua versão na tabela oficial do Portal da Conformidade Fácil/SVRS ou Portal NF-e.",
          suporte:
            "Não declarar o código inválido sem conferir a versão oficial vigente na data do fato gerador.",
          regra: null,
          rejeicao: null,
        }),
      );
    }

    if (conhecido) {
      const modeloDocumento = (
        {
          "55": "NF-e",
          "65": "NFC-e",
          "57": "CT-e",
          "67": "CT-e OS",
          "NFS-e": "NFS-e",
        } as Record<string, string>
      )[doc.modelo ?? ""];
      if (
        modeloDocumento &&
        conhecido.modelos.length > 0 &&
        !conhecido.modelos.includes(modeloDocumento)
      ) {
        achados.push(
          criarAchado({
            id: `CLASSIF-CCLASSTRIB-MODELO-${item.nItem}`,
            severidade: "info",
            categoria: "classificacao",
            titulo: `Item ${item.nItem}: cClassTrib ${cClassTrib} não lista ${modeloDocumento} como modelo habilitado`,
            caminho: caminhoItem(item.nItem, "IBSCBS/cClassTrib"),
            linha: ibs.linha,
            encontrado: `${cClassTrib} em ${modeloDocumento}`,
            esperado: conhecido.modelos.join(", "),
            explicacao:
              "O indicador do modelo está desabilitado no snapshot oficial da tabela consultada. O achado é informativo: confirme a versão da tabela e o modelo/leiaute específico antes de concluir incompatibilidade.",
            correcao:
              "Confirmar a classificação e os indicadores de modelo na tabela oficial vigente.",
            suporte: "Não tratar este achado isolado como rejeição confirmada.",
            regra: null,
            rejeicao: null,
          }),
        );
      }

      const dataReferencia = doc.dhEmi?.slice(0, 10) ?? null;
      const foraDaVigencia =
        dataReferencia != null &&
        ((conhecido.vigenciaInicio != null && dataReferencia < conhecido.vigenciaInicio) ||
          (conhecido.vigenciaFim != null && dataReferencia >= conhecido.vigenciaFim));
      if (foraDaVigencia) {
        achados.push(
          criarAchado({
            id: `CLASSIF-CCLASSTRIB-VIGENCIA-${item.nItem}`,
            severidade: "info",
            categoria: "classificacao",
            titulo: `Item ${item.nItem}: cClassTrib ${cClassTrib} fora da vigência publicada para a data`,
            caminho: caminhoItem(item.nItem, "IBSCBS/cClassTrib"),
            linha: ibs.linha,
            encontrado: `${cClassTrib} em ${dataReferencia}`,
            esperado: `${conhecido.vigenciaInicio ?? "início não informado"} até ${conhecido.vigenciaFim ?? "sem fim informado"}`,
            explicacao:
              "A data do documento não está no intervalo de vigência armazenado no snapshot da versão 1.71. Confirme o limite temporal na fonte oficial e o regime aplicável antes de usar como conclusão.",
            correcao:
              "Conferir as datas dIniVig/dFimVig e a versão da tabela aplicável ao fato gerador.",
            suporte: "Este achado é informativo e não representa rejeição automática.",
            regra: null,
            rejeicao: null,
          }),
        );
      }
    }

    const temReducaoCatalogada =
      conhecido != null &&
      (Number(conhecido.reducaoIbsPercentual) > 0 || Number(conhecido.reducaoCbsPercentual) > 0);
    if (temReducaoCatalogada && !ibs.gRedUF && !ibs.gRedMun && !ibs.gRedCBS) {
      achados.push(
        criarAchado({
          id: `CLASSIF-SEM-GRED-${item.nItem}`,
          severidade: "risco",
          categoria: "classificacao",
          titulo: `Item ${item.nItem}: cClassTrib de redução (IBS ${conhecido.reducaoIbsPercentual}%, CBS ${conhecido.reducaoCbsPercentual}%) sem grupo gRed`,
          caminho: caminhoItem(item.nItem, "IBSCBS/gIBSCBS"),
          linha: ibs.gLinha,
          encontrado: `cClassTrib ${cClassTrib} sem gRed`,
          esperado: "gRed com pRedAliq e pAliqEfet nas parcelas",
          explicacao:
            "Quando o cClassTrib tem redução de alíquota, a nota deve trazer o grupo de redução e a alíquota efetiva — senão o imposto sai pela alíquota cheia.",
          correcao: "Parametrizar a redução do cClassTrib no motor de cálculo do ERP.",
          suporte: "Conferir com o cliente se o produto está na lista do benefício.",
          regra: "UB20-10",
          rejeicao: "1033",
        }),
      );
    }
  }
  return achados;
}

/* ---- 4. configuração de alíquotas --------------------------------------- */

function quaseIgual(a: string | null, b: string | null, tolerancia = 0.0001): boolean {
  if (a == null || b == null) return true;
  const x = Number(a);
  const y = Number(b);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return true;
  return Math.abs(x - y) <= tolerancia;
}

function verificarAliquotas(doc: DocumentoAuditado): AchadoAuditoria[] {
  const achados: AchadoAuditoria[] = [];
  const ano = doc.anoEmissao ?? 2026;
  const ref = aliquotasReferencia(ano);
  if (!ref) return achados;

  const primeiroComIbs = doc.itens.find((i) => i.ibs?.temCalculo)?.ibs?.linha ?? null;

  if (ref.status === "pendente_resolucao") {
    achados.push(
      criarAchado({
        id: "ALIQ-ANO-PENDENTE",
        severidade: "info",
        categoria: "configuracao",
        titulo: `Alíquotas de ${ano} ainda dependem de resolução`,
        caminho: "det/imposto/IBSCBS/gIBSCBS",
        linha: primeiroComIbs,
        encontrado: null,
        esperado: null,
        explicacao: ref.fundamento,
        correcao: "Não fixar alíquota de 2027+ em código antes da resolução do Senado.",
        suporte: "Tratar como cenário, não como alíquota oficial.",
        regra: null,
        rejeicao: null,
        fonte: FONTE_LC,
      }),
    );
    return achados;
  }

  for (const item of doc.itens) {
    const ibs = item.ibs;
    if (!ibs?.temCalculo) continue;
    if (ibs.gRedUF || ibs.gRedMun || ibs.gRedCBS) continue;
    if (ibs.temTribRegular) continue;
    const grupo = CST_IBS_CBS[ibs.cst ?? ""]?.grupo;
    if (grupo !== "tributacao") continue;

    const checagens: {
      parcela: string;
      caminhoParcela: string;
      p: string | null;
      esperado: string | null;
      regra: string;
      rejeicao: string;
    }[] = [
      {
        parcela: "IBS UF",
        caminhoParcela: "gIBSUF/pIBSUF",
        p: ibs.pIBSUF,
        esperado: ref.pIBSUF,
        regra: "UB18-10",
        rejeicao: "1026",
      },
      {
        parcela: "IBS Mun",
        caminhoParcela: "gIBSMun/pIBSMun",
        p: ibs.pIBSMun,
        esperado: ref.pIBSMun,
        regra: "UB37-10",
        rejeicao: "1037",
      },
      {
        parcela: "CBS",
        caminhoParcela: "gCBS/pCBS",
        p: ibs.pCBS,
        esperado: ref.pCBS,
        regra: "UB56-10",
        rejeicao: "1064",
      },
    ];
    for (const c of checagens) {
      if (c.p == null || c.esperado == null) continue;
      if (!quaseIgual(c.p, c.esperado)) {
        achados.push(
          criarAchado({
            id: `ALIQ-${c.regra}-${item.nItem}`,
            severidade: "erro",
            categoria: "configuracao",
            titulo: `Item ${item.nItem}: alíquota de ${c.parcela} fora da vigência de ${ano}`,
            caminho: caminhoItem(item.nItem, `IBSCBS/gIBSCBS/${c.caminhoParcela}`),
            linha: ibs.linha,
            encontrado: `${c.p}%`,
            esperado: `${c.esperado}%`,
            explicacao: `Alíquota de ${c.parcela} em ${ano} é fixada em lei. Alíquota de outro ano indica motor de cálculo desatualizado.`,
            correcao: "Atualizar a parametrização de alíquotas do ERP para o ano corrente.",
            suporte: "Conferir a data da nota: se é de 2026, a alíquota é 0,1% (UF) e 0,9% (CBS).",
            regra: c.regra,
            rejeicao: c.rejeicao,
          }),
        );
      }
    }
  }
  return achados;
}

/* ---- 5. cálculo: valor = base do XML × alíquota -------------------------- */

function verificarCalculo(itensRec: ItemRecalculado[]): AchadoAuditoria[] {
  const achados: AchadoAuditoria[] = [];
  const TOLERANCIA = 1n;
  for (const rec of itensRec) {
    for (const t of rec.tributos) {
      if (t.valorXml == null || t.esperadoSefaz == null || t.diferencaSefaz == null) continue;
      if (comparar(absoluto(t.diferencaSefaz), TOLERANCIA) <= 0) continue;
      const rejeicao = t.nome === "IBS UF" ? "1041" : t.nome === "IBS Mun" ? "1052" : "1069";
      const regra = t.nome === "IBS UF" ? "UB35-10" : t.nome === "IBS Mun" ? "UB54-10" : "UB67-10";
      achados.push(
        criarAchado({
          id: `CALC-${regra}-${rec.nItem}`,
          severidade: "erro",
          categoria: "calculo",
          titulo: `Item ${rec.nItem}: ${t.nome} não confere com base × alíquota (tolerância de 1 centavo)`,
          caminho: caminhoItem(rec.nItem, "IBSCBS/gIBSCBS"),
          linha: rec.linha,
          encontrado: reais(t.valorXml),
          esperado: reais(t.esperadoSefaz),
          diferencaCentavos: t.diferencaSefaz,
          explicacao:
            "A SEFAZ recalcula valor = base × alíquota efetiva a partir da base informada no XML, com tolerância de 1 centavo. Acima disso, rejeita.",
          correcao:
            "Conferir o motor de arredondamento do ERP: o mais comum é arredondar item a item com critério diferente do autorizador.",
          suporte:
            "Diferença acima de 1 centavo é rejeição certa; diferença de 1 centavo é alerta separado.",
          regra,
          rejeicao,
          nItem: rec.nItem,
        }),
      );
    }
  }
  return achados;
}

/* ---- 6. composição da base (UB16-10) — o diferencial -------------------- */

function verificarBase(
  itensRec: ItemRecalculado[],
  familia: "nfe" | "cte" | "nfse",
): AchadoAuditoria[] {
  const achados: AchadoAuditoria[] = [];
  for (const rec of itensRec) {
    if (rec.baseXml == null || rec.baseRecalculada == null || rec.diferencaBase == null) continue;
    if (diferencaBaseEstaOk(rec.diferencaBase)) continue;

    achados.push(
      criarAchado({
        id: `${familia === "nfse" ? "BASE-NFSE-009" : "BASE-UB16-10"}-${rec.nItem}`,
        severidade: "risco",
        categoria: "base",
        titulo: `Item ${rec.nItem}: base do IBS/CBS difere da composição legal em ${reais(absoluto(rec.diferencaBase))}`,
        caminho: caminhoItem(rec.nItem, "IBSCBS/gIBSCBS/vBC"),
        linha: rec.linha,
        encontrado: reais(rec.baseXml),
        esperado: reais(rec.baseRecalculada),
        diferencaCentavos: rec.diferencaBase,
        explicacao:
          familia === "nfse"
            ? "Comparação de laboratório com a fórmula da NT 009 v1.01: serviço − desconto incondicional − (ajuste geral ou de imóvel) − ISSQN + ajuste de comércio exterior; até 2026 também se excluem PIS e COFINS. De 2027 a 2032, PIS/COFINS deixam de ser excluídos. A fórmula e os campos variam conforme o modelo e o ano; esta comparação não afirma rejeição da Sefin."
            : "Comparação de laboratório com a composição de base do art. 12 da LC 214/2025 e a regra UB16-10 publicada para NF-e/NFC-e. A NT 2026.008 v1.02 lista UB16-10 entre as regras removidas; portanto este achado é uma divergência calculada pelo laboratório, não uma previsão de rejeição nem uma afirmação sobre a validação corrente do autorizador. Confira modelo, versão e vigência antes de usar como conclusão fiscal.",
        correcao:
          familia === "nfse"
            ? "Revise os valores de serviço, desconto incondicional, ajustes da NT 009, ISSQN e, para fatos até 2026, PIS/COFINS. Confira se o ajuste pertence ao grupo geral ou ao de locação e aplique o ano do fato gerador."
            : rec.diferencaBase > 0n
              ? "O ERP informou base MENOR que a composição legal: confira parcelas dedutíveis, desconto e os campos fiscais do item; o IBS/CBS pode ter sido calculado a menor."
              : "O ERP informou base MAIOR que a composição legal: confira inclusão indevida de tributos ou desconto classificado como incondicional sem respaldo.",
        suporte:
          "Mostrar ao cliente a composição parcela a parcela da aba de recálculo e comparar com a regra fiscal do produto no ERP.",
        regra:
          familia === "nfse" ? "NT 009, fórmula de vBC" : "LC 214/2025, art. 12; NT 2026.008 v1.02",
        rejeicao: null,
        fonte: FONTE_LC,
        nItem: rec.nItem,
      }),
    );
  }
  return achados;
}

/** Sem achado de base abaixo de 1 centavo (empate de arredondamento). */
function diferencaBaseEstaOk(d: Money): boolean {
  return absoluto(d) <= 1n;
}

/* ---- 7. totalização ----------------------------------------------------- */

function somarTexto(valores: (string | null)[]): { total: Money; invalidos: number } {
  let total = ZERO;
  let invalidos = 0;
  for (const v of valores) {
    if (v == null || v === "") continue;
    try {
      total += deTexto(v);
    } catch {
      invalidos++;
    }
  }
  return { total, invalidos };
}

function verificarTotalizacao(doc: DocumentoAuditado): AchadoAuditoria[] {
  const achados: AchadoAuditoria[] = [];
  const tot = doc.totais.ibs;
  if (!tot) return achados;

  type CampoTot = Exclude<keyof TotaisIbsCbs, "linha">;
  const comparacoes: {
    campo: CampoTot;
    rotulo: string;
    regra: string;
    rejeicao: string;
    itens: (string | null)[];
  }[] = [
    {
      campo: "vBCIBSCBS",
      rotulo: "base do IBS/CBS",
      regra: "W35-10",
      rejeicao: "1076",
      itens: doc.itens.map((i) => i.ibs?.vBC ?? null),
    },
    {
      campo: "vIBSUF",
      rotulo: "IBS UF",
      regra: "W41-10",
      rejeicao: "1086",
      itens: doc.itens.map((i) => i.ibs?.vIBSUF ?? null),
    },
    {
      campo: "vIBSMun",
      rotulo: "IBS Município",
      regra: "W46-10",
      rejeicao: "1091",
      itens: doc.itens.map((i) => i.ibs?.vIBSMun ?? null),
    },
    {
      campo: "vIBS",
      rotulo: "IBS",
      regra: "W47-10",
      rejeicao: "1085",
      itens: doc.itens.map((i) => i.ibs?.vIBS ?? null),
    },
    {
      campo: "vCBS",
      rotulo: "CBS",
      regra: "W56-10",
      rejeicao: "1099",
      itens: doc.itens.map((i) => i.ibs?.vCBS ?? null),
    },
  ];

  for (const c of comparacoes) {
    const bruto = tot[c.campo];
    if (bruto == null) continue;
    const total = moneyDe(bruto);
    const soma = somarTexto(c.itens);
    if (total == null) {
      achados.push(
        criarAchado({
          id: `TOTAL-NAO-NUMERICO-${c.campo}`,
          severidade: "erro",
          categoria: "totalizacao",
          titulo: `Total de ${c.rotulo} não é numérico`,
          caminho: `total/IBSCBSTot/${c.campo}`,
          linha: tot.linha,
          encontrado: bruto == null ? null : String(bruto),
          esperado: "decimal com ponto",
          explicacao: "Separador de milhar ou vírgula decimal no XML quebra o parse.",
          correcao: "Gravar sempre com ponto decimal e sem separador de milhar.",
          suporte: "Erro de formatação do emissor, não de cálculo.",
          regra: c.regra,
          rejeicao: c.rejeicao,
        }),
      );
      continue;
    }
    if (soma.invalidos > 0) continue;
    if (total !== soma.total) {
      const dif = subtrair(total, soma.total);
      achados.push(
        criarAchado({
          id: `TOTAL-${c.regra}`,
          severidade: "erro",
          categoria: "totalizacao",
          titulo: `Total de ${c.rotulo} difere da soma dos itens em ${reais(absoluto(dif))}`,
          caminho: `total/IBSCBSTot/${c.campo}`,
          linha: tot.linha,
          encontrado: reais(total),
          esperado: reais(soma.total),
          diferencaCentavos: dif,
          explicacao:
            "A SEFAZ soma os itens e compara com o rodapé da nota. Diferença de centavo já rejeita.",
          correcao:
            "Verificar se o totalizador do ERP usa a mesma regra de arredondamento dos itens e se itens com indTot=0 estão sendo somados indevidamente.",
          suporte:
            "Comparar item a item: normalmente um item com rateio de frete/desconto causa a diferença.",
          regra: c.regra,
          rejeicao: c.rejeicao,
        }),
      );
    }
  }

  for (const item of doc.itens) {
    const ibs = item.ibs;
    if (!ibs?.temCalculo) continue;
    const vIBS = moneyDe(ibs.vIBS);
    const soma = (moneyDe(ibs.vIBSUF) ?? ZERO) + (moneyDe(ibs.vIBSMun) ?? ZERO);
    if (vIBS != null && vIBS !== soma) {
      achados.push(
        criarAchado({
          id: `TOTAL-VIBS-SOMA-${item.nItem}`,
          severidade: "erro",
          categoria: "totalizacao",
          titulo: `Item ${item.nItem}: vIBS não é a soma de vIBSUF + vIBSMun`,
          caminho: caminhoItem(item.nItem, "IBSCBS/gIBSCBS/vIBS"),
          linha: ibs.linha,
          encontrado: reais(vIBS),
          esperado: reais(soma),
          diferencaCentavos: subtrair(vIBS, soma),
          explicacao:
            "vIBS é o agregado das duas parcelas do IBS; o leiaute não admite divergência.",
          correcao: "Corrigir a soma no montador do XML — erro de montagem, não de tributação.",
          suporte:
            "Normalmente o emissor grava a alíquota combinada do IBS em vez de somar as parcelas.",
          regra: "UB54a-10",
          rejeicao: "1074",
          nItem: item.nItem,
        }),
      );
    }
  }
  return achados;
}

/* ---- 8. arredondamento (1 centavo exato) -------------------------------- */

function verificarArredondamento(itensRec: ItemRecalculado[]): AchadoAuditoria[] {
  const achados: AchadoAuditoria[] = [];
  for (const rec of itensRec) {
    // Só classifica como arredondamento o item cuja base está correta;
    // erro de base tem achado próprio (categoria "base").
    const baseOk = rec.diferencaBase == null || diferencaBaseEstaOk(rec.diferencaBase);
    if (!baseOk) continue;
    for (const t of rec.tributos) {
      if (t.diferencaSefaz == null || t.esperadoSefaz == null) continue;
      if (absoluto(t.diferencaSefaz) !== 1n) continue;
      achados.push(
        criarAchado({
          id: `ARRED-${rec.nItem}-${t.nome.replace(" ", "")}`,
          severidade: "alerta",
          categoria: "calculo",
          titulo: `Item ${rec.nItem}: ${t.nome} com diferença de exatamente 1 centavo`,
          caminho: caminhoItem(rec.nItem, "IBSCBS/gIBSCBS"),
          linha: rec.linha,
          encontrado: reais(t.valorXml ?? ZERO),
          esperado: reais(t.esperadoSefaz),
          diferencaCentavos: t.diferencaSefaz,
          explicacao:
            "Diferença de 1 centavo pode indicar critério de arredondamento diferente (half-up, half-even ou truncamento). A tolerância de validação depende da regra e versão aplicável; trate como divergência de cálculo para revisão, não como previsão do resultado de autorização.",
          correcao:
            "Padronizar o arredondamento do motor fiscal com o critério da calculadora oficial.",
          suporte: "Não é rejeição; é divergência de apuração para relatar ao fiscal responsável.",
          regra: "tolerância UB35/54/67-10",
          rejeicao: null,
          nItem: rec.nItem,
        }),
      );
    }
  }
  return achados;
}

/* ---- 9. vNF pela fórmula do MOC (informativa) --------------------------- */

function verificarVnf(doc: DocumentoAuditado): AchadoAuditoria[] {
  const t = doc.totais;
  const vNF = moneyDe(t.vNF);
  if (vNF == null) return [];
  const esperado =
    (moneyDe(t.vProd) ?? ZERO) -
    (moneyDe(t.vDesc) ?? ZERO) +
    (moneyDe(t.vST) ?? ZERO) +
    (moneyDe(t.vFrete) ?? ZERO) +
    (moneyDe(t.vSeg) ?? ZERO) +
    (moneyDe(t.vOutro) ?? ZERO) +
    (moneyDe(t.vII) ?? ZERO) +
    (moneyDe(t.vIPI) ?? ZERO);
  if (vNF === esperado) return [];
  return [
    criarAchado({
      id: "TOTAL-VNF-MOC",
      severidade: "alerta",
      categoria: "totalizacao",
      titulo: `vNF difere da fórmula do MOC em ${reais(absoluto(subtrair(vNF, esperado)))}`,
      caminho: "total/ICMSTot/vNF",
      linha: t.linha,
      encontrado: reais(vNF),
      esperado: reais(esperado),
      diferencaCentavos: subtrair(vNF, esperado),
      explicacao:
        "Fórmula do MOC: vNF = vProd − vDesc + vST + vFrete + vSeg + vOutro + vII + vIPI. Em 2026, IBS/CBS NÃO entram no vNF (vão no vNFTot). Se o ERP somou IBS/CBS no vNF, o total está inflado.",
      correcao:
        "Conferir se o emissor está somando IBS/CBS ao vNF antes da hora (a soma ao vNF só está prevista a partir de 2027).",
      suporte:
        "Alerta de conferência — pode haver componente legítimo fora da fórmula (ex.: vServ em serviço com ISS).",
      regra: null,
      rejeicao: null,
    }),
  ];
}

/* =================================================================== resumo */

function resumir(achados: AchadoAuditoria[], itensRec: ItemRecalculado[]): ResumoAuditoria {
  const contar = (s: AchadoAuditoria["severidade"]) =>
    achados.filter((a) => a.severidade === s).length;
  const divergencia = divergenciaTotal(itensRec);
  const erros = contar("erro");
  const riscos = contar("risco");

  let veredito: string;
  if (erros > 0) {
    veredito = `${erros} erro(s) segundo as regras locais do laboratório — confira modelo, leiaute, versão e vigência antes de reenviar.`;
  } else if (riscos > 0) {
    veredito = `O laboratório encontrou ${riscos} divergência(s) para revisão fiscal; este resultado, isoladamente, não prevê autorização ou rejeição.`;
  } else if (divergencia > ZERO) {
    veredito = "Sem erro formal; divergência de apuração de pequeno valor (arredondamento).";
  } else {
    veredito = "Nenhuma divergência tributária relevante encontrada nas verificações desta versão.";
  }

  return {
    erros,
    riscos,
    alertas: contar("alerta"),
    infos: contar("info"),
    divergenciaTributaria: divergencia,
    veredito,
  };
}

/* ================================================================ entrada */

export class ErroAuditoria extends Error {
  constructor(
    mensagem: string,
    public readonly linha: number | null = null,
  ) {
    super(mensagem);
    this.name = "ErroAuditoria";
  }
}

/** Detecta a família documental pela raiz e delega a extração específica. */
function escolherExtracao(raiz: ElementoXml): {
  documento: DocumentoAuditado;
  observacoes: string[];
  familia: Familia;
} {
  const nome = raiz.nome;
  if (nome === "CTe" || descendentes(raiz, "infCte").length > 0) {
    return { ...extrairCte(raiz), familia: "cte" };
  }
  if (
    nome === "DPS" ||
    nome === "NFSe" ||
    descendentes(raiz, "infDPS").length > 0 ||
    descendentes(raiz, "infNFSe").length > 0
  ) {
    return { ...extrairNfse(raiz), familia: "nfse" };
  }
  return { documento: extrairDocumento(raiz), observacoes: [], familia: "nfe" };
}

export interface OpcoesAnalise {
  /** Linhas do XML para a tela de contexto. Padrão: sim. */
  incluirLinhas?: boolean;
}

/** Audita o texto do XML e devolve o relatório completo. */
export function analisarXml(texto: string, opcoes: OpcoesAnalise = {}): RelatorioAuditoria {
  let docParseado;
  try {
    docParseado = parseXml(texto);
  } catch (erro) {
    const linha =
      erro instanceof Error && "linha" in erro ? (erro as { linha: number | null }).linha : null;
    throw new ErroAuditoria(erro instanceof Error ? erro.message : "XML inválido.", linha);
  }

  const raiz = docParseado.raiz;
  const { documento, observacoes, familia } = escolherExtracao(raiz);
  const ano = documento.anoEmissao ?? 2026;
  const itensRec = documento.itens.map((i) => {
    if (familia === "nfse") {
      const b = baseNfseEsperada(i, ano, documento.nfse);
      return recalcularItem(i, {
        ano,
        baseEspecifica: {
          total: b.total,
          parcelas: b.parcelas.map((p) => ({
            rotulo: p.rotulo,
            tag: "",
            sinal: p.sinal,
            valor: p.valor,
          })),
        },
      });
    }
    return recalcularItem(i, { ano });
  });

  const achados: AchadoAuditoria[] = [
    ...verificarEstrutura(documento, raiz, familia),
    ...verificarNfse(documento),
    ...observacoes.map((texto, i) =>
      criarAchado({
        id: `MODELO-OBS-${i}`,
        severidade: "info",
        categoria: "estrutura",
        titulo: "Observação específica do modelo",
        caminho: "(documento)",
        linha: raiz.linha,
        encontrado: null,
        esperado: null,
        explicacao: texto,
        correcao: "Conferir no leiaute do modelo (as regras são próprias de cada documento).",
        suporte: "Verificar com o cliente e conferir a NT do modelo correspondente.",
        regra: null,
        rejeicao: null,
      }),
    ),
    ...verificarPresenca(documento),
    ...verificarClassificacao(documento),
    ...verificarAliquotas(documento),
    ...verificarCalculo(itensRec),
    ...verificarBase(itensRec, familia),

    ...verificarTotalizacao(documento),
    ...verificarArredondamento(itensRec),
    ...verificarVnf(documento),
  ];

  const peso: Record<AchadoAuditoria["severidade"], number> = {
    erro: 0,
    risco: 1,
    alerta: 2,
    info: 3,
  };
  achados.sort((a, b) => {
    const pa = peso[a.severidade];
    const pb = peso[b.severidade];
    if (pa !== pb) return pa - pb;
    return (a.linha ?? 0) - (b.linha ?? 0);
  });

  return {
    versaoTabelas: `${VERSAO_TABELAS.leiaute} · ${VERSAO_TABELAS.informeTecnico}`,
    geradoEm: new Date().toISOString(),
    documento,
    achados,
    itens: itensRec,
    resumo: resumir(achados, itensRec),
    diagnosticos: diagnosticar(documento, itensRec, achados),
    linhas: opcoes.incluirLinhas === false ? [] : texto.split("\n"),
  };
}
