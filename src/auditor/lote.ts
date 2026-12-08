/**
 * LOTE NA TELA — a mesma conta do `POST /api/v1/auditoria/lote`, local
 *
 * ============================================================================
 * O QUE ISTO RESOLVE
 * ============================================================================
 * O suporte não recebe um XML: recebe a pasta de um dia inteiro de emissão. O
 * laudo de um documento responde "esta nota está errada"; não responde as duas
 * perguntas que decidem o chamado:
 *
 *   1. **O defeito é sistemático?** — se 40 de 50 notas têm a mesma base
 *      errada, o problema é o cadastro, não a nota.
 *   2. **Quanto isso custa?** — a divergência somada é o argumento para o
 *      cliente abrir chamado com prioridade.
 *
 * A API já devolve `emitentes` (ranking de reincidência). A tela precisa da
 * mesma resposta **sem enviar o XML a servidor nenhum** — o auditor promete
 * que o XML não sai da máquina. Por isso esta implementação roda no navegador
 * e o servidor não participa.
 *
 * Diferença deliberada em relação à API: aqui cada documento também carrega os
 * **padrões de defeito** reconhecidos (o diagnóstico), porque a tela pode
 * mostrar a causa provável. As duas implementações concordam no essencial
 * (agrupamento por emitente, ordenação por impacto) e os testes de ambas
 * usam as mesmas amostras.
 */

import { analisarXml } from "./analisar";
import { RESPONSAVEL_ROTULO, diagnosticar } from "./padroes";
import type { AchadoAuditoria, RelatorioAuditoria, SeveridadeAchado } from "./tipos";

export type StatusItemLote = "ok" | "falha";

export interface PadraoNoLote {
  id: string;
  nome: string;
  /** Quantas vezes este padrão apareceu no lote. */
  ocorrencias: number;
  responsavel: string;
}

export interface ItemLoteLocal {
  /** Identificador estável para a lista (nome do arquivo, "colado-3"...). */
  id: string;
  origem: string;
  status: StatusItemLote;
  relatorio: RelatorioAuditoria | null;
  /** Erro de leitura do XML — não derruba o lote. */
  erro: { mensagem: string; linha: number | null } | null;
  /** IDs dos padrões reconhecidos neste documento. */
  padroes: string[];
}

export interface EmitenteLote {
  cnpj: string | null;
  nome: string | null;
  documentos: number;
  comErro: number;
  comRisco: number;
  aprovados: number;
  /** Soma das divergências em centavos (bigint: dinheiro é exato). */
  divergenciaCentavos: bigint;
  padroes: PadraoNoLote[];
}

export interface ResumoLote {
  total: number;
  sucesso: number;
  falha: number;
  documentosComErro: number;
  documentosComRisco: number;
  aprovados: number;
  divergenciaCentavos: bigint;
  porSeveridade: Record<SeveridadeAchado, number>;
  /** Emitentes ordenados do maior para o menor impacto. */
  emitentes: EmitenteLote[];
  /** Os padrões que mais aparecem, com o CNPJ de quem os repete. */
  padroesReincidentes: Array<PadraoNoLote & { emitentes: string[] }>;
}

export interface EntradaLote {
  id: string;
  origem: string;
  xml: string;
}

/** Limite generoso para a tela: o navegador faz a conta, não um servidor. */
export const MAXIMO_DOCUMENTOS_TELA = 200;

/** Uma única fonte para o rótulo: o catálogo (`padroes.ts`). */
export function rotuloResponsavel(chave: string): string {
  return RESPONSAVEL_ROTULO[chave as keyof typeof RESPONSAVEL_ROTULO] ?? chave.replace(/_/g, " ");
}

/** Chave do agrupamento: CNPJ quando existe; senão o nome; senão "desconhecido". */
function chaveEmitente(r: RelatorioAuditoria): string {
  const emit = r.documento.emit;
  if (emit.cnpj) return emit.cnpj;
  if (emit.cpf) return emit.cpf;
  if (emit.nome) return `nome:${emit.nome}`;
  return "desconhecido";
}

/**
 * Em lote, "não reconheci este arquivo" tem de ser FALHA, não sucesso.
 *
 * `analisarXml` aceita qualquer raiz bem formada e devolve um laudo sem
 * achados — para um documento único isso é inofensivo (a tela mostra os campos
 * vazios), mas num lote de 50 arquivos o XML que não é nota entraria na conta
 * como "aprovado" e esconderia o arquivo trocado.
 */
