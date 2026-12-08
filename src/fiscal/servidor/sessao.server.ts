import type { ContextoUsuario } from "@/fiscal/seguranca";
import type { EstruturaDev } from "./estrutura-dev";
import type { DependenciasSessao } from "@/fiscal/servidor/portas-servidor";
import { SessoesMemoria, UsuariosMemoria } from "@/fiscal/servidor/repositorios-memoria";
import { AuditoriaMemoria } from "@/fiscal/auditoria";
import { decisaoAtual, tenantDevId } from "@/fiscal/servidor/ambiente";
import { registroGlobal } from "./registro";

/**
 * Carregamento dinâmico do acesso HTTP. O import estático quebraria o build:
 * `@tanstack/react-start/server` é proibido no bundle do cliente e este módulo
 * é alcançável a partir das rotas.
 */
type Http = typeof import("./http-cookies");
const http = (): Promise<Http> => import("./http-cookies");

type Logica = typeof import("./sessao");
const logica = (): Promise<Logica> => import("./sessao");

/* --------------------------------------------------------------- dependências */

/**
 * REGISTRO GLOBAL — e por que ele não é um simples `let` de módulo.
 *
 * ============================================================================
 * O BUG QUE ISTO CORRIGE
 * ============================================================================
 * Em desenvolvimento, o plugin do framework carrega os módulos de server
 * function com um sufixo de query (`…sessao.functions.ts?tsr-serverfn-split`),
 * que é uma instância de módulo **diferente** da que as rotas importam
 * normalmente. Consequência, observada em execução real:
 *
 *   POST /_serverFn/<iniciarSessao>  -> 200, cookie gravado, sessão criada
 *   GET  /_serverFn/<listarDocumentos> -> "Sessão inválida ou expirada"
 *
 * O login gravava a sessão no `SessoesMemoria` de uma instância do módulo, e
 * `exigirContexto()` — chamado de dentro de `documento.functions.ts`, que
 * importa `sessao.functions.ts` sem a query — consultava o `SessoesMemoria` de
 * outra instância. A sessão existia; o lugar onde ela foi guardada é que não
 * era o mesmo.
 *
 * Um `let` de módulo não sobrevive a isso. `globalThis` sobrevive: qualquer que
 * seja o número de instâncias do módulo, existe um único registro.
 *
 * Em produção o bundle é único e o problema não se manifesta — mas a correção
 * vale para os dois ambientes, e não custa nada.
 */
interface RegistroSessao {
  dependencias?: DependenciasSessao;
  trilha?: AuditoriaMemoria;
  seed?: Promise<void>;
  estrutura?: Promise<EstruturaDev | undefined>;
}

/** Registro em `globalThis`: sobrevive à duplicação de módulos em dev. */
function registro(): RegistroSessao {
  return registroGlobal<RegistroSessao>("__fiscal_friend_43_sessao__");
}

function memoria(): { deps: DependenciasSessao; auditoria: AuditoriaMemoria } {
  const reg = registro();
  if (reg.dependencias && reg.trilha) return { deps: reg.dependencias, auditoria: reg.trilha };
  const usuarios = new UsuariosMemoria();
  const novas: DependenciasSessao = { usuarios, sessoes: new SessoesMemoria() };
  reg.dependencias = novas;
  reg.trilha = new AuditoriaMemoria();
  return { deps: novas, auditoria: reg.trilha };
}

/**
 * Resolve as dependências de autenticação.
 *
 * Ordem de decisão:
 *   1. `FISCAL_PERSISTENCIA=postgres` → Postgres obrigatório; sem conexão, falha.
 *   2. `FISCAL_PERSISTENCIA=auto` (padrão) → Postgres se houver string de conexão
 *      (`SUPABASE_DB_URL` do Lovable Cloud ou `DATABASE_URL`), memória caso contrário.
 *   3. `FISCAL_PERSISTENCIA=memoria` → memória, **recusada em produção**.
 *
 * A regra 3 é a mais importante: um sistema que "funcionasse" com repositório em
 * memória em produção daria a ilusão de login persistente sem guardar nada.
 * Falhar alto é honesto; fingir não é.
 */
