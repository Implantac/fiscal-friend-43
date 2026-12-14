import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { ContextoUsuario } from "@/fiscal/seguranca";

const MINUTOS_COOKIE = 60;

const entradaLogin = z.object({
  tenantId: z.string().min(1).max(64),
  email: z.string().email().max(254),
  senha: z.string().min(8).max(200),
});

type RespostaLogin =
  | { ok: true; dados: { usuario: { id: string; tenantId: string; email: string; papel: string } } }
  | { ok: false; erro: string };

/**
 * Login. Devolve mensagem genérica em falha — nunca "e-mail não encontrado"
 * nem "senha incorreta" separadamente, para não permitir enumeração de contas.
 */
export const iniciarSessao = createServerFn({ method: "POST" })
  .validator((d: unknown) => entradaLogin.parse(d))
  .handler(async ({ data }): Promise<RespostaLogin> => {
    const { garantirUsuarioDev, obterDependencias, obterAuditoria } =
      await import("./sessao.server");
    const auth = await import("./sessao");
    const http = await import("./http-cookies");
    await garantirUsuarioDev();
    const agora = new Date().toISOString();

    let resultado;
    try {
      resultado = await auth.autenticar(await obterDependencias(), {
        tenantId: data.tenantId,
        email: data.email,
        senha: data.senha,
        agora,
        ip: http.ipDoRequest(),
        agente: http.agenteDoRequest(),
      });
    } catch (e) {
      const bloqueado = e instanceof auth.UsuarioBloqueado;
      if (bloqueado || e instanceof auth.CredencialInvalida) {
        // Registra a tentativa sem e-mail (LGPD: dado pessoal apenas quando
        // estritamente necessário) e devolve mensagem genérica.
        await obterAuditoria()
          .registrar({
            em: agora,
            tenantId: data.tenantId,
            usuarioId: "desconhecido",
            papel: "desconhecido",
            acao: "sessao.falha",
            entidade: "sessao",
            entidadeId: "tentativa",
            resumo: bloqueado
              ? "Tentativa de login em conta bloqueada por excesso de falhas."
              : "Tentativa de login com credencial inválida.",
            origem: "usuario",
            sessao: "http",
          })
          .catch(() => {
            /* auditoria é melhor-esforço em falha de credencial */
          });
        return { ok: false, erro: bloqueado ? e.message : "E-mail ou senha inválidos." };
      }
      // Erro inesperado (ex.: persistência não configurada): mensagem honesta,
      // sem sugerir que a credencial estava certa ou errada.
      return {
        ok: false,
        erro: e instanceof Error ? e.message : "Falha inesperada ao iniciar sessão.",
      };
    }

    http.gravarCookieSessao(resultado.token, MINUTOS_COOKIE * 60);

    // Auditoria do login: falhar em registrar FALHA o login (fail closed).
    // Um login que não deixa rastro é pior que um login negado.
    await obterAuditoria().registrar({
      em: agora,
      tenantId: resultado.usuario.tenantId,
      usuarioId: resultado.usuario.id,
      papel: resultado.usuario.papel,
      acao: "sessao.iniciada",
      entidade: "sessao",
      entidadeId: resultado.usuario.id,
      resumo: "Sessão iniciada com sucesso.",
      origem: "usuario",
      sessao: "http",
    });

    return { ok: true, dados: { usuario: resultado.usuario } };
  });

export const encerrarSessao = createServerFn({ method: "POST" }).handler(
  async (): Promise<{ ok: true }> => {
    const http = await import("./http-cookies");
    const logica = await import("./sessao");
    const { obterDependencias, obterAuditoria } = await import("./sessao.server");
    const token = http.lerCookieSessao();
    if (token) {
      try {
        const encerrada = await logica.encerrarSessao(await obterDependencias(), token);
        if (encerrada) {
          // Best-effort (o login é fail-closed; aqui a sessão JÁ foi revogada
          // e uma falha de auditoria não pode transformar logout em 500).
          await obterAuditoria()
            .registrar({
              em: new Date().toISOString(),
              tenantId: encerrada.tenantId,
              usuarioId: encerrada.usuarioId,
              papel: "desconhecido",
              acao: "sessao.encerrada",
              entidade: "sessao",
              entidadeId: encerrada.usuarioId,
              resumo: "Sessão encerrada pelo usuário.",
              origem: "usuario",
              sessao: "http",
            })
            .catch((erro) => {
              console.warn(
                "falha ao registrar auditoria de logout:",
                erro instanceof Error ? erro.message : String(erro),
              );
            });
        }
      } catch (erro) {
        // Revogação pode falhar com banco indisponível — o cookie é limpo de
        // qualquer forma e o próximo request cai em 401.
        console.warn(
          "falha ao encerrar sessão:",
          erro instanceof Error ? erro.message : String(erro),
        );
      }
    }
    http.apagarCookieSessao();
    return { ok: true };
  },
);

/** Contexto do usuário logado, ou `autenticado: false`. */
export const sessaoAtual = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ autenticado: false } | { autenticado: true; contexto: ContextoUsuario }> => {
    const http = await import("./http-cookies");
    const logica = await import("./sessao");
    const { obterDependencias } = await import("./sessao.server");
    const token = http.lerCookieSessao();
    if (!token) return { autenticado: false };
    const contexto = await logica.resolverContexto(
      await obterDependencias(),
      token,
      new Date().toISOString(),
    );
    if (!contexto) return { autenticado: false };
    return { autenticado: true, contexto };
  },
);
