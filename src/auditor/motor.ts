/**
 * MOTOR DE RECÁLCULO TRIBUTÁRIO — IBS/CBS
 *
 * ============================================================================
 * A TESE DESTE MOTOR
 * ============================================================================
 * O motor calcula uma expectativa independente de base para o laboratório.
 * Na NF-e/NFC-e, a NT 2025.002 descreveu UB16-10 como "implementação futura";
 * a NT 2026.008 v1.02 lista essa regra entre as removidas. Isso não autoriza
 * generalizar o comportamento para todos os modelos, versões ou validadores.
 * O achado de composição abaixo é um diagnóstico do laboratório, não uma
 * previsão de rejeição nem garantia de que um documento foi autorizado sem erro.
 *
 * O motor calcula duas referências separadas para não misturar a conta
 * aritmética feita com os dados do XML e a recomposição legal/modelar do
 * laboratório. A regra e a consequência operacional de qualquer divergência
 * precisam ser verificadas na versão vigente para o documento específico.
 *
 * ============================================================================
 * COMPOSIÇÃO DA BASE (UB16-10 / LC 214 art. 12)
 * ============================================================================
 *   vBC = + vProd + vServ + vFrete + vSeg + vOutro + vII + vIS
 *         − vDesc − vPIS − vCOFINS − vICMS − vICMSUFDest − vFCP
 *         − vFCPUFDest − vICMSMono − vISSQN
 *
 * Do art. 12, § 2º: saem o próprio IBS/CBS, o IPI, os descontos incondicionais
 * e — de 2026 a 2032 — ICMS, ISS, PIS e COFINS destacados na operação.
 *
 * ============================================================================
 * O QUE ESTE MOTOR NÃO FAZ
 * ============================================================================
 * Não decide enquadramento (CST/cClassTrib), não sabe se o produto tem
 * redução de 60% nem se o cliente tem direito a benefício. Ele recalcula o que
 * é aritmética verificável e delega o resto à auditoria de classificação, que
 * devolve pendência em vez de palpite — o mesmo princípio do domínio fiscal.
 */

import {
  ZERO,
  aplicarPercentual,
  deTexto,
  formatarDecimal,
  parseDecimal,
  subtrair,
  type Decimal,
  type Money,
} from "@/lib/money";
import { ALIQUOTAS_POR_ANO, CST_IBS_CBS, cstDoCclasstrib } from "./tabelas";
import type { ItemAuditado, ItemRecalculado, ParcelaBase, TributoRecalculado } from "./tipos";

/** Converte texto decimal do XML em Money; `null` para ausente/inválido. */
export function moneyDe(texto: string | null | undefined): Money | null {
  if (texto == null || texto.trim() === "") return null;
  try {
    return deTexto(texto.trim());
  } catch {
    return null;
  }
}

function absoluto(v: Money): Money {
  return v < 0n ? -v : v;
}

/* ------------------------------------------------------- ICMS total do item */

/**
 * ICMS que sai da base do IBS/CBS.
 *
 * A exclusão vale para o ICMS **destacado e incidente na operação** (art. 12,
 * § 2º, V). Somamos tudo que o item destaca: ICMS próprio, ST, FCP (próprio e
 * ST), ICMS monofásico e o ICMS devido à UF destino (DIFAL) + FCP destino.
 * CST de não tributação simplesmente não tem o que destacar — soma zero.
 */
export function icmsTotalDoItem(icms: ItemAuditado["icms"]): {
  total: Money;
  componentes: ParcelaBase[];
} {
  if (!icms) return { total: ZERO, componentes: [] };
  const componentes: ParcelaBase[] = [];
  const add = (rotulo: string, tag: string, v: Money | null) => {
    if (v != null && v !== ZERO) componentes.push({ rotulo, tag, sinal: -1, valor: v });
  };
  add("ICMS próprio", "vICMS", moneyDe(icms.vICMS));
  add("ICMS ST", "vICMSST", moneyDe(icms.vICMSST));
  add("FCP próprio", "vFCP", moneyDe(icms.vFCP));
  add("FCP ST", "vFCPST", moneyDe(icms.vFCPST));
  add("ICMS monofásico", "vICMSMono", moneyDe(icms.vICMSMono));
  add("ICMS monofásico retido", "vICMSMonoRet", moneyDe(icms.vICMSMonoRet));
  add("ICMS monofásico retenção", "vICMSMonoReten", moneyDe(icms.vICMSMonoReten));
  add("ICMS UF destino (DIFAL)", "vICMSUFDest", moneyDe(icms.vICMSUFDest));
  add("FCP UF destino", "vFCPUFDest", moneyDe(icms.vFCPUFDest));
  const total = componentes.reduce<Money>((acc, c) => acc + c.valor, ZERO);
  return { total, componentes };
}

