/**
 * TABELAS NORMATIVAS VERSIONADAS — IBS/CBS (Reforma Tributária do Consumo)
 *
 * ============================================================================
 * REGRA DE OURO DESTE ARQUIVO
 * ============================================================================
 * Cada tabela carrega **versão, fonte e data de consulta**. Nenhum código ou
 * alíquota entra aqui sem uma referência normativa declarada. Quando a versão
 * muda, muda-se o registro — nunca se "atualiza por cima", porque uma análise
 * feita em janeiro precisa continuar reproduzível em dezembro.
 *
 * O sistema **não inventa código**. Quando o código encontrado no XML não está
 * na tabela, o achado da auditoria é "código não reconhecido na versão
 * catalogada" — com a versão citada — e não uma suposição sobre o que ele seja.
 *
 * ============================================================================
 * O QUE ESTÁ CATALOGADO (e o que não está)
 * ============================================================================
 * - CST IBS/CBS: 18 códigos (tabela completa).
 * - cClassTrib: snapshot completo dos 173 códigos publicados no portal SVRS
 *   para IT 2025.002 v1.71, com redução, modelos e vigência. A referência é
 *   versionada; um novo código publicado depois exige atualizar o snapshot.
 * - Alíquotas de referência por ano: 2026 e 2027-2028 fixadas em lei; 2029+
 *   dependem de resolução do Senado — marcadas como pendentes, de propósito.
 *
 * FONTE PRINCIPAL: NT 2025.002-RTC (NF-e/NFC-e), versão 1.60 de 04/12/2026,
 * e Informe Técnico 2025.002 (tabelas CST/cClassTrib), versão 1.71. LC 214/2025
 * arts. 12 a 15, 343 a 348. Consulta registrada em 2026-12-08.
 */

import { CCLASSTRIB_V171_DATA } from "./cclasstrib-v171";

export const VERSAO_TABELAS = {
  leiaute: "NT 2025.002-RTC v1.60 (04/12/2026)",
  informeTecnico: "IT 2025.002 v1.71 (30/10/2026)",
  leis: "LC 214/2025 (com LC 227/2026), arts. 12–15 e 343–348",
  consultadoEm: "2026-12-08",
} as const;

/* ------------------------------------------------------------------ alíquotas */

export interface AliquotasAno {
  ano: number;
  pIBSUF: string;
  pIBSMun: string;
  /** CBS de referência. `null` = ainda depende de resolução do Senado. */
  pCBS: string | null;
  status: "lei" | "pendente_resolucao";
  fundamento: string;
}

/**
 * Alíquotas do IBS/CBS por ano-calendário.
 *
 * ATENÇÃO 2027: a LC 214/2025, art. 344, fixa o IBS em 0,05% estadual + 0,05%
 * municipal. A alíquota da CBS para 2027 é a alíquota de referência (art. 347,
 * com redução de 0,1 p.p.), que depende de resolução do Senado — até 08/12/2026
 * havia apenas o cálculo do TCU (11,3468%) e a MP 1.399/2026. Por isso `pCBS`
 * é `null` em 2027: o sistema NÃO escolhe um número provisório sozinho.
 */
export const ALIQUOTAS_POR_ANO: AliquotasAno[] = [
  {
    ano: 2025,
    pIBSUF: "0",
    pIBSMun: "0",
    pCBS: "0",
    status: "lei",
    fundamento: "IBS/CBS não incidem em 2025 (início da apuração em 2026).",
  },
  {
    ano: 2026,
    pIBSUF: "0.1",
    pIBSMun: "0",
    pCBS: "0.9",
    status: "lei",
    fundamento: "LC 214/2025, arts. 343 e 346 (alíquotas-teste; IBS todo estadual).",
  },
  {
    ano: 2027,
    pIBSUF: "0.05",
    pIBSMun: "0.05",
    pCBS: null,
    status: "pendente_resolucao",
    fundamento:
      "LC 214/2025, art. 344 (IBS). CBS 2027 = alíquota de referência − 0,1 p.p. (art. 347), pendente de resolução do Senado.",
  },
  {
    ano: 2028,
    pIBSUF: "0.05",
    pIBSMun: "0.05",
    pCBS: null,
    status: "pendente_resolucao",
    fundamento:
      "LC 214/2025, art. 344 (IBS). CBS 2028 = alíquota de referência − 0,1 p.p. (art. 347), pendente de resolução do Senado.",
  },
];

export function aliquotasDoAno(ano: number): AliquotasAno | null {
  return ALIQUOTAS_POR_ANO.find((a) => a.ano === ano) ?? null;
}

/* ---------------------------------------------------------------- CST IBS/CBS */

export type GrupoCst =
  "tributacao" | "reducao" | "nao_tributacao" | "suspensao" | "monofasica" | "credito";

