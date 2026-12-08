/**
 * ROTA HTTP: /api/v1/auditoria/lote
 *
 * Auditoria em lote (até 50 documentos por chamada) para o ERP reprocessar
 * dias inteiros de emissão. Um documento inválido não derruba o lote: ele
 * volta com `status` e `erro` próprios, para o suporte tratar só o que falhou.
 */

import { createFileRoute } from "@tanstack/react-router";
import { atenderApiAuditoria } from "@/auditor/api-handler";

export const Route = createFileRoute("/api/v1/auditoria/lote")({
  server: {
    handlers: {
      POST: ({ request }) => atenderApiAuditoria(request),
      OPTIONS: ({ request }) => atenderApiAuditoria(request),
      GET: ({ request }) => atenderApiAuditoria(request),
    },
  },
});
