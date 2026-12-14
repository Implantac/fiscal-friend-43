/**
 * TESTES DA COLAGEM DE SESSÃO (`sessao.server.ts`)
 *
 * O bug que motivou este arquivo: em Postgres, `obterAuditoria()` — chamado em
 * TODO login, sucesso ou falha — reatribuía `reg.dependencias` com repositórios
 * em MEMÓRIA porque `reg.trilha` ainda estava vazia. A partir da primeira
 * tentativa de login o processo deixava de persistir: a sessão gravada no banco
 * era lida da memória e o login morria com "Sessão inválida ou expirada".
 *
 * Os testes 1 e 2 travam a regressão. O teste 3 cobre o encaminhamento da
 * auditoria de sessão (Postgres com tenant na transação, por causa da RLS).
 *
 * O caminho Postgres real (com banco de verdade) está em
 * `sessao.postgres.test.ts` — este arquivo roda sem rede e sem servidor.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const REGISTRO = "__fiscal_friend_43_sessao__";
const CHAVE_POSTGRES = "postgres://usuario:senha@127.0.0.1:5432/banco-de-teste";

const envAnterior = { ...process.env };

function limparRegistro(): void {
  delete (globalThis as Record<string, unknown>)[REGISTRO];
}

function irParaPostgres(): void {
  process.env["FISCAL_PERSISTENCIA"] = "postgres";
  process.env["SUPABASE_DB_URL"] = CHAVE_POSTGRES;
}

describe("colagem de dependências (bug: obterAuditoria trocava Postgres por memória)", () => {
  beforeEach(() => {
    limparRegistro();
    vi.resetModules();
  });

  afterEach(() => {
    process.env = { ...envAnterior };
    limparRegistro();
    vi.resetModules();
  });

  it("dependências continuam Postgres depois de obterAuditoria()", async () => {
    irParaPostgres();
    const servidor = await import("./sessao.server");

    const antes = await servidor.obterDependencias();
    expect(antes.sessoes.constructor.name).toBe("SessoesPostgres");

    // Ponto exato do bug: no fluxo de login, a auditoria é resolvida depois
    // das dependências e ANTES da próxima leitura (sessaoAtual/exigirContexto).
    servidor.obterAuditoria();

    const depois = await servidor.obterDependencias();
    expect(depois.sessoes.constructor.name).toBe("SessoesPostgres");
    // Mesma instância: nada foi recriado nem substituído.
    expect(depois).toBe(antes);
  });

  it("várias chamadas de auditoria e dependências se mantêm estáveis", async () => {
    irParaPostgres();
    const servidor = await import("./sessao.server");

    const primeira = await servidor.obterDependencias();
    for (let i = 0; i < 5; i++) {
      servidor.obterAuditoria();
      expect(await servidor.obterDependencias()).toBe(primeira);
    }
    expect(primeira.usuarios.constructor.name).toBe("UsuariosPostgres");
  });

  it("em modo memória, cria dependências uma única vez e não pisa nelas", async () => {
    process.env["FISCAL_PERSISTENCIA"] = "memoria";
    delete process.env["SUPABASE_DB_URL"];
    delete process.env["DATABASE_URL"];
    const servidor = await import("./sessao.server");

    const deps = await servidor.obterDependencias();
    expect(deps.sessoes.constructor.name).toBe("SessoesMemoria");
    servidor.obterAuditoria();
    expect(await servidor.obterDependencias()).toBe(deps);
  });

  it("em Postgres, a auditoria de sessão escreve via transação com o tenant (RLS)", async () => {
    irParaPostgres();

    const emTransacao = vi.fn(async (tenantId: string, fn: (tx: unknown) => Promise<unknown>) =>
      fn({ query: vi.fn(async () => [{ id: "audit-1" }]) }),
    );
    const registrados: unknown[] = [];
    vi.doMock("./conexao-postgres", () => ({
      obterExecutor: () => ({ emTransacao }),
    }));
    vi.doMock("@/fiscal/persistencia-postgres", () => ({
      AuditoriaPostgres: class {
        async registrar(r: unknown) {
          registrados.push(r);
          return { ...(r as object), id: "audit-1" };
        }
        async listar() {
          return [];
        }
      },
    }));

    try {
      const servidor = await import("./sessao.server");
      const tenantId = "11111111-1111-4111-8111-111111111111";
      const salvo = await servidor.obterAuditoria().registrar({
        em: "2026-12-14T00:00:00.000Z",
        tenantId,
        usuarioId: "usr-1",
        papel: "administrador",
        acao: "sessao.iniciada",
        entidade: "sessao",
        entidadeId: "usr-1",
        resumo: "Sessão iniciada com sucesso.",
        origem: "usuario",
      });

      // A transação É obrigatória: a política RLS de `auditoria` lê
      // `app.tenant_id`, que só existe dentro de emTransacao(tenant, …).
      expect(emTransacao).toHaveBeenCalledTimes(1);
      expect(emTransacao.mock.calls[0]?.[0]).toBe(tenantId);
      expect(registrados).toHaveLength(1);
      expect(salvo.id).toBe("audit-1");
    } finally {
      vi.doUnmock("./conexao-postgres");
      vi.doUnmock("@/fiscal/persistencia-postgres");
      vi.resetModules();
    }
  });
});
