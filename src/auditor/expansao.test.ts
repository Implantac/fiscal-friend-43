/**
 * Testes da expansão para CT-e e NFS-e.
 *
 * O que precisa ficar provado:
 *   1. O auditor reconhece a família documental pelo XML (sem o usuário dizer).
 *   2. O grupo único do CT-e é extraído e a base é conferida.
 *   3. A NFS-e usa a fórmula própria da NT 009 e ela MUDA em 2027.
 *   4. CST/cClassTrib no leiaute novo (em trib) são lidos corretamente.
 */

import { describe, expect, it } from "vitest";
import { analisarXml } from "./analisar";
import { AMOSTRAS_TRANSPORTE } from "./amostras-transporte";

describe("CT-e", () => {
  it("reconhece a família e extrai o grupo único do documento", () => {
    const r = analisarXml(AMOSTRAS_TRANSPORTE.cteCorreto.xml, { incluirLinhas: false });
    expect(r.documento.modelo).toBe("57");
    expect(r.documento.itens).toHaveLength(1);
    expect(r.documento.itens[0]!.ibs?.cst).toBe("000");
    expect(r.documento.itens[0]!.ibs?.vBC).toBe("880.00");
  });

  it("base do CT-e: 1000 − 120 de ICMS = 880 (a lei) — e detecta quando não exclui", () => {
    const correto = analisarXml(AMOSTRAS_TRANSPORTE.cteCorreto.xml, { incluirLinhas: false });
    expect(correto.itens[0]!.baseRecalculada).toBe(88000n);
    expect(correto.itens[0]!.diferencaBase).toBe(0n);

    const errado = analisarXml(AMOSTRAS_TRANSPORTE.cteBaseErrada.xml, { incluirLinhas: false });
    const a = errado.achados.find((x) => x.id.startsWith("BASE-UB16-10"));
    expect(a).toBeDefined();
    expect(a!.severidade).toBe("risco");
  });
});

describe("NFS-e", () => {
  it("inclui os ajustes da NT 009 v1.01 no cálculo de referência", () => {
    // Cálculo independente em centavos para o cenário sintético:
    // 1.000,00 − 50,00 ISS − 25,00 ajuste redutor + 10,00 ajuste externo
    // − 6,50 PIS − 30,00 COFINS = 898,50 em 2026.
    const xml2026 = AMOSTRAS_TRANSPORTE.dpsCorreta.xml
      .replace(
        "<vServ>1000.00</vServ>",
        "<vServ>1000.00</vServ><vAjusteBC><vAjusteBCIBSCBSComExt>10.00</vAjusteBCIBSCBSComExt></vAjusteBC>",
      )
      .replace(
        "<valores>\n    <trib>",
        "<valores>\n    <vCalcAjusteBCIBSCBS>25.00</vCalcAjusteBCIBSCBS>\n    <trib>",
      )
      .replace("<vBC>913.50</vBC>", "<vBC>898.50</vBC>");
    const r2026 = analisarXml(xml2026, { incluirLinhas: false });
    expect(r2026.documento.nfse?.vCalcAjusteBCIBSCBS).toBe("25.00");
    expect(r2026.documento.nfse?.vAjusteBCIBSCBSComExt).toBe("10.00");
    expect(r2026.itens[0]!.baseRecalculada).toBe(89850n);
    expect(r2026.achados.filter((a) => a.id.startsWith("BASE-NFSE"))).toHaveLength(0);

    const xmlLocacao = xml2026.replaceAll("vCalcAjusteBCIBSCBS", "vCalcAjusteBCLocImoveis");
    const rLocacao = analisarXml(xmlLocacao, { incluirLinhas: false });
    expect(rLocacao.documento.nfse?.vCalcAjusteBCLocImoveis).toBe("25.00");
    expect(rLocacao.itens[0]!.baseRecalculada).toBe(89850n);

    // 2027: os mesmos componentes sem PIS/COFINS -> 935,00.
    const xml2027 = AMOSTRAS_TRANSPORTE.dpsBase2027.xml
      .replace(
        "<vServ>1000.00</vServ>",
        "<vServ>1000.00</vServ><vAjusteBC><vAjusteBCIBSCBSComExt>10.00</vAjusteBCIBSCBSComExt></vAjusteBC>",
      )
      .replace(
        "<valores>\n    <trib>",
        "<valores>\n    <vCalcAjusteBCIBSCBS>25.00</vCalcAjusteBCIBSCBS>\n    <trib>",
      )
      .replace("<vBC>913.50</vBC>", "<vBC>935.00</vBC>");
    const r2027 = analisarXml(xml2027, { incluirLinhas: false });
    expect(r2027.itens[0]!.baseRecalculada).toBe(93500n);
    expect(r2027.achados.filter((a) => a.id.startsWith("BASE-NFSE"))).toHaveLength(0);
  });
  it("reconhece a DPS e lê CST/cClassTrib de trib (NT 009)", () => {
    const r = analisarXml(AMOSTRAS_TRANSPORTE.dpsCorreta.xml, { incluirLinhas: false });
    expect(r.documento.modelo).toBe("NFS-e");
    const item = r.documento.itens[0]!;
    expect(item.ibs?.cst).toBe("000");
    expect(item.ibs?.cClassTrib).toBe("000001");
  });

  it("em 2026 a base exclui ISS, PIS e COFINS", () => {
    const r = analisarXml(AMOSTRAS_TRANSPORTE.dpsCorreta.xml, { incluirLinhas: false });
    // 1000 − 50 (ISS) − 6,50 − 30 = 913,50
    expect(r.itens[0]!.baseRecalculada).toBe(91350n);
    expect(r.achados.filter((a) => a.id.startsWith("BASE-NFSE"))).toHaveLength(0);
  });

  it("em 2027 a base NÃO exclui PIS/COFINS — ERP com fórmula de 2026 é apontado", () => {
    const r = analisarXml(AMOSTRAS_TRANSPORTE.dpsBase2027.xml, { incluirLinhas: false });
    const a = r.achados.find((x) => x.id.startsWith("BASE-NFSE-009"));
    expect(a).toBeDefined();
    expect(a!.explicacao).toContain("2027");
    // 1000 − 50 (só ISS) = 950 pela lei; XML trouxe 913,50
    expect(a!.esperado).toBe("R$ 950,00");
  });
});
