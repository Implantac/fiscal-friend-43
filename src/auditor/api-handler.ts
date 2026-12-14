/**
 * HANDLER HTTP DA API DE AUDITORIA — /api/v1/auditoria
 *
 * Contrato pensado para o ERP da softwarehouse:
 *
 *   POST /api/v1/auditoria
 *   Authorization: Bearer <token>          (obrigatório quando API_TOKENS existe)
 *   Content-Type: application/xml | text/xml | application/json
 *   { "xml": "<nfeProc>…", "laudo": true, "marca": "Softwarehouse XYZ" }
 *
 *   → 200 RelatorioApi (ver src/auditor/api.ts)
 *   → 400 XML malformado / corpo inválido (com `erro.linha` quando aplicável)
 *   → 401 sem token ou token inválido (quando autenticação está ligada)
 *   → 405 método não permitido
 *   → 413 corpo acima de 5 MB
 *   → 429 excesso de requisições (cabeçalho Retry-After)
 *
 * Endpoints:
 *   POST /api/v1/auditoria          audita UM documento
 *   POST /api/v1/auditoria/lote     audita vários (até 50) em uma chamada
 *   GET  /api/v1/auditoria/saude    estado do serviço e da configuração
 *
 * O handler é puro em relação ao framework (Recebe Request, devolve Response),
 * para poder ser testado sem servidor.
 */

import { z } from "zod";
import { analisarXml } from "./analisar";
import { relatorioParaApi, VERSAO_CONTRATO, type RelatorioApi } from "./api";
import { gerarLaudoPdfBase64, laudoEmTexto } from "./laudo-pdf";
import {
  autenticar,
  criarLimitador,
  lerConfiguracaoLimite,
  lerTokens,
  temEscopo,
  type IdentidadeApi,
  type OpcoesLimitador,
} from "@/lib/api-auth";
import { VERSAO_TABELAS } from "./tabelas";

export const LIMITE_CORPO_BYTES = 5_000_000;
export const MAXIMO_DOCUMENTOS_LOTE = 50;

/**
 * Lê o corpo com teto real de bytes, declarado ou não.
 *
 * A checagem de `content-length` é o caminho rápido, mas um corpo chunked (ou
 * um header mentiroso) passaria por ela — e `request.text()` lê TUDO em
 * memória antes de qualquer comparação. Aqui o stream é consumido com aborto
 * progressivo: passou de `maximoBytes`, cancela e devolve `null`. Protege
 * mesmo com token vazado (a leitura acontece pós-autenticação).
 */
export async function lerCorpoLimitado(
  request: Request,
  maximoBytes: number,
): Promise<string | null> {
  const stream = request.body;
  if (!stream) return "";
  const leitor = stream.getReader();
  const pedacos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > maximoBytes) {
      try {
        await leitor.cancel();
      } catch {
        // stream já encerrado — nada a fazer
      }
      return null;
    }
    pedacos.push(value);
  }
  const buffer = new Uint8Array(total);
  let deslocamento = 0;
  for (const pedaco of pedacos) {
    buffer.set(pedaco, deslocamento);
    deslocamento += pedaco.byteLength;
  }
  return new TextDecoder().decode(buffer);
}

/** Versão do serviço, exposta no health check. */
export const VERSAO_SERVICO = "1.3.1";

export interface RequisicaoAuditoria {
  xml: string;
  incluirItens?: boolean;
  laudo?: boolean;
  marca?: string;
  formatoLaudo?: "texto" | "pdf";
}

export interface RespostaAuditoria {
  status: number;
  contentType: string;
  /**
   * JSON em texto. No modo `formatoLaudo: "pdf"` o corpo é o **JSON do laudo
   * com o campo `laudoPdf`** (base64), e não o binário: o handler é testado
   * sem servidor e não carrega bytes. A rota decodifica para `application/pdf`.
   */
  corpo: string;
  headers?: Record<string, string>;
}

const corpoSchema = z.object({
  // Sem mínimo aqui: XML curto ainda chega ao analisador e o erro correto é
  // XML_INVALIDO (com a linha), não CORPO_INVALIDO.
  xml: z.string().min(1, "Informe o XML do documento no campo `xml`."),
  incluirItens: z.boolean().optional(),
  laudo: z.boolean().optional(),
  marca: z.string().max(120).optional(),
  formatoLaudo: z.enum(["texto", "pdf"]).optional(),
});

