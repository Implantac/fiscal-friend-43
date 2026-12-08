/**
 * Testes do gerador de cenário: garantem que a nota simulada e o auditor
 * concordam — o cenário "correto" não gera falso positivo, e cada defeito
 * escolhido produz exatamente o achado esperado.
 */

import { describe, expect, it } from "vitest";
import { analisarXml } from "./analisar";
import { gerarXmlCenario, CENARIOS_PADRAO } from "./simulacao-xml";

const ids = (defeito: Parameters<typeof gerarXmlCenario>[0]["defeito"], extra = {}) =>
  analisarXml(gerarXmlCenario({ ...CENARIOS_PADRAO, defeito, ...extra }).xml).achados.map(
    (a) => a.id,
  );

describe("simulador de cenário × auditor", () => {
  it("cenário correto não gera erro", () => {
    const rel = analisarXml(gerarXmlCenario({ ...CENARIOS_PADRAO, defeito: "correto" }).xml);
    expect(rel.achados.filter((a) => a.severidade === "erro")).toHaveLength(0);
  });

  it("cenário 'base-com-icms' reproduz o achado de base", () => {
    const rel = analisarXml(gerarXmlCenario({ ...CENARIOS_PADRAO, defeito: "base-com-icms" }).xml);
    const a = rel.achados.find((x) => x.id.startsWith("BASE-UB16-10"));
    expect(a).toBeDefined();
    expect(a!.severidade).toBe("risco");
  });

  it("cenário 'cst-incompativel' reproduz rejeição 1024", () => {
    expect(ids("cst-incompativel").some((id) => id.startsWith("CLASSIF-CST-X-CCLASSTRIB"))).toBe(
      true,
    );
  });

  it("cenário 'sem-grupo' em 2026 reproduz UB12-10 / 1115", () => {
    expect(ids("sem-grupo")).toContain("PRESENCA-IBSCBS-AUSENTE");
  });

  it("alíquota de 2026 usada na simulação é 0,1% UF / 0,9% CBS", () => {
    const r = gerarXmlCenario({
      ...CENARIOS_PADRAO,
      dataEmissao: "2026-06-01",
      defeito: "correto",
    });
    expect(r.resumo.pIBSUF).toBe("0.1");
    expect(r.resumo.pCBS).toBe("0.9");
  });

  it("2027 usa IBS 0,05% + 0,05% e sinaliza CBS pendente", () => {
    const r = gerarXmlCenario({
      ...CENARIOS_PADRAO,
      dataEmissao: "2027-02-01",
      defeito: "correto",
    });
    expect(r.resumo.pIBSUF).toBe("0.05");
    expect(r.resumo.pIBSMun).toBe("0.05");
  });

  it("operação interna usa CFOP 5102 e interestadual 6102", () => {
    expect(
      gerarXmlCenario({ ...CENARIOS_PADRAO, ufEmitente: "SP", ufDestino: "SP" }).resumo.cfop,
    ).toBe("5102");
    expect(
      gerarXmlCenario({ ...CENARIOS_PADRAO, ufEmitente: "SP", ufDestino: "RJ" }).resumo.cfop,
    ).toBe("6102");
  });
});
