/**
 * LAUDO DE AUDITORIA EM PDF
 *
 * O PDF é o artefato que sai do suporte para fora: vai anexado ao ticket
 * interno, ao chamado do cliente e, às vezes, para o contador do cliente. Por
 * isso ele é completo e se explica sozinho — quem lê sem o sistema na frente
 * precisa conseguir entender o defeito, o impacto e a correção.
 *
 * Estrutura:
 *   1. Cabeçalho com identificação do documento e do laudo
 *   2. Veredito + contadores + divergência apurada
 *   3. Padrões de defeito reconhecidos (causa, responsável, correção)
 *   4. Tabela de achados (severidade, regra, rejeição, linha, impacto)
 *   5. Detalhamento dos achados de base (o diferencial) com a composição
 *   6. Composição da base, item a item, centavo a centavo
 *   7. Aviso metodológico e versão das tabelas
 *
 * Marca: opcional. A softwarehouse informa nome no campo antes de gerar.
 */

import type { RelatorioAuditoria, ItemRecalculado } from "@/auditor/tipos";
import { RESPONSAVEL_ROTULO, textoDoTicket, contextoDe } from "@/auditor/padroes";
import { formatar } from "@/lib/money";

const brl = (v: bigint) => `R$ ${formatar(v)}`;

const CORES = {
  texto: [30, 30, 30] as const,
  muted: [110, 110, 110] as const,
  erro: [178, 34, 34] as const,
  risco: [146, 64, 14] as const,
  alerta: [133, 77, 14] as const,
  info: [90, 90, 90] as const,
  linha: [210, 210, 210] as const,
  destaque: [240, 245, 250] as const,
};

export interface OpcoesLaudo {
  /** Nome da softwarehouse para o cabeçalho (opcional). */
  marca?: string | undefined;
  /** Incluir a seção de ticket do primeiro padrão reconhecido. */
  incluirTicket?: boolean | undefined;
}

/**
 * Monta o documento jsPDF do laudo (uso interno das duas saídas: arquivo no
 * navegador e bytes na API). Extraído para não duplicar 300 linhas de layout.
 */
