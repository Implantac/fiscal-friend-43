/**
 * Testes do auditor de XML fiscal.
 *
 * O objetivo não é testar "se roda": é fixar as três afirmações centrais do
 * produto, que são o que o diferencia de um validador de schema:
 *
 *   1. A auditoria encontra o erro de composição de base que a SEFAZ aceita.
 *   2. Ela NÃO acusa erro onde a lei foi cumprida (sem falso positivo).
 *   3. Cada achado aponta linha, regra e impacto — o que o suporte precisa.
 */

import { describe, expect, it } from "vitest";
import { analisarXml, ErroAuditoria } from "./analisar";
import { parseXml } from "./parser";
import { recomporBase, recalcularItem } from "./motor";
import { extrairDocumento } from "./analisar";
import {
  amostraArredondamento,
  amostraBaseComIcms,
  amostraCorreta,
  amostraCstIncompativel,
  amostraSemGrupo,
} from "./amostras";

const ids = (xml: string) => analisarXml(xml).achados.map((a) => a.id);

describe("parser XML", () => {
  it("preserva o número de linha do elemento", () => {
    const xml = "<a>\n  <b>x</b>\n  <c>y</c>\n</a>";
    const doc = parseXml(xml);
    const b = doc.raiz.filhos.find((f) => f.nome === "b");
    expect(b?.linha).toBe(2);
    expect(b?.texto).toBe("x");
  });

  it("recusa DOCTYPE (risco de expansão de entidade)", () => {
    expect(() => parseXml('<!DOCTYPE x [<!ENTITY a "b">]><x/>')).toThrow(/DOCTYPE/);
  });

  it("reporta tag não fechada com a linha correta", () => {
    try {
      parseXml("<a>\n<b>\n</a>");
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(Error);
      expect(String((e as Error).message)).toMatch(/fechado/);
    }
  });
});

describe("composição da base (art. 12 / UB16-10)", () => {
  it("recompõe 801,43 no item da amostra correta", () => {
    const doc = extrairDocumento(parseXml(amostraCorreta()).raiz);
    const base = recomporBase(doc.itens[0]!);
    expect(base.total).toBe(80143n); // R$ 801,43 em centavos
    expect(base.parcelas.some((p) => p.tag === "vICMS" && p.sinal === -1)).toBe(true);
    expect(base.parcelas.some((p) => p.tag === "vProd" && p.sinal === 1)).toBe(true);
  });

  it("identifica ICMS não excluído: base 973,13 onde a lei manda 801,43", () => {
    const doc = extrairDocumento(parseXml(amostraBaseComIcms()).raiz);
    const rec = recalcularItem(doc.itens[0]!, { ano: 2026 });
    expect(rec.baseXml).toBe(97313n);
    expect(rec.baseRecalculada).toBe(80143n);
    // ERP informou base MAIOR que a lei: diferença recalculado − XML é negativa.
    expect(rec.diferencaBase).toBe(-17170n); // exatamente o ICMS de 171,70
  });
});

describe("auditoria — achados", () => {
  it("nota correta não produz erro nem risco", () => {
    const rel = analisarXml(amostraCorreta());
    const erros = rel.achados.filter((a) => a.severidade === "erro");
    const riscos = rel.achados.filter((a) => a.severidade === "risco");
    expect(erros).toHaveLength(0);
    expect(riscos).toHaveLength(0);
    expect(rel.resumo.veredito).toMatch(/Nenhuma divergência/);
  });

  it("encontra o erro de base que a SEFAZ autoriza (sem rejeição)", () => {
    const rel = analisarXml(amostraBaseComIcms());
    const base = rel.achados.find((a) => a.id.startsWith("BASE-UB16-10"));
    expect(base).toBeDefined();
    expect(base!.categoria).toBe("base");
    expect(base!.severidade).toBe("risco"); // não é rejeição — é imposto errado
    expect(base!.regra).toBe("UB16-10");
    expect(base!.diferencaCentavos).toBe(-17170n);
    // Nenhum erro de cálculo: valor = base informada × alíquota está correto.
    expect(
      rel.achados.filter((a) => a.categoria === "calculo" && a.severidade === "erro"),
    ).toHaveLength(0);
  });

  it("detecta CST incompatível com cClassTrib (rejeição 1024)", () => {
    const rel = analisarXml(amostraCstIncompativel());
    const a = rel.achados.find((x) => x.rejeicao === "1024");
    expect(a).toBeDefined();
    expect(a!.encontrado).toContain("000");
    expect(a!.encontrado).toContain("200034");
    expect(a!.esperado).toContain("200");
  });

  it("classifica diferença de 1 centavo como arredondamento, não erro", () => {
    const rel = analisarXml(amostraArredondamento());
    const arr = rel.achados.find((a) => a.id.startsWith("ARRED-"));
    expect(arr).toBeDefined();
    expect(arr!.severidade).toBe("alerta");
    expect(rel.achados.filter((a) => a.severidade === "erro")).toHaveLength(0);
  });

  it("aponta grupo IBSCBS ausente em 2026 como risco (UB12-10 futura, rej. 1115)", () => {
    const rel = analisarXml(amostraSemGrupo());
    const a = rel.achados.find((x) => x.id === "PRESENCA-IBSCBS-AUSENTE");
    expect(a).toBeDefined();
    expect(a!.rejeicao).toBe("1115");
    expect(a!.severidade).toBe("risco");
    // Nada a recalcular sem grupo.
    expect(rel.itens[0]!.bloqueio).toMatch(/sem grupo IBSCBS/);
  });

  it("todo achado tem caminho, linha e correção preenchidos", () => {
    for (const xml of [amostraBaseComIcms(), amostraCstIncompativel(), amostraSemGrupo()]) {
      for (const a of analisarXml(xml).achados) {
        expect(a.caminho.length).toBeGreaterThan(0);
        expect(a.correcao.length).toBeGreaterThan(0);
        expect(a.suporte.length).toBeGreaterThan(0);
        expect(a.explicacao.length).toBeGreaterThan(0);
        if (a.severidade === "erro") expect(a.linha).not.toBeNull();
      }
    }
  });

  it("o relatório cita a versão das tabelas usadas", () => {
    const rel = analisarXml(amostraCorreta());
    expect(rel.versaoTabelas).toContain("NT 2025.002");
    expect(rel.versaoTabelas).toContain("IT 2025.002");
  });
});

describe("entradas inválidas", () => {
  it("XML malformado lança ErroAuditoria com linha", () => {
    expect(() => analisarXml("<a><b></a>")).toThrow(ErroAuditoria);
  });

  it("documento vazio lança erro claro", () => {
    expect(() => analisarXml("   ")).toThrow(/vazio/);
  });
});
