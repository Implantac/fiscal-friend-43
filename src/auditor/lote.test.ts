/**
 * TESTES DO LOTE NA TELA
 *
 * O lote é a conta que o gestor usa para decidir onde mandar o técnico. Um
 * erro aqui não gera laudo errado — gera priorização errada. Por isso os
 * testes cobrem: agrupamento, ordenação por impacto, reincidência e a
 * concordância com o `emitentes` da API (mesmas amostras, mesma conclusão).
 */

import { describe, expect, it } from "vitest";
import {
  auditarLoteLocal,
  resumirLote,
  vereditoDoLote,
  MAXIMO_DOCUMENTOS_TELA,
  type EntradaLote,
} from "./lote";
import { AMOSTRAS } from "./amostras";
import { AMOSTRAS_TRANSPORTE } from "./amostras-transporte";
import { auditarLote } from "./api-handler";

const nfeErrada = AMOSTRAS.find((a) => a.id === "base-com-icms")!.gerar();
const nfeCorreta = AMOSTRAS.find((a) => a.id === "correta")!.gerar();
const cteErrado = AMOSTRAS_TRANSPORTE.cteBaseErrada.xml;
const dpsDefeitos = AMOSTRAS_TRANSPORTE.dpsDefeitosNt009.xml;

function entradas(...pares: Array<[string, string]>): EntradaLote[] {
  return pares.map(([id, xml]) => ({ id, origem: `${id}.xml`, xml }));
}

describe("auditarLoteLocal", () => {
  it("audita cada documento e reconhece os padrões", () => {
    const itens = auditarLoteLocal(entradas(["a", nfeErrada], ["b", nfeCorreta]));
    expect(itens).toHaveLength(2);
    expect(itens.every((i) => i.status === "ok")).toBe(true);
    expect(itens[0]!.padroes).toContain("PD-BASE-ICMS");
    expect(itens[1]!.padroes).toEqual([]);
  });

  it("XML quebrado vira item com falha e não derruba o lote", () => {
    const itens = auditarLoteLocal(
      entradas(["ok1", nfeErrada], ["ruim", "<NFe><infNFe></NFe>"], ["ok2", nfeCorreta]),
    );
    expect(itens).toHaveLength(3);
    expect(itens[1]!.status).toBe("falha");
    expect(itens[1]!.erro?.mensagem).toBeTruthy();
    expect(itens[1]!.relatorio).toBeNull();
    expect(itens[0]!.status).toBe("ok");
    expect(itens[2]!.status).toBe("ok");
  });

  it("não lança com XML vazio", () => {
    expect(() => auditarLoteLocal(entradas(["vazio", "   "]))).not.toThrow();
    expect(auditarLoteLocal(entradas(["vazio", "   "]))[0]!.status).toBe("falha");
  });

  it("XML bem formado que não é documento fiscal é falha, não aprovação", () => {
    // `analisarXml` aceita qualquer raiz e devolve laudo vazio: num lote isso
    // viraria "50 aprovadas" com um arquivo trocado no meio.
    const itens = auditarLoteLocal(entradas(["outro", "<config><item>1</item></config>"]));
    expect(itens[0]!.status).toBe("falha");
    expect(itens[0]!.erro?.mensagem).toContain("não parece um documento fiscal");
    expect(resumirLote(itens).aprovados).toBe(0);
  });

  it("reconhece as raízes dos documentos suportados", () => {
    const raizes = [
      ["nfe", nfeCorreta],
      ["cte", cteErrado],
      ["nfse", dpsDefeitos],
    ] as Array<[string, string]>;
    const itens = auditarLoteLocal(entradas(...raizes));
    expect(itens.every((i) => i.status === "ok")).toBe(true);
  });
});

