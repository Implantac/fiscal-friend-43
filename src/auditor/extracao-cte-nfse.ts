/**
 * EXTRAÇÃO PARA CT-e (57/67) E NFS-e (DPS)
 *
 * ============================================================================
 * POR QUE ESTA CAMADA EXISTE SEPARADA
 * ============================================================================
 * NF-e, CT-e e NFS-e compartilham as TABELAS (CST, cClassTrib, alíquotas) e a
 * ARITMÉTICA, mas não o leiaute:
 *
 *   NF-e  — grupo por ITEM:   det/imposto/IBSCBS/gIBSCBS/...
 *   CT-e  — grupo por DOCUMENTO (uma vez):  imp/IBSCBS/gIBSCBS/...
 *   NFS-e — DPS: infDPS/IBSCBS/valores/trib/{CST, cClassTrib, gIBSCBS}
 *           (NT 009 subiu CST/cClassTrib para fora do gIBSCBS)
 *
 * Por isso a extração específica vive aqui e a auditoria consome um
 * `DocumentoAuditado` — o mesmo modelo para os três. As verificações de
 * classificação, alíquota, cálculo e base são compartilhadas.
 *
 * ============================================================================
 * A FÓRMULA DA BASE É DIFERENTE EM CADA MODELO
 * ============================================================================
 * CT-e: o valor do serviço de transporte é `vPrest/vTPrest`, e os componentes
 * do frete (vRec, vComp) formam o valor. ICMS destacado sai da base.
 *
 * NFS-e: vBC = vServ − descIncond − (ajuste geral OU de imóvel) − vISSQN
 *        + ajuste de comércio exterior − vPIS − vCOFINS (até 2026); a partir
 *        de 2027, PIS/COFINS deixam de ser excluídos (NT 009 v1.01, itens 2.3,
 *        2.13 e 2.16). A auditoria só calcula os componentes extraídos; campos
 *        de ajuste ausentes/desconhecidos não são inferidos.
 */

import { ZERO, type Money } from "@/lib/money";
import { descendente, descendentes, filho, textoDe, type ElementoXml } from "./parser";
import { moneyDe } from "./motor";
import type { BlocoIbsCbs, DocumentoAuditado, ItemAuditado, NfseExtras } from "./tipos";

/* ------------------------------------------------------------------ helpers */

function blocoIbsPorElemento(el: ElementoXml | null): BlocoIbsCbs | null {
  if (!el) return null;
  const g = filho(el, "gIBSCBS");
  const gUF = g ? filho(g, "gIBSUF") : null;
  const gMun = g ? filho(g, "gIBSMun") : null;
  const gCBS = g ? filho(g, "gCBS") : null;
  const redUF = gUF ? filho(gUF, "gRed") : null;
  const redMun = gMun ? filho(gMun, "gRed") : null;
  const redCBS = gCBS ? filho(gCBS, "gRed") : null;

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
      vDif: gUF ? textoDe(gUF, "vDif") : null,
      vDevTrib: gUF ? textoDe(gUF, "vDevTrib") : null,
    },
    gRedUF: redUF
      ? {
          pRedAliq: textoDe(redUF, "pRedAliq"),
          pAliqEfet: textoDe(redUF, "pAliqEfet"),
          linha: redUF.linha,
        }
      : null,
    pIBSMun: gMun ? textoDe(gMun, "pIBSMun") : null,
    vIBSMun: gMun ? textoDe(gMun, "vIBSMun") : null,
    gRedMun: redMun
      ? {
          pRedAliq: textoDe(redMun, "pRedAliq"),
          pAliqEfet: textoDe(redMun, "pAliqEfet"),
          linha: redMun.linha,
        }
      : null,
    vIBS: g ? textoDe(g, "vIBS") : null,
    pCBS: gCBS ? textoDe(gCBS, "pCBS") : null,
    vCBS: gCBS ? textoDe(gCBS, "vCBS") : null,
    gRedCBS: redCBS
      ? {
          pRedAliq: textoDe(redCBS, "pRedAliq"),
          pAliqEfet: textoDe(redCBS, "pAliqEfet"),
          linha: redCBS.linha,
        }
      : null,
    vCredPres: g ? textoDe(g, "vCredPres") : null,
    temIS: false,
    cstIS: null,
    cClassTribIS: null,
    vBCIS: null,
    pIS: null,
    vIS: null,
    temTribRegular: g != null && filho(g, "gTribRegular") != null,
  };
}

