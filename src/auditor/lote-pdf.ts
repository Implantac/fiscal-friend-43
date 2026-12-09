import type { jsPDF } from "jspdf";
import type { ItemLoteLocal, ResumoLote } from "@/auditor/lote";
import { vereditoDoLote } from "@/auditor/lote";
import { formatar } from "@/lib/money";

const COR = {
  tinta: [28, 38, 52] as const,
  muted: [91, 103, 119] as const,
  linha: [218, 225, 233] as const,
  fundo: [242, 246, 250] as const,
  primario: [22, 101, 168] as const,
  erro: [185, 28, 28] as const,
  risco: [161, 98, 7] as const,
  sucesso: [21, 128, 61] as const,
};

const moeda = (centavos: bigint) => `R$ ${formatar(centavos)}`;

/** Monta um relatório consolidado, sem incluir o conteúdo bruto dos XMLs. */
export async function montarLaudoLotePdf(
  resumo: ResumoLote,
  itens: ItemLoteLocal[],
  geradoEm = new Date(),
) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const largura = 210;
  const margem = 15;
  const larguraTexto = largura - margem * 2;
  const alturaPagina = 297;
  let y = 17;

  doc.setProperties({
    title: "Relatório consolidado de auditoria fiscal",
    subject: "Auditoria local de lote de documentos fiscais",
    author: "Fiscal Friend 43",
    creator: "Fiscal Friend 43 — Auditor IBS/CBS",
  });

  const cabecalhoContinuacao = () => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...COR.muted);
    doc.text("Fiscal Friend 43  |  Auditoria consolidada do lote", margem, 11);
    doc.setDrawColor(...COR.linha);
    doc.line(margem, 14, largura - margem, 14);
    y = 20;
  };

  const novaPaginaSePreciso = (altura: number) => {
    if (y + altura <= alturaPagina - 17) return;
    doc.addPage();
    cabecalhoContinuacao();
  };

  const paragrafo = (
    texto: string,
    opcoes: {
      tamanho?: number;
      cor?: readonly [number, number, number];
      negrito?: boolean;
      recuo?: number;
    } = {},
  ) => {
    const { tamanho = 9, cor = COR.tinta, negrito = false, recuo = 0 } = opcoes;
    doc.setFont("helvetica", negrito ? "bold" : "normal");
    doc.setFontSize(tamanho);
    doc.setTextColor(...cor);
    const linhas = doc.splitTextToSize(texto, larguraTexto - recuo) as string[];
    for (const linha of linhas) {
      novaPaginaSePreciso(tamanho * 0.48 + 2.5);
      doc.setFont("helvetica", negrito ? "bold" : "normal");
      doc.setFontSize(tamanho);
      doc.setTextColor(...cor);
      doc.text(linha, margem + recuo, y);
      y += tamanho * 0.48 + 1.1;
    }
    y += 1.1;
  };

  const secao = (titulo: string) => {
    novaPaginaSePreciso(13);
    y += 2;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(...COR.tinta);
    doc.text(titulo, margem, y);
    y += 2;
    doc.setDrawColor(...COR.linha);
    doc.line(margem, y, largura - margem, y);
    y += 5;
  };

  const linhaDocumento = (texto: string, recuo = 0, estilo: "normal" | "bold" = "normal") => {
    paragrafo(texto, { tamanho: 8.5, recuo, negrito: estilo === "bold" });
  };

  // Capa compacta: identifica o artefato e deixa explícito que os dados são locais.
  doc.setFillColor(...COR.primario);
  doc.rect(0, 0, largura, 4, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(19);
  doc.setTextColor(...COR.tinta);
  doc.text("Relatório consolidado do lote", margem, y + 5);
  y += 12;
  paragrafo("Auditor IBS/CBS  ·  Fiscal Friend 43", { tamanho: 10, cor: COR.muted });
  paragrafo(`Gerado em ${geradoEm.toLocaleString("pt-BR")}`, { tamanho: 8, cor: COR.muted });
  const versoesTabelas = [
    ...new Set(itens.flatMap((item) => (item.relatorio ? [item.relatorio.versaoTabelas] : []))),
  ];
  if (versoesTabelas.length > 0) {
    paragrafo(`Tabelas fiscais: ${versoesTabelas.join("; ")}`, { tamanho: 7.5, cor: COR.muted });
  }
  paragrafo(
    "Privacidade: os XMLs foram analisados localmente no navegador. Este PDF contém o resumo e os achados, não o conteúdo bruto dos arquivos.",
    { tamanho: 8, cor: COR.muted },
  );

  secao("Resumo executivo");
  paragrafo(vereditoDoLote(resumo), { tamanho: 10, negrito: true });
  paragrafo(
    `${resumo.total} documento(s) no lote  |  ${resumo.sucesso} lido(s)  |  ${resumo.falha} ilegível(is)`,
    { tamanho: 9, negrito: true },
  );
  paragrafo(
    `${resumo.documentosComErro} com erro  |  ${resumo.documentosComRisco} com risco  |  ${resumo.aprovados} sem erro ou risco`,
    { tamanho: 9 },
  );
  paragrafo(`Divergência tributária somada: ${moeda(resumo.divergenciaCentavos)}`, {
    tamanho: 10,
    negrito: true,
    cor: resumo.divergenciaCentavos > 0n ? COR.erro : COR.sucesso,
  });

  secao("Impacto por emitente");
  if (resumo.emitentes.length === 0) {
    paragrafo("Nenhum emitente foi identificado nos documentos lidos.", { cor: COR.muted });
  }
  for (const emitente of resumo.emitentes) {
    paragrafo(
      `${emitente.nome ?? "Emitente não informado"}  |  CNPJ/CPF: ${emitente.cnpj ?? "—"}`,
      {
        tamanho: 9,
        negrito: true,
      },
    );
    paragrafo(
      `${emitente.documentos} doc.  |  ${emitente.comErro} erro(s)  |  ${emitente.comRisco} risco(s)  |  ${emitente.aprovados} limpo(s)  |  ${moeda(emitente.divergenciaCentavos)}`,
      { tamanho: 8, recuo: 3, cor: COR.muted },
    );
    for (const padrao of emitente.padroes) {
      paragrafo(
        `- ${padrao.id} (${padrao.ocorrencias}x): ${padrao.nome}  |  responsável: ${padrao.responsavel}`,
        { tamanho: 8, recuo: 5 },
      );
    }
  }

  secao("Padrões reincidentes");
  if (resumo.padroesReincidentes.length === 0) {
    paragrafo("Nenhum padrão se repetiu neste lote.", { cor: COR.muted });
  }
  for (const padrao of resumo.padroesReincidentes) {
    paragrafo(`${padrao.id} — ${padrao.nome}`, { tamanho: 9, negrito: true });
    paragrafo(
      `${padrao.ocorrencias} ocorrência(s) em ${padrao.emitentes.length} emitente(s)  |  responsável: ${padrao.responsavel}`,
      { tamanho: 8, recuo: 3, cor: COR.muted },
    );
  }

  secao("Detalhamento dos documentos");
  for (const [indice, item] of itens.entries()) {
    novaPaginaSePreciso(16);
    const numero = String(indice + 1).padStart(3, "0");
    const relatorio = item.relatorio;
    const status = item.status === "falha" || !relatorio ? "FALHA DE LEITURA" : "LIDO";
    const corStatus = status === "LIDO" ? COR.primario : COR.erro;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(corStatus[0], corStatus[1], corStatus[2]);
    doc.text(`${numero}. ${status}`, margem, y);
    y += 5;
    paragrafo(item.origem, { tamanho: 9, negrito: true, recuo: 3 });

    if (!relatorio) {
      paragrafo(item.erro?.mensagem ?? "Não foi possível ler este arquivo.", {
        tamanho: 8,
        cor: COR.erro,
        recuo: 3,
      });
      y += 1;
      continue;
    }

    const emitente = relatorio.documento.emit;
    paragrafo(
      `${relatorio.documento.modelo ?? "Modelo não identificado"}  |  ${emitente.nome ?? "Emitente não informado"}  |  CNPJ/CPF: ${emitente.cnpj ?? emitente.cpf ?? "—"}`,
      { tamanho: 8, cor: COR.muted, recuo: 3 },
    );
    paragrafo(
      `${relatorio.resumo.erros} erro(s)  |  ${relatorio.resumo.riscos} risco(s)  |  ${relatorio.resumo.alertas} alerta(s)  |  divergência ${moeda(relatorio.resumo.divergenciaTributaria)}`,
      { tamanho: 8, recuo: 3 },
    );

    if (relatorio.achados.length === 0) {
      paragrafo("Sem achados nesta versão da auditoria.", {
        tamanho: 8,
        cor: COR.sucesso,
        recuo: 3,
      });
    } else {
      for (const achado of relatorio.achados) {
        const corSeveridade =
          achado.severidade === "erro"
            ? COR.erro
            : achado.severidade === "risco"
              ? COR.risco
              : COR.muted;
        linhaDocumento(
          `[${achado.severidade.toUpperCase()}] ${achado.id} — ${achado.titulo}`,
          4,
          "bold",
        );
        paragrafo(achado.explicacao, { tamanho: 7.5, cor: corSeveridade, recuo: 7 });
        if (achado.regra || achado.rejeicao) {
          paragrafo(`Regra: ${achado.regra ?? "—"}  |  rejeição: ${achado.rejeicao ?? "—"}`, {
            tamanho: 7,
            cor: COR.muted,
            recuo: 7,
          });
        }
        if (achado.encontrado || achado.esperado) {
          paragrafo(
            `Encontrado: ${achado.encontrado ?? "—"}  |  esperado: ${achado.esperado ?? "—"}`,
            { tamanho: 7, cor: COR.muted, recuo: 7 },
          );
        }
        paragrafo(`Correção sugerida: ${achado.correcao}`, { tamanho: 7.5, recuo: 7 });
      }
    }
    y += 2;
  }

  // A contagem é adicionada só depois de todas as páginas terem sido criadas.
  const totalPaginas = doc.getNumberOfPages();
  for (let pagina = 1; pagina <= totalPaginas; pagina++) {
    doc.setPage(pagina);
    doc.setDrawColor(...COR.linha);
    doc.line(margem, alturaPagina - 12, largura - margem, alturaPagina - 12);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...COR.muted);
    doc.text(
      "Fiscal Friend 43  |  Documento de apoio; não substitui validação fiscal oficial.",
      margem,
      alturaPagina - 7,
    );
    doc.text(`Página ${pagina} de ${totalPaginas}`, largura - margem, alturaPagina - 7, {
      align: "right",
    });
  }

  return doc;
}

/** Baixa o PDF consolidado diretamente no dispositivo do usuário. */
export async function baixarLaudoLotePdf(
  resumo: ResumoLote,
  itens: ItemLoteLocal[],
): Promise<void> {
  const doc = await montarLaudoLotePdf(resumo, itens);
  const agora = new Date();
  const data = [
    agora.getFullYear(),
    String(agora.getMonth() + 1).padStart(2, "0"),
    String(agora.getDate()).padStart(2, "0"),
  ].join("-");
  doc.save(`laudo-consolidado-lote-${data}.pdf`);
}
