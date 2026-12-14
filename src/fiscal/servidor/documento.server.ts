import { UnidadeTrabalhoMemoria } from "@/fiscal/persistencia";
import { ServicoNumeracaoMemoria } from "@/fiscal/numeracao";
import { AuditoriaMemoria } from "@/fiscal/auditoria";
import { avisarSeMemoriaEmProducao, decisaoAtual } from "./ambiente";
import { registroGlobal } from "./registro";
import { estruturaDev } from "./sessao.server";
import type { EmUnidadeDeTrabalho } from "./documento";

/* ------------------------------------------------------------------ unidades */

/**
 * Mesmo motivo de `sessao.functions.ts`: em desenvolvimento o framework cria
 * mais de uma instância do módulo (`?tsr-serverfn-split`), e um `let` de módulo
 * abriria um pool de conexões por instância — e daria repositórios em memória
 * distintos para o login e para a consulta. `globalThis` garante um só.
 */
interface RegistroDocumento {
  unidadePostgres?: EmUnidadeDeTrabalho;
  memoria?: UnidadeTrabalhoMemoria;
}

/** Registro em `globalThis`: sobrevive à duplicação de módulos em dev. */
function registro(): RegistroDocumento {
  return registroGlobal<RegistroDocumento>("__fiscal_friend_43_documento__");
}

/**
 * Unidade de trabalho do tenant.
 *
 * Postgres quando há conexão — e aí a unidade de trabalho é uma **transação**
 * com `set_config('app.tenant_id', …)`, que é o que faz a RLS valer. Memória em
 * desenvolvimento, onde não há banco: as escritas ficam no processo e somem ao
 * reiniciar, e a tela diz isso.
 */
export async function unidadeDocumento(): Promise<EmUnidadeDeTrabalho> {
  const decisao = decisaoAtual();
  if (decisao.tipo === "erro") throw new Error(decisao.mensagem);
  avisarSeMemoriaEmProducao(decisao);
  if (decisao.tipo === "memoria") return unidadeMemoria();

  const reg = registro();
  if (!reg.unidadePostgres) {
    const { obterExecutor } = await import("./conexao-postgres");
    const { criarRepositoriosPostgres } = await import("@/fiscal/persistencia-postgres");
    const executor = obterExecutor();
    const fabrica = criarRepositoriosPostgres(executor);

    // A transação É a unidade de trabalho: BEGIN/COMMIT/ROLLBACK e o contexto de
    // tenant ficam com o executor, não com o serviço.
    reg.unidadePostgres = async (tenantId, fn) =>
      executor.emTransacao(tenantId, (tx) => fn(fabrica));
  }
  return reg.unidadePostgres;
}

/**
 * Unidade de trabalho em memória — apenas desenvolvimento.
 *
 * `persistencia.ts`, `numeracao.ts` e `auditoria.ts` são módulos puros (sem
 * `node:*`), então podem ser importados estaticamente. A transação aqui é a de
 * `UnidadeTrabalhoMemoria`: staging, commit e rollback de verdade.
 */
function unidadeMemoria(): EmUnidadeDeTrabalho {
  const reg = registro();
  if (!reg.memoria) {
    reg.memoria = new UnidadeTrabalhoMemoria(new ServicoNumeracaoMemoria(), new AuditoriaMemoria());
  }
  const uow = reg.memoria;
  return async (tenantId, fn) => {
    void tenantId; // a unidade em memória é única; o tenant vai em cada consulta
    try {
      const resultado = await fn(uow);
      await uow.commit();
      return resultado;
    } catch (erro) {
      await uow.rollback();
      throw erro;
    }
  };
}

/**
 * Empresa e estabelecimento a usar quando o chamador não informa.
 *
 * Só existe arranque de desenvolvimento: sem `DEV_AUTH_EMAIL` nada é criado, e
 * em produção a função devolve `undefined` — o documento então é recusado com
 * mensagem clara, em vez de apontar para um estabelecimento inventado.
 *
 * A lógica vive em `sessao.functions.ts` (`estruturaDev`) porque o login precisa
 * da mesma estrutura: duplicá-la aqui seria dois lugares para criar o mesmo
 * tenant com identificadores potencialmente diferentes.
 */
export async function estabelecimentoPadrao(): Promise<
  { empresaId: string; estabelecimentoId: string } | undefined
> {
  return estruturaDev();
}
