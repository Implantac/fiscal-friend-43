/**
 * APLICA MIGRAÇÕES PENDENTES — mesma lógica do C8 de
 * `src/fiscal/servidor/validacao-postgres.test.ts`, mas como ferramenta
 * executável: o teste de validação é opt-in e nunca muta o banco por padrão;
 * este script é a forma consciente de preparar um banco (CI, ambiente local,
 * primeiro deploy manual).
 *
 * USO:
 *   DATABASE_URL='postgres://…' npx vite-node scripts/aplicar-migracoes.ts
 *
 * Regras herdadas do planejador (`migracoes.ts`):
 *   - ordem lexicográfica por nome (`001_…`, `002_…`);
 *   - migração já aplicada com checksum diferente → NUNCA aplica por cima;
 *   - migração órfã no banco (arquivo apagado) → falha: o histórico não
 *     corresponde a nenhum estado conhecido.
 *
 * Sai com código 0 só quando o banco está em dia com o disco.
 */
import { readFileSync, readdirSync } from "node:fs";
import pg from "pg";
import { DDL_CONTROLE, descobrir, orfas, planejar } from "../src/fiscal/servidor/migracoes";
import { sslDasOpcoes, urlDoBanco } from "../src/fiscal/servidor/conexao-postgres";

async function main(): Promise<void> {
  const url = urlDoBanco();
  if (!url) {
    console.error("Defina DATABASE_URL ou SUPABASE_DB_URL antes de aplicar migrações.");
    process.exit(1);
  }

  const cliente = new pg.Client({
    connectionString: url,
    ssl: sslDasOpcoes(),
    statement_timeout: 30_000,
  });
  await cliente.connect();

  try {
    const noDisco = descobrir(() =>
      readdirSync("db/migrations")
        .filter((f) => f.endsWith(".sql"))
        .map((nome) => ({ nome, conteudo: readFileSync(`db/migrations/${nome}`, "utf8") })),
    );

    await cliente.query(DDL_CONTROLE);
    const aplicadas = (
      await cliente.query("SELECT arquivo, checksum FROM schema_migracoes")
    ).rows.map((r) => ({
      arquivo: String(r["arquivo"]),
      checksum: String(r["checksum"]),
    }));

    const plano = planejar(noDisco, aplicadas);
    const orfasNoBanco = orfas(aplicadas, noDisco);

    if (plano.divergentes.length > 0) {
      console.error("MIGRAÇÕES DIVERGENTES — nada será aplicado:", plano.divergentes);
      process.exit(1);
    }
    if (orfasNoBanco.length > 0) {
      console.error("MIGRAÇÕES ÓRFÃS no banco (arquivo apagado do disco):", orfasNoBanco);
      process.exit(1);
    }

    for (const migracao of plano.aplicar) {
      const sql = readFileSync(`db/migrations/${migracao.arquivo}`, "utf8");
      process.stdout.write(`aplicando ${migracao.arquivo}… `);
      await cliente.query("BEGIN");
      try {
        await cliente.query(sql);
        await cliente.query("INSERT INTO schema_migracoes (arquivo, checksum) VALUES ($1, $2)", [
          migracao.arquivo,
          migracao.checksum,
        ]);
        await cliente.query("COMMIT");
        console.log("ok");
      } catch (erro) {
        await cliente.query("ROLLBACK").catch(() => undefined);
        console.log("FALHOU (revertida)");
        throw new Error(
          `migração ${migracao.arquivo} falhou e foi revertida: ${(erro as Error).message}`,
        );
      }
    }

    if (plano.aplicar.length === 0) {
      console.log("Banco em dia: nenhuma migração pendente.");
    } else {
      console.log(`${plano.aplicar.length} migração(ões) aplicada(s).`);
    }
  } finally {
    await cliente.end();
  }
}

main().catch((erro) => {
  console.error(erro);
  process.exit(1);
});