const loteSchema = z.object({
  documentos: z
    .array(
      z.object({
        id: z.string().max(120).optional(),
        xml: z.string().min(1, "Cada documento precisa do campo `xml`."),
        laudo: z.boolean().optional(),
        marca: z.string().max(120).optional(),
      }),
    )
    .min(1, "Envie ao menos um documento.")
    .max(MAXIMO_DOCUMENTOS_LOTE, `Máximo de ${MAXIMO_DOCUMENTOS_LOTE} documentos por lote.`),
  incluirItens: z.boolean().optional(),
});

function json(
  status: number,
  corpo: unknown,
  headers: Record<string, string> = {},
): RespostaAuditoria {
  return {
    status,
    contentType: "application/json; charset=utf-8",
    corpo: JSON.stringify(corpo, null, 2),
    headers,
  };
}

function erroJson(
  status: number,
  codigo: string,
  mensagem: string,
  extra: Record<string, unknown> = {},
  headers: Record<string, string> = {},
) {
  return json(
    status,
    {
      erro: { codigo, mensagem, ...extra },
      versaoContrato: VERSAO_CONTRATO,
      geradoEm: new Date().toISOString(),
    },
    headers,
  );
}

/** Aceita JSON (`{xml}`) ou XML cru no corpo. */
export function extrairXmlDoCorpo(
  corpo: string,
  contentType: string,
): { xml?: string; erro?: string } {
  const tipo = contentType.toLowerCase();
  if (tipo.includes("json")) {
    let dados: unknown;
    try {
      dados = JSON.parse(corpo);
    } catch {
      return { erro: "JSON inválido no corpo da requisição." };
    }
    const resultado = corpoSchema.safeParse(dados);
    if (!resultado.success) {
      const mensagens = resultado.error.issues.map((i) => {
        const ausente = i.code === "invalid_type" && i.path[0] === "xml";
        const vazio = i.code === "too_small";
        return ausente || vazio ? "Informe o XML do documento no campo `xml`." : i.message;
      });
      return { erro: [...new Set(mensagens)].join(" ") };
    }
    return { xml: resultado.data.xml };
  }
  const semEspaco = corpo.trim();
  if (!semEspaco.startsWith("<")) {
    return { erro: 'Envie o XML cru (Content-Type application/xml) ou JSON {"xml": "..."}.' };
  }
  return { xml: corpo };
}

function extrairOpcoes(corpo: string, contentType: string): Omit<RequisicaoAuditoria, "xml"> {
  if (!contentType.toLowerCase().includes("json")) return {};
  try {
    const dados = corpoSchema.safeParse(JSON.parse(corpo));
    if (!dados.success) return {};
    const opcoes: Omit<RequisicaoAuditoria, "xml"> = {};
    if (dados.data.incluirItens !== undefined) opcoes.incluirItens = dados.data.incluirItens;
    if (dados.data.laudo !== undefined) opcoes.laudo = dados.data.laudo;
    if (dados.data.marca !== undefined) opcoes.marca = dados.data.marca;
    if (dados.data.formatoLaudo !== undefined) opcoes.formatoLaudo = dados.data.formatoLaudo;
    return opcoes;
  } catch {
    return {};
  }
}

/**
 * Executa a auditoria a partir de uma requisição já lida.
 * Separada do framework para permitir teste unitário e reuso por CLI.
 */