/** Item sintético quando o documento não tem itens (CT-e, NFS-e). */
function itemUnico(linha: number, xProd: string, cfop: string | null): ItemAuditado {
  return {
    nItem: 1,
    linha,
    cProd: null,
    xProd,
    NCM: null,
    CFOP: cfop,
    qCom: null,
    vUnCom: null,
    vProd: null,
    vDesc: null,
    vFrete: null,
    vSeg: null,
    vOutro: null,
    indTot: null,
    icms: null,
    pis: null,
    cofins: null,
    ipi: null,
    vII: null,
    vServ: null,
    vISSQN: null,
    ibs: null,
  };
}

export interface ResultadoExtracao {
  documento: DocumentoAuditado;
  /** Observações específicas do modelo (viram achados informativos). */
  observacoes: string[];
}

/* --------------------------------------------------------------------- CT-e */

export function extrairCte(raiz: ElementoXml): ResultadoExtracao {
  const inf = descendente(raiz, "infCte");
  const ide = inf ? filho(inf, "ide") : null;
  const emit = inf ? filho(inf, "emit") : null;
  const dest = inf ? filho(inf, "dest") : null;
  const vPrest = inf ? filho(inf, "vPrest") : null;
  const imp = inf ? filho(inf, "imp") : null;
  const icms = imp ? filho(imp, "ICMS") : null;
  const icmsGrupo = icms?.filhos[0] ?? null;
  const ibsEl = imp ? filho(imp, "IBSCBS") : null;

  const chaveBruta = inf?.atributos["Id"]?.replace(/^CTe/, "") ?? null;
  const chave = chaveBruta && /^\d{44}$/.test(chaveBruta) ? chaveBruta : null;

  const dhEmi = ide ? textoDe(ide, "dhEmi") : null;
  const ano = dhEmi ? Number(dhEmi.slice(0, 4)) : null;
  const modelo = ide ? textoDe(ide, "mod") : null;

  const vTPrest = vPrest ? textoDe(vPrest, "vTPrest") : null;
  const vRec = vPrest ? textoDe(vPrest, "vRec") : null;
  const componentes = vPrest
    ? descendentes(vPrest, "Comp").map((c) => ({
        nome: textoDe(c, "xNome"),
        valor: textoDe(c, "vComp"),
      }))
    : [];

  // O CT-e destaca ICMS sobre o valor da prestação (vTPrest).
  const vIcms = icmsGrupo ? textoDe(icmsGrupo, "vICMS") : null;
  const cstIcms = icmsGrupo ? textoDe(icmsGrupo, "CST") : null;
  const vBCIcms = icmsGrupo ? textoDe(icmsGrupo, "vBC") : null;

  const item: ItemAuditado = {
    ...itemUnico(inf?.linha ?? raiz.linha, "Serviço de transporte (CT-e)", null),
    vProd: vTPrest,
    icms: icmsGrupo
      ? {
          grupo: icmsGrupo.nome,
          cst: cstIcms,
          csosn: textoDe(icmsGrupo, "CSOSN"),
          vBC: vBCIcms,
          pICMS: textoDe(icmsGrupo, "pICMS"),
          vICMS: vIcms,
          pRedBC: textoDe(icmsGrupo, "pRedBC"),
          vICMSDeson: null,
          vBCST: null,
          pICMSST: null,
          vICMSST: null,
          pFCP: textoDe(icmsGrupo, "pFCP"),
          vFCP: textoDe(icmsGrupo, "vFCP"),
          vBCFCPST: null,
          pFCPST: null,
          vFCPST: null,
          qBCMono: null,
          vICMSMono: null,
          vICMSMonoRet: null,
          vICMSMonoReten: null,
          vBCUFDest: null,
          pICMSUFDest: null,
          pICMSInter: null,
          pICMSInterPart: null,
          vICMSUFDest: null,
          vICMSUFRemet: null,
          vFCPUFDest: null,
          linha: icmsGrupo.linha,
        }
      : null,
    ibs: blocoIbsPorElemento(ibsEl),
  };

  const trib = ibsEl ? filho(ibsEl, "gIBSCBS") : null;
  const gIbs = trib ? filho(trib, "gIBS") : null;

  const documento: DocumentoAuditado = {
    tipo: "desconhecido",
    modelo,
    versao: raiz.atributos["versao"] ?? null,
    chave,
    chaveValida: null,
    dhEmi,
    anoEmissao: ano != null && Number.isFinite(ano) ? ano : null,
    finNFe: null,
    tpAmb: ide ? textoDe(ide, "tpAmb") : null,
    tpNF: ide ? textoDe(ide, "tpCTe") : null,
    indFinal: null,
    indPres: null,
    refNFeCabecalho: null,
    emit: {
      cnpj: emit ? textoDe(emit, "CNPJ") : null,
      cpf: null,
      nome: emit ? textoDe(emit, "xNome") : null,
      crt: emit ? textoDe(emit, "CRT") : null,
      uf: emit ? (filho(emit, "enderEmit") ? textoDe(filho(emit, "enderEmit"), "UF") : null) : null,
    },
    dest: {
      documento: dest ? (textoDe(dest, "CNPJ") ?? textoDe(dest, "CPF")) : null,
      nome: dest ? textoDe(dest, "xNome") : null,
      uf: dest ? (filho(dest, "enderDest") ? textoDe(filho(dest, "enderDest"), "UF") : null) : null,
      indIEDest: dest ? textoDe(dest, "IE") : null,
    },
    itens: [item],
    totais: {
      linha: imp?.linha ?? null,
      vBC: vBCIcms,
      vICMS: vIcms,
      vICMSDeson: null,
      vFCP: null,
      vBCST: null,
      vST: null,
      vFCPST: null,
      vProd: vTPrest,
      vFrete: null,
      vSeg: null,
      vOutro: null,
      vDesc: null,
      vII: null,
      vIPI: null,
      vPIS: null,
      vCOFINS: null,
      vNF: vRec,
      vTotTrib: null,
      ibs: trib
        ? {
            linha: trib.linha,
            vBCIBSCBS: null,
            vIBSUF: gIbs ? textoDe(filho(gIbs, "gIBSUF"), "vIBSUF") : null,
            vIBSMun: gIbs ? textoDe(filho(gIbs, "gIBSMun"), "vIBSMun") : null,
            vIBS: gIbs ? textoDe(gIbs, "vIBS") : null,
            vCBS: trib ? textoDe(filho(trib, "gCBS"), "vCBS") : null,
            vIS: null,
            vIBSCBSMono: null,
            vCBSMono: null,
            vNFTot: null,
          }
        : null,
    },
  };

  const observacoes: string[] = [];
  if (componentes.length > 0) {
    observacoes.push(
      `CT-e com ${componentes.length} componente(s) de frete (${componentes.map((c) => c.nome ?? "?").join(", ")}). A base do IBS/CBS no transporte é o valor da prestação; conferir componentes cobrados.`,
    );
  }

  return { documento, observacoes };
}

