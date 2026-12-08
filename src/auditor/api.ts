/**
 * CONTRATO DE API DO AUDITOR
 *
 * A interface web mostra o relatório completo (com linhas do XML, explanação
 * longa etc.). A API existe para o ERP/softwarehouse consumir o mesmo veredito
 * de forma estável, versionada e sem acoplamento ao formato interno.
 *
 * Três decisões de contrato:
 *   1. Dinheiro sai como `{ centavos: number, texto: "R$ 1.234,56" }` — quem
 *      integra nunca precisa adivinhar se é reais ou centavos.
 *   2. O payload é enxuto: `linhas` do XML fica de fora (pode ter MBs).
 *   3. `versaoContrato` muda só com quebra; campo novo é aditivo.
 */

import type { RelatorioAuditoria, AchadoAuditoria, TributoRecalculado } from "./tipos";
import type { Money } from "@/lib/money";
import { formatar } from "@/lib/money";
import { RESPONSAVEL_ROTULO, type ResponsavelTecnico } from "./padroes";

export const VERSAO_CONTRATO = "1.0";

export interface DinheiroJson {
  centavos: number;
  texto: string;
}

export interface AchadoJson {
  id: string;
  severidade: AchadoAuditoria["severidade"];
  categoria: AchadoAuditoria["categoria"];
  titulo: string;
  caminho: string;
  linha: number | null;
  encontrado: string | null;
  esperado: string | null;
  diferenca: DinheiroJson | null;
  explicacao: string;
  correcao: string;
  suporte: string;
  regra: string | null;
  rejeicao: string | null;
  tributacao: { nItem: number | null; regra: string } | null;
  fonte: string;
}

export interface TributoJson {
  nome: TributoRecalculado["nome"];
  aliquotaXml: string | null;
  aliquotaEfetiva: string | null;
  viaReducao: boolean;
  valorXml: DinheiroJson | null;
  /** base do XML × alíquota — o que a SEFAZ confere. */
  esperadoSefaz: DinheiroJson | null;
  /** base legal (art. 12) × alíquota — o que a lei manda. */
  recalculadoLegal: DinheiroJson | null;
  diferencaSefaz: DinheiroJson | null;
  diferencaLegal: DinheiroJson | null;
}

export interface ItemJson {
  nItem: number;
  linha: number;
  xProd: string | null;
  cfop: string | null;
  cstIbs: string | null;
  cClassTrib: string | null;
  baseXml: DinheiroJson | null;
  baseRecalculada: DinheiroJson | null;
  diferencaBase: DinheiroJson | null;
  impactoBase: DinheiroJson | null;
  parcelas: { rotulo: string; tag: string; sinal: 1 | -1; valor: DinheiroJson }[];
  tributos: TributoJson[];
  bloqueio: string | null;
}

export interface DiagnosticoJson {
  id: string;
  nome: string;
  resumo: string;
  alcance: string;
  responsavel: string;
  causaProvavel: string;
  confianca: string;
  correcao: string;
  evidencias: { rotulo: string; valor: string }[];
}

export interface RelatorioApi {
  versaoContrato: string;
  versaoTabelas: string;
  geradoEm: string;
  documento: {
    familia: "nfe" | "nfce" | "cte" | "nfse" | "desconhecido";
    modelo: string | null;
    versaoLeiaute: string | null;
    chave: string | null;
    emissao: string | null;
    anoEmissao: number | null;
    ambiente: string | null;
    emitente: { cnpj: string | null; nome: string | null; crt: string | null; uf: string | null };
    destinatario: { documento: string | null; nome: string | null; uf: string | null };
  };
  resumo: {
    erros: number;
    riscos: number;
    alertas: number;
    infos: number;
    divergenciaTributaria: DinheiroJson;
    veredito: string;
    /** true quando não há nada acima de `alerta` — o caso “nota saudável”. */
    aprovada: boolean;
  };
  achados: AchadoJson[];
  itens: ItemJson[];
  diagnosticos: DiagnosticoJson[];
  laudoTexto: string | null;
}

function dinheiro(valor: Money | null | undefined): DinheiroJson | null {
  if (valor == null) return null;
  return { centavos: Number(valor), texto: `R$ ${formatar(valor)}` };
}

function tributo(t: TributoRecalculado): TributoJson {
  return {
    nome: t.nome,
    aliquotaXml: t.aliquotaXml,
    aliquotaEfetiva: t.aliquotaEfetiva,
    viaReducao: t.viaReducao,
    valorXml: dinheiro(t.valorXml),
    esperadoSefaz: dinheiro(t.esperadoSefaz),
    recalculadoLegal: dinheiro(t.recalculadoLegal),
    diferencaSefaz: dinheiro(t.diferencaSefaz),
    diferencaLegal: dinheiro(t.diferencaLegal),
  };
}

