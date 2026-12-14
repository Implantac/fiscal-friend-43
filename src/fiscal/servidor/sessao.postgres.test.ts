/**
 * INTEGRAÇÃO DA SESSÃO CONTRA POSTGRES REAL (opt-in por `DATABASE_URL`).
 *
 * ============================================================================
 * POR QUE ESTE ARQUIVO EXISTE
 * ============================================================================
 * Todos os bugs de persistência até aqui sobreviveram à mesma lacuna: o caminho
 * Postgres nunca conversou com um banco de verdade. `pg-mem` não implementa
 * Row-Level Security, e o caminho em memória — o único exercitado por HTTP —
 * não tem política alguma. Este arquivo cobre, com RLS ligada, o que só quebra
 * no banco real:
 *
 *   1. login completo (leitura de `usuarios` sob política estrita — a consulta
 *      precisa de `app.tenant_id`; sem ele, zero linhas e "senha inválida"
 *      para uma credencial correta);
 *   2. resolução de contexto a partir do token (leitura aberta de `sessoes` +
 *      leitura de `usuarios` com contexto);
 *   3. a regressão de `obterAuditoria()` não trocar os repositórios Postgres
 *      por memória no meio do fluxo;
 *   4. auditoria de sessão gravada na tabela `auditoria` (INSERT exige tenant
 *      na transação) e lida de volta.
 *
 * RODAR (exige migrações aplicadas — ver `scripts/aplicar-migracoes.ts`):
 *
 *   DATABASE_URL='postgres://…' npx vitest run \
 *     src/fiscal/servidor/sessao.postgres.test.ts
 *
 * Sem `DATABASE_URL` o arquivo é PULADO e diz por quê — nunca passa em
 * silêncio, porque um teste que passa sem provar nada é pior que um ausente.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sslDasOpcoes, urlDoBanco } from "./conexao-postgres";

const URL = urlDoBanco();
const PODE_RODAR = Boolean(URL);

const TENANT_ID = "44444444-4444-4444-8444-444444444444";
const USUARIO_ID = "44444444-4444-4444-8444-444444444445";
const EMAIL = "teste-sessao@example.com";
const SENHA = "senha-longa-de-teste-123";

type Conexao = {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
  end: () => Promise<void>;
};

let conexao: Conexao | undefined;

beforeAll(async () => {
  if (!PODE_RODAR) return;
  // O executor da aplicação lê estas variáveis na primeira chamada.
  process.env["DATABASE_SSL"] ??= "disable";
  const { default: pg } = await import("pg");
  const cliente = new pg.Client({
    connectionString: URL,
    ssl: sslDasOpcoes(),
    statement_timeout: 20_000,
  });
  await cliente.connect();
  conexao = cliente as unknown as Conexao;

  const schema = await conexao.query(
    "SELECT to_regclass('public.usuarios') AS t, to_regclass('public.sessoes') AS s",
  );
  if (!schema.rows[0]?.["t"] || !schema.rows[0]?.["s"]) {
    throw new Error(
      "Schema não encontrado. Aplique as migrações antes: " +
        "npx vite-node scripts/aplicar-migracoes.ts (com DATABASE_URL definida).",
    );
  }

  // Estado limpo para rodar repetidamente. ATENÇÃO ao que NÃO dá para limpar:
  // `auditoria` é append-only (trigger bloqueia DELETE) — as linhas de login
  // deste teste ficam no banco, por desenho. Por isso o tenant é estável
  // (ON CONFLICT DO NOTHING) e só o que é deletável é resetado. Apagar o
  // tenant seria impossível de qualquer forma: `auditoria.tenant_id` é
  // ON DELETE RESTRICT.
  await conexao.query(
    "INSERT INTO tenants (id, nome) VALUES ($1, 'sessao-pg-teste') ON CONFLICT (id) DO NOTHING",
    [TENANT_ID],
  );
  await conexao.query("BEGIN");
  await conexao.query("SELECT set_config('app.tenant_id', $1, true)", [TENANT_ID]);
  await conexao.query("DELETE FROM sessoes WHERE tenant_id = $1", [TENANT_ID]);
  await conexao.query("DELETE FROM usuarios WHERE tenant_id = $1", [TENANT_ID]);
  await conexao.query("COMMIT");
});

afterAll(async () => {
  if (conexao) {
    // Só tabelas sem trigger de imutabilidade (ver comentário do beforeAll).
    await conexao.query("BEGIN");
    await conexao.query("SELECT set_config('app.tenant_id', $1, true)", [TENANT_ID]);
    await conexao.query("DELETE FROM sessoes WHERE tenant_id = $1", [TENANT_ID]);
    await conexao.query("DELETE FROM usuarios WHERE tenant_id = $1", [TENANT_ID]);
    await conexao.query("COMMIT");
    await conexao.end();
  }
  const { fecharPool } = await import("./conexao-postgres");
  await fecharPool().catch(() => undefined);
});

describe("sessão contra Postgres real (RLS ligada)", () => {
  it.runIf(!PODE_RODAR)("é PULADO sem DATABASE_URL — e diz por quê", () => {
    expect(URL).toBeFalsy();
  });

  it.runIf(PODE_RODAR)("login → contexto → auditoria, sem troca de repositório", async () => {
    const logica = await import("./sessao");
    const servidor = await import("./sessao.server");

    // 1. Dependências reais de Postgres.
    const deps = await servidor.obterDependencias();
    expect(deps.sessoes.constructor.name).toBe("SessoesPostgres");
    expect(deps.usuarios.constructor.name).toBe("UsuariosPostgres");

    // 2. Usuário criado com a mesma porta que o login usa (hash PBKDF2).
    await logica.criarUsuario(deps, {
      id: USUARIO_ID,
      tenantId: TENANT_ID,
      email: EMAIL,
      senha: SENHA,
      papel: "administrador",
    });

    // 3. Login: `buscarPorEmail` sob política estrita de RLS. Sem contexto de
    //    tenant a consulta devolveria zero linhas e este passo falharia com
    //    "E-mail ou senha inválidos" para uma credencial correta.
    const agora = new Date().toISOString();
    const resultado = await logica.autenticar(deps, {
      tenantId: TENANT_ID,
      email: EMAIL,
      senha: SENHA,
      agora,
    });
    expect(resultado.usuario.id).toBe(USUARIO_ID);

    // 4. O ponto exato do bug #1: a auditoria é resolvida no fluxo de login.
    //    Depois dela, as dependências continuam sendo as de Postgres.
    servidor.obterAuditoria();
    const depois = await servidor.obterDependencias();
    expect(depois).toBe(deps);
    expect(depois.sessoes.constructor.name).toBe("SessoesPostgres");

    // 5. Contexto a partir do token: leitura aberta de `sessoes` + `usuarios`
    //    com contexto (a correção de `buscarPorId`).
    const contexto = await logica.resolverContexto(
      depois,
      resultado.token,
      new Date().toISOString(),
    );
    expect(contexto).not.toBeNull();
    expect(contexto?.usuarioId).toBe(USUARIO_ID);
    expect(contexto?.papel).toBe("administrador");
    expect(contexto?.tenantId).toBe(TENANT_ID);

    // Token aleatório nunca vira contexto.
    expect(
      await logica.resolverContexto(depois, "token-que-nao-existe-000", new Date().toISOString()),
    ).toBeNull();

    // 6. Auditoria de sessão na tabela real: INSERT com tenant na transação
    //    (RLS) e leitura de volta pela mesma porta.
    const salvo = await servidor.obterAuditoria().registrar({
      em: agora,
      tenantId: TENANT_ID,
      usuarioId: USUARIO_ID,
      papel: "administrador",
      acao: "sessao.iniciada",
      entidade: "sessao",
      entidadeId: USUARIO_ID,
      resumo: "Sessão iniciada com sucesso.",
      origem: "usuario",
    });
    expect(salvo.id).toBeTruthy();

    const eventos = await servidor.obterAuditoria().listar({
      tenantId: TENANT_ID,
      acao: "sessao.iniciada",
    });
    expect(eventos.some((e) => e.usuarioId === USUARIO_ID)).toBe(true);
  });
});