const RAIZ_DOCUMENTO_FISCAL =
  /<\s*(nfeProc|NFe|enviNFe|infNFe|NFCe|CTe|cteProc|CTeOS|MDFe|mdfeProc|DPS|infDPS|NFSe|nfseProc|enviDPS)\b/i;

function pareceDocumentoFiscal(xml: string): boolean {
  return RAIZ_DOCUMENTO_FISCAL.test(xml);
}

/** Audita um XML e devolve o item de lote — nunca lança. */
export function auditarParaLote(entrada: EntradaLote): ItemLoteLocal {
  try {
    if (!pareceDocumentoFiscal(entrada.xml)) {
      return {
        id: entrada.id,
        origem: entrada.origem,
        status: "falha",
        relatorio: null,
        erro: {
          mensagem:
            "O arquivo não parece um documento fiscal (NF-e, NFC-e, CT-e, CT-e OS, MDF-e ou NFS-e).",
          linha: null,
        },
        padroes: [],
      };
    }
    const relatorio = analisarXml(entrada.xml);
    const diagnosticos = diagnosticar(relatorio.documento, relatorio.itens, relatorio.achados);
    return {
      id: entrada.id,
      origem: entrada.origem,
      status: "ok",
      relatorio,
      erro: null,
      padroes: diagnosticos.map((d) => d.padrao.id),
    };
  } catch (e) {
    const linha = e instanceof Error && "linha" in e ? (e as { linha: number | null }).linha : null;
    return {
      id: entrada.id,
      origem: entrada.origem,
      status: "falha",
      relatorio: null,
      erro: {
        mensagem: e instanceof Error ? e.message : "Falha ao ler o XML.",
        linha,
      },
      padroes: [],
    };
  }
}

/** Roda o lote inteiro. Puro: mesma entrada, mesma saída. */
export function auditarLoteLocal(entradas: EntradaLote[]): ItemLoteLocal[] {
  return entradas.map(auditarParaLote);
}

function nomesDosPadroes(
  itens: ItemLoteLocal[],
): Map<string, { nome: string; responsavel: string }> {
  const mapa = new Map<string, { nome: string; responsavel: string }>();
  for (const item of itens) {
    if (!item.relatorio) continue;
    const diags = diagnosticar(
      item.relatorio.documento,
      item.relatorio.itens,
      item.relatorio.achados,
    );
    for (const d of diags) {
      if (!mapa.has(d.padrao.id)) {
        mapa.set(d.padrao.id, {
          nome: d.padrao.nome,
          responsavel: rotuloResponsavel(d.padrao.responsavel).toLowerCase(),
        });
      }
    }
  }
  return mapa;
}