describe("resumirLote", () => {
  it("conta sucesso, falha e divergência exata", () => {
    const itens = auditarLoteLocal(
      entradas(["a", nfeErrada], ["b", nfeErrada], ["c", nfeCorreta], ["d", "<NFe><infNFe></NFe>"]),
    );
    const r = resumirLote(itens);
    expect(r.total).toBe(4);
    expect(r.sucesso).toBe(3);
    expect(r.falha).toBe(1);
    // Dinheiro é bigint: a soma não pode virar float no caminho.
    expect(typeof r.divergenciaCentavos).toBe("bigint");
    const sozinha = itens[0]!.relatorio!.resumo.divergenciaTributaria;
    expect(r.divergenciaCentavos).toBe(sozinha * 2n);
  });

  it("agrupa por CNPJ do emitente e ordena pelo impacto", () => {
    const itens = auditarLoteLocal(
      entradas(["a", nfeErrada], ["b", nfeErrada], ["c", dpsDefeitos], ["d", nfeCorreta]),
    );
    const r = resumirLote(itens);
    // Emitentes distintos de verdade: duas NF-e da Empresa, uma NFS-e da
    // Prestadora. O ranking não pode juntar CNPJs diferentes.
    expect(r.emitentes.length).toBe(2);
    const cnpjs = r.emitentes.map((e) => e.cnpj);
    expect(cnpjs).toEqual(["11222333000181", "33444555000166"]);
    // O primeiro do ranking é o que mais tem documento e mais custa.
    expect(r.emitentes[0]!.documentos).toBe(3);
    expect(r.emitentes[1]!.documentos).toBe(1);
    for (let i = 1; i < r.emitentes.length; i++) {
      expect(r.emitentes[i - 1]!.divergenciaCentavos >= r.emitentes[i]!.divergenciaCentavos).toBe(
        true,
      );
    }
  });

  it("reincidência: o mesmo defeito em duas notas aparece somado", () => {
    const itens = auditarLoteLocal(entradas(["a", nfeErrada], ["b", nfeErrada]));
    const r = resumirLote(itens);
    const base = r.padroesReincidentes.find((p) => p.id === "PD-BASE-ICMS");
    expect(base).toBeDefined();
    expect(base!.ocorrencias).toBe(2);
    expect(base!.responsavel).toBeTruthy();
  });

  it("padrão que aparece uma única vez não é reincidência", () => {
    const itens = auditarLoteLocal(entradas(["a", nfeErrada], ["b", nfeCorreta]));
    const r = resumirLote(itens);
    expect(r.padroesReincidentes.every((p) => p.ocorrencias > 1 || p.emitentes.length > 1)).toBe(
      true,
    );
  });

  it("lote só com notas corretas não inventa reincidência nem custo", () => {
    const itens = auditarLoteLocal(
      entradas(["a", nfeCorreta], ["b", AMOSTRAS_TRANSPORTE.dpsCorreta.xml]),
    );
    const r = resumirLote(itens);
    expect(r.falha).toBe(0);
    expect(r.documentosComErro).toBe(0);
    expect(r.padroesReincidentes).toEqual([]);
    expect(r.divergenciaCentavos).toBe(0n);
  });

  it("conta cada severidade separadamente", () => {
    const itens = auditarLoteLocal(
      entradas(["a", nfeErrada], ["b", cteErrado], ["c", dpsDefeitos]),
    );
    const r = resumirLote(itens);
    const soma =
      r.porSeveridade.erro + r.porSeveridade.risco + r.porSeveridade.alerta + r.porSeveridade.info;
    const somaAchados = itens.reduce((n, i) => n + (i.relatorio?.achados.length ?? 0), 0);
    expect(soma).toBe(somaAchados);
    expect(r.porSeveridade.erro).toBeGreaterThan(0);
  });

  it("lote vazio não quebra o resumo", () => {
    const r = resumirLote([]);
    expect(r.total).toBe(0);
    expect(r.emitentes).toEqual([]);
    expect(vereditoDoLote(r)).toBe("Nenhum documento no lote.");
  });

  it("aceita o limite da tela sem estourar", () => {
    const muitas = Array.from({ length: 20 }, (_, i) => [`n${i}`, nfeCorreta] as [string, string]);
    const itens = auditarLoteLocal(entradas(...muitas));
    expect(itens).toHaveLength(20);
    expect(resumirLote(itens).aprovados).toBe(20);
    expect(MAXIMO_DOCUMENTOS_TELA).toBeGreaterThanOrEqual(50);
  });
});

describe("vereditoDoLote", () => {
  it("prioriza XML ilegível antes de defeito tributário", () => {
    // Precisa haver as duas coisas para a ordem ser observável: uma nota com
    // defeito repetido (reincidência) e um arquivo que nem abre.
    const itens = auditarLoteLocal(
      entradas(["a", nfeErrada], ["b", nfeErrada], ["c", "<NFe><infNFe></NFe>"]),
    );
    const frase = vereditoDoLote(resumirLote(itens));
    expect(frase).toContain("não puderam nem ser lidos");
    expect(frase).toContain("defeito mais repetido");
    expect(frase.indexOf("não puderam")).toBeLessThan(frase.indexOf("defeito mais repetido"));
  });

  it("aponta o responsável do defeito sistemático, não a nota", () => {
    const itens = auditarLoteLocal(entradas(["a", nfeErrada], ["b", nfeErrada]));
    const frase = vereditoDoLote(resumirLote(itens));
    expect(frase).toContain("ICMS dentro da base do IBS/CBS");
    // O nome técnico do padrão fica no catálogo; a frase fala a língua do
    // gestor, inclusive traduzindo o responsável (`motor_fiscal` → motor fiscal).
    expect(frase).toContain("motor de cálculo fiscal");
    expect(frase).not.toMatch(/motor_fiscal/);
    expect(frase).toMatch(/aponta para .+ e não para a nota/);
  });

  it("cita a divergência em reais quando existe", () => {
    const itens = auditarLoteLocal(entradas(["a", nfeErrada]));
    const frase = vereditoDoLote(resumirLote(itens));
    expect(frase).toMatch(/R\$ \d+,\d{2}/);
  });
});

describe("concordância com a API", () => {
  it("a tela e a API chegam ao mesmo emitente e à mesma divergência", async () => {
    const documentos = [
      { id: "a", xml: nfeErrada },
      { id: "b", xml: nfeErrada },
      { id: "c", xml: dpsDefeitos },
      { id: "d", xml: nfeCorreta },
    ];
    const itens = auditarLoteLocal(
      documentos.map((d) => ({ id: d.id, origem: `${d.id}.xml`, xml: d.xml })),
    );
    const local = resumirLote(itens);

    const resposta = await auditarLote(JSON.stringify({ documentos }));
    const api = JSON.parse(resposta.corpo) as {
      divergenciaTotal: { centavos: number };
      emitentes: Array<{ cnpj: string | null; divergenciaCentavos: number; documentos: number }>;
    };

    expect(api.divergenciaTotal.centavos).toBe(Number(local.divergenciaCentavos));
    expect(api.emitentes[0]!.cnpj).toBe(local.emitentes[0]!.cnpj);
    expect(api.emitentes[0]!.documentos).toBe(local.emitentes[0]!.documentos);
    expect(api.emitentes.length).toBe(local.emitentes.length);
  });
});
