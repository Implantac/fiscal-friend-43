import { describe, expect, it } from "vitest";
import { gerarMdfe, gerarNfe, gerarNfse } from "./documento-saida";
import { preValidarXml } from "./pre-validacao";
import { clientes, produtos } from "./cadastros";

const produto = produtos[0]!;
const clienteSP = clientes.find((c) => c.uf === "SP")!;

function xmlNfe() {
  return gerarNfe({
    modelo: "55",
    natureza: "Venda",
    itens: [{ produto, quantidade: 3, preco: 10.33, desconto: 0 }],
    frete: 0,
    cliente: clienteSP,
  }).xml;
}

describe("pré-validação do XML simulado", () => {
  it("NF-e gerada é analisável e a contagem fecha com os achados", () => {
    const r = preValidarXml(xmlNfe());
    expect(r.suportavel).toBe(true);
    const soma =
      r.porSeveridade.erro + r.porSeveridade.risco + r.porSeveridade.alerta + r.porSeveridade.info;
    expect(soma).toBe(r.total);
    expect(r.veredito).toBe(r.total === 0 ? "limpo" : "divergente");
    // A saída do simulador não tem grupo IBS/CBS — o laboratório (UB12-10)
    // precisa apontar isso para o usuário ver o delta da reforma tributária.
    expect(r.total).toBeGreaterThan(0);
    expect(r.porSeveridade.erro + r.porSeveridade.risco).toBeGreaterThan(0);
    expect(r.achados.length).toBeGreaterThan(0);
    expect(r.achados.length).toBeLessThanOrEqual(8);
  });

  it("achados chegam ordenados por severidade e com a regra, quando existe", () => {
    const r = preValidarXml(xmlNfe());
    const ordem = { erro: 0, risco: 1, alerta: 2, info: 3 } as const;
    for (let i = 1; i < r.achados.length; i++) {
      expect(ordem[r.achados[i]!.severidade]).toBeGreaterThanOrEqual(
        ordem[r.achados[i - 1]!.severidade],
      );
    }
    for (const a of r.achados) {
      expect(a.id).toBeTruthy();
      expect(a.titulo).toBeTruthy();
    }
  });

  it("NFS-e (DPS) também é analisável", () => {
    const { xml } = gerarNfse({
      cliente: clienteSP,
      valor: 1000,
      aliquotaIss: 5,
      deducoes: 0,
      descricao: "Serviço de consultoria",
      issRetido: false,
    });
    const r = preValidarXml(xml);
    expect(r.suportavel).toBe(true);
    expect(["limpo", "divergente"]).toContain(r.veredito);
  });

  it("MDF-e declara indisponibilidade em vez de dizer 'limpo'", () => {
    const { xml } = gerarMdfe({
      documentos: [
        {
          tipo: "NF-e",
          chave: "35260712345678000199550010000123451234567890",
          destino: "São Paulo/SP",
          valor: 100,
          peso: 10,
        },
      ],
      reboques: [],
      ufInicio: "SP",
      ufFim: "SP",
      percurso: [],
    });
    const r = preValidarXml(xml);
    expect(r.suportavel).toBe(false);
    expect(r.veredito).toBe("indisponivel");
    expect(r.total).toBe(0);
    expect(r.motivo).toContain("MDF-e");
  });

  it("XML ilegível vira indisponibilidade com a mensagem do parser", () => {
    const r = preValidarXml("<NFe><infNFe></NFe>");
    expect(r.veredito).toBe("indisponivel");
    expect(r.motivo).toContain("não pôde ser analisado");
  });
});