/** Consolida itens em resumo: por emitente e por padrão reincidente. */
export function resumirLote(itens: ItemLoteLocal[]): ResumoLote {
  const nomes = nomesDosPadroes(itens);

  let sucesso = 0;
  let falha = 0;
  let documentosComErro = 0;
  let documentosComRisco = 0;
  let aprovados = 0;
  let divergencia = 0n;
  const porSeveridade: Record<SeveridadeAchado, number> = {
    erro: 0,
    risco: 0,
    alerta: 0,
    info: 0,
  };

  const grupos = new Map<string, EmitenteLote>();
  const padraoGlobal = new Map<string, { ocorrencias: number; emitentes: Set<string> }>();

  for (const item of itens) {
    if (item.status === "falha" || !item.relatorio) {
      falha += 1;
      continue;
    }
    sucesso += 1;
    const r = item.relatorio;
    const resumo = r.resumo;

    for (const severidade of ["erro", "risco", "alerta", "info"] as SeveridadeAchado[]) {
      porSeveridade[severidade] += r.achados.filter((a) => a.severidade === severidade).length;
    }
    divergencia += resumo.divergenciaTributaria;

    const temErro = resumo.erros > 0;
    const temRisco = resumo.riscos > 0;
    const limpo = !temErro && !temRisco && resumo.alertas === 0;
    if (temErro) documentosComErro += 1;
    if (temRisco) documentosComRisco += 1;
    if (limpo) aprovados += 1;

    const chave = chaveEmitente(r);
    let grupo = grupos.get(chave);
    if (!grupo) {
      grupo = {
        cnpj: r.documento.emit.cnpj,
        nome: r.documento.emit.nome,
        documentos: 0,
        comErro: 0,
        comRisco: 0,
        aprovados: 0,
        divergenciaCentavos: 0n,
        padroes: [],
      };
      grupos.set(chave, grupo);
    }
    grupo.documentos += 1;
    if (temErro) grupo.comErro += 1;
    if (temRisco) grupo.comRisco += 1;
    if (limpo) grupo.aprovados += 1;
    grupo.divergenciaCentavos += resumo.divergenciaTributaria;

    const contagemLocal = new Map<string, number>();
    for (const id of item.padroes) contagemLocal.set(id, (contagemLocal.get(id) ?? 0) + 1);
    for (const [id, quantidade] of contagemLocal) {
      const existente = grupo.padroes.find((p) => p.id === id);
      if (existente) {
        existente.ocorrencias += quantidade;
      } else {
        const nome = nomes.get(id);
        grupo.padroes.push({
          id,
          nome: nome?.nome ?? id,
          ocorrencias: quantidade,
          responsavel: nome?.responsavel ?? "—",
        });
      }
      const global = padraoGlobal.get(id) ?? { ocorrencias: 0, emitentes: new Set<string>() };
      global.ocorrencias += quantidade;
      global.emitentes.add(r.documento.emit.cnpj ?? r.documento.emit.nome ?? "—");
      padraoGlobal.set(id, global);
    }
  }

  const emitentes = [...grupos.values()].sort((a, b) => {
    if (a.divergenciaCentavos !== b.divergenciaCentavos) {
      return a.divergenciaCentavos > b.divergenciaCentavos ? -1 : 1;
    }
    if (a.comErro !== b.comErro) return b.comErro - a.comErro;
    return b.documentos - a.documentos;
  });
  for (const e of emitentes) e.padroes.sort((a, b) => b.ocorrencias - a.ocorrencias);

  const padroesReincidentes = [...padraoGlobal.entries()]
    .map(([id, dados]) => ({
      id,
      nome: nomes.get(id)?.nome ?? id,
      ocorrencias: dados.ocorrencias,
      responsavel: nomes.get(id)?.responsavel ?? "—",
      emitentes: [...dados.emitentes],
    }))
    // Reincidência de verdade: mais de uma ocorrência OU mais de um emitente.
    .filter((p) => p.ocorrencias > 1 || p.emitentes.length > 1)
    .sort((a, b) => b.ocorrencias - a.ocorrencias);

  return {
    total: itens.length,
    sucesso,
    falha,
    documentosComErro,
    documentosComRisco,
    aprovados,
    divergenciaCentavos: divergencia,
    porSeveridade,
    emitentes,
    padroesReincidentes,
  };
}

/**
 * Frase de uma linha para o gestor — o "lede" do lote.
 *
 * Escolhida por ordem de gravidade: documento ilegível primeiro (o ERP está
 * quebrado agora), depois defeito sistemático, depois custo.
 */
export function vereditoDoLote(resumo: ResumoLote): string {
  if (resumo.total === 0) return "Nenhum documento no lote.";
  const partes: string[] = [];

  if (resumo.falha > 0) {
    partes.push(
      `${resumo.falha} de ${resumo.total} documento(s) não puderam nem ser lidos — o ERP está gerando XML inválido`,
    );
  }
  const reincidente = resumo.padroesReincidentes[0];
  if (reincidente) {
    const onde =
      reincidente.emitentes.length > 1 ? ` em ${reincidente.emitentes.length} emitentes` : "";
    partes.push(
      `o defeito mais repetido é "${reincidente.nome}" (${reincidente.ocorrencias}×${onde}), o que aponta para ${reincidente.responsavel} e não para a nota`,
    );
  }
  if (resumo.divergenciaCentavos > 0n) {
    const reais = (Number(resumo.divergenciaCentavos) / 100).toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    partes.push(`a divergência somada é R$ ${reais}`);
  }
  if (partes.length === 0) {
    return `${resumo.total} documento(s) sem erro nem risco nas verificações desta versão.`;
  }
  return partes.join("; ") + ".";
}

/** Achados de um item, para a lista lateral da tela. */
export function achadosDoItem(item: ItemLoteLocal): AchadoAuditoria[] {
  return item.relatorio?.achados ?? [];
}
