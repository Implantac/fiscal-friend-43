/**
 * PAINEL DE DIAGNÓSTICO — o catálogo de padrões na tela
 *
 * Mostra, para o resultado da auditoria, os padrões de defeito reconhecidos:
 * causa provável, responsável técnico, passos de confirmação, correção e o
 * ticket pronto. Quando nenhum padrão casa, diz isso com clareza — em vez de
 * encher a tela de campos vazios.
 */

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Copy, Check, History, Stethoscope, UserCog } from "lucide-react";
import { toast } from "sonner";
import {
  PADROES,
  RESPONSAVEL_ROTULO,
  contextoDe,
  textoDoTicket,
  type DiagnosticoPadrao,
} from "@/auditor/padroes";
import type { RelatorioAuditoria } from "@/auditor/tipos";
import type { RecorrenciaCaso } from "@/auditor/memoria";

const ROTULO_ALCANCE: Record<DiagnosticoPadrao["padrao"]["alcance"], string> = {
  nota_isolada: "nota isolada",
  lote: "lote de notas",
  todos_os_clientes: "todos os clientes",
};

export function PainelDiagnostico({
  relatorio,
  recorrencia,
}: {
  relatorio: RelatorioAuditoria;
  recorrencia: RecorrenciaCaso | null;
}) {
  const [copiado, setCopiado] = useState<string | null>(null);

  const copiarTicket = async (d: DiagnosticoPadrao) => {
    const texto = textoDoTicket(
      d,
      contextoDe(relatorio.documento, relatorio.itens, relatorio.achados),
    );
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(d.padrao.id);
      toast.success("Ticket copiado — pronto para o chamado.");
      setTimeout(() => setCopiado(null), 2000);
    } catch {
      toast.error("Não foi possível copiar neste navegador.");
    }
  };

  const diagnosticos = relatorio.diagnosticos;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm">
          <Stethoscope className="h-4 w-4" /> Diagnóstico — padrões conhecidos
          {diagnosticos.length > 0 && <Badge variant="outline">{diagnosticos.length}</Badge>}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {recorrencia && (
          <div className="flex items-start gap-2 rounded-md border border-border bg-muted/40 p-2.5 text-xs">
            <History className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              <strong>Já vimos este caso.</strong> O mesmo conjunto de achados apareceu{" "}
              {recorrencia.ocorrencias}× desde {recorrencia.primeiraEm.slice(0, 10)}
              {recorrencia.doMesmoEmitente > 0
                ? ` — ${recorrencia.doMesmoEmitente}× com este mesmo emitente`
                : ""}
              . Última vez: {recorrencia.ultimaEm.slice(0, 10)}.
            </span>
          </div>
        )}

        {diagnosticos.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Nenhum padrão do catálogo casou com este resultado. Isso acontece com defeito novo ou
            com documento que não apresenta divergência. {PADROES.length} padrões estão catalogados
            — se este caso virar recorrente, ele merece virar um padrão novo.
          </p>
        )}

        {diagnosticos.map((d) => {
          const p = d.padrao;
          return (
            <div key={p.id} className="rounded-md border border-border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                  {p.id}
                </span>
                <p className="font-medium text-sm">{p.nome}</p>
                <Badge variant="outline" className="ml-auto text-[10px]">
                  {ROTULO_ALCANCE[p.alcance]}
                </Badge>
              </div>

              <p className="mt-1 text-xs text-muted-foreground">{p.resumo}</p>

              <div className="mt-2 flex items-center gap-1.5 text-xs">
                <UserCog className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="text-muted-foreground">Responsável:</span>
                <span className="font-medium">{RESPONSAVEL_ROTULO[p.responsavel]}</span>
                <span className="ml-2 text-muted-foreground">Confiança: {d.confianca}</span>
              </div>

              <div className="mt-2 space-y-2">
                <Campo titulo="Causa provável" texto={p.causaProvavel} />
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Passos de confirmação
                  </p>
                  <ol className="ml-4 list-decimal space-y-0.5 text-xs">
                    {p.passosConfirmacao.map((passo) => (
                      <li key={passo}>{passo}</li>
                    ))}
                  </ol>
                </div>
                <Campo titulo="Correção" texto={p.correcao} />
                {d.evidencias.length > 0 && (
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Evidências
                    </p>
                    <ul className="mt-0.5 space-y-0.5 text-xs">
                      {d.evidencias.map((e) => (
                        <li key={e.rotulo} className="truncate">
                          <span className="text-muted-foreground">{e.rotulo}:</span>{" "}
                          <span className="font-mono">{e.valor}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <Button
                variant="outline"
                size="sm"
                className="mt-2.5"
                onClick={() => void copiarTicket(d)}
              >
                {copiado === p.id ? (
                  <Check className="mr-1 h-3.5 w-3.5" />
                ) : (
                  <Copy className="mr-1 h-3.5 w-3.5" />
                )}
                Copiar ticket do chamado
              </Button>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

function Campo({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        {titulo}
      </p>
      <p className="text-xs leading-relaxed">{texto}</p>
    </div>
  );
}
