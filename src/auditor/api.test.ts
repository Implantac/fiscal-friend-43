/**
 * TESTES DA API DE AUDITORIA
 *
 * Contrato observável pela softwarehouse: status, formato do corpo e a regra
 * de nunca confundir `esperadoSefaz` com `recalculadoLegal`.
 */

import { describe, expect, it } from "vitest";
import { atenderApiAuditoria, auditarRequisicao, extrairXmlDoCorpo } from "./api-handler";
import { derivarFamilia, VERSAO_CONTRATO } from "./api";
import { AMOSTRAS_TRANSPORTE } from "./amostras-transporte";
import { AMOSTRAS } from "./amostras";

const nfeComDefeito = AMOSTRAS.find((a) => a.id === "base-com-icms")!;
const xmlNfe = nfeComDefeito.gerar();

function requestJson(corpo: unknown): Request {
  return new Request("http://local/api/v1/auditoria", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(corpo),
  });
}

describe("POST /api/v1/auditoria", () => {
  it("audita NF-e e devolve o contrato versionado", async () => {
    const resposta = await atenderApiAuditoria(requestJson({ xml: xmlNfe }));
    expect(resposta.status).toBe(200);
    const corpo = JSON.parse(await resposta.text());
    expect(corpo.versaoContrato).toBe(VERSAO_CONTRATO);
    expect(corpo.documento.familia).toBe("nfe");
    expect(corpo.documento.modelo).toBe("55");
    expect(corpo.resumo.aprovada).toBe(false);
    expect(corpo.achados.length).toBeGreaterThan(0);
  });

  it("dinheiro sempre em centavos + texto (sem ambiguidade para quem integra)", async () => {
    const resposta = await atenderApiAuditoria(requestJson({ xml: xmlNfe }));
    const corpo = JSON.parse(await resposta.text());
    const risco = corpo.achados.find((a: { id: string }) => a.id.startsWith("BASE-UB16-10"));
    expect(risco.diferenca.centavos).toBe(-17170);
    expect(risco.diferenca.texto).toBe("R$ -171,70");
  });

  it("não devolve as linhas do XML (payload enxuto)", async () => {
    const resposta = await atenderApiAuditoria(requestJson({ xml: xmlNfe }));
    const corpo = JSON.parse(await resposta.text());
    expect(corpo.linhas).toBeUndefined();
  });

  it("aceita XML cru quando o Content-Type é application/xml", async () => {
    const resposta = await atenderApiAuditoria(
      new Request("http://local/api/v1/auditoria", {
        method: "POST",
        headers: { "content-type": "application/xml" },
        body: xmlNfe,
      }),
    );
    expect(resposta.status).toBe(200);
    const corpo = JSON.parse(await resposta.text());
    expect(corpo.documento.familia).toBe("nfe");
  });

  it("identifica CT-e e NFS-e pela raiz do XML", async () => {
    const cte = await auditarRequisicao({ xml: AMOSTRAS_TRANSPORTE.cteBaseErrada.xml });
    const cteCorpo = JSON.parse(cte.corpo);
    expect(cteCorpo.documento.familia).toBe("cte");

    const nfse = await auditarRequisicao({ xml: AMOSTRAS_TRANSPORTE.dpsBase2027.xml });
    const nfseCorpo = JSON.parse(nfse.corpo);
    expect(nfseCorpo.documento.familia).toBe("nfse");
  });

  it("DPS/NFSe não é acusada de chave ausente (a chave nasce na autorização)", async () => {
    const nfse = await auditarRequisicao({ xml: AMOSTRAS_TRANSPORTE.dpsCorreta.xml });
    const corpo = JSON.parse(nfse.corpo);
    expect(corpo.achados.map((a: { id: string }) => a.id)).not.toContain("ESTRUTURA-CHAVE-AUSENTE");
    expect(corpo.resumo.erros).toBe(0);
  });

  it("inclui o laudo em texto quando pedido", async () => {
    const resposta = await auditarRequisicao({ xml: xmlNfe, laudo: true });
    const corpo = JSON.parse(resposta.corpo);
    expect(corpo.laudoTexto).toContain("LAUDO DE AUDITORIA FISCAL");
  });

  it("laudo em PDF: o JSON carrega o arquivo em base64 válido", async () => {
    const resposta = await auditarRequisicao({ xml: xmlNfe, laudo: true, formatoLaudo: "pdf" });
    expect(resposta.status).toBe(200);
    // O handler entrega JSON; o binário é montado na rota. Antes desta
    // correção ele devolvia base64 com contentType application/pdf e o
    // cliente salvava um "PDF" ilegível.
    expect(resposta.contentType).toContain("application/json");
    const corpo = JSON.parse(resposta.corpo);
    expect(corpo.laudoPdf.formato).toBe("pdf");
    expect(corpo.laudoPdf.encoding).toBe("base64");
    const bytes = Buffer.from(corpo.laudoPdf.conteudo, "base64");
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(bytes.byteLength).toBeGreaterThan(1000);
    // Amostra `base-com-icms`: passa no autorizador e tem 1 risco — é o caso
    // que o PDF precisa mostrar, não um XML inválido.
    expect(corpo.veredito.riscos).toBeGreaterThan(0);
    expect(corpo.veredito.aprovada).toBe(false);
    expect(corpo.veredito.titulo.length).toBeGreaterThan(10);
    expect(resposta.headers?.["x-auditoria-erros"]).toBeDefined();
  });

  it("PDF emitido tem xref e EOF — o arquivo abre de verdade", async () => {
    const resposta = await auditarRequisicao({ xml: xmlNfe, laudo: true, formatoLaudo: "pdf" });
    const bytes = Buffer.from(JSON.parse(resposta.corpo).laudoPdf.conteudo, "base64");
    const texto = bytes.toString("latin1");
    expect(texto).toContain("startxref");
    expect(texto.trimEnd().endsWith("%%EOF")).toBe(true);
  });

  it("XML malformado devolve 400 com código estável", async () => {
    const resposta = await atenderApiAuditoria(requestJson({ xml: "<NFe><infNFe></NFe>" }));
    expect(resposta.status).toBe(400);
    const corpo = JSON.parse(await resposta.text());
    expect(corpo.erro.codigo).toBe("XML_INVALIDO");
  });

  it("método diferente de POST devolve 405", async () => {
    const resposta = await atenderApiAuditoria(new Request("http://local/api", { method: "GET" }));
    expect(resposta.status).toBe(405);
  });

  it("corpo sem XML deixa claro o formato esperado", () => {
    const { erro } = extrairXmlDoCorpo("{}", "application/json");
    expect(erro).toContain("Informe o XML");
    const cru = extrairXmlDoCorpo("nao é xml", "text/plain");
    expect(cru.erro).toContain("XML cru");
  });
});

describe("derivarFamilia", () => {
  it("resolve modelo quando a extração não marca o tipo", () => {
    expect(derivarFamilia("desconhecido", "57")).toBe("cte");
    expect(derivarFamilia("desconhecido", "67")).toBe("cte");
    expect(derivarFamilia("desconhecido", "nfse")).toBe("nfse");
    expect(derivarFamilia("nfe", "55")).toBe("nfe");
    expect(derivarFamilia("nfce", "65")).toBe("nfce");
    expect(derivarFamilia("desconhecido", null)).toBe("desconhecido");
  });
});