/* ------------------------------------------------------------- PIS/COFINS */

/** PIS/COFINS que saem da base (os destacados na operação, não os de ST). */
export function pisCofinsDoItem(
  pis: ItemAuditado["pis"],
  cofins: ItemAuditado["cofins"],
): { total: Money; componentes: ParcelaBase[] } {
  const componentes: ParcelaBase[] = [];
  const vPis = moneyDe(pis?.valor);
  const vCofins = moneyDe(cofins?.valor);
  if (vPis != null) componentes.push({ rotulo: "PIS", tag: "vPIS", sinal: -1, valor: vPis });
  if (vCofins != null)
    componentes.push({ rotulo: "COFINS", tag: "vCOFINS", sinal: -1, valor: vCofins });

  // UB16-10 descreveu exceções para PIS/COFINS-ST somados ao total da NF-e:
  // quando o indicador é 1, não subtrair a parcela ST da base do IBS/CBS.
  // Os flags estão no grupo PISST/COFINSST (NT 2020.005).
  const vPisST = moneyDe(pis?.valorST);
  if (vPisST != null && pis?.somaST !== "1") {
    componentes.push({ rotulo: "PIS-ST", tag: "PISST/vPIS", sinal: -1, valor: vPisST });
  }
  const vCofinsST = moneyDe(cofins?.valorST);
  if (vCofinsST != null && cofins?.somaST !== "1") {
    componentes.push({ rotulo: "COFINS-ST", tag: "COFINSST/vCOFINS", sinal: -1, valor: vCofinsST });
  }

  const total = componentes.reduce<Money>((acc, c) => acc + c.valor, ZERO);
  return { total, componentes };
}

/* ------------------------------------------------------ composição da base */

export interface AnaliseBase {
  parcelas: ParcelaBase[];
  total: Money;
  /** true quando o item tem grupo gIBSCBS e, portanto, base conferível. */
  conferivel: boolean;
}

/**
 * Recalcula a base do IBS/CBS do item pela fórmula do art. 12 / UB16-10.
 * Devolve a lista de parcelas com sinal — é ela que o suporte usa para explicar
 * ao cliente de onde saiu cada centavo.
 */
export function recomporBase(item: ItemAuditado): AnaliseBase {
  const parcelas: ParcelaBase[] = [];
  const add = (rotulo: string, tag: string, texto: string | null | undefined, sinal: 1 | -1) => {
    const v = moneyDe(texto);
    if (v != null && v !== ZERO) parcelas.push({ rotulo, tag, sinal, valor: v });
  };

  add("Valor do produto", "vProd", item.vProd, 1);
  add("Valor do serviço", "vServ", item.vServ, 1);
  add("Frete", "vFrete", item.vFrete, 1);
  add("Seguro", "vSeg", item.vSeg, 1);
  add("Outras despesas", "vOutro", item.vOutro, 1);
  add("Imposto de importação", "vII", item.vII, 1);
  add("Desconto", "vDesc", item.vDesc, -1);

  const icms = icmsTotalDoItem(item.icms);
  parcelas.push(...icms.componentes);

  const pisCofins = pisCofinsDoItem(item.pis, item.cofins);
  parcelas.push(...pisCofins.componentes);

  add("ISSQN", "vISSQN", item.vISSQN, -1);
  // (+) vIS — o Imposto Seletivo compõe a base (UB16-10), quando existir.
  add("Imposto Seletivo", "vIS", item.ibs?.vIS ?? null, 1);

  const total = parcelas.reduce<Money>(
    (acc, p) => (p.sinal === 1 ? acc + p.valor : acc - p.valor),
    ZERO,
  );

  return { parcelas, total, conferivel: item.ibs != null && item.ibs.temCalculo };
}

/* --------------------------------------------------------------- alíquotas */

