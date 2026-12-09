/**
 * LOTE NA TELA — a aba "Lote" do auditor
 *
 * Recebe vários XMLs (arrastar ou selecionar), audita todos no navegador e
 * mostra as duas coisas que decidem o chamado: o ranking de emitentes por
 * impacto e os padrões de defeito que se repetem.
 *
 * O documento individual continua existindo: clicar num item da lista abre o
 * laudo completo dele na aba "Enviar XML do ERP". Aqui o objetivo é a visão de
 * conjunto — nada de XML sai da máquina.
 */

import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  FileStack,
  FileDown,
  ListFilter,
  OctagonAlert,
  RotateCcw,
  Upload,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  auditarLoteLocal,
  resumirLote,
  vereditoDoLote,
  MAXIMO_DOCUMENTOS_TELA,
  type EntradaLote,
  type ItemLoteLocal,
  type ResumoLote,
} from "@/auditor/lote";
import { AMOSTRAS } from "@/auditor/amostras";
import { AMOSTRAS_TRANSPORTE } from "@/auditor/amostras-transporte";
import { formatar } from "@/lib/money";
import { baixarLaudoLotePdf } from "@/auditor/lote-pdf";

type Filtro = "todos" | "erro" | "risco" | "limpo" | "falha";

export function LoteAuditoria({
  onAbrirDocumento,
}: {
  /** Leva o XML do item para a aba de documento único, com o laudo aberto. */
  onAbrirDocumento: (xml: string) => void;
}) {
  const [estado, setEstado] = useState<{
    itens: ItemLoteLocal[];
    entradas: Map<string, string>;
  }>({ itens: [], entradas: new Map() });
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [ocupado, setOcupado] = useState(false);
  const [gerandoPdf, setGerandoPdf] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const resumo = useMemo(() => resumirLote(estado.itens), [estado.itens]);
  const itensFiltrados = useMemo(() => {
    if (filtro === "todos") return estado.itens;
    return estado.itens.filter((i) => {
      if (filtro === "falha") return i.status === "falha";
      if (filtro === "limpo")
        return (
          i.status === "ok" &&
          (i.relatorio?.resumo.erros ?? 0) === 0 &&
          (i.relatorio?.resumo.riscos ?? 0) === 0
        );
      if (filtro === "erro") return (i.relatorio?.resumo.erros ?? 0) > 0;
      return (i.relatorio?.resumo.riscos ?? 0) > 0;
    });
  }, [estado.itens, filtro]);

  const processarArquivos = async (arquivos: FileList | File[]) => {
    const lista = [...arquivos].filter(
      (f) => f.name.toLowerCase().endsWith(".xml") || f.type.includes("xml") || f.type === "",
    );
    if (lista.length === 0) {
      toast.error("Nenhum arquivo .xml encontrado.");
      return;
    }
    const espaco = MAXIMO_DOCUMENTOS_TELA - estado.itens.length;
    if (espaco <= 0) {
      toast.error(`O lote na tela aceita até ${MAXIMO_DOCUMENTOS_TELA} documentos.`);
      return;
    }
    const aceitos = lista.slice(0, espaco);
    if (lista.length > espaco) {
      toast.warning(`Só ${espaco} arquivo(s) couberam no limite de ${MAXIMO_DOCUMENTOS_TELA}.`);
    }
    if (aceitos.some((f) => f.size > 20_000_000)) {
      toast.error("Há arquivo acima de 20 MB — ele foi ignorado.");
    }
    setOcupado(true);
    try {
      const entradas: EntradaLote[] = [];
      for (const [indice, arquivo] of aceitos.entries()) {
        if (arquivo.size > 20_000_000) continue;
        const xml = await arquivo.text();
        entradas.push({
          id: `${arquivo.name}-${estado.itens.length + indice}`,
          origem: arquivo.name,
          xml,
        });
      }
      // setState em função: o lote pode ser alimentado em várias levas.
      setEstado((anterior) => {
        const novos = auditarLoteLocal(entradas);
        const mapa = new Map(anterior.entradas);
        for (const [i, e] of entradas.entries()) {
          const item = novos[i];
          if (item) mapa.set(item.id, e.xml);
        }
        return { itens: [...anterior.itens, ...novos], entradas: mapa };
      });
      toast.success(`${entradas.length} documento(s) auditados no navegador.`);
    } finally {
      setOcupado(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const adicionarAmostras = () => {
    const amostras = AMOSTRAS_PARA_LOTE.map((a) => ({
      id: `${a.nome}-${estado.itens.length}-${Math.random().toString(36).slice(2, 6)}`,
      origem: a.nome,
      xml: a.xml,
    }));
    setEstado((anterior) => {
      const novos = auditarLoteLocal(amostras);
      const mapa = new Map(anterior.entradas);
      for (const [i, e] of amostras.entries()) {
        const item = novos[i];
        if (item) mapa.set(item.id, e.xml);
      }
      return { itens: [...anterior.itens, ...novos], entradas: mapa };
    });
    toast.success("Lote de demonstração carregado.");
  };

  const limpar = () => {
    setEstado({ itens: [], entradas: new Map() });
    setFiltro("todos");
  };

  const copiarResumo = async () => {
    const texto = textoDoResumo(resumo);
    try {
      await navigator.clipboard.writeText(texto);
      toast.success("Resumo do lote copiado — pronto para o chamado.");
    } catch {
      toast.error("O navegador bloqueou a cópia.");
    }
  };

  const baixarPdfLote = async () => {
    setGerandoPdf(true);
    try {
      await baixarLaudoLotePdf(resumo, estado.itens);
      toast.success("Laudo consolidado do lote baixado.", {
        description: "O PDF foi gerado neste dispositivo; nenhum XML foi enviado.",
      });
    } catch {
      toast.error("Não foi possível gerar o PDF do lote.");
    } finally {
      setGerandoPdf(false);
    }
  };

  const baixarResumo = () => {
    const linhas = [
      "RESUMO DO LOTE — Auditor IBS/CBS (Fiscal Friend 43)",
      `Gerado em ${new Date().toLocaleString("pt-BR")}`,
      "Execução local no navegador: nenhum XML foi enviado a servidor.",
      "",
      vereditoDoLote(resumo),
      "",
      ...textoDoResumo(resumo).split("\n"),
      "",
      ...estado.itens.flatMap((item) =>
        item.relatorio
          ? [`${item.origem}: ${item.relatorio.resumo.veredito}`]
          : [`${item.origem}: FALHA — ${item.erro?.mensagem ?? "erro de leitura"}`],
      ),
    ];
    const blob = new Blob([linhas.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `resumo-lote-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (estado.itens.length === 0) {
    return (
      <Card>
        <CardContent className="pt-6">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setArrastando(true);
            }}
            onDragLeave={() => setArrastando(false)}
            onDrop={(e) => {
              e.preventDefault();
              setArrastando(false);
              void processarArquivos(e.dataTransfer.files);
            }}
            className={`flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed px-6 py-14 text-center transition-colors ${
              arrastando ? "border-primary bg-accent" : "border-border"
            }`}
          >
            <FileStack className="h-10 w-10 text-muted-foreground" />
            <div>
              <p className="font-medium">Arraste arquivos XML para cá</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Selecione ou arraste vários arquivos de uma vez (até {MAXIMO_DOCUMENTOS_TELA}). A
                auditoria acontece aqui no navegador — os XMLs não saem da máquina.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <input
                ref={inputRef}
                type="file"
                multiple
                accept=".xml,application/xml,text/xml"
                className="hidden"
                onChange={(e) => e.target.files && void processarArquivos(e.target.files)}
              />
              <Button onClick={() => inputRef.current?.click()} disabled={ocupado}>
                <Upload className="mr-1 h-4 w-4" /> Selecionar XMLs
              </Button>
              <Button variant="outline" onClick={adicionarAmostras} disabled={ocupado}>
                Carregar lote de demonstração
              </Button>
            </div>
            <p className="mt-1 max-w-lg text-xs text-muted-foreground">
              O lote de demonstração usa as mesmas amostras da API: duas notas com a base do ICMS
              errada, uma NFS-e com defeitos da NT 009, um CT-e e uma nota correta.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card className={resumo.falha > 0 ? "border-destructive/40" : undefined}>
        <CardContent className="flex flex-wrap items-start gap-3 pt-6">
          {resumo.falha > 0 ? (
            <OctagonAlert className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
          ) : resumo.documentosComErro > 0 ? (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
          )}
          <div className="min-w-0 flex-1">
            <p className="font-medium leading-snug">{vereditoDoLote(resumo)}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Badge variant="outline">{resumo.total} documento(s)</Badge>
              <Badge variant="outline">{resumo.sucesso} lido(s)</Badge>
              {resumo.falha > 0 && <Badge variant="outline">{resumo.falha} ilegível(is)</Badge>}
              <Badge variant="outline">{resumo.documentosComErro} com erro</Badge>
              <Badge variant="outline">{resumo.documentosComRisco} com risco</Badge>
              {resumo.aprovados > 0 && <Badge variant="outline">{resumo.aprovados} limpo(s)</Badge>}
              {resumo.divergenciaCentavos > 0n && (
                <Badge variant="outline">
                  divergência R$ {formatar(resumo.divergenciaCentavos)}
                </Badge>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={copiarResumo}>
              <Copy className="mr-1 h-4 w-4" /> Resumo
            </Button>
            <Button variant="outline" size="sm" onClick={baixarResumo}>
              <Download className="mr-1 h-4 w-4" /> .txt
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void baixarPdfLote()}
              disabled={gerandoPdf || ocupado}
              aria-label="Baixar laudo consolidado do lote em PDF"
            >
              <FileDown className="mr-1 h-4 w-4" /> {gerandoPdf ? "Gerando PDF…" : "Laudo PDF"}
            </Button>
            <Button variant="outline" size="sm" onClick={adicionarAmostras} disabled={ocupado}>
              <FileStack className="mr-1 h-4 w-4" /> Amostras
            </Button>
            <Button variant="ghost" size="sm" onClick={limpar}>
              <RotateCcw className="mr-1 h-4 w-4" /> Limpar
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <PainelReincidencia resumo={resumo} />
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <ListFilter className="h-4 w-4" /> Documentos ({itensFiltrados.length}
              {filtro !== "todos" ? ` de ${estado.itens.length}` : ""})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex flex-wrap gap-1">
              {(
                [
                  ["todos", "todos"],
                  ["erro", "com erro"],
                  ["risco", "com risco"],
                  ["limpo", "limpos"],
                  ["falha", "ilegíveis"],
                ] as Array<[Filtro, string]>
              ).map(([valor, rotulo]) => (
                <Button
                  key={valor}
                  variant={filtro === valor ? "secondary" : "ghost"}
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => setFiltro(valor)}
                >
                  {rotulo}
                </Button>
              ))}
            </div>
            <div className="max-h-[28rem] space-y-1.5 overflow-y-auto pr-1">
              {itensFiltrados.length === 0 && (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Nenhum documento neste filtro.
                </p>
              )}
              {itensFiltrados.map((item) => (
                <ItemDocumento
                  key={item.id}
                  item={item}
                  xml={estado.entradas.get(item.id)}
                  onAbrir={onAbrirDocumento}
                />
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- reincidência */

function PainelReincidencia({ resumo }: { resumo: ResumoLote }) {
  return (
    <div className="min-w-0 space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Users className="h-4 w-4" /> Por emitente (impacto)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {resumo.emitentes.map((e) => (
            <div key={e.cnpj ?? e.nome ?? "?"} className="rounded-md border p-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {e.nome ?? "Emitente não informado"}
                  </p>
                  <p className="font-mono text-[11px] text-muted-foreground">{e.cnpj ?? "—"}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold">R$ {formatar(e.divergenciaCentavos)}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {e.documentos} doc · {e.comErro} erro · {e.comRisco} risco
                  </p>
                </div>
              </div>
              {e.padroes.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {e.padroes.map((p) => (
                    <span
                      key={p.id}
                      className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
                      title={`${p.nome} — responsável: ${p.responsavel}`}
                    >
                      {p.id} {p.ocorrencias}×
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Padrões reincidentes</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {resumo.padroesReincidentes.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhum defeito se repetiu neste lote — os achados são isolados, nota a nota.
            </p>
          ) : (
            resumo.padroesReincidentes.map((p, i) => (
              <div key={p.id} className="flex items-start gap-2 rounded-md border p-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm leading-snug">{p.nome}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {p.ocorrencias}× em {p.emitentes.length} emitente(s) · responsável:{" "}
                    <span className="font-medium">{p.responsavel}</span>
                  </p>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/* ---------------------------------------------------------------- documento */

function ItemDocumento({
  item,
  xml,
  onAbrir,
}: {
  item: ItemLoteLocal;
  xml: string | undefined;
  onAbrir: (xml: string) => void;
}) {
  if (item.status === "falha" || !item.relatorio) {
    return (
      <div className="rounded-md border border-destructive/40 p-2.5">
        <div className="flex items-start gap-2">
          <OctagonAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{item.origem}</p>
            <p className="text-xs text-muted-foreground">{item.erro?.mensagem}</p>
          </div>
        </div>
      </div>
    );
  }
  const r = item.relatorio;
  const severidade = r.resumo.erros > 0 ? "erro" : r.resumo.riscos > 0 ? "risco" : "limpo";
  const Icone =
    severidade === "erro" ? OctagonAlert : severidade === "risco" ? AlertTriangle : CheckCircle2;
  const cor =
    severidade === "erro"
      ? "text-destructive"
      : severidade === "risco"
        ? "text-amber-600"
        : "text-emerald-600";
  return (
    <button
      onClick={() => xml && onAbrir(xml)}
      className="w-full rounded-md border p-2.5 text-left transition-colors hover:bg-accent/50"
      title="Abrir o laudo completo deste documento"
    >
      <div className="flex items-start gap-2">
        <Icone className={`mt-0.5 h-4 w-4 shrink-0 ${cor}`} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-1">
            <p className="truncate text-sm font-medium">{item.origem}</p>
            {r.resumo.divergenciaTributaria > 0n && (
              <span className="shrink-0 text-[11px] text-muted-foreground">
                R$ {formatar(r.resumo.divergenciaTributaria)}
              </span>
            )}
          </div>
          <p className="truncate text-[11px] text-muted-foreground">
            {r.documento.modelo ? `${r.documento.modelo} · ` : ""}
            {r.documento.emit.nome ?? "—"} · {r.resumo.erros}E/{r.resumo.riscos}R/
            {r.resumo.alertas}A
          </p>
          {item.padroes.length > 0 && (
            <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
              {item.padroes.join(" · ")}
            </p>
          )}
        </div>
      </div>
    </button>
  );
}

/* ------------------------------------------------------------------- texto */

function textoDoResumo(resumo: ResumoLote): string {
  const linhas: string[] = [];
  linhas.push(
    `Lote: ${resumo.total} documento(s) — ${resumo.sucesso} lido(s), ${resumo.falha} ilegível(is).`,
  );
  linhas.push(
    `Situação: ${resumo.documentosComErro} com erro, ${resumo.documentosComRisco} com risco, ${resumo.aprovados} limpo(s).`,
  );
  if (resumo.divergenciaCentavos > 0n) {
    linhas.push(`Divergência somada: R$ ${formatar(resumo.divergenciaCentavos)}.`);
  }
  linhas.push("", "POR EMITENTE");
  for (const e of resumo.emitentes) {
    linhas.push(
      `- ${e.nome ?? "—"} (${e.cnpj ?? "—"}): ${e.documentos} doc, ${e.comErro} erro, ${e.comRisco} risco, R$ ${formatar(e.divergenciaCentavos)}`,
    );
    for (const p of e.padroes) linhas.push(`    ${p.id} ${p.ocorrencias}× — ${p.nome}`);
  }
  if (resumo.padroesReincidentes.length > 0) {
    linhas.push("", "PADRÕES REINCIDENTES");
    for (const p of resumo.padroesReincidentes) {
      linhas.push(
        `- ${p.id}: ${p.ocorrencias}× em ${p.emitentes.length} emitente(s) — ${p.nome} (responsável: ${p.responsavel})`,
      );
    }
  }
  return linhas.join("\n");
}

/* ---------------------------------------------------------------- amostras */

/** Lote de demonstração: usa as mesmas amostras que a API e os testes. */
const AMOSTRAS_PARA_LOTE: Array<{ nome: string; xml: string }> = [
  {
    nome: "01-nfe-base-com-icms.xml",
    xml: AMOSTRAS.find((a) => a.id === "base-com-icms")!.gerar(),
  },
  {
    nome: "02-nfe-base-com-icms-repetida.xml",
    xml: AMOSTRAS.find((a) => a.id === "base-com-icms")!.gerar(),
  },
  { nome: "03-nfse-defeitos-nt009.xml", xml: AMOSTRAS_TRANSPORTE.dpsDefeitosNt009.xml },
  { nome: "04-cte-base-errada.xml", xml: AMOSTRAS_TRANSPORTE.cteBaseErrada.xml },
  { nome: "05-nfe-correta.xml", xml: AMOSTRAS.find((a) => a.id === "correta")!.gerar() },
];
