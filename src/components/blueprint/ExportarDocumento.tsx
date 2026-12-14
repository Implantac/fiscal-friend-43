import { useState } from "react";
import { FileCode2, FileText, Eye, ShieldAlert, ShieldCheck, ShieldQuestion } from "lucide-react";
import { toast } from "sonner";
import type { DocumentoGerado } from "@/simulation/documento-saida";
import { preValidarXml, type PreValidacao } from "@/simulation/pre-validacao";
import { baixarPdf, baixarXml } from "@/simulation/documento-pdf";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

/** Painel de pré-validação: o laboratório apontado para o XML recém-gerado. */
function PainelPreValidacao({ pre }: { pre: PreValidacao }) {
  if (pre.veredito === "indisponivel") {
    return (
      <div className="rounded-md border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
        <p className="flex items-center gap-1.5 font-medium text-foreground">
          <ShieldQuestion className="size-3.5" aria-hidden /> Pré-validação indisponível
        </p>
        <p className="mt-1">{pre.motivo}</p>
      </div>
    );
  }
  if (pre.veredito === "limpo") {
    return (
      <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs">
        <p className="flex items-center gap-1.5 font-medium">
          <ShieldCheck className="size-3.5" aria-hidden /> Pré-validação: nenhum achado
        </p>
        <p className="mt-1 text-muted-foreground">
          O laboratório não encontrou divergência nas famílias de regra que cobre. Isto não é
          validação de XSD nem aceitação de autorizador.
        </p>
      </div>
    );
  }
  const c = pre.porSeveridade;
  return (
    <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs space-y-1.5">
      <p className="flex items-center gap-1.5 font-medium">
        <ShieldAlert className="size-3.5" aria-hidden /> Pré-validação: {pre.total}{" "}
        {pre.total === 1 ? "achado" : "achados"} — este XML, como está, não passaria na validação
        vigente
      </p>
      <p className="text-muted-foreground">
        {c.erro} erro(s), {c.risco} risco(s), {c.alerta} alerta(s), {c.info} info(s)
        {pre.total > pre.achados.length ? ` — exibindo os ${pre.achados.length} primeiros` : ""}.
      </p>
      <ul className="list-disc space-y-0.5 pl-4">
        {pre.achados.map((a) => (
          <li key={`${a.id}-${a.titulo}`}>
            <span className="font-medium uppercase">{a.severidade}</span> · {a.id} — {a.titulo}
            {a.regra ? <span className="text-muted-foreground"> (regra {a.regra})</span> : null}
            {a.rejeicao ? (
              <span className="text-muted-foreground"> · rejeição {a.rejeicao}</span>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground">
        Comparação com regras vigentes (MOC/Notas Técnicas) feita pelo laboratório — não é decisão
        de autorizador, XSD nem parecer fiscal.
      </p>
    </div>
  );
}

/**
 * Gera o XML (leiaute oficial vigente) e a representação impressa em PDF,
 * ambos SEM VALOR FISCAL, a partir dos dados preenchidos na tela.
 *
 * Na primeira geração roda a **pré-validação** (`src/simulation/pre-validacao.ts`):
 * as mesmas famílias de regra do `src/auditor` aplicadas ao XML recém-gerado,
 * para o usuário ver o delta entre "o simulador gerou" e "o fisco aceitaria".
 */
export function ExportarDocumento({
  gerar,
  rotuloPdf,
}: {
  gerar: () => DocumentoGerado;
  rotuloPdf: string;
}) {
  const [previa, setPrevia] = useState<string | null>(null);
  const [preValidacao, setPreValidacao] = useState<PreValidacao | null>(null);

  const acao = async (tipo: "xml" | "pdf" | "ver") => {
    try {
      const d = gerar();
      if (preValidacao === null) setPreValidacao(preValidarXml(d.xml));
      if (tipo === "xml") baixarXml(d.xml, d.nomeBase);
      else if (tipo === "pdf") await baixarPdf(d.pdf, d.nomeBase);
      else setPrevia((p) => (p ? null : d.xml));
    } catch (e) {
      toast.error("Não foi possível gerar o arquivo", {
        description: e instanceof Error ? e.message : String(e),
      });
    }
  };

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">Gerar arquivos</span>
          <Badge variant="outline">Sem valor fiscal</Badge>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" onClick={() => acao("ver")}>
              <Eye className="size-4" aria-hidden /> {previa ? "Ocultar XML" : "Ver XML"}
            </Button>
            <Button size="sm" variant="outline" onClick={() => acao("xml")}>
              <FileCode2 className="size-4" aria-hidden /> Baixar XML
            </Button>
            <Button size="sm" variant="outline" onClick={() => acao("pdf")}>
              <FileText className="size-4" aria-hidden /> Baixar {rotuloPdf} (PDF)
            </Button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          XML no leiaute oficial vigente, em ambiente de homologação, sem assinatura digital e sem
          protocolo. Os tributos são calculados com percentuais de cenário do simulador (não
          oficiais) e a conferência contra os schemas oficiais ainda está pendente.
        </p>
        {preValidacao ? <PainelPreValidacao pre={preValidacao} /> : null}
        {previa ? (
          <pre className="max-h-96 overflow-auto rounded-md border bg-muted/40 p-3 font-mono text-xs">
            {previa}
          </pre>
        ) : null}
      </CardContent>
    </Card>
  );
}
