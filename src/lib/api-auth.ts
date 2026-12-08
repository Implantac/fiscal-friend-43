/**
 * AUTENTICAÇÃO E LIMITE DE REQUISIÇÕES DA API
 *
 * Duas decisões que valem explicação:
 *
 * 1. O token nunca é guardado em texto. A variável `API_TOKENS` guarda o
 *    SHA-256 em hexadecimal — vazar a configuração não vaza o token. Gerar
 *    com `npx vite-node scripts/gerar-token-api.ts`.
 *
 * 2. Sem `API_TOKENS` a API fica ABERTA (modo piloto). É deliberado: o
 *    auditor já está publicado e a equipe de suporte usa hoje. Fechar por
 *    padrão quebraria a integração sem aviso. O log grita no boot.
 *
 * Formato da variável (ponto e vírgula separa tokens, dois-pontos os campos):
 *
 *   API_TOKENS="suporte:<sha256hex>:auditar,laudo;erp-consulta:<sha256hex>:auditar"
 *
 * Escopos: `auditar` (obrigatório para ler XML) e `laudo` (PDF/texto).
 */

/** Comparação em tempo constante: não vaza o prefixo correto pelo tempo. */
export function iguaisEmTempoConstante(a: string, b: string): boolean {
  const tamanho = Math.max(a.length, b.length);
  let diferenca = a.length ^ b.length;
  for (let i = 0; i < tamanho; i++) {
    diferenca |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diferenca === 0;
}

const HEX_64 = /^[a-f0-9]{64}$/i;

export async function sha256Hex(texto: string): Promise<string> {
  const dados = new TextEncoder().encode(texto);
  const digest = await crypto.subtle.digest("SHA-256", dados);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export type Escopo = "auditar" | "laudo";

export interface TokenConfigurado {
  nome: string;
  hash: string;
  escopos: Escopo[];
}

export interface IdentidadeApi {
  /** Nome do token (vai para log e cabeçalho) ou `anonimo` no modo piloto. */
  nome: string;
  escopos: Escopo[];
  autenticado: boolean;
}

const ESCOPOS_VALIDOS: Escopo[] = ["auditar", "laudo"];

/**
 * Lê `API_TOKENS`. Entradas malformadas são descartadas em silêncio (nunca
 * derrubam a API inteira por um caractere errado na variável de ambiente),
 * mas o motivo é devolvido para o log de boot.
 */
export function lerTokens(bruto: string | undefined): {
  tokens: TokenConfigurado[];
  avisos: string[];
} {
  const tokens: TokenConfigurado[] = [];
  const avisos: string[] = [];
  if (!bruto || bruto.trim() === "") return { tokens, avisos };

  for (const parte of bruto.split(";")) {
    const trecho = parte.trim();
    if (!trecho) continue;
    const campos = trecho.split(":");
    if (campos.length < 2) {
      avisos.push(`Entrada sem hash ignorada: "${trecho.slice(0, 24)}".`);
      continue;
    }
    const [nome, hash, escoposBrutos] = [campos[0]!.trim(), campos[1]!.trim(), campos[2]];
    if (!nome) {
      avisos.push("Entrada sem nome ignorada.");
      continue;
    }
    if (!HEX_64.test(hash)) {
      avisos.push(`Token "${nome}" ignorado: hash deve ter 64 caracteres hexadecimais.`);
      continue;
    }
    const escopos = (escoposBrutos ?? "auditar,laudo")
      .split(",")
      .map((e) => e.trim())
      .filter((e): e is Escopo => (ESCOPOS_VALIDOS as string[]).includes(e));
    if (escopos.length === 0) {
      avisos.push(`Token "${nome}" ignorado: nenhum escopo válido (use auditar e/ou laudo).`);
      continue;
    }
    tokens.push({ nome, hash: hash.toLowerCase(), escopos });
  }

  // Hash repetido é sempre erro de operação (dois nomes, mesmo segredo).
  const vistos = new Map<string, string>();
  for (const t of tokens) {
    const anterior = vistos.get(t.hash);
    if (anterior)
      avisos.push(`Tokens "${anterior}" e "${t.nome}" têm o mesmo hash; vale o primeiro.`);
    else vistos.set(t.hash, t.nome);
  }
  return { tokens, avisos };
}

/** Extrai o token do cabeçalho `Authorization: Bearer <token>`. */
export function extrairBearer(autorizacao: string | null): string | null {
  if (!autorizacao) return null;
  const encontrado = /^Bearer\s+(.+)$/i.exec(autorizacao.trim());
  return encontrado ? encontrado[1]!.trim() : null;
}

export type ResultadoAutenticacao =
  | { ok: true; identidade: IdentidadeApi }
  | { ok: false; motivo: "sem-token" | "token-invalido"; identidade: null };

/**
 * Valida o token recebido. O que chega nunca é comparado com texto guardado —
 * o próprio token é hasheado e o hash é comparado.
 */
export async function autenticar(
  autorizacao: string | null,
  tokens: TokenConfigurado[],
): Promise<ResultadoAutenticacao> {
  if (tokens.length === 0) {
    // Modo piloto: API aberta, mas a identidade diz que não houve autenticação.
    return {
      ok: true,
      identidade: { nome: "anonimo", escopos: ["auditar", "laudo"], autenticado: false },
    };
  }
  const enviado = extrairBearer(autorizacao);
  if (!enviado) return { ok: false, motivo: "sem-token", identidade: null };

  const hash = await sha256Hex(enviado);
  let achado: TokenConfigurado | null = null;
  // Percorre todos para não vazar (por timing) a posição do token na lista.
  for (const t of tokens) {
    if (iguaisEmTempoConstante(hash, t.hash) && achado === null) achado = t;
  }
  if (!achado) return { ok: false, motivo: "token-invalido", identidade: null };
  return {
    ok: true,
    identidade: { nome: achado.nome, escopos: achado.escopos, autenticado: true },
  };
}

export function temEscopo(identidade: IdentidadeApi, escopo: Escopo): boolean {
  return identidade.escopos.includes(escopo);
}

/* --------------------------------------------------------- rate limit */

export interface OpcoesLimitador {
  /** Máximo de requisições dentro da janela. */
  maximo: number;
  janelaMs: number;
  /** Injetável para teste. */
  agora?: () => number;
}

export interface ResultadoLimite {
  permitido: boolean;
  restantes: number;
  /** Segundos até liberar uma vaga (arredondado para cima). */
  esperarSegundos: number;
  limite: number;
}

/**
 * Janela deslizante em memória.
 *
 * Limite honesto: em serverless cada instância tem seu próprio contador, então
 * o teto real é `maximo × instâncias ativas`. Serve para barrar laço infinito
 * do ERP e abuso casual — não substitui Redis/Upstash se a softwarehouse
 * precisar de cota global. Está dito na documentação.
 */
export function criarLimitador(opcoes: OpcoesLimitador) {
  const agora = opcoes.agora ?? (() => Date.now());
  const registros = new Map<string, number[]>();

  return {
    consumir(chave: string): ResultadoLimite {
      const t = agora();
      const inicio = t - opcoes.janelaMs;
      const marcas = (registros.get(chave) ?? []).filter((m) => m > inicio);

      if (marcas.length >= opcoes.maximo) {
        const maisAntiga = marcas[0] ?? t;
        const esperar = Math.max(1, Math.ceil((maisAntiga + opcoes.janelaMs - t) / 1000));
        registros.set(chave, marcas);
        return {
          permitido: false,
          restantes: 0,
          esperarSegundos: esperar,
          limite: opcoes.maximo,
        };
      }

      marcas.push(t);
      registros.set(chave, marcas);

      // Poda ocasional para a memória não crescer sem limite.
      if (registros.size > 5_000) {
        for (const [k, v] of registros) {
          if (v.every((m) => m <= inicio)) registros.delete(k);
        }
      }

      return {
        permitido: true,
        restantes: opcoes.maximo - marcas.length,
        esperarSegundos: 0,
        limite: opcoes.maximo,
      };
    },
    /** Só para teste e observabilidade. */
    tamanho(): number {
      return registros.size;
    },
  };
}

export function lerConfiguracaoLimite(
  env: Record<string, string | undefined> = {},
): OpcoesLimitador {
  const bruto = Number(env["API_RATE_LIMIT"] ?? "");
  const maximo = Number.isFinite(bruto) && bruto > 0 ? Math.floor(bruto) : 60;
  return { maximo, janelaMs: 60_000 };
}
