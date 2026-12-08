/**
 * Testes do laudo: o PDF depende de jsPDF (browser), então o testável em Node é
 * o resumo em texto, que é o mesmo conteúdo que o ticket usa.
 */

import { describe, expect, it } from "vitest";
import { analisarXml } from "./analisar";
import { amostraBaseComIcms, amostraCorreta } from "./amostras";
import { laudoEmTexto } from "./laudo-pdf";

describe("laudo em texto", () => {
  it("traz veredito, documento e diagnóstico", () => {
    const r = analisarXml(amostraBaseComIcms(), { incluirLinhas: false });
    const t = laudoEmTexto(r);
    expect(t).toContain("LAUDO DE AUDITORIA FISCAL");
    expect(t).toContain("VEREDITO:");
    expect(t).toContain("DIAGNÓSTICO:");
    expect(t).toContain("Motor de cálculo fiscal");
    expect(t).toContain("NT 2025.002");
  });

  it("nota correta gera laudo sem diagnóstico", () => {
    const r = analisarXml(amostraCorreta(), { incluirLinhas: false });
    const t = laudoEmTexto(r);
    expect(t).not.toContain("DIAGNÓSTICO:");
    expect(t).toContain("Nenhuma divergência");
  });
});
