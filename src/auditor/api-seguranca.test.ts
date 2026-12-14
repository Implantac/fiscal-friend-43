/**
 * TESTES DE INTEGRAÇÃO DO HANDLER: autenticação, limite, lote e saúde.
 *
 * Estes testes exercitam o `atenderApiAuditoria` como a Vercel faz — Request
 * Web API entrando, Response saindo — com o ambiente injetado, sem depender
 * de variável de ambiente no processo de teste.
 */

import { describe, expect, it } from "vitest";
import {
  atenderApiAuditoria,
  lerCorpoLimitado,
  LIMITE_CORPO_BYTES,
  MAXIMO_DOCUMENTOS_LOTE,
} from "./api-handler";
import { criarLimitador, lerTokens, sha256Hex } from "@/lib/api-auth";
import { AMOSTRAS_TRANSPORTE } from "./amostras-transporte";
import { AMOSTRAS } from "./amostras";

const xmlCte = AMOSTRAS_TRANSPORTE.cteBaseErrada.xml;
const xmlNfe = AMOSTRAS.find((a) => a.id === "base-com-icms")!.gerar();
const xmlQuebrado = "<NFe><infNFe></NFe>";

let contador = 0;
function configurarApi(): {
  env: Record<string, string>;
  limitador: ReturnType<typeof criarLimitador>;
} {
  contador += 1;
  return {
    env: { API_TOKENS: TOKENS, API_RATE_LIMIT: "1000" },
    limitador: criarLimitador({ maximo: 1000, janelaMs: 60_000 }),
  };
}

// Os hashes são calculados uma vez, no carregamento do módulo.
const TOKENS = await (async () => {
  const suporte = await sha256Hex("tok-suporte");
  const consulta = await sha256Hex("tok-consulta");
  return `suporte:${suporte}:auditar,laudo;consulta:${consulta}:auditar`;
})();

function pedido(
  caminho: string,
  corpo: string,
  init: { token?: string | null; metodo?: string; contentType?: string } = {},
): Request {
  const headers: Record<string, string> = { "content-type": init.contentType ?? "application/xml" };
  if (init.token) headers["authorization"] = `Bearer ${init.token}`;
  const init2: RequestInit = { method: init.metodo ?? "POST", headers };
  if (init.metodo !== "GET") init2.body = corpo;
  return new Request(`http://local${caminho}`, init2);
}