export interface CstIbsCbs {
  /** Código de 3 dígitos (`000`). */
  codigo: string;
  nome: string;
  grupo: GrupoCst;
  /**
   * A tabela oficial indica se o CST admite o grupo de cálculo `gIBSCBS`
   * (ind_gIBSCBS). `true` = admite; `false` = não deve aparecer;
   * `null` = depende do cClassTrib.
   */
  admiteCalculo: boolean | null;
  /**
   * A tabela oficial indica redução de alíquota (ind_gRed) que exige o grupo
   * `gRed`. `true` = exige quando há redução; `null` = depende do cClassTrib.
   */
  admiteReducao: boolean;
  fundamento: string;
}

/**
 * Os 18 CST do IBS/CBS — tabela completa do Informe Técnico 2025.002.
 * CST de IBS/CBS NÃO é CST de ICMS; são tabelas distintas no mesmo item.
 */
export const CST_IBS_CBS: Record<string, CstIbsCbs> = {
  "000": {
    codigo: "000",
    nome: "Tributação integral",
    grupo: "tributacao",
    admiteCalculo: true,
    admiteReducao: true,
    fundamento: "LC 214/2025, art. 4º (regra geral).",
  },
  "010": {
    codigo: "010",
    nome: "Tributação com alíquotas uniformes",
    grupo: "tributacao",
    admiteCalculo: true,
    admiteReducao: false,
    fundamento: "LC 214/2025, arts. 212 e 233 (serviços financeiros/FGTS).",
  },
  "011": {
    codigo: "011",
    nome: "Tributação com alíquotas uniformes reduzidas",
    grupo: "tributacao",
    admiteCalculo: true,
    admiteReducao: false,
    fundamento: "LC 214/2025, arts. 236 a 246.",
  },
  "200": {
    codigo: "200",
    nome: "Alíquota reduzida",
    grupo: "reducao",
    admiteCalculo: true,
    admiteReducao: true,
    fundamento: "LC 214/2025, arts. 126 a 158 (regimes diferenciados).",
  },
  "220": {
    codigo: "220",
    nome: "Alíquota fixa",
    grupo: "reducao",
    admiteCalculo: true,
    admiteReducao: false,
    fundamento: "Códigos históricos com vigência encerrada desde 01/01/2026 (IT 2025.002 v1.70).",
  },
  "221": {
    codigo: "221",
    nome: "Alíquota fixa proporcional",
    grupo: "reducao",
    admiteCalculo: true,
    admiteReducao: false,
    fundamento: "Locação, RET e parcelamento do solo (LC 214/2025).",
  },
  "222": {
    codigo: "222",
    nome: "Redução de base de cálculo",
    grupo: "reducao",
    admiteCalculo: true,
    admiteReducao: false,
    fundamento: "LC 214/2025, art. 12, § 8º (transporte internacional de passageiros).",
  },
  "400": {
    codigo: "400",
    nome: "Isenção",
    grupo: "nao_tributacao",
    admiteCalculo: false,
    admiteReducao: false,
    fundamento: "LC 214/2025, art. 157 (transporte público coletivo).",
  },
  "410": {
    codigo: "410",
    nome: "Imunidade e não incidência",
    grupo: "nao_tributacao",
    admiteCalculo: false,
    admiteReducao: false,
    fundamento: "LC 214/2025, arts. 8º e 9º (exportações e imunidades).",
  },
  "510": {
    codigo: "510",
    nome: "Diferimento",
    grupo: "suspensao",
    admiteCalculo: true,
    admiteReducao: false,
    fundamento: "LC 214/2025, art. 28 (energia elétrica).",
  },
  "515": {
    codigo: "515",
    nome: "Diferimento com redução de alíquota",
    grupo: "suspensao",
    admiteCalculo: true,
    admiteReducao: true,
    fundamento: "LC 214/2025, art. 138 (insumos agropecuários).",
  },
  "550": {
    codigo: "550",
    nome: "Suspensão",
    grupo: "suspensao",
    admiteCalculo: true,
    admiteReducao: false,
    fundamento: "Hipóteses de suspensão da LC 214/2025.",
  },
  "620": {
    codigo: "620",
    nome: "Tributação monofásica",
    grupo: "monofasica",
    admiteCalculo: true,
    admiteReducao: false,
    fundamento: "LC 214/2025, arts. 172 a 180 (combustíveis e afins).",
  },
  "800": {
    codigo: "800",
    nome: "Transferência de crédito",
    grupo: "credito",
    admiteCalculo: false,
    admiteReducao: false,
    fundamento: "LC 214/2025 (fusão, cisão, incorporação).",
  },
  "810": {
    codigo: "810",
    nome: "Ajuste de IBS na ZFM",
    grupo: "credito",
    admiteCalculo: false,
    admiteReducao: false,
    fundamento: "LC 214/2025, arts. 451 e 466 (ZFM/ALC).",
  },
  "811": {
    codigo: "811",
    nome: "Ajustes",
    grupo: "credito",
    admiteCalculo: false,
    admiteReducao: false,
    fundamento: "Ajustes previstos na LC 214/2025.",
  },
  "820": {
    codigo: "820",
    nome: "Tributação em documento específico",
    grupo: "credito",
    admiteCalculo: false,
    admiteReducao: false,
    fundamento: "Hipóteses com documento próprio (LC 214/2025).",
  },
  "830": {
    codigo: "830",
    nome: "Exclusão de base de cálculo",
    grupo: "credito",
    admiteCalculo: false,
    admiteReducao: false,
    fundamento: "Exclusões de base previstas na LC 214/2025.",
  },
};

