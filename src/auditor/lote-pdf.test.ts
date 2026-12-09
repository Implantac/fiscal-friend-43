import { describe, expect, it } from "vitest";
import { AMOSTRAS } from "@/auditor/amostras";
import { AMOSTRAS_TRANSPORTE } from "@/auditor/amostras-transporte";
import { auditarLoteLocal, resumirLote } from "@/auditor/lote";
import { montarLaudoLotePdf } from "@/auditor/lote-pdf";

const xmlCorreto = AMOSTRAS.find((amostra) => amostra.id === "correta")!.gerar();
const xmlComAchado = AMOSTRAS.find((amostra) => amostra.id === "base-com-icms")!.gerar();

describe("PDF consolidado do lote", () => {
  it("gera um PDF válido com emitentes, documentos, achados e falhas de leitura", async () => {
    const itens = auditarLoteLocal([
      { id: "doc-1", origem: "nota-com-achado.xml", xml: xmlComAchado },
      { id: "doc-2", origem: "nota-correta.xml", xml: xmlCorreto },
      { id: "doc-3", origem: "arquivo-trocado.xml", xml: "<config><valor>1</valor></config>" },
    ]);
    const resumo = resumirLote(itens);
    const pdf = await montarLaudoLotePdf(resumo, itens, new Date("2026-12-08T12:00:00.000Z"));
    const bytes = new Uint8Array(pdf.output("arraybuffer") as ArrayBuffer);

    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    expect(pdf.getNumberOfPages()).toBeGreaterThanOrEqual(1);
    expect(pdf.output()).toContain("Relat\u00f3rio consolidado do lote");
    expect(pdf.output()).toContain("nota-com-achado.xml");
    expect(pdf.output()).toContain("nota-correta.xml");
    expect(pdf.output()).toContain("arquivo-trocado.xml");
    expect(pdf.output()).toContain("Correção sugerida");
    expect(pdf.output()).toContain("FALHA DE LEITURA");
    expect(pdf.output()).toContain("localmente no navegador");
  });

  it("gera e pagina o lote máximo da tela sem truncar documentos", async () => {
    const entradas = Array.from({ length: 200 }, (_, indice) => ({
      id: `cte-${indice + 1}`,
      origem: `cte-${String(indice + 1).padStart(2, "0")}.xml`,
      xml: AMOSTRAS_TRANSPORTE.cteBaseErrada.xml,
    }));
    const itens = auditarLoteLocal(entradas);
    const pdf = await montarLaudoLotePdf(resumirLote(itens), itens);
    const texto = pdf.output();

    expect(pdf.getNumberOfPages()).toBeGreaterThan(1);
    expect(texto).toContain(`Página 1 de ${pdf.getNumberOfPages()}`);
    expect(texto).toContain(`Página ${pdf.getNumberOfPages()} de ${pdf.getNumberOfPages()}`);
  });
});
