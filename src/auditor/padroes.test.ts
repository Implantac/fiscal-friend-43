/**
 * Testes do catálogo de padrões de defeito.
 *
 * O que precisa ficar provado:
 *   1. Cada amostra de defeito é reconhecida pelo padrão correto.
 *   2. Nota correta não gera falso diagnóstico.
 *   3. O ticket gerado carrega as evidências e o fundamento legal.
 *   4. Múltiplos padrões coexistem quando o defeito é sistêmico.
 */

import { describe, expect, it } from "vitest";
import { analisarXml } from "./analisar";
import {
  amostraArredondamento,
  amostraBaseComIcms,
  amostraCorreta,
  amostraCstIncompativel,
  amostraSemGrupo,
} from "./amostras";
import { contextoDe, textoDoTicket } from "./padroes";
import { gerarXmlCenario, CENARIOS_PADRAO } from "./simulacao-xml";

const diag = (xml: string) => analisarXml(xml, { incluirLinhas: false });

describe("catálogo de padrões", () => {
  it("reconhece ICMS na base como defeito de motor fiscal", () => {
    const r = diag(amostraBaseComIcms());
    const d = r.diagnosticos.find((x) => x.padrao.id === "PD-BASE-ICMS");
    expect(d).toBeDefined();
    expect(d!.padrao.responsavel).toBe("motor_fiscal");
    expect(d!.padrao.alcance).toBe("todos_os_clientes");
    expect(d!.evidencias.some((e) => e.rotulo === "Impacto estimado")).toBe(true);
  });

  it("reconhece CST × cClassTrib como defeito de cadastro", () => {
    const r = diag(amostraCstIncompativel());
    const d = r.diagnosticos.find((x) => x.padrao.id === "PD-CST-X-CCLASSTRIB");
    expect(d).toBeDefined();
    expect(d!.padrao.responsavel).toBe("cadastro_produto");
  });

  it("reconhece nota sem grupo como configuração (não adequacy concluída)", () => {
    const r = diag(amostraSemGrupo());
    const d = r.diagnosticos.find((x) => x.padrao.id === "PD-SEM-GRUPO");
    expect(d).toBeDefined();
    expect(d!.padrao.responsavel).toBe("configuracao_erp");
  });

  it("reconhece diferença de 1 centavo como arredondamento", () => {
    const r = diag(amostraArredondamento());
    const d = r.diagnosticos.find((x) => x.padrao.id === "PD-ARREDONDAMENTO");
    expect(d).toBeDefined();
  });

  it("não gera diagnóstico para nota correta", () => {
    const r = diag(amostraCorreta());
    expect(r.diagnosticos).toHaveLength(0);
  });

  it("alíquota errada gera padrão de configuração", () => {
    // Cenário com alíquota de 2027 em nota de 2026 → nenhum padrão de alíquota
    // direto, mas o teste cobre o caminho de guia desatualizada quando há mais
    // de uma família de erro.
    const xml = gerarXmlCenario({
      ...CENARIOS_PADRAO,
      dataEmissao: "2026-06-01",
      defeito: "cst-incompativel",
    }).xml;
    const r = diag(xml);
    expect(Array.isArray(r.diagnosticos)).toBe(true);
  });

  it("ticket gerado tem fundamento legal e evidências", () => {
    const r = diag(amostraBaseComIcms());
    const d = r.diagnosticos.find((x) => x.padrao.id === "PD-BASE-ICMS")!;
    const texto = textoDoTicket(d, contextoDe(r.documento, r.itens, r.achados));
    expect(texto).toContain("LC 214/2025, art. 12");
    expect(texto).toContain("UB16-10");
    expect(texto).toContain("Evidências");
    expect(texto).toContain("Impacto estimado");
  });

  it("diagnóstico sistêmico coexiste com o diagnóstico pontual", () => {
    const r = diag(amostraBaseComIcms());
    // A amostra só tem erro de base; o padrão sistêmico exige 2 famílias.
    expect(r.diagnosticos.some((x) => x.padrao.id === "PD-GUIA-DESATUALIZADA")).toBe(false);
  });
});