export async function obterDependencias(): Promise<DependenciasSessao> {
  const decisao = decisaoAtual();
  if (decisao.tipo === "erro") throw new Error(decisao.mensagem);
  if (decisao.tipo === "memoria") return memoria().deps;

  // Postgres. `conexao-postgres.ts` importa `pg` (Node puro) e por isso só pode
  // ser carregado dinamicamente — nunca estaticamente por módulo alcançável a
  // partir de uma rota.
  const { obterExecutor } = await import("./conexao-postgres");
  const { UsuariosPostgres, SessoesPostgres } = await import("./repositorios-postgres");
  const reg = registro();
  if (!reg.dependencias) {
    const executor = obterExecutor();
    reg.dependencias = {
      usuarios: new UsuariosPostgres(executor),
      sessoes: new SessoesPostgres(executor),
    };
  }
  return reg.dependencias;
}

/** Trilha de auditoria da camada de sessão (mesma instância dos repositórios). */
export function obterAuditoria(): AuditoriaMemoria {
  return memoria().auditoria;
}

/**
 * Estrutura mínima de desenvolvimento (tenant, empresa, estabelecimento).
 *
 * Só existe quando `DEV_AUTH_EMAIL` está definido **e** há banco Postgres. Sem
 * banco não há chaves estrangeiras a satisfazer, e sem `DEV_AUTH_EMAIL` não há
 * arranque de desenvolvimento — em produção nada é criado aqui.
 *
 * O tenant é identificado por UUID determinístico derivado do nome. A versão
 * anterior passava a string `"tenant-dev"` direto, o que quebrava o caminho
 * Postgres em dois lugares: `set_config('app.tenant_id', …)` faz
 * `NULLIF(…)::UUID` e lança em texto que não é UUID, e a chave estrangeira de
 * `tenants` rejeita a linha. Só o caminho em memória "funcionava" — que é
 * justamente o caminho que os testes não cobriam.
 */
export function estruturaDev(): Promise<EstruturaDev | undefined> {
  const reg = registro();
  if (!reg.estrutura) {
    reg.estrutura = (async () => {
      if (!process.env["DEV_AUTH_EMAIL"]) return undefined;
      const { estruturaDevDeterministica } = await import("./estrutura-dev");
      const ids = estruturaDevDeterministica();

      // Em memória não há chave estrangeira a satisfazer: os identificadores
      // são apenas rótulos, e a estrutura "existe" no repositório em memória.
      // Em Postgres as linhas precisam existir de verdade.
      if (decisaoAtual().tipo === "postgres") {
        const { obterExecutor } = await import("./conexao-postgres");
        const { garantirEstruturaDev } = await import("./estrutura-dev");
        return garantirEstruturaDev(obterExecutor());
      }
      return ids;
    })().catch((e) => {
      // Falhar aqui não pode derrubar o login com erro genérico: a mensagem
      // precisa dizer o que aconteceu.
      throw e;
    });
  }
  return reg.estrutura;
}

/**
 * Cria o usuário de desenvolvimento a partir de variáveis de ambiente.
 * Sem `DEV_AUTH_EMAIL`/`DEV_AUTH_SENHA` nada é criado — não existe usuário
 * padrão com senha conhecida embutida no código.
 *
 * A promessa é única e **aguardada** pelo handler de login. A primeira versão
 * desta função era *fire-and-forget* e perdia a corrida com o primeiro login,
 * que falhava sem motivo aparente — o teste HTTP pegou o bug.
 */

export function garantirUsuarioDev(): Promise<void> {
  const reg = registro();
  if (!reg.seed) {
    reg.seed = (async () => {
      const email = process.env["DEV_AUTH_EMAIL"];
      const senha = process.env["DEV_AUTH_SENHA"];
      if (!email || !senha) return;
      const nomeTenant = process.env["DEV_AUTH_TENANT"] ?? "tenant-dev";
      const tenantId = tenantDevId(nomeTenant);
      await estruturaDev();
      const m = await logica();
      await m.criarUsuario(await obterDependencias(), {
        id: process.env["DEV_AUTH_USUARIO"] ?? "usr-dev-1",
        tenantId,
        email,
        senha,
        papel: (process.env["DEV_AUTH_PAPEL"] as ContextoUsuario["papel"]) ?? "administrador",
      });
    })().catch(() => {
      /* usuário já existe — irrelevante */
    });
  }
  return reg.seed;
}

/**
 * Resolve o contexto ou lança. Para uso interno de outras server functions:
 * uma função que exige usuário logado chama `exigirContexto()` no início.
 */
export async function exigirContexto(): Promise<ContextoUsuario> {
  const token = (await http()).lerCookieSessao();
  const contexto = token
    ? await (
        await logica()
      ).resolverContexto(await obterDependencias(), token, new Date().toISOString())
    : null;
  if (!contexto) throw new Error("Sessão inválida ou expirada. Faça login novamente.");
  return contexto;
}