export interface AliquotaEfetiva {
  nominal: string | null;
  efetiva: string | null;
  /** `true` quando a alíquota efetiva veio do grupo gRed do XML. */
  viaReducao: boolean;
  /** `true` quando a alíquota só existe mediante gRed e ele está incompleto. */
  bloqueada: boolean;
  motivo: string | null;
}

/**
 * Alíquota efetiva de uma parcela.
 *
 * Com grupo `gRed`, a SEFAZ calcula sobre `pAliqEfet` (alíquota após a
 * redução) — não sobre a nominal. Sem `gRed`, sobre a nominal. Quando o XML
 * trouxe `gRed` sem `pAliqEfet`, o recálculo fica BLOQUEADO em vez de assumir
 * a nominal: assumir infla o imposto e produz falso positivo.
 */
export function aliquotaEfetiva(
  nominal: string | null,
  gRed: { pRedAliq: string | null; pAliqEfet: string | null } | null,
): AliquotaEfetiva {
  if (gRed) {
    if (gRed.pAliqEfet != null && gRed.pAliqEfet.trim() !== "") {
      return {
        nominal,
        efetiva: gRed.pAliqEfet.trim(),
        viaReducao: true,
        bloqueada: false,
        motivo: null,
      };
    }
    return {
      nominal,
      efetiva: null,
      viaReducao: true,
      bloqueada: true,
      motivo: "Grupo gRed presente sem pAliqEfet — alíquota efetiva não informada.",
    };
  }
  return { nominal, efetiva: nominal, viaReducao: false, bloqueada: false, motivo: null };
}

/** Soma percentuais como decimais exatos (nunca float). */
export function somarPercentuais(valores: (string | null)[]): Decimal {
  const decimais: Decimal[] = [];
  for (const v of valores) {
    if (v == null || v.trim() === "") continue;
    try {
      decimais.push(parseDecimal(v.trim()));
    } catch {
      /* percentual inválido é tratado na verificação de configuração */
    }
  }
  if (decimais.length === 0) return { n: 0n, s: 1 };
  const escala = Math.max(...decimais.map((d) => d.s));
  let n = 0n;
  for (const d of decimais) n += d.n * 10n ** BigInt(escala - d.s);
  return { n, s: escala };
}

/* -------------------------------------------------------------- recálculo */

export interface OpcoesRecalculo {
  /** Ano de emissão detectado no documento. Ausente → 2026. */
  ano: number;
  /**
   * Base e parcelas calculadas pela fórmula ESPECÍFICA do modelo (NFS-e,
   * quando difere da fórmula de mercadoria). Quando presente, substitui
   * `recomporBase` — o resto do recálculo (alíquota, dupla expectativa,
   * impacto) é o mesmo.
   */
  baseEspecifica?: { total: Money; parcelas: ParcelaBase[] };
}

/**
 * Recalcula um item inteiro: base pela composição legal, e cada tributo
 * (IBS UF, IBS Mun, CBS) em duas expectativas separadas — a da SEFAZ (base do
 * XML) e a da lei (base recomposta).
 */