/* --------------------------------------------------------------- cClassTrib */

export interface CClassTrib {
  codigo: string;
  /** Nome reduzido exibido no portal oficial. */
  nome: string;
  /** Descrição ampliada do cClassTrib publicada pelo portal. */
  nomeCompleto: string;
  /** CST ao qual o código pertence (3 primeiros dígitos). */
  cst: string;
  fundamento: string;
  /** Percentuais de redução publicados, mantidos por tributo separadamente. */
  reducaoIbsPercentual: string;
  reducaoCbsPercentual: string;
  /** Compatibilidade para regras locais que só tratam redução uniforme. */
  reducaoPercentual?: string;
  vigenciaInicio: string | null;
  vigenciaFim: string | null;
  /** Modelos listados como permitidos na tabela consultada. */
  modelos: readonly string[];
}

/** Snapshot completo, recebido da consulta oficial SVRS/Conformidade Fácil. */
export const CCLASSTRIB: Record<string, CClassTrib> = Object.fromEntries(
  CCLASSTRIB_V171_DATA.map((registro) => [registro.codigo, registro]),
) as Record<string, CClassTrib>;

export function cstDoCclasstrib(codigo: string): string | null {
  if (!/^\d{6}$/.test(codigo)) return null;
  return codigo.slice(0, 3);
}

/* ------------------------------------------------------------------ ICMS/CST */

/**
 * Situações de ICMS que produzem crédito/destaque no item, agrupadas por
 * família de CST. Usado para compor o "total de ICMS do item" que sai da base
 * do IBS/CBS (LC 214, art. 12, § 2º, V).
 *
 * A regra é conservadora: só entra na exclusão o ICMS EFETIVAMENTE destacado
 * no item (vICMS, vICMSST, vFCP, vICMSUFDest e vICMSMono). CST que indica
 * não tributação simplesmente não destaca.
 */
export const CST_ICMS_NOMES: Record<string, string> = {
  "00": "Tributada integralmente",
  "02": "Tributação monofásica própria sobre combustíveis",
  "10": "Tributada com cobrança de ICMS por substituição tributária",
  "15": "Tributação monofásica própria e com responsabilidade pela retenção",
  "20": "Com redução de base de cálculo",
  "30": "Isenta/não tributada e com cobrança de ICMS por ST",
  "40": "Isenta",
  "41": "Não tributada",
  "50": "Suspensão",
  "51": "Diferimento",
  "53": "Tributação monofásica diferida",
  "60": "ICMS cobrado anteriormente por ST",
  "61": "Tributação monofásica cobrada anteriormente",
  "70": "Com redução de BC e cobrança do ICMS por ST",
  "90": "Outros",
  "101": "CSOSN 101 — tributada com crédito (Simples)",
  "102": "CSOSN 102 — tributada sem crédito (Simples)",
  "103": "CSOSN 103 — isenção por faixa de receita (Simples)",
  "201": "CSOSN 201 — com crédito e ST (Simples)",
  "202": "CSOSN 202 — sem crédito e ST (Simples)",
  "203": "CSOSN 203 — isenção por faixa e ST (Simples)",
  "300": "CSOSN 300 — imune (Simples)",
  "400": "CSOSN 400 — não tributada (Simples)",
  "500": "CSOSN 500 — ICMS cobrado anteriormente por ST (Simples)",
  "900": "CSOSN 900 — outros (Simples)",
};

/* ------------------------------------------------------------------- CFOP */

export const CFOP_CONSUMO_FINAL = new Set(["1", "2", "3"]);
export const CFOP_NAO_CONSUMO_FINAL = new Set(["5", "6", "7"]);

/** Descrição do grupo do CFOP (primeiro dígito) — tabela do Convênio SINIEF 1970. */
export const CFOP_GRUPO: Record<string, string> = {
  "1": "Entrada — operação interna (mesma UF)",
  "2": "Entrada — operação interestadual",
  "3": "Entrada — operação com o exterior",
  "5": "Saída — operação interna (mesma UF), não destinada a consumidor final",
  "6": "Saída — operação interestadual, não destinada a consumidor final",
  "7": "Saída — operação com o exterior (exportação)",
};

/** TF = tipo de faturamento derivado do CFOP. Para saída 5/6/7, não é faturamento. */
export function tipoFaturamentoDoCfop(
  cfop: string | null,
): "comercializacao" | "faturamento" | null {
  if (!cfop || !/^\d{4}$/.test(cfop)) return null;
  const d = cfop[0]!;
  if (d === "5" || d === "6" || d === "7") return "faturamento";
  if (d === "1" || d === "2" || d === "3") return "comercializacao";
  return null;
}
