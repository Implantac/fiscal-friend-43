/**
 * TESTES DAS REGRAS DE NFS-e (NT 009)
 *
 * O que este arquivo protege:
 *   - DPS conforme a NT 009 NÃO recebe achado de NFS-e (sem falso positivo)
 *   - cada defeito real da NT 009 vira achado com o código de rejeição certo
 *   - o erro mais caro (ind_gIBSCBS = 0 num CST que exige detalhamento) é pego
 *   - NF-e e CT-e não passam por estas regras
 */

import { describe, expect, it } from "vitest";
import { analisarXml } from "./analisar";
import { AMOSTRAS_TRANSPORTE } from "./amostras-transporte";
import {
  CST_DISPENSA_DETALHAMENTO,
  CST_EXIGE_DETALHAMENTO,
  resumoNfse,
  verificarNfse,
} from "./regras-nfse";
import { AMOSTRAS } from "./amostras";

const auditar = (xml: string) => analisarXml(xml, { incluirLinhas: false });
const idsNfse = (xml: string) =>
  auditar(xml)
    .achados.filter((a) => a.id.startsWith("NFSE-"))
    .map((a) => a.id);

describe("DPS conforme a NT 009", () => {
  it("não gera nenhum achado de NFS-e", () => {
    expect(idsNfse(AMOSTRAS_TRANSPORTE.dpsCorreta.xml)).toEqual([]);
  });

  it("extrai cIndOp, NBS e ind_gIBSCBS do XML", () => {
    const doc = auditar(AMOSTRAS_TRANSPORTE.dpsCorreta.xml).documento;
    expect(doc.nfse).toBeDefined();
    expect(doc.nfse?.cIndOp).toBe("100301");
    expect(doc.nfse?.nbs).toBe("115021000");
    expect(doc.nfse?.indGIbsCbs).toBe("1");
    expect(doc.nfse?.regApIBSCBSSN).toBe("1");
  });

  it("a DPS de 2027 mantém só o risco de base (o defeito dela não é de classificação)", () => {
    const rel = auditar(AMOSTRAS_TRANSPORTE.dpsBase2027.xml);
    expect(rel.achados.some((a) => a.id.startsWith("NFSE-"))).toBe(false);
    expect(rel.achados.some((a) => a.id.startsWith("BASE-NFSE-009"))).toBe(true);
  });
});

describe("defeitos da NT 009", () => {
  const xml = AMOSTRAS_TRANSPORTE.dpsDefeitosNt009.xml;

  it("detecta os cinco defeitos plantados na amostra", () => {
    const ids = idsNfse(xml);
    expect(ids).toContain("NFSE-CINDOP-FORMATO");
    expect(ids).toContain("NFSE-NBS-AUSENTE");
    expect(ids).toContain("NFSE-IND-NAO-DETALHA");
    expect(ids).toContain("NFSE-CST-CCLASSTRIB");
    expect(ids).toContain("NFSE-REGIME-SN");
  });

  it("cada achado carrega o código de rejeição oficial", () => {
    const achados = auditar(xml).achados.filter((a) => a.id.startsWith("NFSE-"));
    const porId = Object.fromEntries(achados.map((a) => [a.id, a.rejeicao]));
    expect(porId["NFSE-IND-NAO-DETALHA"]).toBe("E0901");
    expect(porId["NFSE-NBS-AUSENTE"]).toBe("E0322");
    expect(porId["NFSE-CST-CCLASSTRIB"]).toBe("1024");
    expect(porId["NFSE-REGIME-SN"]).toBe("E1235");
  });

  it("o erro de ind_gIBSCBS explica o efeito (serviço sai sem tributo)", () => {
    const achado = auditar(xml).achados.find((a) => a.id === "NFSE-IND-NAO-DETALHA");
    expect(achado?.explicacao).toContain("sem tributo");
    expect(achado?.esperado).toContain("ind_gIBSCBS = 1");
  });

  it("todos os defeitos de presença/classificação são erro, não alerta", () => {
    const achados = auditar(xml).achados.filter((a) => a.id.startsWith("NFSE-"));
    expect(achados.every((a) => a.severidade === "erro")).toBe(true);
  });

  it("o veredito reflete a rejeição (não deixa passar como saudável)", () => {
    expect(auditar(xml).resumo.erros).toBeGreaterThanOrEqual(5);
    expect(auditar(xml).resumo.veredito).toContain("erro");
  });
});

describe("regras de detalhamento derivadas do CST", () => {
  it("CST 000 exige detalhamento e CST 400 dispensa", () => {
    expect(CST_EXIGE_DETALHAMENTO.has("000")).toBe(true);
    expect(CST_DISPENSA_DETALHAMENTO.has("400")).toBe(true);
    expect(CST_DISPENSA_DETALHAMENTO.has("000")).toBe(false);
    expect(CST_EXIGE_DETALHAMENTO.has("400")).toBe(false);
  });

  it("nenhum CST está nas duas listas ao mesmo tempo", () => {
    for (const cst of CST_EXIGE_DETALHAMENTO) {
      expect(CST_DISPENSA_DETALHAMENTO.has(cst)).toBe(false);
    }
  });
});

describe("escopo das regras", () => {
  it("NF-e não recebe achado de NFS-e", () => {
    const xmlNfe = AMOSTRAS.find((a) => a.id === "base-com-icms")!.gerar();
    expect(idsNfse(xmlNfe)).toEqual([]);
  });

  it("CT-e não recebe achado de NFS-e", () => {
    expect(idsNfse(AMOSTRAS_TRANSPORTE.cteCorreto.xml)).toEqual([]);
  });

  it("verificarNfse devolve vazio quando o documento não é DPS", () => {
    const doc = auditar(AMOSTRAS_TRANSPORTE.cteCorreto.xml).documento;
    expect(verificarNfse(doc)).toEqual([]);
  });
});

describe("resumoNfse", () => {
  it("resume os campos para o painel", () => {
    const texto = resumoNfse({
      cIndOp: "100301",
      cTribNac: "010701",
      nbs: "115021000",
      indGIbsCbs: "1",
      indGTribRegular: null,
      regApIBSCBSSN: "1",
      temAjusteBase: false,
      vCalcAjusteBCIBSCBS: null,
      vCalcAjusteBCLocImoveis: null,
      vAjusteBCIBSCBSComExt: null,
    });
    expect(texto).toContain("cIndOp 100301");
    expect(texto).toContain("NBS 115021000");
  });

  it("aponta o que falta", () => {
    expect(resumoNfse(undefined)).toContain("não é NFS-e");
    const texto = resumoNfse({
      cIndOp: null,
      cTribNac: null,
      nbs: null,
      indGIbsCbs: null,
      indGTribRegular: null,
      regApIBSCBSSN: null,
      temAjusteBase: false,
      vCalcAjusteBCIBSCBS: null,
      vCalcAjusteBCLocImoveis: null,
      vAjusteBCIBSCBSComExt: null,
    });
    expect(texto).toContain("sem cIndOp");
    expect(texto).toContain("sem NBS");
  });
});