/**
 * Corpo JSON arbitrário: cada teste tipa o que lê. `unknown` obrigaria a
 * afirmar o tipo antes de cada acesso e encheria o teste de ruído.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function json(resposta: Response): Promise<any> {
  return JSON.parse(await resposta.text());
}

describe("health check", () => {
  it("GET /saude responde sem token e informa a configuração", async () => {
    const r = await atenderApiAuditoria(
      pedido("/api/v1/auditoria/saude", "", { metodo: "GET" }),
      configurarApi(),
    );
    expect(r.status).toBe(200);
    const corpo = await json(r);
    expect(corpo.ok).toBe(true);
    expect(corpo.autenticacao).toBe("obrigatoria");
    expect(corpo.versaoContrato).toBe("1.0");
    expect(corpo.versaoTabelas).toContain("NT 2025.002");
  });

  it("sem API_TOKENS, o health avisa que está aberta", async () => {
    const r = await atenderApiAuditoria(pedido("/api/v1/auditoria/saude", "", { metodo: "GET" }), {
      env: {},
      limitador: criarLimitador({ maximo: 60, janelaMs: 60_000 }),
    });
    const corpo = await json(r);
    expect(corpo.autenticacao).toBe("aberta");
  });

  it("configuração de token presente, mas inválida, falha fechada no health", async () => {
    const r = await atenderApiAuditoria(pedido("/api/v1/auditoria/saude", "", { metodo: "GET" }), {
      env: { API_TOKENS: "suporte:hash-invalido:auditar" },
      limitador: criarLimitador({ maximo: 60, janelaMs: 60_000 }),
    });
    const corpo = await json(r);
    expect(r.status).toBe(503);
    expect(corpo.ok).toBe(false);
    expect(corpo.autenticacao).toBe("obrigatoria");
    expect(corpo.erro.codigo).toBe("AUTENTICACAO_MAL_CONFIGURADA");
  });
});

describe("autenticação", () => {
  it("sem token devolve 401 com WWW-Authenticate", async () => {
    const r = await atenderApiAuditoria(pedido("/api/v1/auditoria", xmlCte), configurarApi());
    expect(r.status).toBe(401);
    expect(r.headers.get("www-authenticate")).toContain("Bearer");
    const corpo = await json(r);
    expect(corpo.erro.codigo).toBe("NAO_AUTORIZADO");
  });

  it("token inválido devolve 401", async () => {
    const r = await atenderApiAuditoria(
      pedido("/api/v1/auditoria", xmlCte, { token: "tok-errado" }),
      configurarApi(),
    );
    expect(r.status).toBe(401);
  });

  it("token válido audita normalmente e identifica quem chamou", async () => {
    const r = await atenderApiAuditoria(
      pedido("/api/v1/auditoria", xmlCte, { token: "tok-suporte" }),
      configurarApi(),
    );
    expect(r.status).toBe(200);
    expect(r.headers.get("x-identidade")).toBe("suporte");
    const corpo = await json(r);
    expect(corpo.documento.familia).toBe("cte");
  });

  it("sem autenticação configurada, a API continua aberta (piloto)", async () => {
    const r = await atenderApiAuditoria(pedido("/api/v1/auditoria", xmlCte), {
      env: {},
      limitador: criarLimitador({ maximo: 60, janelaMs: 60_000 }),
    });
    expect(r.status).toBe(200);
    expect(r.headers.get("x-identidade")).toBe("anonimo");
  });

  it("não abre a API se API_TOKENS foi definida, mas todos os tokens são inválidos", async () => {
    const r = await atenderApiAuditoria(pedido("/api/v1/auditoria", xmlCte), {
      env: { API_TOKENS: "suporte:hash-invalido:auditar" },
      limitador: criarLimitador({ maximo: 60, janelaMs: 60_000 }),
    });
    expect(r.status).toBe(503);
    const corpo = await json(r);
    expect(corpo.erro.codigo).toBe("AUTENTICACAO_MAL_CONFIGURADA");
  });

  it("todo pedido leva x-request-id (rastreio no log)", async () => {
    const r = await atenderApiAuditoria(pedido("/api/v1/auditoria", xmlCte), configurarApi());
    expect(r.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe("escopos", () => {
  it("token sem escopo laudo não gera PDF (403)", async () => {
    const corpo = JSON.stringify({ xml: xmlCte, laudo: true, formatoLaudo: "pdf" });
    const r = await atenderApiAuditoria(
      pedido("/api/v1/auditoria", corpo, {
        token: "tok-consulta",
        contentType: "application/json",
      }),
      configurarApi(),
    );
    expect(r.status).toBe(403);
    const dados = await json(r);
    expect(dados.erro.codigo).toBe("ESCOPO_INSUFICIENTE");
  });

  it("token com escopo laudo gera o PDF", async () => {
    const corpo = JSON.stringify({ xml: xmlCte, laudo: true, formatoLaudo: "pdf" });
    const r = await atenderApiAuditoria(
      pedido("/api/v1/auditoria", corpo, { token: "tok-suporte", contentType: "application/json" }),
      configurarApi(),
    );
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("application/pdf");
    // O corpo tem de ser o arquivo, não base64: o teste antigo só olhava o
    // header e deixou passar o bug do PDF corrompido.
    const bytes = new Uint8Array(await r.arrayBuffer());
    expect(Buffer.from(bytes.subarray(0, 5)).toString()).toBe("%PDF-");
    expect(r.headers.get("content-disposition")).toContain("attachment");
  });

  it("?formato=json devolve o PDF em base64 dentro do JSON", async () => {
    const corpo = JSON.stringify({ xml: xmlCte, laudo: true, formatoLaudo: "pdf" });
    const r = await atenderApiAuditoria(
      pedido("/api/v1/auditoria?formato=json", corpo, {
        token: "tok-suporte",
        contentType: "application/json",
      }),
      configurarApi(),
    );
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("application/json");
    const dados = await json(r);
    const bytes = Buffer.from(dados.laudoPdf.conteudo, "base64");
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("lote não entrega PDF nem com escopo (laudo é por documento)", async () => {
    const r = await atenderApiAuditoria(
      pedido(
        "/api/v1/auditoria/lote",
        JSON.stringify({ documentos: [{ id: "a", xml: xmlNfe, laudo: true }] }),
        { token: "tok-suporte", contentType: "application/json" },
      ),
      configurarApi(),
    );
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("application/json");
  });

  it("laudo em texto no JSON não exige o escopo de PDF", async () => {
    const corpo = JSON.stringify({ xml: xmlCte, laudo: true });
    const r = await atenderApiAuditoria(
      pedido("/api/v1/auditoria", corpo, {
        token: "tok-consulta",
        contentType: "application/json",
      }),
      configurarApi(),
    );
    expect(r.status).toBe(200);
    expect((await json(r)).laudoTexto).toContain("LAUDO DE AUDITORIA");
  });
});

describe("limite de requisições", () => {
  it("devolve 429 com Retry-After ao exceder", async () => {
    const limitador = criarLimitador({ maximo: 2, janelaMs: 60_000 });
    const env = { API_TOKENS: TOKENS };
    const pedir = () =>
      atenderApiAuditoria(pedido("/api/v1/auditoria", xmlCte, { token: "tok-suporte" }), {
        env,
        limitador,
      });

    expect((await pedir()).status).toBe(200);
    expect((await pedir()).status).toBe(200);
    const terceira = await pedir();
    expect(terceira.status).toBe(429);
    expect(Number(terceira.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(terceira.headers.get("x-ratelimit-remaining")).toBe("0");
    expect((await json(terceira)).erro.codigo).toBe("LIMITE_EXCEDIDO");
  });

  it("a cota é por token: o ERP não consome a cota do suporte", async () => {
    const limitador = criarLimitador({ maximo: 1, janelaMs: 60_000 });
    const env = { API_TOKENS: TOKENS };
    const pedirCom = (token: string) =>
      atenderApiAuditoria(pedido("/api/v1/auditoria", xmlCte, { token }), { env, limitador });

    expect((await pedirCom("tok-suporte")).status).toBe(200);
    expect((await pedirCom("tok-suporte")).status).toBe(429);
    expect((await pedirCom("tok-consulta")).status).toBe(200);
  });

  it("401 CONSUME a cota: flood de token inválido recebe 429, não 401 infinito", async () => {
    // Regressão do reordenamento: antes, a resposta401 saía antes de
    // `consumir()`, e brute-force/flood sem credencial era ilimitado.
    const limitador = criarLimitador({ maximo: 2, janelaMs: 60_000 });
    const env = { API_TOKENS: TOKENS };
    const pedir = () =>
      atenderApiAuditoria(pedido("/api/v1/auditoria", xmlCte, { token: "errado" }), {
        env,
        limitador,
      });

    const primeira = await pedir();
    expect(primeira.status).toBe(401);
    expect(primeira.headers.get("x-ratelimit-remaining")).toBe("1");
    expect((await pedir()).status).toBe(401);
    const terceira = await pedir();
    expect(terceira.status).toBe(429);
    expect((await json(terceira)).erro.codigo).toBe("LIMITE_EXCEDIDO");
  });

  it("modo piloto: a cota usa o ÚLTIMO hop do XFF — o primeiro é forjável", async () => {
    const limitador = criarLimitador({ maximo: 1, janelaMs: 60_000 });
    const pedir = (xff: string) =>
      atenderApiAuditoria(
        new Request("http://local/api/v1/auditoria", {
          method: "POST",
          headers: { "content-type": "application/xml", "x-forwarded-for": xff },
          body: xmlCte,
        }),
        { env: {}, limitador },
      );

    expect((await pedir("10.0.0.1, 1.2.3.4")).status).toBe(200);
    // Primeiro hop igual (forged), hop final diferente → cota diferente: só
    // o último hop é do proxy de confiança. Com chave no primeiro hop, este
    // segundo pedido estouraria a cota do atacante no IP da vítima.
    expect((await pedir("10.0.0.1, 5.6.7.8")).status).toBe(200);
    // Mesmo hop final de volta → estoura.
    expect((await pedir("9.9.9.9, 1.2.3.4")).status).toBe(429);
  });
});

describe("escopo de entrega e CORS", () => {
  it("OPTIONS não libera CORS — a API é server-to-server", async () => {
    const r = await atenderApiAuditoria(
      new Request("http://local/api/v1/auditoria", { method: "OPTIONS" }),
      configurarApi(),
    );
    expect(r.status).toBe(204);
    expect(r.headers.get("access-control-allow-origin")).toBeNull();
    expect(r.headers.get("allow")).toBe("POST, OPTIONS");
  });

  it("PDF em JSON (?formato=json) não duplica o laudo em texto", async () => {
    const corpo = JSON.stringify({ xml: xmlCte, laudo: true, formatoLaudo: "pdf" });
    const r = await atenderApiAuditoria(
      new Request("http://local/api/v1/auditoria?formato=json", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer tok-suporte" },
        body: corpo,
      }),
      configurarApi(),
    );
    expect(r.status).toBe(200);
    const d = await json(r);
    expect(d.laudoPdf.conteudo).toBeTruthy();
    // O campo antigo `texto` não existia; o que saía duplicado era `laudoTexto`.
    expect(d.laudoTexto).toBeUndefined();
  });
});

describe("lote", () => {
  const corpos = (docs: unknown[]) => JSON.stringify({ documentos: docs });

  it("audita vários documentos e separa os com problema", async () => {
    const r = await atenderApiAuditoria(
      pedido(
        "/api/v1/auditoria/lote",
        corpos([
          { id: "nota-1", xml: xmlNfe },
          { id: "nota-2", xml: xmlCte },
          { id: "nota-3", xml: xmlQuebrado },
        ]),
        { token: "tok-suporte", contentType: "application/json" },
      ),
      configurarApi(),
    );
    expect(r.status).toBe(200);
    const corpo = await json(r);
    expect(corpo.total).toBe(3);
    expect(corpo.sucesso).toBe(2);
    expect(corpo.falha).toBe(1);
    const resultados = corpo.resultados as Array<{
      id: string;
      status: number;
      erro?: { codigo: string };
    }>;
    expect(resultados.map((x) => x.id)).toEqual(["nota-1", "nota-2", "nota-3"]);
    const falho = resultados.find((x) => x.id === "nota-3")!;
    expect(falho.status).toBe(400);
    expect(falho.erro?.codigo).toBe("XML_INVALIDO");
  });

  it("soma a divergência tributária do lote (é o que o gestor olha)", async () => {
    const r = await atenderApiAuditoria(
      pedido(
        "/api/v1/auditoria/lote",
        corpos([
          { id: "a", xml: xmlNfe },
          { id: "b", xml: xmlCte },
        ]),
        { token: "tok-suporte", contentType: "application/json" },
      ),
      configurarApi(),
    );
    const corpo = await json(r);
    // NF-e: R$ 1,72 de impacto; CT-e: R$ 1,20.
    expect(corpo.divergenciaTotal.centavos).toBeGreaterThan(0);
    expect(corpo.divergenciaTotal.texto).toMatch(/^R\$/);
  });

  it("recusa lote vazio e lote acima do máximo, com mensagem clara", async () => {
    const vazio = await atenderApiAuditoria(
      pedido("/api/v1/auditoria/lote", corpos([]), {
        token: "tok-suporte",
        contentType: "application/json",
      }),
      configurarApi(),
    );
    expect(vazio.status).toBe(400);
    expect((await json(vazio)).erro.mensagem).toContain("ao menos um documento");

    const gigante = Array.from({ length: MAXIMO_DOCUMENTOS_LOTE + 1 }, (_, i) => ({
      id: `n${i}`,
      xml: xmlCte,
    }));
    const r = await atenderApiAuditoria(
      pedido("/api/v1/auditoria/lote", corpos(gigante), {
        token: "tok-suporte",
        contentType: "application/json",
      }),
      configurarApi(),
    );
    expect(r.status).toBe(400);
    expect((await json(r)).erro.mensagem).toContain(String(MAXIMO_DOCUMENTOS_LOTE));
  });

  it("agrupa por emitente e ordena pelo impacto (reincidência)", async () => {
    const r = await atenderApiAuditoria(
      pedido(
        "/api/v1/auditoria/lote",
        corpos([
          { id: "a", xml: xmlNfe },
          { id: "b", xml: xmlNfe },
          { id: "c", xml: xmlCte },
          { id: "d", xml: AMOSTRAS_TRANSPORTE.dpsDefeitosNt009.xml },
        ]),
        { token: "tok-suporte", contentType: "application/json" },
      ),
      configurarApi(),
    );
    const corpo = await json(r);
    // Três emitentes distintos: NF-e (11222333000181), CT-e (44555666000177)
    // e NFS-e (33444555000166). Agrupar CNPJs diferentes seria erro grave.
    expect(corpo.emitentes).toHaveLength(3);
    const emitente = corpo.emitentes[0];
    expect(emitente.cnpj).toBe("11222333000181");
    expect(emitente.documentos).toBe(2);
    expect(emitente.comErro).toBeGreaterThanOrEqual(0);
    // A mesma nota repetida tem que aparecer como reincidência do padrão.
    const base = (emitente.padroes as Array<{ id: string; ocorrencias: number }>).find(
      (p) => p.id === "PD-BASE-ICMS",
    )!;
    expect(base.ocorrencias).toBeGreaterThanOrEqual(2);
  });

  it("emitentes vêm ordenados do maior impacto para o menor", async () => {
    const r = await atenderApiAuditoria(
      pedido(
        "/api/v1/auditoria/lote",
        corpos([
          { id: "a", xml: xmlNfe },
          { id: "b", xml: AMOSTRAS_TRANSPORTE.dpsDefeitosNt009.xml },
        ]),
        { token: "tok-suporte", contentType: "application/json" },
      ),
      configurarApi(),
    );
    const corpo = await json(r);
    for (let i = 1; i < corpo.emitentes.length; i++) {
      expect(corpo.emitentes[i - 1].divergenciaCentavos).toBeGreaterThanOrEqual(
        corpo.emitentes[i].divergenciaCentavos,
      );
    }
  });

  it("lote não aceita XML cru (precisa de identificadores)", async () => {
    const r = await atenderApiAuditoria(
      pedido("/api/v1/auditoria/lote", xmlCte, { token: "tok-suporte" }),
      configurarApi(),
    );
    expect(r.status).toBe(400);
    expect((await json(r)).erro.codigo).toBe("CORPO_INVALIDO");
  });
});

describe("corpo com teto real de leitura", () => {
  it("lerCorpoLimitado devolve o texto quando cabe", async () => {
    const req = new Request("http://local/", { method: "POST", body: "<a/>" });
    await expect(lerCorpoLimitado(req, 100)).resolves.toBe("<a/>");
  });

  it("lerCorpoLimitado aborta stream que excede o teto (sem content-length)", async () => {
    const pedaco = new Uint8Array(200);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(pedaco);
        controller.close();
      },
    });
    const req = new Request("http://local/", {
      method: "POST",
      body: stream,
      // undici exige `duplex` para corpo em stream; o tipo padrão não declara.
      duplex: "half",
    } as RequestInit & { duplex: "half" });
    await expect(lerCorpoLimitado(req, 100)).resolves.toBeNull();
  });

  it("handler responde 413 para corpo acima de 5 MB", async () => {
    const corpoGrande = "<x>" + "a".repeat(LIMITE_CORPO_BYTES);
    const r = await atenderApiAuditoria(
      pedido("/api/v1/auditoria", corpoGrande, { token: "tok-suporte" }),
      configurarApi(),
    );
    expect(r.status).toBe(413);
    expect((await json(r)).erro.codigo).toBe("CORPO_MUITO_GRANDE");
  });
});
