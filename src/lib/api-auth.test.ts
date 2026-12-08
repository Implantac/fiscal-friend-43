/**
 * TESTES DA AUTENTICAÇÃO E DO LIMITE DE REQUISIÇÕES
 *
 * O que precisa estar garantido:
 *   - token em claro nunca é comparado nem guardado (só o hash)
 *   - comparação em tempo constante (não vaza prefixo correto)
 *   - entrada malformada na variável de ambiente não derruba a API
 *   - sem configuração, a API continua aberta (modo piloto)
 *   - limite barra o laço infinito e informa quando tentar de novo
 */

import { describe, expect, it } from "vitest";
import {
  autenticar,
  criarLimitador,
  extrairBearer,
  iguaisEmTempoConstante,
  lerConfiguracaoLimite,
  lerTokens,
  sha256Hex,
  temEscopo,
} from "./api-auth";

async function entrada(nome: string, token: string, escopos = "auditar,laudo") {
  return `${nome}:${await sha256Hex(token)}:${escopos}`;
}

describe("iguaisEmTempoConstante", () => {
  it("compara corretamente", () => {
    expect(iguaisEmTempoConstante("abc", "abc")).toBe(true);
    expect(iguaisEmTempoConstante("abc", "abd")).toBe(false);
  });

  it("tamanhos diferentes nunca são iguais (nem quando um é prefixo do outro)", () => {
    expect(iguaisEmTempoConstante("abc", "abcd")).toBe(false);
    expect(iguaisEmTempoConstante("", "a")).toBe(false);
    expect(iguaisEmTempoConstante("", "")).toBe(true);
  });
});

describe("sha256Hex", () => {
  it("devolve 64 caracteres hexadecimais estáveis", async () => {
    const a = await sha256Hex("fiscal-friend-43");
    expect(a).toMatch(/^[a-f0-9]{64}$/);
    expect(await sha256Hex("fiscal-friend-43")).toBe(a);
    expect(await sha256Hex("outro")).not.toBe(a);
  });
});

describe("extrairBearer", () => {
  it("aceita o formato padrão, com qualquer caixa no esquema", () => {
    expect(extrairBearer("Bearer ff43_abc")).toBe("ff43_abc");
    expect(extrairBearer("bearer ff43_abc")).toBe("ff43_abc");
    expect(extrairBearer("  Bearer   ff43_abc  ")).toBe("ff43_abc");
  });

  it("recusa formatos errados em vez de tentar adivinhar", () => {
    expect(extrairBearer(null)).toBeNull();
    expect(extrairBearer("Basic abc")).toBeNull();
    expect(extrairBearer("ff43_abc")).toBeNull();
    expect(extrairBearer("Bearer")).toBeNull();
  });
});

describe("lerTokens", () => {
  it("lê nome, hash e escopos", async () => {
    const bruto = `${await entrada("suporte", "tok-a")};${await entrada("erp", "tok-b", "auditar")}`;
    const { tokens, avisos } = lerTokens(bruto);
    expect(avisos).toHaveLength(0);
    expect(tokens).toHaveLength(2);
    expect(tokens[0]).toMatchObject({ nome: "suporte", escopos: ["auditar", "laudo"] });
    expect(tokens[1]).toMatchObject({ nome: "erp", escopos: ["auditar"] });
  });

  it("sem escopos declarados, assume auditar e laudo", async () => {
    const { tokens } = lerTokens(`${await sha256Hex("tok")}`.replace(/^/, "x:"));
    expect(tokens[0]?.escopos).toEqual(["auditar", "laudo"]);
  });

  it("não derruba a API por entrada malformada: descarta e avisa", () => {
    const { tokens, avisos } = lerTokens("sem-hash; nome:curto:auditar; :hash", );
    expect(tokens).toHaveLength(0);
    expect(avisos.length).toBeGreaterThan(0);
  });

  it("ignora escopos desconhecidos", async () => {
    const { tokens } = lerTokens(await entrada("x", "tok", "auditar,admin"));
    expect(tokens[0]?.escopos).toEqual(["auditar"]);
  });

  it("avisa quando dois tokens têm o mesmo hash", async () => {
    const h = await sha256Hex("mesmo");
    const { tokens, avisos } = lerTokens(`a:${h}:auditar;b:${h}:auditar`);
    expect(tokens).toHaveLength(2);
    expect(avisos.join(" ")).toContain("mesmo hash");
  });

  it("variável vazia ou ausente = nenhum token", () => {
    expect(lerTokens(undefined).tokens).toHaveLength(0);
    expect(lerTokens("   ").tokens).toHaveLength(0);
    expect(lerTokens(";;").tokens).toHaveLength(0);
  });
});

