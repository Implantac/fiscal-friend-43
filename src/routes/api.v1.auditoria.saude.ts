/**
 * ROTA HTTP: /api/v1/auditoria/saude
 *
 * Monitoramento sem token (não entra no rate limit). Diz se a autenticação
 * está ligada e qual versão de tabelas a API está usando — o suporte precisa
 * disso para saber se o laudo cita a NT vigente antes de mandar ao cliente.
 */

import { createFileRoute } from "@tanstack/react-router";
import { atenderApiAuditoria } from "@/auditor/api-handler";

export const Route = createFileRoute("/api/v1/auditoria/saude")({
  server: {
    handlers: {
      GET: ({ request }) => atenderApiAuditoria(request),
      OPTIONS: ({ request }) => atenderApiAuditoria(request),
    },
  },
});