function achado(a: AchadoAuditoria): AchadoJson {
  return {
    id: a.id,
    severidade: a.severidade,
    categoria: a.categoria,
    titulo: a.titulo,
    caminho: a.caminho,
    linha: a.linha,
    encontrado: a.encontrado,
    esperado: a.esperado,
    diferenca: dinheiro(a.diferencaCentavos),
    explicacao: a.explicacao,
    correcao: a.correcao,
    suporte: a.suporte,
    regra: a.regra,
    rejeicao: a.rejeicao,
    tributacao: a.nItem != null ? { nItem: a.nItem, regra: a.regra ?? a.id } : null,
    fonte: a.fonte,
  };
}

/**
 * A extração marca `tipo` para NF-e/NFC-e; CT-e e NFS-e chegam como
 * `desconhecido` — o modelo da chave/ide resolve. Exportada para teste.
 */
export function derivarFamilia(
  tipo: RelatorioAuditoria["documento"]["tipo"],
  modelo: string | null,
): RelatorioApi["documento"]["familia"] {
  if (tipo === "nfe" || tipo === "nfce") return tipo;
  if (modelo === "55") return "nfe";
  if (modelo === "65") return "nfce";
  if (modelo === "57" || modelo === "67") return "cte";
  if (modelo === "nfse") return "nfse";
  return "desconhecido";
}

/**
 * Converte o relatório interno no payload público da API.
 * `laudo` só entra no payload quando a integração pede (ver opções do handler).
 */
export function relatorioParaApi(
  relatorio: RelatorioAuditoria,
  laudo: string | null = null,
): RelatorioApi {
  const doc = relatorio.documento;
  const familia = derivarFamilia(doc.tipo, doc.modelo);

  return {
    versaoContrato: VERSAO_CONTRATO,
    versaoTabelas: relatorio.versaoTabelas,
    geradoEm: relatorio.geradoEm,
    documento: {
      familia,
      modelo: doc.modelo,
      versaoLeiaute: doc.versao,
      chave: doc.chave,
      emissao: doc.dhEmi,
      anoEmissao: doc.anoEmissao,
      ambiente: doc.tpAmb === "1" ? "producao" : doc.tpAmb === "2" ? "homologacao" : doc.tpAmb,
      emitente: {
        cnpj: doc.emit.cnpj,
        nome: doc.emit.nome,
        crt: doc.emit.crt,
        uf: doc.emit.uf,
      },
      destinatario: {
        documento: doc.dest.documento,
        nome: doc.dest.nome,
        uf: doc.dest.uf,
      },
    },
    resumo: {
      erros: relatorio.resumo.erros,
      riscos: relatorio.resumo.riscos,
      alertas: relatorio.resumo.alertas,
      infos: relatorio.resumo.infos,
      divergenciaTributaria: dinheiro(relatorio.resumo.divergenciaTributaria) ?? {
        centavos: 0,
        texto: "R$ 0,00",
      },
      veredito: relatorio.resumo.veredito,
      aprovada: relatorio.resumo.erros === 0 && relatorio.resumo.riscos === 0,
    },
    achados: relatorio.achados.map(achado),
    itens: relatorio.itens.map((i) => ({
      nItem: i.nItem,
      linha: i.linha,
      xProd: i.xProd,
      cfop: i.cfop,
      cstIbs: i.cstIbs,
      cClassTrib: i.cClassTrib,
      baseXml: dinheiro(i.baseXml),
      baseRecalculada: dinheiro(i.baseRecalculada),
      diferencaBase: dinheiro(i.diferencaBase),
      impactoBase: dinheiro(i.impactoBase),
      parcelas: i.parcelas.map((p) => ({
        rotulo: p.rotulo,
        tag: p.tag,
        sinal: p.sinal,
        valor: dinheiro(p.valor) as DinheiroJson,
      })),
      tributos: i.tributos.map(tributo),
      bloqueio: i.bloqueio,
    })),
    diagnosticos: relatorio.diagnosticos.map((d) => ({
      id: d.padrao.id,
      nome: d.padrao.nome,
      resumo: d.padrao.resumo,
      alcance: d.padrao.alcance,
      responsavel: RESPONSAVEL_ROTULO[d.padrao.responsavel as ResponsavelTecnico],
      causaProvavel: d.padrao.causaProvavel,
      confianca: d.confianca,
      correcao: d.padrao.correcao,
      evidencias: d.evidencias.map((e) => ({ rotulo: e.rotulo, valor: e.valor })),
    })),
    laudoTexto: laudo,
  };
}