export async function auditarRequisicao(req: RequisicaoAuditoria): Promise<RespostaAuditoria> {
  let relatorio;
  try {
    // A API não devolve linhas do XML (payload enxuto para o ERP).
    relatorio = analisarXml(req.xml, { incluirLinhas: false });
  } catch (erro) {
    const linha =
      erro instanceof Error && "linha" in erro ? (erro as { linha: number | null }).linha : null;
    return erroJson(400, "XML_INVALIDO", erro instanceof Error ? erro.message : "XML inválido.", {
      linha,
    });
  }

  let laudoTexto: string | null = null;
  if (req.laudo) laudoTexto = laudoEmTexto(relatorio);

  const payload = relatorioParaApi(relatorio, laudoTexto);
  payload.documento.familia = derivarFamiliaDaRaiz(req.xml, payload.documento.familia);

  // PDF do laudo. O handler devolve o PDF em base64 dentro do JSON (não o
  // binário): quem tem JSON parseia, e a rota HTTP decodifica para o arquivo.
  // A versão anterior devolvia base64 com Content-Type `application/pdf` — o
  // cliente baixava um "PDF" que era texto base64, ilegível.
  if (req.laudo && req.formatoLaudo === "pdf") {
    const base64 = await gerarLaudoPdfBase64(relatorio, {
      ...(req.marca !== undefined ? { marca: req.marca } : {}),
      incluirTicket: true,
    });
    // `RelatorioApi` não tem `texto` — o campo é `laudoTexto`. A destruturação
    // antiga removia um campo inexistente e deixava o laudo inteiro duplicado
    // dentro do JSON junto do PDF (`laudoPdf`).
    const { laudoTexto: _laudo, ...semTexto } = payload;
    return json(
      200,
      {
        ...semTexto,
        laudoPdf: {
          formato: "pdf",
          encoding: "base64",
          bytes: Math.floor((base64.length * 3) / 4),
          conteudo: base64,
        },
        veredito: {
          titulo: relatorio.resumo.veredito,
          aprovada: relatorio.resumo.erros === 0 && relatorio.resumo.riscos === 0,
          erros: relatorio.resumo.erros,
          riscos: relatorio.resumo.riscos,
        },
      },
      {
        "x-auditoria-veredito": encodeURIComponent(relatorio.resumo.veredito),
        "x-auditoria-erros": String(relatorio.resumo.erros),
        "x-auditoria-riscos": String(relatorio.resumo.riscos),
        "x-auditoria-contrato": VERSAO_CONTRATO,
      },
    );
  }

  if (req.incluirItens === false) {
    payload.itens = [];
  }

  return json(200, payload satisfies RelatorioApi);
}

/* ----------------------------------------------------------------- lote */

export interface ItemLote {
  id: string | null;
  status: number;
  relatorio: RelatorioApi | null;
  erro: { codigo: string; mensagem: string } | null;
}

/** Reincidência por emitente — o que o gestor da softwarehouse usa para priorizar. */
export interface ResumoEmitente {
  cnpj: string | null;
  nome: string | null;
  documentos: number;
  comErro: number;
  comRisco: number;
  divergenciaCentavos: number;
  /** Padrões de defeito reconhecidos neste emitente, com a contagem. */
  padroes: { id: string; nome: string; ocorrencias: number }[];
}

export interface RespostaLote {
  versaoContrato: string;
  versaoTabelas: string;
  geradoEm: string;
  total: number;
  sucesso: number;
  falha: number;
  /** Soma das divergências dos documentos auditados com sucesso. */
  divergenciaTotal: { centavos: number; texto: string };
  resultados: ItemLote[];
  /** Ranking por emitente, do maior impacto para o menor. */
  emitentes: ResumoEmitente[];
}

/**
 * Audita um lote. Um documento inválido não derruba o lote: ele vem com
 * `status: 400` e o erro, para o ERP reprocessar só os problemáticos.
 */
