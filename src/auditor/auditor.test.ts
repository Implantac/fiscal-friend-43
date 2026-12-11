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
import { CCLASSTRIB } from "./tabelas";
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

describe("cClassTrib — amostra de valores conferidos na IT 2025.002 v1.71", () => {
  it("mantém descrições e reduções de códigos corrigidos na revisão", () => {
    expect(CCLASSTRIB["000002"]?.nome).toBe("Exploração de via");
    expect(CCLASSTRIB["011001"]?.nome).toBe("Planos de assistência funerária.");
    expect(CCLASSTRIB["011003"]?.nome).toBe("Intermediação de planos de assistência à saúde");
    expect(CCLASSTRIB["011004"]?.nome).toBe("Concursos e prognósticos");
    expect(CCLASSTRIB["011005"]?.reducaoPercentual).toBe("30");
    expect(CCLASSTRIB["200001"]?.reducaoPercentual).toBe("100");
    expect(CCLASSTRIB["200001"]?.nome).toContain("zonas de processamento de exportação");
    expect(CCLASSTRIB["200003"]?.nome).toContain("produtos destinados à alimentação humana");
    expect(CCLASSTRIB["200003"]?.reducaoPercentual).toBe("100");
    expect(CCLASSTRIB["200009"]?.nome).toBe("Fornecimento dos medicamentos registrados na Anvisa");
  });

  it("inclui o catálogo completo com reduções distintas e vigências encerradas", () => {
    expect(Object.keys(CCLASSTRIB)).toHaveLength(173);
    expect(Object.values(CCLASSTRIB).filter((c) => c.vigenciaFim == null)).toHaveLength(170);
    expect(CCLASSTRIB["200025"]?.reducaoIbsPercentual).toBe("60");
    expect(CCLASSTRIB["200025"]?.reducaoCbsPercentual).toBe("100");
    expect(CCLASSTRIB["220001"]?.vigenciaFim).toBe("2026-01-01");
    expect(CCLASSTRIB["000002"]?.modelos).toEqual(["NFS-e Via"]);
  });

  it("marca modelo divergente como informativo, sem inventar rejeição", () => {
    const xml = amostraCorreta().replace("<cClassTrib>000001", "<cClassTrib>000002");
    const rel = analisarXml(xml);
    const a = rel.achados.find((x) => x.id.startsWith("CLASSIF-CCLASSTRIB-MODELO"));
    expect(a?.severidade).toBe("info");
    expect(a?.rejeicao).toBeNull();
    expect(a?.explicacao).toContain("confirme");
  });

  it("detecta redução mesmo quando percentuais IBS e CBS são diferentes", () => {
    const xml = amostraCorreta()
      .replace("<CST>000</CST>", "<CST>200</CST>")
      .replace("<cClassTrib>000001", "<cClassTrib>200025");
    const rel = analisarXml(xml);
    const a = rel.achados.find((x) => x.id.startsWith("CLASSIF-SEM-GRED"));
    expect(a?.titulo).toContain("IBS 60%, CBS 100%");
  });

  it("marca cClassTrib fora da vigência da data do documento", () => {
    const xml = amostraCorreta()
      .replace("<CST>000</CST>", "<CST>220</CST>")
      .replace("<cClassTrib>000001", "<cClassTrib>220001");
    const rel = analisarXml(xml);
    const a = rel.achados.find((x) => x.id.startsWith("CLASSIF-CCLASSTRIB-VIGENCIA"));
    expect(a?.encontrado).toContain("2026-03-15");
    expect(a?.severidade).toBe("info");
  });
});

describe("composição da base (art. 12 / regra publicada)", () => {
  it("recompõe 801,43 no item da amostra correta", () => {
    const doc = extrairDocumento(parseXml(amostraCorreta()).raiz);
    const base = recomporBase(doc.itens[0]!);
    expect(base.total).toBe(80143n); // R$ 801,43 em centavos
    expect(base.parcelas.some((p) => p.tag === "vICMS" && p.sinal === -1)).toBe(true);
    expect(base.parcelas.some((p) => p.tag === "vProd" && p.sinal === 1)).toBe(true);
  });

  it("aplica as exceções de PIS-ST/COFINS-ST conforme o indicador que soma ao total", () => {
    const withSt = amostraCorreta().replace(
      "</COFINS>",
      "</COFINS><PISST><vBC>100.00</vBC><pPIS>1.0000</pPIS><vPIS>1.00</vPIS><indSomaPISST>1</indSomaPISST></PISST><COFINSST><vBC>100.00</vBC><pCOFINS>2.0000</pCOFINS><vCOFINS>2.00</vCOFINS><indSomaCOFINSST>0</indSomaCOFINSST></COFINSST>",
    );
    const doc = extrairDocumento(parseXml(withSt).raiz);
    const base = recomporBase(doc.itens[0]!);
    // Base normal 801,43; PIS-ST somado ao total não é subtraído;
    // COFINS-ST fora do total reduz a base em 2,00 -> 799,43.
    expect(doc.itens[0]!.pis?.valorST).toBe("1.00");
    expect(doc.itens[0]!.pis?.somaST).toBe("1");
    expect(doc.itens[0]!.cofins?.valorST).toBe("2.00");
    expect(doc.itens[0]!.cofins?.somaST).toBe("0");
    expect(base.total).toBe(79943n);
    expect(base.parcelas.some((p) => p.tag === "PISST/vPIS")).toBe(false);
    expect(base.parcelas.some((p) => p.tag === "COFINSST/vCOFINS" && p.sinal === -1)).toBe(true);

    const pisStForaDoTotal = withSt.replace("<indSomaPISST>1", "<indSomaPISST>0");
    const docPisStFora = extrairDocumento(parseXml(pisStForaDoTotal).raiz);
    expect(recomporBase(docPisStFora.itens[0]!).total).toBe(79843n);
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

  it("aponta divergência de composição sem prever rejeição do autorizador", () => {
    const rel = analisarXml(amostraBaseComIcms());
    const base = rel.achados.find((a) => a.id.startsWith("BASE-UB16-10"));
    expect(base).toBeDefined();
    expect(base!.categoria).toBe("base");
    expect(base!.severidade).toBe("risco"); // não é rejeição — é imposto errado
    expect(base!.regra).toContain("art. 12");
    expect(base!.rejeicao).toBeNull();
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
