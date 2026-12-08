/**
 * HANDLER HTTP DA API DE AUDITORIA — /api/v1/auditoria
 *
 * Contrato pensado para o ERP da softwarehouse:
 *
 *   POST /api/v1/auditoria
 *   Content-Type: application/xml | text/xml | application/json
 *   { "xml": "<nfeProc>…", "laudo": true, "marca": "Softwarehouse XYZ" }
 *
 *   → 200 RelatorioApi (ver src/auditor/api.ts)
 *   → 400 XML malformado / corpo inválido (com `erro.linha` quando aplicável)
 *   → 405 método não permitido
 *
 * Regra deliberada: esta versão é SINCRONA e sem autenticação (piloto interno).
 * Antes de expor fora da rede da softwarehouse, ligar token (ver docs/api-auditoria.md).
 */

import { z } from "zod";
import { analisarXml } from "./analisar";
import { relatorioParaApi, VERSAO_CONTRATO, type RelatorioApi } from "./api";
import { gerarLaudoPdfBase64, laudoEmTexto } from "./laudo-pdf";
import type { ElementoXml } from "./parser";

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
  /** JSON em texto ou PDF em base64 (`formatoLaudo: "pdf"`). */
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

function json(status: number, corpo: unknown): RespostaAuditoria {
  return {
    status,
    contentType: "application/json; charset=utf-8",
    corpo: JSON.stringify(corpo, null, 2),
  };
}

function erroJson(
  status: number,
  codigo: string,
  mensagem: string,
  extra: Record<string, unknown> = {},
) {
  return json(status, {
    erro: { codigo, mensagem, ...extra },
    versaoContrato: VERSAO_CONTRATO,
    geradoEm: new Date().toISOString(),
  });
}

/** Aceita JSON (`{xml}`) ou XML cru no corpo. */
export function extrairXmlDoCorpo(corpo: string, contentType: string): { xml?: string; erro?: string } {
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
      // `required` (campo ausente) vira mensagem explícita; mínimo vazio ganha a do schema.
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
    return { erro: "Envie o XML cru (Content-Type application/xml) ou JSON {\"xml\": \"...\"}." };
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

  // PDF do laudo: devolvido como binário com o veredito nos headers de contexto.
  if (req.laudo && req.formatoLaudo === "pdf") {
    const base64 = await gerarLaudoPdfBase64(relatorio, {
      ...(req.marca !== undefined ? { marca: req.marca } : {}),
      incluirTicket: true,
    });
    return {
      status: 200,
      contentType: "application/pdf",
      corpo: base64,
      headers: {
        "x-auditoria-veredito": encodeURIComponent(relatorio.resumo.veredito),
        "x-auditoria-erros": String(relatorio.resumo.erros),
        "x-auditoria-riscos": String(relatorio.resumo.riscos),
        "x-auditoria-contrato": VERSAO_CONTRATO,
      },
    };
  }

  if (req.incluirItens === false) {
    payload.itens = [];
  }

  return json(200, payload satisfies RelatorioApi);
}

/** Entrada do route handler do TanStack Start (Web Request/Response). */
export async function atenderApiAuditoria(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: { allow: "POST, OPTIONS" },
    });
  }
  if (request.method !== "POST") {
    const resposta = erroJson(405, "METODO_NAO_PERMITIDO", "Use POST com o XML no corpo.", {
      allow: ["POST", "OPTIONS"],
    });
    return new Response(resposta.corpo, {
      status: resposta.status,
      headers: { "content-type": resposta.contentType, allow: "POST, OPTIONS" },
    });
  }

  const corpo = await request.text();
  const contentType = request.headers.get("content-type") ?? "application/xml";
  if (corpo.length > 5_000_000) {
    const resposta = erroJson(413, "CORPO_MUITO_GRANDE", "Limite de 5 MB por requisição.");
    return new Response(resposta.corpo, {
      status: resposta.status,
      headers: { "content-type": resposta.contentType },
    });
  }

  const { xml, erro } = extrairXmlDoCorpo(corpo, contentType);
  if (erro || !xml) {
    const resposta = erroJson(400, "CORPO_INVALIDO", erro ?? "XML ausente.");
    return new Response(resposta.corpo, {
      status: resposta.status,
      headers: { "content-type": resposta.contentType },
    });
  }

  const opcoes = extrairOpcoes(corpo, contentType);
  const resultado = await auditarRequisicao({ xml, ...opcoes });
  return new Response(resultado.corpo as BodyInit, {
    status: resultado.status,
    headers: {
      "content-type": resultado.contentType,
      "cache-control": "no-store",
      ...resultado.headers,
    },
  });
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