describe("autenticar", () => {
  it("modo piloto: sem tokens configurados, deixa passar como anônimo", async () => {
    const r = await autenticar(null, []);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.identidade).toEqual({
        nome: "anonimo",
        escopos: ["auditar", "laudo"],
        autenticado: false,
      });
    }
  });

  it("com tokens configurados, exige o cabeçalho", async () => {
    const { tokens } = lerTokens(await entrada("suporte", "tok-certo"));
    const r = await autenticar(null, tokens);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toBe("sem-token");
  });

  it("aceita o token correto e devolve a identidade com escopos", async () => {
    const { tokens } = lerTokens(await entrada("suporte", "tok-certo"));
    const r = await autenticar("Bearer tok-certo", tokens);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.identidade.nome).toBe("suporte");
      expect(r.identidade.autenticado).toBe(true);
      expect(temEscopo(r.identidade, "laudo")).toBe(true);
    }
  });

  it("recusa token errado (inclusive diferença de caixa)", async () => {
    const { tokens } = lerTokens(await entrada("suporte", "tok-certo"));
    for (const enviado of ["Bearer tok-errado", "Bearer T0K-CERTO", "Bearer tok-certo-x"]) {
      const r = await autenticar(enviado, tokens);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.motivo).toBe("token-invalido");
    }
  });

  it("tolera espaço sobrando no cabeçalho (copiar e colar do painel)", async () => {
    const { tokens } = lerTokens(await entrada("suporte", "tok-certo"));
    const r = await autenticar("Bearer  tok-certo  ", tokens);
    expect(r.ok).toBe(true);
  });

  it("escopo limitado não ganha o escopo que não tem", async () => {
    const { tokens } = lerTokens(await entrada("consulta", "tok-x", "auditar"));
    const r = await autenticar("Bearer tok-x", tokens);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(temEscopo(r.identidade, "auditar")).toBe(true);
      expect(temEscopo(r.identidade, "laudo")).toBe(false);
    }
  });
});

describe("criarLimitador", () => {
  it("permite até o máximo e bloqueia o excedente", () => {
    let t = 0;
    const limitador = criarLimitador({ maximo: 3, janelaMs: 60_000, agora: () => t });
    expect(limitador.consumir("a").permitido).toBe(true);
    expect(limitador.consumir("a").permitido).toBe(true);
    const terceira = limitador.consumir("a");
    expect(terceira.permitido).toBe(true);
    expect(terceira.restantes).toBe(0);

    const quarta = limitador.consumir("a");
    expect(quarta.permitido).toBe(false);
    expect(quarta.esperarSegundos).toBeGreaterThan(0);
  });

  it("libera de novo quando a janela passa", () => {
    let t = 0;
    const limitador = criarLimitador({ maximo: 1, janelaMs: 60_000, agora: () => t });
    expect(limitador.consumir("a").permitido).toBe(true);
    expect(limitador.consumir("a").permitido).toBe(false);
    t = 61_000;
    expect(limitador.consumir("a").permitido).toBe(true);
  });

  it("cada chave tem cota própria (um cliente não derruba o outro)", () => {
    const limitador = criarLimitador({ maximo: 1, janelaMs: 60_000, agora: () => 0 });
    expect(limitador.consumir("token:suporte").permitido).toBe(true);
    expect(limitador.consumir("token:suporte").permitido).toBe(false);
    expect(limitador.consumir("token:erp").permitido).toBe(true);
  });

  it("informa quantos segundos esperar, arredondando para cima", () => {
    let t = 0;
    const limitador = criarLimitador({ maximo: 1, janelaMs: 60_000, agora: () => t });
    limitador.consumir("a");
    t = 15_500;
    const bloqueado = limitador.consumir("a");
    expect(bloqueado.esperarSegundos).toBe(45);
  });
});

describe("lerConfiguracaoLimite", () => {
  it("usa 60 por minuto como padrão", () => {
    expect(lerConfiguracaoLimite({}).maximo).toBe(60);
    expect(lerConfiguracaoLimite({}).janelaMs).toBe(60_000);
  });

  it("respeita API_RATE_LIMIT e ignora valor inválido", () => {
    expect(lerConfiguracaoLimite({ API_RATE_LIMIT: "120" }).maximo).toBe(120);
    expect(lerConfiguracaoLimite({ API_RATE_LIMIT: "0" }).maximo).toBe(60);
    expect(lerConfiguracaoLimite({ API_RATE_LIMIT: "abc" }).maximo).toBe(60);
  });
});
