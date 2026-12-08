/**
 * DECOMPOSIÇÃO DA BASE DO IBS/CBS — a tela que explica o erro.
 *
 * Mostra, na ordem da fórmula do art. 12 da LC 214/2025, cada parcela que
 * compõe a base, com sinal, valor e a soma final — ao lado do valor que o ERP
 * gravou no XML. É a tradução visual do achado `BASE-UB16-10`: o suporte não
 * precisa decorar a fórmula para explicar ao cliente de onde saiu cada centavo.
 *
 * Quando o item não tem grupo de cálculo (CST não tributado), a tela diz isso
 * em vez de exibir uma tabela vazia.
 */

import { ArrowRight, Calculator, Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatar } from "@/lib/money";
import type { ItemRecalculado } from "@/auditor/tipos";

const brl = (v: bigint) => `R$ ${formatar(v)}`;

export function DecomposicaoBase({ item }: { item: ItemRecalculado | null }) {
  if (!item) {
    return (
      <Card>
        <CardContent className="flex items-start gap-2 pt-6 text-sm text-muted-foreground">
          <Info className="mt-0.5 h-4 w-4" /> Nenhum item para detalhar.
        </CardContent>
      </Card>
    );
  }

  const temBase = item.baseRecalculada != null && item.baseXml != null;
  const divergente =
    item.diferencaBase != null && (item.diferencaBase > 1n || item.diferencaBase < -1n);

  return (
    <Card className="min-w-0">
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-center gap-2 text-sm">
          <Calculator className="h-4 w-4" /> Composição da base — item {item.nItem}
          {item.cstIbs && <Badge variant="outline">CST {item.cstIbs}</Badge>}
          {item.cClassTrib && <Badge variant="outline">cClassTrib {item.cClassTrib}</Badge>}
          {item.cfop && <Badge variant="outline">CFOP {item.cfop}</Badge>}
        </CardTitle>
        {item.xProd && <p className="truncate text-xs text-muted-foreground">{item.xProd}</p>}
      </CardHeader>
      <CardContent className="space-y-3">
        {item.bloqueio && (
          <div className="flex items-start gap-2 rounded-md border border-border bg-muted/40 p-2.5 text-xs text-muted-foreground">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {item.bloqueio}
          </div>
        )}

        {!temBase ? (
          <p className="text-sm text-muted-foreground">
            Item sem grupo de cálculo <span className="font-mono">gIBSCBS</span> — não há base
            informada para comparar com a composição legal.
          </p>
        ) : (
          <>
            <div className="overflow-hidden rounded-md border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="h-8 text-xs">Parcela</TableHead>
                    <TableHead className="h-8 w-24 text-right text-xs">Valor</TableHead>
                    <TableHead className="h-8 w-16 text-right text-xs">Sinal</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {item.parcelas.map((p) => (
                    <TableRow key={`${p.tag}-${p.rotulo}`}>
                      <TableCell className="py-1.5 text-xs">
                        {p.rotulo}{" "}
                        <span className="font-mono text-[10px] text-muted-foreground">{p.tag}</span>
                      </TableCell>
                      <TableCell className="py-1.5 text-right font-mono text-xs">
                        {brl(p.valor)}
                      </TableCell>
                      <TableCell className="py-1.5 text-right">
                        <span className={p.sinal === 1 ? "text-emerald-700" : "text-destructive"}>
                          {p.sinal === 1 ? "+" : "−"}
                        </span>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <Resumo rotulo="Base do ERP (XML)" valor={brl(item.baseXml!)} />
              <Resumo
                rotulo="Base pela lei (art. 12)"
                valor={brl(item.baseRecalculada!)}
                destaque
              />
              <Resumo
                rotulo="Diferença"
                valor={
                  item.diferencaBase == null
                    ? "—"
                    : `${item.diferencaBase > 0n ? "+" : ""}${brl(item.diferencaBase)}`
                }
                alerta={divergente}
              />
            </div>

            {divergente && (
              <p className="flex items-start gap-2 rounded-md bg-amber-50 p-2.5 text-xs text-amber-900">
                <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  {item.diferencaBase! > 0n
                    ? "O ERP gravou base MENOR que a lei — o IBS/CBS saiu a menor na nota."
                    : "O ERP gravou base MAIOR que a lei — o IBS/CBS saiu a maior na nota."}{" "}
                  Impacto estimado:{" "}
                  <strong>{item.impactoBase != null ? brl(item.impactoBase) : "—"}</strong>.
                </span>
              </p>
            )}
          </>
        )}

        <div className="rounded-md border border-border">
          <p className="border-b border-border bg-muted/40 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            Conferência valor × base × alíquota
          </p>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="h-8 text-xs">Tributo</TableHead>
                <TableHead className="h-8 text-right text-xs">Alíq. efetiva</TableHead>
                <TableHead className="h-8 text-right text-xs">No XML</TableHead>
                <TableHead className="h-8 text-right text-xs">Pela base do XML</TableHead>
                <TableHead className="h-8 text-right text-xs">Pela base da lei</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {item.tributos.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="py-2 text-xs text-muted-foreground">
                    Sem parcelas de IBS/CBS para conferir.
                  </TableCell>
                </TableRow>
              )}
              {item.tributos.map((t) => {
                const difSefaz =
                  t.diferencaSefaz != null && (t.diferencaSefaz > 1n || t.diferencaSefaz < -1n);
                return (
                  <TableRow key={t.nome}>
                    <TableCell className="py-1.5 text-xs">{t.nome}</TableCell>
                    <TableCell className="py-1.5 text-right font-mono text-xs">
                      {t.aliquotaEfetiva != null ? `${t.aliquotaEfetiva}%` : "—"}
                      {t.viaReducao && (
                        <span className="ml-1 text-[10px] text-muted-foreground">(gRed)</span>
                      )}
                    </TableCell>
                    <TableCell className="py-1.5 text-right font-mono text-xs">
                      {t.valorXml != null ? brl(t.valorXml) : "—"}
                    </TableCell>
                    <TableCell
                      className={`py-1.5 text-right font-mono text-xs ${difSefaz ? "text-destructive" : ""}`}
                    >
                      {t.esperadoSefaz != null ? brl(t.esperadoSefaz) : "—"}
                    </TableCell>
                    <TableCell className="py-1.5 text-right font-mono text-xs">
                      {t.recalculadoLegal != null ? brl(t.recalculadoLegal) : "—"}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        <p className="text-[11px] leading-relaxed text-muted-foreground">
          <strong>Como ler:</strong> a coluna “pela base do XML” é a conta que a SEFAZ faz (base
          informada × alíquota, tolerância de 1 centavo). A coluna “pela base da lei” aplica a
          alíquota sobre a base recomposta pelo art. 12 da LC 214/2025. Quando as duas divergem, a
          nota pode estar autorizada com imposto errado.
        </p>
      </CardContent>
    </Card>
  );
}

function Resumo({
  rotulo,
  valor,
  destaque,
  alerta,
}: {
  rotulo: string;
  valor: string;
  destaque?: boolean;
  alerta?: boolean;
}) {
  return (
    <div
      className={`rounded-md border p-2.5 ${
        alerta
          ? "border-amber-300 bg-amber-50"
          : destaque
            ? "border-primary/40 bg-accent/40"
            : "border-border"
      }`}
    >
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{rotulo}</p>
      <p className="font-mono text-sm font-medium">{valor}</p>
    </div>
  );
}