export async function auditarLote(corpo: string): Promise<RespostaAuditoria> {
  let dados: unknown;
  try {
    dados = JSON.parse(corpo);
  } catch {
    return erroJson(400, "CORPO_INVALIDO", 'Envie JSON {"documentos": [{"id": "…", "xml": "…"}]}.');
  }
  const parseado = loteSchema.safeParse(dados);
  if (!parseado.success) {
    return erroJson(400, "CORPO_INVALIDO", parseado.error.issues.map((i) => i.message).join(" "));
  }

  const resultados: ItemLote[] = [];
  let divergenciaTotal = 0;
  const porEmitente = new Map<
    string,
    ResumoEmitente & { _padroes: Map<string, { nome: string; n: number }> }
  >();

  for (const doc of parseado.data.documentos) {
    const resposta = await auditarRequisicao({
      xml: doc.xml,
      ...(doc.laudo !== undefined ? { laudo: doc.laudo } : {}),
      ...(doc.marca !== undefined ? { marca: doc.marca } : {}),
      ...(parseado.data.incluirItens !== undefined
        ? { incluirItens: parseado.data.incluirItens }
        : {}),
    });
    if (resposta.status === 200 && resposta.contentType.includes("json")) {
      const relatorio = JSON.parse(resposta.corpo) as RelatorioApi;
      divergenciaTotal += relatorio.resumo.divergenciaTributaria.centavos;
      resultados.push({ id: doc.id ?? null, status: 200, relatorio, erro: null });

      // Acumula reincidência: mesma base de clientes tende a repetir o defeito.
      const cnpj = relatorio.documento.emitente.cnpj ?? "(sem CNPJ)";
      const atual =
        porEmitente.get(cnpj) ??
        ({
          cnpj: relatorio.documento.emitente.cnpj,
          nome: relatorio.documento.emitente.nome,
          documentos: 0,
          comErro: 0,
          comRisco: 0,
          divergenciaCentavos: 0,
          padroes: [],
          _padroes: new Map<string, { nome: string; n: number }>(),
        } as ResumoEmitente & { _padroes: Map<string, { nome: string; n: number }> });
      atual.documentos += 1;
      if (relatorio.resumo.erros > 0) atual.comErro += 1;
      if (relatorio.resumo.riscos > 0) atual.comRisco += 1;
      atual.divergenciaCentavos += relatorio.resumo.divergenciaTributaria.centavos;
      for (const d of relatorio.diagnosticos) {
        const anterior = atual._padroes.get(d.id) ?? { nome: d.nome, n: 0 };
        anterior.n += 1;
        atual._padroes.set(d.id, anterior);
      }
      porEmitente.set(cnpj, atual);
    } else {
      const corpoErro = safeJson(resposta.corpo);
      const erro =
        (corpoErro?.["erro"] as { codigo?: string; mensagem?: string } | undefined) ?? undefined;
      resultados.push({
        id: doc.id ?? null,
        status: resposta.status,
        relatorio: null,
        erro: {
          codigo: erro?.codigo ?? "XML_INVALIDO",
          mensagem: erro?.mensagem ?? "Documento não pôde ser auditado.",
        },
      });
    }
  }

  const falha = resultados.filter((r) => r.status !== 200).length;
  const lote: RespostaLote = {
    versaoContrato: VERSAO_CONTRATO,
    versaoTabelas: `${VERSAO_TABELAS.leiaute} · ${VERSAO_TABELAS.informeTecnico}`,
    geradoEm: new Date().toISOString(),
    total: resultados.length,
    sucesso: resultados.length - falha,
    falha,
    divergenciaTotal: {
      centavos: divergenciaTotal,
      texto: `R$ ${formatarCentavos(divergenciaTotal)}`,
    },
    resultados,
    emitentes: [...porEmitente.values()]
      .map(({ _padroes, ...resto }) => ({
        ...resto,
        padroes: [..._padroes.entries()]
          .map(([id, v]) => ({ id, nome: v.nome, ocorrencias: v.n }))
          .sort((a, b) => b.ocorrencias - a.ocorrencias),
      }))
      .sort((a, b) => b.divergenciaCentavos - a.divergenciaCentavos || b.documentos - a.documentos),
  };
  return json(200, lote);
}