async function montarLaudo(relatorio: RelatorioAuditoria, opcoes: OpcoesLaudo) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210;
  const M = 14;
  const CW = W - 2 * M;
  let y = M;

  const setCor = (c: readonly [number, number, number]) => doc.setTextColor(c[0], c[1], c[2]);
  const setFill = (c: readonly [number, number, number]) => doc.setFillColor(c[0], c[1], c[2]);

  const novaPagina = (necessario: number) => {
    if (y + necessario > 285) {
      doc.addPage();
      y = M;
      return true;
    }
    return false;
  };

  const paragrafo = (
    texto: string,
    opts: {
      size?: number;
      cor?: readonly [number, number, number];
      bold?: boolean;
      largura?: number;
      espaco?: number;
    } = {},
  ) => {
    const { size = 9, cor = CORES.texto, bold = false, largura = CW, espaco = 1.6 } = opts;
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    setCor(cor);
    const linhas = doc.splitTextToSize(texto, largura) as string[];
    for (const linha of linhas) {
      novaPagina(6);
      doc.text(linha, M, y);
      y += size * 0.42;
    }
    y += espaco;
  };

  const tituloSecao = (texto: string) => {
    novaPagina(14);
    y += 2;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    setCor(CORES.texto);
    doc.text(texto, M, y);
    y += 1.5;
    doc.setDrawColor(CORES.linha[0], CORES.linha[1], CORES.linha[2]);
    doc.line(M, y, M + CW, y);
    y += 4;
  };

  const campo = (rotulo: string, valor: string, x: number, largura: number) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    setCor(CORES.muted);
    doc.text(rotulo.toUpperCase(), x, y);
    doc.setFontSize(9);
    setCor(CORES.texto);
    const linhas = doc.splitTextToSize(valor || "—", largura) as string[];
    doc.text(linhas[0] ?? "—", x, y + 4);
    return linhas.length;
  };

  /* ------------------------------------------------------------ cabeçalho */
  setFill(CORES.destaque);
  doc.rect(M, y, CW, 24, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  setCor(CORES.texto);
  doc.text("Laudo de auditoria fiscal", M + 4, y + 8);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  setCor(CORES.muted);
  doc.text(
    "Auditoria tributária de XML — NF-e / NFC-e · IBS/CBS (Reforma Tributária do Consumo)",
    M + 4,
    y + 13.5,
  );
  doc.setFontSize(7.5);
  doc.text(`Gerado em ${new Date(relatorio.geradoEm).toLocaleString("pt-BR")}`, M + 4, y + 19);
  if (opcoes.marca) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    setCor(CORES.texto);
    doc.text(opcoes.marca, M + CW - 4, y + 8, { align: "right" });
  }
  y += 30;

  /* --------------------------------------------------------- identificação */
  const d = relatorio.documento;
  const linhasCampo = Math.max(
    campo(
      "Modelo",
      d.modelo === "55" ? "NF-e 55" : d.modelo === "65" ? "NFC-e 65" : (d.modelo ?? "—"),
      M,
      40,
    ),
    campo("Emissão", d.dhEmi ?? "—", M + 45, 40),
    campo(
      "Ambiente",
      d.tpAmb === "1" ? "Produção" : d.tpAmb === "2" ? "Homologação" : (d.tpAmb ?? "—"),
      M + 90,
      40,
    ),
    campo("Finalidade", d.finNFe ?? "—", M + 135, 50),
  );
  y += 6 * linhasCampo;
  campo("Chave de acesso", d.chave ?? "—", M, CW);
  y += 8;
  campo("Emitente", `${d.emit.nome ?? "—"}${d.emit.cnpj ? ` · CNPJ ${d.emit.cnpj}` : ""}`, M, 115);
  campo("Regime (CRT)", d.emit.crt ?? "—", M + 135, 50);
  y += 8;
  campo("Destinatário", `${d.dest.nome ?? "—"}${d.dest.uf ? ` · ${d.dest.uf}` : ""}`, M, 115);
  campo("Itens", String(d.itens.length), M + 135, 50);
  y += 9;

  /* --------------------------------------------------------------- veredito */
  tituloSecao("Veredito");
  const corVeredito =
    relatorio.resumo.erros > 0
      ? CORES.erro
      : relatorio.resumo.riscos > 0
        ? CORES.risco
        : CORES.texto;
  paragrafo(relatorio.resumo.veredito, { size: 10.5, bold: true, cor: corVeredito });
  paragrafo(
    `${relatorio.resumo.erros} erro(s) · ${relatorio.resumo.riscos} risco(s) · ${relatorio.resumo.alertas} alerta(s) · ${relatorio.resumo.infos} informação(ões)` +
      (relatorio.resumo.divergenciaTributaria > 0n
        ? ` · Divergência tributária apurada: ${brl(relatorio.resumo.divergenciaTributaria)}`
        : ""),
    { size: 9, cor: CORES.muted },
  );

  /* ---------------------------------------------------- padrões de defeito */
  if (relatorio.diagnosticos.length > 0) {
    tituloSecao("Padrões de defeito reconhecidos");
    for (const diag of relatorio.diagnosticos) {
      novaPagina(30);
      paragrafo(`${diag.padrao.nome}  (${diag.padrao.id})`, { size: 9.5, bold: true });
      paragrafo(diag.padrao.resumo, { size: 8.5 });
      paragrafo(
        `Responsável técnico: ${RESPONSAVEL_ROTULO[diag.padrao.responsavel]} · Alcance: ${diag.padrao.alcance.replaceAll("_", " ")} · Confiança: ${diag.confianca}`,
        { size: 8, cor: CORES.muted, espaco: 1 },
      );
      paragrafo(`Causa provável: ${diag.padrao.causaProvavel}`, { size: 8.5 });
      paragrafo(`Correção: ${diag.padrao.correcao}`, { size: 8.5, espaco: 3 });
    }
  }

  /* ---------------------------------------------------------------- achados */
  if (relatorio.achados.length > 0) {
    tituloSecao(`Achados (${relatorio.achados.length})`);
    const colX = [M, M + 20, M + 118, M + 136, CW - 12];
    const cabecalho = () => {
      doc.setFillColor(245, 245, 245);
      doc.rect(M, y - 3.5, CW, 6, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7);
      setCor(CORES.muted);
      doc.text("SEV.", colX[0]!, y);
      doc.text("ACHADO", colX[1]!, y);
      doc.text("REGRA / REJ.", colX[2]!, y);
      doc.text("LINHA", colX[3]!, y);
      doc.text("IMPACTO", M + 155, y);
      y += 6;
    };
    cabecalho();

    for (const a of relatorio.achados) {
      novaPagina(12);
      if (y < 40 || y > 250) {
        /* cabeçalho repetido é tratado pelo fluxo de página */
      }
      const cor =
        a.severidade === "erro"
          ? CORES.erro
          : a.severidade === "risco"
            ? CORES.risco
            : a.severidade === "alerta"
              ? CORES.alerta
              : CORES.info;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      setCor(cor);
      doc.text(a.severidade.toUpperCase(), colX[0]!, y);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      setCor(CORES.texto);
      const tituloLinhas = doc.splitTextToSize(a.titulo, 94) as string[];
      doc.text(tituloLinhas[0] ?? a.titulo, colX[1]!, y);
      doc.setFontSize(7.5);
      setCor(CORES.muted);
      doc.text(
        `${a.regra ?? "—"}${a.rejeicao ? ` · ${a.rejeicao.split(" ")[0]}` : ""}`,
        colX[2]!,
        y,
        { maxWidth: 52 },
      );
      doc.text(a.linha != null ? String(a.linha) : "—", colX[3]!, y);
      const impacto =
        a.diferencaCentavos != null
          ? brl(a.diferencaCentavos < 0n ? -a.diferencaCentavos : a.diferencaCentavos)
          : "—";
      doc.text(impacto, M + 155, y);
      y += 4.2;
      for (const extra of tituloLinhas.slice(1)) {
        doc.text(extra, colX[1]!, y);
        y += 4;
      }
      y += 1.5;
    }
  }

  /* ----------------------------------------- composição da base por item */
  const itensComBase = relatorio.itens.filter(
    (i) => i.baseRecalculada != null && i.parcelas.length > 0,
  );
  if (itensComBase.length > 0) {
    tituloSecao("Composição da base do IBS/CBS (art. 12 da LC 214/2025)");
    paragrafo(
      "Esta é a conferência que o autorizador não faz: a regra UB16-10 está como implementação futura e foi removida pela NT 2026.008. O recálculo abaixo aplica a fórmula legal sobre os campos do próprio XML.",
      { size: 8, cor: CORES.muted },
    );
    for (const item of itensComBase) {
      desenharItem(doc, item, y, M, CW, novaPagina, { setCor, setFill });
      y += alturaItem(item);
      novaPagina(10);
    }
  }

  /* ------------------------------------------------------------- rodapé */
  novaPagina(24);
  tituloSecao("Metodologia e limites deste laudo");
  paragrafo(
    "Este laudo verifica: presença e classificação do grupo IBS/CBS (CST × cClassTrib), alíquotas vigentes no ano de emissão, cálculo valor × base × alíquota, composição da base pela fórmula do art. 12 da LC 214/2025 e totalização dos grupos W35/W47/W56. Não valida o XML contra o XSD oficial, não decide enquadramento fiscal (benefícios, reduções, ZFM, Simples) e não substitui a calculadora oficial da Receita Federal.",
    { size: 7.5, cor: CORES.muted, espaco: 1.5 },
  );
  paragrafo(`Tabelas utilizadas: ${relatorio.versaoTabelas}.`, {
    size: 7.5,
    cor: CORES.muted,
    espaco: 1.5,
  });
  paragrafo(
    "Documento gerado a partir do XML fornecido pelo cliente. O XML não é armazenado em servidor — a análise ocorre na máquina de quem gerou o laudo.",
    { size: 7.5, cor: CORES.muted },
  );

  return doc;
}

