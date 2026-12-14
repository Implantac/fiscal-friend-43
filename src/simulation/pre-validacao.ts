/**
 * PRÉ-VALIDAÇÃO DO XML SIMULADO — item 3 do roadmap fiscal
 * (`docs/auditoria-requisitos-notas-tecnicas.md` §8).
 *
 * Reaproveita as famílias de regra já implementadas no laboratório
 * (`src/auditor/analisar.ts`) e as roda **no XML que o simulador acabou de
 * gerar**, antes de o usuário baixar o arquivo. O objetivo não é bloquear a
 * simulação — ela é didática e nunca passaria em tudo — mas **mostrar a
 * diferença entre "o simulador gerou" e "o fisco aceitaria"**, com os códigos
 * de regra e de rejeição ao lado.
 *
 * O que isto NÃO é (e o texto da UI diz): não é validação de XSD, não é
 * decisão de autorizador, não substitui conferência humana. É a mesma
 * comparação do laboratório, apontada para a saída do simulador.
 */

import { analisarXml, ErroAuditoria } from "@/auditor/analisar";
import type { AchadoAuditoria, RelatorioAuditoria, SeveridadeAchado } from "@/auditor/tipos";

/** Achado reduzido — o suficiente para a UI, sem transbordar o painel. */
export interface AchadoPreValidacao {
  id: string;
  severidade: SeveridadeAchado;
  titulo: string;
  regra: string | null;
  rejeicao: string | null;
}

export interface PreValidacao {
  /**
   * `false` quando a família não tem regras no laboratório (MDF-e) ou o XML
   * não pôde ser analisado — nunca é apresentado como "sem achados".
   */
  suportavel: boolean;
  motivo?: string;
  total: number;
  porSeveridade: Record<SeveridadeAchado, number>;
  /** Ordenados por severidade, truncados para a UI. */
  achados: AchadoPreValidacao[];
  /** `limpo` = nenhum achado nas famílias cobertas; `divergente` = há achado. */
  veredito: "limpo" | "divergente" | "indisponivel";
}

const MAX_EXIBIDOS = 8;
const ORDEM: Record<SeveridadeAchado, number> = { erro: 0, risco: 1, alerta: 2, info: 3 };

function vazio(motivo: string): PreValidacao {
  return {
    suportavel: false,
    motivo,
    total: 0,
    porSeveridade: { erro: 0, risco: 0, alerta: 0, info: 0 },
    achados: [],
    veredito: "indisponivel",
  };
}

function reduzir(rel: RelatorioAuditoria): PreValidacao {
  const porSeveridade: Record<SeveridadeAchado, number> = { erro: 0, risco: 0, alerta: 0, info: 0 };
  for (const achado of rel.achados) porSeveridade[achado.severidade] += 1;

  const ordenados = [...rel.achados].sort(
    (a, b) => ORDEM[a.severidade] - ORDEM[b.severidade] || a.id.localeCompare(b.id),
  );
  const achados: AchadoPreValidacao[] = ordenados
    .slice(0, MAX_EXIBIDOS)
    .map((a: AchadoAuditoria) => ({
      id: a.id,
      severidade: a.severidade,
      titulo: a.titulo,
      regra: a.regra,
      rejeicao: a.rejeicao,
    }));

  return {
    suportavel: true,
    total: rel.achados.length,
    porSeveridade,
    achados,
    veredito: rel.achados.length === 0 ? "limpo" : "divergente",
  };
}

/**
 * Roda o laboratório sobre o XML gerado pelo simulador.
 *
 * - MDF-e: família sem regras no laboratório → `indisponivel` com motivo
 *   (dizer "limpo" seria mentira).
 * - XML ilegível: mesmo tratamento, com a mensagem do parser.
 */
export function preValidarXml(xml: string): PreValidacao {
  if (/<\s*MDFe[\s>]/.test(xml)) {
    return vazio("O laboratório ainda não tem regras para MDF-e — nada a validar aqui.");
  }
  try {
    return reduzir(analisarXml(xml, { incluirLinhas: false }));
  } catch (erro) {
    if (erro instanceof ErroAuditoria) {
      return vazio(`XML não pôde ser analisado: ${erro.message}`);
    }
    throw erro;
  }
}
