/**
 * MEMÓRIA DE CASOS DO AUDITOR
 *
 * ============================================================================
 * O QUE ISTO RESOLVE
 * ============================================================================
 * O catálogo de padrões (`padroes.ts`) já reconhece o defeito. A memória
 * responde a pergunta seguinte que o suporte faz: "isso já aconteceu com este
 * cliente antes?". Sem ela, cada chamado começa do zero.
 *
 * A memória guarda um registro **mínimo**: identificador do emitente, resumo
 * dos achados, padrões reconhecidos e data. Não guarda o XML inteiro nem dados
 * de destinatário — o auditor analisa XML de cliente real e não deve virar
 * repositório de documento fiscal.
 *
 * Persistência: `localStorage` do navegador. É deliberado — o auditor promete
 * que o XML não sai da máquina, e mandar o histórico para um servidor
 * quebraria essa promessa sem aviso. Sincronização por tenant pertence à
 * camada de servidor (`src/fiscal/servidor/`), quando existir.
 */

import type { RelatorioAuditoria } from "./tipos";

const CHAVE = "ff43.auditor.casos.v1";
const LIMITE = 200;

export interface CasoAuditado {
  id: string;
  /** Data ISO da auditoria. */
  em: string;
  /** CNPJ do emitente (só identificador — não é dado do destinatário). */
  emitenteCnpj: string | null;
  emitenteNome: string | null;
  modelo: string | null;
  chave: string | null;
  anoEmissao: number | null;
  erros: number;
  riscos: number;
  divergenciaCentavos: string;
  /** IDs dos padrões de defeito reconhecidos. */
  padroes: string[];
  /** Assinatura estável do conjunto de achados (para "já vimos isso"). */
  assinatura: string;
}

function assinaturaDe(r: RelatorioAuditoria): string {
  const ids = [...new Set(r.achados.map((a) => a.id.replace(/-\d+$/, "")))].sort();
  return ids.join("|");
}

export function casoDeRelatorio(r: RelatorioAuditoria): CasoAuditado {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    em: r.geradoEm,
    emitenteCnpj: r.documento.emit.cnpj,
    emitenteNome: r.documento.emit.nome,
    modelo: r.documento.modelo,
    chave: r.documento.chave,
    anoEmissao: r.documento.anoEmissao,
    erros: r.resumo.erros,
    riscos: r.resumo.riscos,
    divergenciaCentavos: r.resumo.divergenciaTributaria.toString(),
    padroes: r.diagnosticos.map((d) => d.padrao.id),
    assinatura: assinaturaDe(r),
  };
}

function armazem(): Storage | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function listarCasos(): CasoAuditado[] {
  const s = armazem();
  if (!s) return [];
  try {
    const bruto = s.getItem(CHAVE);
    if (!bruto) return [];
    const lista = JSON.parse(bruto) as CasoAuditado[];
    return Array.isArray(lista) ? lista : [];
  } catch {
    return [];
  }
}

export function registrarCaso(caso: CasoAuditado): void {
  const s = armazem();
  if (!s) return;
  try {
    const lista = [caso, ...listarCasos()].slice(0, LIMITE);
    s.setItem(CHAVE, JSON.stringify(lista));
  } catch {
    /* quota cheia ou modo privado: memória é conveniência, não requisito */
  }
}

export function limparCasos(): void {
  try {
    armazem()?.removeItem(CHAVE);
  } catch {
    /* idem */
  }
}

export interface RecorrenciaCaso {
  /** Quantas vezes esta assinatura já apareceu. */
  ocorrencias: number;
  /** Primeira e última ocorrência. */
  primeiraEm: string;
  ultimaEm: string;
  /** Ocorrências com o mesmo emitente. */
  doMesmoEmitente: number;
}

/**
 * Verifica se o conjunto de achados atual já foi visto.
 * Casa por assinatura (mesmos tipos de achado), não por valor — o valor muda
 * a cada nota, o tipo de defeito não.
 */
export function verificarRecorrencia(r: RelatorioAuditoria): RecorrenciaCaso | null {
  const assinatura = assinaturaDe(r);
  if (assinatura === "") return null;
  const casos = listarCasos().filter(
    (c) => c.assinatura === assinatura && c.chave !== r.documento.chave,
  );
  if (casos.length === 0) return null;
  const ordenados = [...casos].sort((a, b) => a.em.localeCompare(b.em));
  const doMesmoEmitente = casos.filter(
    (c) => c.emitenteCnpj != null && c.emitenteCnpj === r.documento.emit.cnpj,
  ).length;
  return {
    ocorrencias: casos.length,
    primeiraEm: ordenados[0]!.em,
    ultimaEm: ordenados[ordenados.length - 1]!.em,
    doMesmoEmitente,
  };
}