/* -------------------------------------------------------------------- NFS-e */

export function extrairNfse(raiz: ElementoXml): ResultadoExtracao {
  // A DPS é a origem; a NFS-e autorizada aninha a DPS em infNFSe/DPS.
  const infDps = descendente(raiz, "infDPS");
  const infNfse = descendente(raiz, "infNFSe");
  const raizInf = infDps ?? infNfse;

  const prest = raizInf ? filho(raizInf, "prest") : null;
  const toma = raizInf ? filho(raizInf, "toma") : null;
  const serv = raizInf ? filho(raizInf, "serv") : null;
  const valores = raizInf ? filho(raizInf, "valores") : null;
  const ibsEl = raizInf ? filho(raizInf, "IBSCBS") : null;

  const chaveBruta = raizInf?.atributos["Id"]?.replace(/^DPS/, "") ?? null;
  const chave = chaveBruta && chaveBruta.length >= 40 ? chaveBruta : null;

  const dhEmi = raizInf
    ? (textoDe(raizInf, "dhEmi") ??
      (filho(raizInf, "dCompet") ? textoDe(raizInf, "dCompet") : null))
    : null;
  const ano = dhEmi ? Number(dhEmi.slice(0, 4)) : null;

  const vServEl = valores ? descendente(valores, "vServ") : null;
  const vServ = vServEl?.texto ?? null;
  const descIncondEl = valores ? descendente(valores, "vDescIncond") : null;
  const descIncond = descIncondEl?.texto ?? null;

  const trib = ibsEl ? filho(ibsEl, "valores") : null;
  const tribGrupo = trib ? filho(trib, "trib") : null;
  // NT 009: CST/cClassTrib em trib; na versão anterior, dentro de gIBSCBS.
  const cst = tribGrupo ? (textoDe(tribGrupo, "CST") ?? null) : null;
  const cClassTrib = tribGrupo ? (textoDe(tribGrupo, "cClassTrib") ?? null) : null;
  const gIbs = tribGrupo ? filho(tribGrupo, "gIBSCBS") : null;

  const cstFinal = cst ?? (gIbs ? textoDe(gIbs, "CST") : null);
  const cClassTribFinal = cClassTrib ?? (gIbs ? textoDe(gIbs, "cClassTrib") : null);

  // ISS destacado na DPS.
  const issqn = valores ? descendente(valores, "tribMun") : null;
  const vIssEl = issqn ? (descendente(issqn, "vISSQN") ?? descendente(issqn, "vISS")) : null;
  const vIss = vIssEl?.texto ?? null;

  // PIS/COFINS destacados (relevantes até 2026 na fórmula da base).
  const vPisEl = valores ? descendente(valores, "vPis") : null;
  const vCofinsEl = valores ? descendente(valores, "vCofins") : null;

  const cServ = serv ? (descendente(serv, "cServ") ?? null) : null;
  const codTrib = cServ ? textoDe(cServ, "cTribNac") : null;

  /* --- campos da NT 009 que geram rejeição na Sefin Nacional --- */
  // cIndOp fica em infDPS; NBS em serv/cServ ou infoCompl.
  const cIndOp = raizInf ? (textoDe(raizInf, "cIndOp") ?? null) : null;
  const nbs =
    (cServ ? (textoDe(cServ, "cNBS") ?? textoDe(cServ, "NBS")) : null) ??
    (serv ? (descendente(serv, "cNBS")?.texto ?? null) : null) ??
    (raizInf ? (descendente(raizInf, "cNBS")?.texto ?? null) : null);
  // ind_gIBSCBS diz se o detalhamento deve existir (0 = não deve, p/ CST 400/410/800/811/820).
  const indGIbsCbs = ibsEl
    ? (ibsEl.atributos["ind_gIBSCBS"] ?? textoDe(ibsEl, "ind_gIBSCBS") ?? null)
    : null;
  const indGTribRegular = tribGrupo ? (textoDe(tribGrupo, "ind_gTribRegular") ?? null) : null;
  // NT 009 v1.01: os valores agregados de ajuste ficam em IBSCBS/valores,
  // enquanto o ajuste positivo/negativo de comércio exterior fica em
  // valores/vAjusteBC na estrutura geral do serviço.
  const ajusteGeral = ibsEl ? descendente(ibsEl, "vCalcAjusteBCIBSCBS") : null;
  const ajusteImovel = ibsEl ? descendente(ibsEl, "vCalcAjusteBCLocImoveis") : null;
  const ajusteComExt = valores ? descendente(valores, "vAjusteBCIBSCBSComExt") : null;
  const regTribNfse = prest ? filho(prest, "regTrib") : null;
  const regApIBSCBSSN = regTribNfse ? (textoDe(regTribNfse, "regApIBSCBSSN") ?? null) : null;

  const item: ItemAuditado = {
    ...itemUnico(raizInf?.linha ?? raiz.linha, "Serviço (NFS-e)", null),
    vServ,
    vDesc: descIncond,
    vISSQN: vIss,
    pis: vPisEl
      ? {
          grupo: "PIS",
          cst: null,
          vBC: null,
          aliq: null,
          valor: vPisEl.texto,
          valorST: null,
          linha: vPisEl.linha,
        }
      : null,
    cofins: vCofinsEl
      ? {
          grupo: "COFINS",
          cst: null,
          vBC: null,
          aliq: null,
          valor: vCofinsEl.texto,
          valorST: null,
          linha: vCofinsEl.linha,
        }
      : null,
    ibs: ibsEl
      ? {
          ...({
            linha: ibsEl.linha,
            cst: cstFinal,
            cClassTrib: cClassTribFinal,
            temCalculo: gIbs != null,
            gLinha: gIbs?.linha ?? null,
            vBC: gIbs ? textoDe(gIbs, "vBC") : null,
            vBCLinha: gIbs ? (filho(gIbs, "vBC")?.linha ?? null) : null,
            pIBSUF: gIbs ? textoDe(filho(gIbs, "gIBSUF"), "pIBSUF") : null,
            vIBSUF: gIbs ? textoDe(filho(gIbs, "gIBSUF"), "vIBSUF") : null,
            dif: { vDif: null, vDevTrib: null },
            gRedUF: null,
            pIBSMun: gIbs ? textoDe(filho(gIbs, "gIBSMun"), "pIBSMun") : null,
            vIBSMun: gIbs ? textoDe(filho(gIbs, "gIBSMun"), "vIBSMun") : null,
            gRedMun: null,
            vIBS: gIbs ? textoDe(gIbs, "vIBS") : null,
            pCBS: gIbs ? textoDe(filho(gIbs, "gCBS"), "pCBS") : null,
            vCBS: gIbs ? textoDe(filho(gIbs, "gCBS"), "vCBS") : null,
            gRedCBS: null,
            vCredPres: null,
            temIS: false,
            cstIS: null,
            cClassTribIS: null,
            vBCIS: null,
            pIS: null,
            vIS: null,
            temTribRegular: false,
          } satisfies BlocoIbsCbs),
        }
      : null,
  };

  const documento: DocumentoAuditado = {
    tipo: "desconhecido",
    modelo: "NFS-e",
    versao: raiz.atributos["versao"] ?? null,
    chave,
    chaveValida: null,
    dhEmi,
    anoEmissao: ano != null && Number.isFinite(ano) ? ano : null,
    finNFe: null,
    tpAmb: infDps
      ? filho(infDps, "tpAmb")
        ? textoDe(filho(infDps, "tpAmb"), "tpAmb")
        : null
      : null,
    tpNF: null,
    indFinal: null,
    indPres: null,
    refNFeCabecalho: null,
    emit: {
      cnpj: prest ? (textoDe(prest, "CNPJ") ?? textoDe(prest, "CPF")) : null,
      cpf: prest ? textoDe(prest, "CPF") : null,
      nome: prest ? textoDe(prest, "xNome") : null,
      crt: prest
        ? filho(prest, "regTrib")
          ? textoDe(filho(prest, "regTrib"), "opSimpNac")
          : null
        : null,
      uf: null,
    },
    dest: {
      documento: toma ? (textoDe(toma, "CNPJ") ?? textoDe(toma, "CPF")) : null,
      nome: toma ? textoDe(toma, "xNome") : null,
      uf: null,
      indIEDest: null,
    },
    nfse: {
      cIndOp,
      cTribNac: codTrib,
      nbs,
      indGIbsCbs,
      indGTribRegular,
      regApIBSCBSSN,
      temAjusteBase: ajusteGeral != null || ajusteImovel != null || ajusteComExt != null,
      vCalcAjusteBCIBSCBS: ajusteGeral?.texto ?? null,
      vCalcAjusteBCLocImoveis: ajusteImovel?.texto ?? null,
      vAjusteBCIBSCBSComExt: ajusteComExt?.texto ?? null,
    },
    itens: [item],
    totais: {
      linha: valores?.linha ?? null,
      vBC: null,
      vICMS: null,
      vICMSDeson: null,
      vFCP: null,
      vBCST: null,
      vST: null,
      vFCPST: null,
      vProd: null,
      vFrete: null,
      vSeg: null,
      vOutro: null,
      vDesc: descIncond,
      vII: null,
      vIPI: null,
      vPIS: item.pis?.valor ?? null,
      vCOFINS: item.cofins?.valor ?? null,
      vNF: vServ,
      vTotTrib: null,
      ibs: gIbs
        ? {
            linha: gIbs.linha,
            vBCIBSCBS: textoDe(gIbs, "vBC"),
            vIBSUF: textoDe(filho(gIbs, "gIBSUF"), "vIBSUF"),
            vIBSMun: textoDe(filho(gIbs, "gIBSMun"), "vIBSMun"),
            vIBS: textoDe(gIbs, "vIBS"),
            vCBS: textoDe(filho(gIbs, "gCBS"), "vCBS"),
            vIS: null,
            vIBSCBSMono: null,
            vCBSMono: null,
            vNFTot: null,
          }
        : null,
    },
  };

  const observacoes: string[] = [];
  if (!descendente(raiz, "NBS") && ibsEl != null) {
    observacoes.push(
      "DPS com grupo IBS/CBS sem NBS: a NBS é o código do serviço e é exigida quando há informação de IBS/CBS (regra E0322 do Anexo VI da NT 009).",
    );
  }
  if (codTrib) observacoes.push(`Código de tributação nacional do serviço (cTribNac): ${codTrib}.`);

  return { documento, observacoes };
}