/** Gera o laudo e dispara o download no navegador (interface web). */
export async function gerarLaudoPdf(
  relatorio: RelatorioAuditoria,
  opcoes: OpcoesLaudo = {},
): Promise<void> {
  const doc = await montarLaudo(relatorio, opcoes);
  const nome = `laudo-auditoria-${relatorio.documento.chave ?? "documento"}.pdf`;
  doc.save(nome);
}

/** Gera o laudo e devolve os bytes (integração HTTP devolve application/pdf). */
export async function gerarLaudoPdfBytes(
  relatorio: RelatorioAuditoria,
  opcoes: OpcoesLaudo = {},
): Promise<Uint8Array> {
  const doc = await montarLaudo(relatorio, opcoes);
  const buffer = doc.output("arraybuffer") as ArrayBuffer;
  return new Uint8Array(buffer);
}

/** Bytes em base64 (usado quando o transporte não aceita binário puro). */
export async function gerarLaudoPdfBase64(
  relatorio: RelatorioAuditoria,
  opcoes: OpcoesLaudo = {},
): Promise<string> {
  const doc = await montarLaudo(relatorio, opcoes);
  return doc.output("datauristring").split(",")[1] ?? "";
}

const ALTURA_PARCELA = 4;
const ALTURA_TRIBUTO = 5;