export function recalcularItem(item: ItemAuditado, opcoes: OpcoesRecalculo): ItemRecalculado {
  const base = opcoes.baseEspecifica
    ? {
        total: opcoes.baseEspecifica.total,
        parcelas: opcoes.baseEspecifica.parcelas,
        conferivel: item.ibs != null && item.ibs.temCalculo,
      }
    : recomporBase(item);
  const ibs = item.ibs;
  const baseXml = moneyDe(ibs?.vBC ?? null);

  const diferencaBase = baseXml != null && base.conferivel ? subtrair(base.total, baseXml) : null;

  let bloqueio: string | null = null;
  if (!ibs) bloqueio = "Item sem grupo IBSCBS — nada a recalcular.";
  else if (!ibs.temCalculo)
    bloqueio = "CST sem grupo de cálculo gIBSCBS (não tributado ou documento específico).";

  const tributos: TributoRecalculado[] = [];

  if (ibs && ibs.temCalculo) {
    const cfgs = [
      { nome: "IBS UF" as const, pNominal: ibs.pIBSUF, vXml: ibs.vIBSUF, gRed: ibs.gRedUF },
      { nome: "IBS Mun" as const, pNominal: ibs.pIBSMun, vXml: ibs.vIBSMun, gRed: ibs.gRedMun },
      { nome: "CBS" as const, pNominal: ibs.pCBS, vXml: ibs.vCBS, gRed: ibs.gRedCBS },
    ];
    for (const cfg of cfgs) {
      const efetiva = aliquotaEfetiva(cfg.pNominal, cfg.gRed ?? null);
      const valorXml = moneyDe(cfg.vXml);
      let esperadoSefaz: Money | null = null;
      let recalculadoLegal: Money | null = null;
      let diferencaSefaz: Money | null = null;
      let diferencaLegal: Money | null = null;

      if (efetiva.efetiva != null && !efetiva.bloqueada) {
        if (baseXml != null) {
          esperadoSefaz = aplicarPercentual(baseXml, efetiva.efetiva);
          if (valorXml != null) diferencaSefaz = subtrair(esperadoSefaz, valorXml);
        }
        if (base.conferivel) {
          recalculadoLegal = aplicarPercentual(base.total, efetiva.efetiva);
          if (valorXml != null) diferencaLegal = subtrair(recalculadoLegal, valorXml);
        }
      }

      tributos.push({
        nome: cfg.nome,
        aliquotaXml: cfg.pNominal,
        aliquotaEfetiva: efetiva.efetiva,
        viaReducao: efetiva.viaReducao,
        valorXml,
        esperadoSefaz,
        recalculadoLegal,
        diferencaSefaz,
        diferencaLegal,
      });
    }

    if (tributos.some((t) => t.esperadoSefaz == null) && baseXml != null) {
      bloqueio = bloqueio ?? "Alíquota efetiva ausente (gRed sem pAliqEfet) — recálculo bloqueado.";
    }
  }

  // Impacto do erro de base, estimado pela soma das alíquotas efetivas do item.
  let impactoBase: Money | null = null;
  if (diferencaBase != null && diferencaBase !== ZERO) {
    const totalAliquotas = somarPercentuais(
      tributos.filter((t) => t.recalculadoLegal != null).map((t) => t.aliquotaEfetiva),
    );
    if (totalAliquotas.n !== 0n) {
      impactoBase = aplicarPercentual(absoluto(diferencaBase), formatarDecimal(totalAliquotas));
    }
  }

  return {
    nItem: item.nItem,
    linha: item.linha,
    xProd: item.xProd,
    cfop: item.CFOP,
    cstIbs: ibs?.cst ?? null,
    cClassTrib: ibs?.cClassTrib ?? null,
    baseXml,
    baseRecalculada: base.conferivel ? base.total : null,
    diferencaBase,
    impactoBase,
    parcelas: base.parcelas,
    tributos,
    bloqueio,
  };
}

/* --------------------------------------------------------- totalizações */

/** Soma as divergências: impacto de base quando houver; senão, diferença SEFAZ. */
export function divergenciaTotal(itens: ItemRecalculado[]): Money {
  let total = ZERO;
  for (const item of itens) {
    const temErroDeBase = item.diferencaBase != null && item.diferencaBase !== ZERO;
    if (temErroDeBase) {
      for (const t of item.tributos) {
        if (t.diferencaLegal != null && t.diferencaLegal !== ZERO)
          total += absoluto(t.diferencaLegal);
      }
    } else {
      for (const t of item.tributos) {
        if (t.diferencaSefaz != null && t.diferencaSefaz !== ZERO)
          total += absoluto(t.diferencaSefaz);
      }
    }
  }
  return total;
}

/* --------------------------------------------------------------- helpers */

/** true quando o CST é conhecido e admite grupo de cálculo; `null` se desconhecido. */
export function cstAdmiteCalculo(cst: string | null): boolean | null {
  if (cst == null) return null;
  const reg = CST_IBS_CBS[cst];
  return reg ? reg.admiteCalculo : null;
}

/** CST dono do cClassTrib (3 primeiros dígitos) ou `null`. */
export function cstEsperadoDoCclasstrib(cClassTrib: string | null): string | null {
  if (cClassTrib == null) return null;
  return cstDoCclasstrib(cClassTrib);
}

/** Alíquotas de referência para o ano (ou `null`). */
export function aliquotasReferencia(ano: number) {
  return ALIQUOTAS_POR_ANO.find((a) => a.ano === ano) ?? null;
}