/* -------------------------------------------------------- fórmula específica */

/**
 * Base do IBS/CBS na NFS-e, conforme NT 009:
 *   até 2026:  vBC = vServ − descIncond − ajustes − vISSQN − vPIS − vCOFINS
 *   2027–2032: vBC = vServ − descIncond − ajustes − vISSQN
 * (PIS/COFINS deixam de ser excluídos a partir de 2027.)
 */
export function baseNfseEsperada(
  item: ItemAuditado,
  ano: number,
  nfse?: NfseExtras,
): { total: Money; parcelas: { rotulo: string; sinal: 1 | -1; valor: Money }[] } {
  const parcelas: { rotulo: string; sinal: 1 | -1; valor: Money }[] = [];
  const vServ = moneyDe(item.vServ);
  const desc = moneyDe(item.vDesc);
  const iss = moneyDe(item.vISSQN);
  const pis = moneyDe(item.pis?.valor);
  const cofins = moneyDe(item.cofins?.valor);
  const ajusteGeral = moneyDe(nfse?.vCalcAjusteBCIBSCBS);
  const ajusteImovel = moneyDe(nfse?.vCalcAjusteBCLocImoveis);
  const ajusteComExt = moneyDe(nfse?.vAjusteBCIBSCBSComExt);
  if (vServ != null) parcelas.push({ rotulo: "Valor do serviço", sinal: 1, valor: vServ });
  if (desc != null) parcelas.push({ rotulo: "Desconto incondicional", sinal: -1, valor: desc });
  // A NT 009 apresenta os ajustes gerais e os de locação como alternativas.
  // Não os somamos entre si, para evitar dupla dedução se o XML vier incoerente.
  const ajusteRedutor = ajusteGeral ?? ajusteImovel;
  if (ajusteRedutor != null) {
    parcelas.push({
      rotulo: ajusteGeral != null ? "Ajustes IBS/CBS" : "Ajuste de imóvel IBS/CBS",
      sinal: -1,
      valor: ajusteRedutor,
    });
  }
  if (iss != null) parcelas.push({ rotulo: "ISSQN", sinal: -1, valor: iss });
  if (ajusteComExt != null)
    parcelas.push({ rotulo: "Ajuste de comércio exterior IBS/CBS", sinal: 1, valor: ajusteComExt });
  if (ano <= 2026) {
    if (pis != null) parcelas.push({ rotulo: "PIS", sinal: -1, valor: pis });
    if (cofins != null) parcelas.push({ rotulo: "COFINS", sinal: -1, valor: cofins });
  }
  const total = parcelas.reduce<Money>(
    (acc, p) => (p.sinal === 1 ? acc + p.valor : acc - p.valor),
    ZERO,
  );
  return { total, parcelas };
}

/** Explica a diferença entre a base da NFS-e e a base do modelo NF-e. */
export const NOTA_FORMULA_NFSE =
  "Fórmula específica da NT 009 v1.01: serviço − desconto incondicional − (ajuste geral ou de imóvel) − ISSQN + ajuste de comércio exterior; até 2026 também exclui PIS e COFINS. De 2027 a 2032, PIS/COFINS deixam de ser excluídos. A regra varia por modelo e ano; confira os campos de ajuste e a vigência aplicável.";