function safeJson(texto: string): Record<string, unknown> | null {
  try {
    return JSON.parse(texto) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function formatarCentavos(centavos: number): string {
  const negativo = centavos < 0;
  const abs = Math.abs(centavos);
  const reais = Math.floor(abs / 100).toLocaleString("pt-BR");
  const resto = String(abs % 100).padStart(2, "0");
  return `${negativo ? "-" : ""}${reais},${resto}`;
}

/* ---------------------------------------------------------------- saúde */

export interface SaudeServico {
  ok: boolean;
  servico: string;
  versaoServico: string;
  versaoContrato: string;
  versaoTabelas: string;
  autenticacao: "obrigatoria" | "aberta";
  limitePorMinuto: number;
  geradoEm: string;
}

export function montarSaude(tokensConfigurados: boolean, limite: number): SaudeServico {
  return {
    ok: true,
    servico: "fiscal-friend-43/auditoria",
    versaoServico: VERSAO_SERVICO,
    versaoContrato: VERSAO_CONTRATO,
    versaoTabelas: `${VERSAO_TABELAS.leiaute} · ${VERSAO_TABELAS.informeTecnico}`,
    autenticacao: tokensConfigurados ? "obrigatoria" : "aberta",
    limitePorMinuto: limite,
    geradoEm: new Date().toISOString(),
  };
}

/* ---------------------------------------------------------- orquestração */

export interface OpcoesHandler {
  /** Injetável nos testes; em produção lê `process.env` do runtime. */
  env?: Record<string, string | undefined>;
  limitador?: ReturnType<typeof criarLimitador>;
  /** Injetável para teste do request-id. */
  gerarId?: () => string;
}

/**
 * O limitador padrão é guardado por configuração (máximo + janela). Um único
 * global impediria mudar `API_RATE_LIMIT` sem reciclar o processo — e já
 * mascarou a configuração durante o desenvolvimento.
 */
const limitadoresPorConfiguracao = new Map<string, ReturnType<typeof criarLimitador>>();

function limitadorDe(opcoes: OpcoesHandler, limite: OpcoesLimitador) {
  if (opcoes.limitador) return opcoes.limitador;
  const chave = `${limite.maximo}:${limite.janelaMs}`;
  const existente = limitadoresPorConfiguracao.get(chave);
  if (existente) return existente;
  const novo = criarLimitador(limite);
  limitadoresPorConfiguracao.set(chave, novo);
  return novo;
}

/**
 * IP para a chave de rate limit quando não há token.
 *
 * Usa o **último** hop de `x-forwarded-for`: o primeiro é controlável pelo
 * cliente (ele pode prependar qualquer coisa), e o último é acrescentado pelo
 * proxy de confiança (Vercel). Em deploy sem proxy, o header simples é o
 * próprio valor.
 */
function ipConfiavel(request: Request): string {
  const xff = request.headers.get("x-forwarded-for");
  if (!xff) return "desconhecido";
  const hops = xff
    .split(",")
    .map((h) => h.trim())
    .filter(Boolean);
  return hops[hops.length - 1] ?? "desconhecido";
}

function novoRequestId(opcoes: OpcoesHandler): string {
  if (opcoes.gerarId) return opcoes.gerarId();
  const aleatorio = globalThis.crypto?.randomUUID?.();
  return aleatorio ?? `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function comHeadersComuns(
  resposta: RespostaAuditoria,
  extras: Record<string, string>,
  bytesPdf = false,
): Response {
  const base = respostaHttp(resposta, bytesPdf);
  const headers = new Headers(base.headers);
  headers.set("cache-control", "no-store");
  for (const [k, v] of Object.entries(extras)) headers.set(k, v);
  return new Response(base.body, { status: base.status, headers });
}

/** Entrada do route handler do TanStack Start (Web Request/Response). */
/**
 * Converte o resultado do handler em `Response` HTTP.
 *
 * O handler é string-only (roda em teste sem servidor). O único caso em que
 * string não basta é o PDF: o JSON traz `laudoPdf.conteudo` em base64 e aqui
 * ele vira bytes de verdade, com `Content-Disposition` para o cliente salvar
 * o arquivo em vez de abrir no navegador.
 */
function respostaHttp(resultado: RespostaAuditoria, bytesPdf: boolean): Response {
  if (bytesPdf) {
    const dados = JSON.parse(resultado.corpo) as {
      laudoPdf?: { conteudo?: string };
      documento?: { chave?: string | null; modelo?: string | null };
    };
    const b64 = dados.laudoPdf?.conteudo;
    if (b64) {
      const binario = Buffer.from(b64, "base64");
      const nome = `laudo-${dados.documento?.chave ?? dados.documento?.modelo ?? "auditoria"}.pdf`;
      return new Response(new Uint8Array(binario), {
        status: resultado.status,
        headers: {
          "content-type": "application/pdf",
          "content-disposition": `attachment; filename="${nome}"`,
          "content-length": String(binario.byteLength),
          ...(resultado.headers ?? {}),
        },
      });
    }
  }
  return new Response(resultado.corpo, {
    status: resultado.status,
    headers: { "content-type": resultado.contentType, ...(resultado.headers ?? {}) },
  });
}

export async function atenderApiAuditoria(
  request: Request,
  opcoes: OpcoesHandler = {},
): Promise<Response> {
  const requestId = novoRequestId(opcoes);
  const base = { "x-request-id": requestId };

  if (request.method === "OPTIONS") {
    // Preflight NÃO libera CORS: esta API é server-to-server (ERP/softwarehouse).
    // Um `access-control-allow-origin: *` no preflight sem ACAO na resposta
    // real só gerava falha confusa no navegador, e liberar CORS de verdade
    // deixaria qualquer site dirigir a API a partir do navegador da vítima.
    // Mesma origem (a própria UI) não precisa de preflight.
    return new Response(null, {
      status: 204,
      headers: {
        allow: "POST, OPTIONS",
        ...base,
      },
    });
  }

  const url = new URL(request.url);
  const rota = url.pathname;
  const ehSaude = rota.endsWith("/saude");
  const ehLote = rota.endsWith("/lote");

  const env = opcoes.env ?? process.env;
  const apiTokensInformados = Boolean(env["API_TOKENS"]?.trim());
  const { tokens, avisos } = lerTokens(env["API_TOKENS"]);
  const autenticacaoMalConfigurada = apiTokensInformados && tokens.length === 0;
  if (avisos.length > 0) {
    for (const aviso of avisos) console.warn(`[api][${requestId}] ${aviso}`);
  }
  const limite = lerConfiguracaoLimite(env);

  // Saúde não exige token nem entra no limite: monitoramento não pode ser
  // bloqueado e não pode consumir a cota de quem trabalha.
  if (ehSaude && request.method === "GET") {
    const saude = montarSaude(apiTokensInformados, limite.maximo);
    if (autenticacaoMalConfigurada) {
      return comHeadersComuns(
        json(503, {
          ...saude,
          ok: false,
          erro: {
            codigo: "AUTENTICACAO_MAL_CONFIGURADA",
            mensagem: "API_TOKENS está definida, mas nenhum token válido foi carregado.",
          },
        }),
        base,
      );
    }
    return comHeadersComuns(json(200, saude), base);
  }

  if (autenticacaoMalConfigurada) {
    return comHeadersComuns(
      erroJson(
        503,
        "AUTENTICACAO_MAL_CONFIGURADA",
        "API_TOKENS está definida, mas nenhum token válido foi carregado.",
        {},
        base,
      ),
      base,
    );
  }

  const autenticacao = await autenticar(request.headers.get("authorization"), tokens);
  const identidade: IdentidadeApi | null = autenticacao.ok ? autenticacao.identidade : null;

  // Limite ANTES de qualquer resposta de erro. Antes, 401/403/405 saíam antes
  // de consumir cota: com `API_TOKENS` ligado, brute-force de token e flood
  // sem credencial seriam ilimitados. Chave = token quando autenticado (um
  // cliente não derruba o outro); IP quando não — inclusive no modo piloto.
  const chave = identidade?.autenticado ? `token:${identidade.nome}` : `ip:${ipConfiavel(request)}`;
  const consumo = limitadorDe(opcoes, limite).consumir(chave);
  const headersLimite: Record<string, string> = {
    "x-ratelimit-limit": String(consumo.limite),
    "x-ratelimit-remaining": String(consumo.restantes),
    ...(identidade ? { "x-identidade": identidade.nome } : {}),
  };
  if (!consumo.permitido) {
    const resposta = erroJson(
      429,
      "LIMITE_EXCEDIDO",
      `Limite de ${consumo.limite} requisições por minuto excedido. Tente em ${consumo.esperarSegundos}s.`,
      { esperarSegundos: consumo.esperarSegundos },
      { ...base, "retry-after": String(consumo.esperarSegundos), ...headersLimite },
    );
    return comHeadersComuns(resposta, {
      ...base,
      "retry-after": String(consumo.esperarSegundos),
      ...headersLimite,
    });
  }

  if (!autenticacao.ok) {
    const mensagem =
      autenticacao.motivo === "sem-token"
        ? "Envie o token no cabeçalho Authorization: Bearer <token>."
        : "Token inválido ou revogado.";
    const resposta = erroJson(
      401,
      "NAO_AUTORIZADO",
      mensagem,
      {},
      { ...base, "www-authenticate": 'Bearer realm="auditoria"', ...headersLimite },
    );
    return comHeadersComuns(resposta, {
      ...base,
      "www-authenticate": 'Bearer realm="auditoria"',
      ...headersLimite,
    });
  }
  if (!identidade) throw new Error("autenticacao.ok sem identidade — inalcançável");

  if (request.method !== "POST") {
    const resposta = erroJson(
      405,
      "METODO_NAO_PERMITIDO",
      "Use POST com o XML no corpo.",
      { allow: ["POST", "OPTIONS"] },
      base,
    );
    return comHeadersComuns(resposta, { ...base, allow: "POST, OPTIONS", ...headersLimite });
  }

  if (!temEscopo(identidade, "auditar")) {
    const resposta = erroJson(
      403,
      "ESCOPO_INSUFICIENTE",
      "Este token não tem o escopo `auditar`.",
      {},
      base,
    );
    return comHeadersComuns(resposta, { ...base, ...headersLimite });
  }

  const tamanhoDeclarado = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(tamanhoDeclarado) && tamanhoDeclarado > LIMITE_CORPO_BYTES) {
    const resposta = erroJson(
      413,
      "CORPO_MUITO_GRANDE",
      "Limite de 5 MB por requisição.",
      {},
      base,
    );
    return comHeadersComuns(resposta, { ...base, ...headersLimite });
  }

  // Teto por leitura de stream (não só por header): chunked ou content-length
  // mentiroso não conseguem passar 5 MB por memória.
  const corpo = await lerCorpoLimitado(request, LIMITE_CORPO_BYTES);
  if (corpo === null) {
    const resposta = erroJson(
      413,
      "CORPO_MUITO_GRANDE",
      "Limite de 5 MB por requisição.",
      {},
      base,
    );
    return comHeadersComuns(resposta, { ...base, ...headersLimite });
  }

  if (ehLote) {
    const resultado = await auditarLote(corpo);
    return comHeadersComuns(resultado, { ...base, ...headersLimite });
  }

  const contentType = request.headers.get("content-type") ?? "application/xml";
  const { xml, erro } = extrairXmlDoCorpo(corpo, contentType);
  if (erro || !xml) {
    const resposta = erroJson(400, "CORPO_INVALIDO", erro ?? "XML ausente.", {}, base);
    return comHeadersComuns(resposta, { ...base, ...headersLimite });
  }

  const opcoesAuditoria = extrairOpcoes(corpo, contentType);
  // PDF é recurso pago de escopo: barrado aqui, antes de gerar o arquivo.
  if (
    opcoesAuditoria.laudo &&
    opcoesAuditoria.formatoLaudo === "pdf" &&
    !temEscopo(identidade, "laudo")
  ) {
    const resposta = erroJson(
      403,
      "ESCOPO_INSUFICIENTE",
      "Este token não tem o escopo `laudo`.",
      {},
      base,
    );
    return comHeadersComuns(resposta, { ...base, ...headersLimite });
  }

  const resultado = await auditarRequisicao({ xml, ...opcoesAuditoria });
  // PDF sai como arquivo binário por padrão (é o que o ERP anexa ao chamado).
  // Quem precisa do laudo dentro de um JSON pede `?formato=json` e recebe o
  // mesmo PDF em `laudoPdf.conteudo` (base64).
  const pediuJson = (url.searchParams.get("formato") ?? url.searchParams.get("entrega")) === "json";
  return comHeadersComuns(
    resultado,
    { ...base, ...headersLimite },
    opcoesAuditoria.formatoLaudo === "pdf" && !pediuJson,
  );
}

/** CT-e e NFS-e não transportam modelo na extração; a raiz do XML resolve. */
function derivarFamiliaDaRaiz(
  xml: string,
  atual: RelatorioApi["documento"]["familia"],
): RelatorioApi["documento"]["familia"] {
  if (atual === "cte" || atual === "nfse") return atual;
  if (/<\s*infCte[\s>]/.test(xml) || /<\s*CTe[\s>]/.test(xml)) return "cte";
  if (/<\s*infDPS[\s>]/.test(xml) || /<\s*DPS[\s>]/.test(xml) || /<\s*infNFSe[\s>]/.test(xml))
    return "nfse";
  return atual;
}