function alturaItem(item: ItemRecalculado): number {
  return 14 + item.parcelas.length * ALTURA_PARCELA + item.tributos.length * ALTURA_TRIBUTO + 14;
}

type HelpersPdf = {
  setCor: (c: readonly [number, number, number]) => void;
  setFill: (c: readonly [number, number, number]) => void;
};

function desenharItem(
  doc: import("jspdf").jsPDF,
  item: ItemRecalculado,
  yInicial: number,
  M: number,
  CW: number,
  _novaPagina: (n: number) => boolean,
  h: HelpersPdf,
): void {
  let y = yInicial;
  h.setFill(CORES.destaque);
  doc.rect(M, y - 2, CW, 7, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  h.setCor(CORES.texto);
  const nomeItem = item.xProd ? item.xProd.slice(0, 55) : "Item";
  doc.text(`Item ${item.nItem} — ${nomeItem}`, M + 2, y + 2.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  h.setCor(CORES.muted);
  doc.text(
    `CST ${item.cstIbs ?? "—"} · cClassTrib ${item.cClassTrib ?? "—"} · CFOP ${item.cfop ?? "—"}`,
    M + CW - 2,
    y + 2.5,
    { align: "right" },
  );
  y += 8;

  // parcelas
  doc.setFontSize(7.5);
  for (const p of item.parcelas) {
    doc.setFont("helvetica", "normal");
    h.setCor(CORES.texto);
    doc.text(`${p.sinal === 1 ? "+" : "−"} ${p.rotulo}`, M + 4, y);
    h.setCor(CORES.muted);
    doc.text(p.tag, M + 82, y);
    h.setCor(CORES.texto);
    doc.text(brl(p.valor), M + CW - 4, y, { align: "right" });
    y += ALTURA_PARCELA;
  }

  // totais da base
  doc.setDrawColor(CORES.linha[0], CORES.linha[1], CORES.linha[2]);
  doc.line(M + 4, y - 1.5, M + CW - 4, y - 1.5);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  h.setCor(CORES.texto);
  doc.text("Base pela lei (art. 12)", M + 4, y + 1.5);
  doc.text(item.baseRecalculada != null ? brl(item.baseRecalculada) : "—", M + CW - 4, y + 1.5, {
    align: "right",
  });
  y += 5.5;
  doc.setFont("helvetica", "normal");
  h.setCor(CORES.muted);
  doc.text("Base informada no XML", M + 4, y + 1.5);
  h.setCor(CORES.texto);
  doc.text(item.baseXml != null ? brl(item.baseXml) : "—", M + CW - 4, y + 1.5, { align: "right" });
  y += 5.5;
  if (item.diferencaBase != null && item.diferencaBase !== 0n) {
    doc.setFont("helvetica", "bold");
    h.setCor(item.diferencaBase > 0n ? CORES.risco : CORES.risco);
    const sinal = item.diferencaBase > 0n ? "base menor que a lei" : "base maior que a lei";
    doc.text(`Diferença`, M + 4, y + 1.5);
    doc.text(
      `${item.diferencaBase > 0n ? "+" : ""}${brl(item.diferencaBase)}  (${sinal})`,
      M + CW - 4,
      y + 1.5,
      {
        align: "right",
      },
    );
    y += 5.5;
  }

  // tributos
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  h.setCor(CORES.muted);
  doc.text("TRIBUTO", M + 4, y);
  doc.text("ALÍQ.", M + 55, y);
  doc.text("NO XML", M + 80, y);
  doc.text("PELA BASE DO XML", M + 105, y);
  doc.text("PELA BASE DA LEI", M + CW - 4, y, { align: "right" });
  y += 4.5;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  for (const t of item.tributos) {
    h.setCor(CORES.texto);
    doc.text(t.nome, M + 4, y);
    doc.text(t.aliquotaEfetiva != null ? `${t.aliquotaEfetiva}%` : "—", M + 55, y);
    doc.text(t.valorXml != null ? brl(t.valorXml) : "—", M + 80, y);
    h.setCor(CORES.muted);
    doc.text(t.esperadoSefaz != null ? brl(t.esperadoSefaz) : "—", M + 105, y);
    h.setCor(CORES.texto);
    doc.text(t.recalculadoLegal != null ? brl(t.recalculadoLegal) : "—", M + CW - 4, y, {
      align: "right",
    });
    y += ALTURA_TRIBUTO;
  }
  y += 3;
}

/* ------------------------------------------------------------------- texto */

/** Resumo em texto puro do laudo (para e-mail ou ticket que não aceita PDF). */
export function laudoEmTexto(relatorio: RelatorioAuditoria): string {
  const d = relatorio.documento;
  const linhas: string[] = [];
  linhas.push("LAUDO DE AUDITORIA FISCAL — IBS/CBS");
  linhas.push(
    `Documento: ${d.modelo === "55" ? "NF-e 55" : d.modelo === "65" ? "NFC-e 65" : d.modelo} · chave ${d.chave ?? "—"}`,
  );
  linhas.push(
    `Emitente: ${d.emit.nome ?? "—"} (${d.emit.cnpj ?? "—"}) · emissão ${d.dhEmi ?? "—"}`,
  );
  linhas.push("");
  linhas.push(`VEREDITO: ${relatorio.resumo.veredito}`);
  linhas.push(
    `Contadores: ${relatorio.resumo.erros} erro(s), ${relatorio.resumo.riscos} risco(s), ${relatorio.resumo.alertas} alerta(s).`,
  );
  if (relatorio.resumo.divergenciaTributaria > 0n) {
    linhas.push(`Divergência apurada: ${brl(relatorio.resumo.divergenciaTributaria)}`);
  }
  linhas.push("");
  if (relatorio.diagnosticos.length > 0) {
    linhas.push("DIAGNÓSTICO:");
    for (const diag of relatorio.diagnosticos) {
      linhas.push(
        `- ${diag.padrao.nome} (${diag.padrao.id}) — responsável: ${RESPONSAVEL_ROTULO[diag.padrao.responsavel]}`,
      );
      linhas.push(
        `  ${textoDoTicket(diag, contextoDe(d, relatorio.itens, relatorio.achados)).split("\n")[0]}`,
      );
    }
    linhas.push("");
  }
  linhas.push("ACHADOS:");
  for (const a of relatorio.achados) {
    linhas.push(`[${a.severidade.toUpperCase()}] ${a.titulo}`);
    linhas.push(`  caminho ${a.caminho}${a.linha != null ? ` (linha ${a.linha})` : ""}`);
  }
  linhas.push("");
  linhas.push(`Tabelas: ${relatorio.versaoTabelas}`);
  return linhas.join("\n");
}
