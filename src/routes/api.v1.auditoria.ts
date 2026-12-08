/**
 * ROTA HTTP: /api/v1/auditoria
 *
 * A lógica vive em `src/auditor/api-handler.ts` (testada sem servidor); esta
 * rota só liga o Web Request/Response do runtime.
 *
 * A API responde no host da própria aplicação — por isso o CSP do app precisa
 * liberar `connect-src 'self'` (já garantido em `src/lib/headers-seguranca.ts`).
 */

import { createFileRoute } from "@tanstack/react-router";
import { atenderApiAuditoria } from "@/auditor/api-handler";

export const Route = createFileRoute("/api/v1/auditoria")({
  server: {
    handlers: {
      POST: ({ request }) => atenderApiAuditoria(request),
      OPTIONS: ({ request }) => atenderApiAuditoria(request),
      GET: ({ request }) => atenderApiAuditoria(request),
    },
  },
});
