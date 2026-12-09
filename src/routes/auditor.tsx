/**
 * TELA DO AUDITOR DE XML — o produto de suporte fiscal
 *
 * Duas rotas de entrada, um único fluxo:
 *   1. Colar/arrastar o XML que o ERP gerou → auditoria imediata;
 *   2. Não ter XML? Gerar uma nota de teste a partir de um cenário (motor de
 *      simulação abaixo) e já auditá-la, para reproduzir o defeito antes de
 *      abrir chamado.
 *
 * A tela foi desenhada para o fluxo real de atendimento: o veredito em uma
 * linha no topo, os achados ordenados por severidade no meio, e — ao abrir um
 * achado — a composição da base centavo a centavo, que é o que o suporte usa
 * para explicar ao cliente de onde veio a divergência.
 */

import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  AlertTriangle,
  CheckCircle2,
  FileStack,
  FileText,
  FlaskConical,
  Info,
  OctagonAlert,
  Play,
  ShieldQuestion,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/AppShell";
import { AnalyzerHeader } from "@/components/auditor/AnalyzerHeader";
import { DecomposicaoBase } from "@/components/auditor/DecomposicaoBase";
import { SimuladorNota } from "@/components/auditor/SimuladorNota";
import { PainelDiagnostico } from "@/components/auditor/PainelDiagnostico";
import { LoteAuditoria } from "@/components/auditor/LoteAuditoria";
import {
  casoDeRelatorio,
  registrarCaso,
  verificarRecorrencia,
  type RecorrenciaCaso,
} from "@/auditor/memoria";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { analisarXml, ErroAuditoria } from "@/auditor/analisar";
import { AMOSTRAS } from "@/auditor/amostras";
import { AMOSTRAS_TRANSPORTE } from "@/auditor/amostras-transporte";
import type { AchadoAuditoria, RelatorioAuditoria, SeveridadeAchado } from "@/auditor/tipos";
import { formatar } from "@/lib/money";

export const Route = createFileRoute("/auditor")({
  head: () => ({
    meta: [
      { title: "Auditor de XML fiscal — suporte tributário IBS/CBS" },
      {
        name: "description",
        content:
          "Cole o XML da NF-e ou NFC-e e receba a auditoria tributária: CST × cClassTrib, alíquotas vigentes, valor × base e a composição da base do IBS/CBS que a SEFAZ não confere.",
      },
      { property: "og:title", content: "Auditor de XML fiscal — suporte tributário IBS/CBS" },
      {
        property: "og:description",
        content:
          "A auditoria encontra o erro de base que o autorizador aceita: nota autorizada com imposto errado.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuditorPage,
});

const CORES_SEVERIDADE: Record<
  SeveridadeAchado,
  { rotulo: string; classe: string; icone: typeof Info }
> = {
  erro: { rotulo: "Erro", classe: "badge-erro", icone: OctagonAlert },
  risco: { rotulo: "Risco", classe: "badge-risco", icone: AlertTriangle },
  alerta: { rotulo: "Alerta", classe: "badge-alerta", icone: ShieldQuestion },
  info: { rotulo: "Info", classe: "badge-info", icone: Info },
};

function AuditorPage() {
  const [texto, setTexto] = useState("");
  const [relatorio, setRelatorio] = useState<RelatorioAuditoria | null>(null);
  const [erro, setErro] = useState<{ mensagem: string; linha: number | null } | null>(null);
  const [selecionado, setSelecionado] = useState<AchadoAuditoria | null>(null);
  const [origem, setOrigem] = useState<"colado" | "simulado">("colado");
  const [recorrencia, setRecorrencia] = useState<RecorrenciaCaso | null>(null);
  const [aba, setAba] = useState<"xml" | "lote" | "simular">("xml");

  const analisar = (xml: string, de: "colado" | "simulado" = "colado") => {
    if (!xml.trim()) {
      toast.error("Cole ou carregue um XML.");
      return;
    }
    try {
      const r = analisarXml(xml);
      const rec = verificarRecorrencia(r);
      setRelatorio(r);
      setErro(null);
      setSelecionado(r.achados[0] ?? null);
      setOrigem(de);
      setRecorrencia(rec);
      registrarCaso(casoDeRelatorio(r));
      if (de === "simulado") setTexto(xml);
    } catch (e) {
      if (e instanceof ErroAuditoria) {
        setErro({ mensagem: e.message, linha: e.linha });
        setRelatorio(null);
      } else {
        setErro({ mensagem: "Falha inesperada ao ler o XML.", linha: null });
      }
    }
  };

  const carregarArquivo = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 4_000_000) {
      toast.error("Arquivo grande demais (máx. 4 MB).");
      return;
    }
    const xml = await f.text();
    setTexto(xml);
    analisar(xml);
  };

  const carregarAmostra = (id: string) => {
    const amostra = AMOSTRAS.find((a) => a.id === id);
    if (!amostra) return;
    const xml = amostra.gerar();
    setTexto(xml);
    analisar(xml);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        titulo="Auditor de XML fiscal"
        descricao="Carregue o XML gerado pelo ERP (NF-e 55, NFC-e 65, CT-e 57/67 ou NFS-e). A auditoria recalcula a base do IBS/CBS pela fórmula legal — a conferência que o autorizador não faz — além de CST × cClassTrib, alíquotas vigentes e totalização. Detecta o modelo automaticamente."
      />

      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="outline">ANÁLISE LOCAL NO NAVEGADOR</Badge>
        <span>O XML não é enviado a nenhum servidor.</span>
      </div>

      <Tabs
        value={aba}
        onValueChange={(v) => setAba(v as typeof aba)}
        className="min-w-0 space-y-4"
      >
        <div className="w-full min-w-0 overflow-x-auto overscroll-x-contain">
          <TabsList className="w-max justify-start">
            <TabsTrigger value="xml">
              <Upload className="mr-1 h-4 w-4" /> Enviar XML do ERP
            </TabsTrigger>
            <TabsTrigger value="lote">
              <FileStack className="mr-1 h-4 w-4" /> Lote de XMLs
            </TabsTrigger>
            <TabsTrigger value="simular">
              <FlaskConical className="mr-1 h-4 w-4" /> Simular e gerar XML
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="xml" className="space-y-4">
          <Card>
            <CardContent className="space-y-3 pt-6">
              <div className="flex flex-wrap items-center gap-2">
                <label className="cursor-pointer">
                  <input
                    type="file"
                    accept=".xml,application/xml,text/xml"
                    className="hidden"
                    onChange={(e) => void carregarArquivo(e.target.files?.[0])}
                  />
                  <span className="inline-flex h-9 items-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium shadow-xs hover:bg-accent">
                    <Upload className="h-4 w-4" /> Carregar arquivo .xml
                  </span>
                </label>
                <span className="text-xs text-muted-foreground">ou cole o conteúdo abaixo</span>
              </div>
              <Textarea
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                placeholder="<?xml version=... <nfeProc> ..."
                className="min-h-40 font-mono text-xs"
                spellCheck={false}
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button onClick={() => analisar(texto)} disabled={!texto.trim()}>
                  <Play className="mr-1 h-4 w-4" /> Auditar XML
                </Button>
                <span className="text-xs text-muted-foreground">ou use uma amostra:</span>
                {AMOSTRAS.map((a) => (
                  <Button
                    key={a.id}
                    variant="outline"
                    size="sm"
                    onClick={() => carregarAmostra(a.id)}
                    title={a.descricao}
                  >
                    {a.nome}
                  </Button>
                ))}
                {Object.entries(AMOSTRAS_TRANSPORTE).map(([id, a]) => (
                  <Button
                    key={id}
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setTexto(a.xml);
                      analisar(a.xml);
                    }}
                  >
                    {a.nome}
                  </Button>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="lote" className="space-y-4">
          <LoteAuditoria
            onAbrirDocumento={(xml) => {
              setTexto(xml);
              analisar(xml);
              setAba("xml");
            }}
          />
        </TabsContent>

        <TabsContent value="simular">
          <SimuladorNota
            onGerado={(xml) => {
              analisar(xml, "simulado");
              toast.success("XML de cenário gerado e auditado.");
            }}
          />
        </TabsContent>
      </Tabs>

      {erro && (
        <Card className="border-destructive/40">
          <CardContent className="flex items-start gap-3 pt-6">
            <OctagonAlert className="mt-0.5 h-5 w-5 text-destructive" />
            <div>
              <p className="font-medium text-destructive">Não foi possível ler o XML</p>
              <p className="text-sm text-muted-foreground">{erro.mensagem}</p>
              {erro.linha != null && (
                <p className="mt-1 font-mono text-xs text-muted-foreground">linha {erro.linha}</p>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {relatorio && (
        <Resultado
          relatorio={relatorio}
          selecionado={selecionado}
          onSelecionar={setSelecionado}
          origem={origem}
          xml={texto}
          recorrencia={recorrencia}
        />
      )}

      <style>{`
        .badge-erro { background: color-mix(in oklab, var(--destructive) 14%, transparent); color: var(--destructive); }
        .badge-risco { background: color-mix(in oklab, #b45309 16%, transparent); color: #92400e; }
        .badge-alerta { background: color-mix(in oklab, #a16207 12%, transparent); color: #854d0e; }
        .badge-info { background: color-mix(in oklab, var(--muted-foreground) 12%, transparent); color: var(--muted-foreground); }
      `}</style>
    </div>
  );
}

/* ------------------------------------------------------------------ resultado */

function Resultado({
  relatorio,
  selecionado,
  onSelecionar,
  origem,
  xml,
  recorrencia,
}: {
  relatorio: RelatorioAuditoria;
  selecionado: AchadoAuditoria | null;
  onSelecionar: (a: AchadoAuditoria) => void;
  origem: "colado" | "simulado";
  xml: string;
  recorrencia: RecorrenciaCaso | null;
}) {
  const doc = relatorio.documento;
  const resumo = relatorio.resumo;
  const erros = resumo.erros;

  const vereditoIcone = useMemo(() => {
    if (erros > 0) return <OctagonAlert className="h-5 w-5 text-destructive" />;
    if (resumo.riscos > 0) return <AlertTriangle className="h-5 w-5 text-amber-600" />;
    return <CheckCircle2 className="h-5 w-5 text-emerald-600" />;
  }, [erros, resumo.riscos]);

  return (
    <div className="space-y-4">
      <AnalyzerHeader relatorio={relatorio} origem={origem} xml={xml} />

      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 pt-6">
          {vereditoIcone}
          <div className="min-w-0 flex-1">
            <p className="font-medium">{resumo.veredito}</p>
            <p className="text-xs text-muted-foreground">
              {doc.emit.nome ?? "Emitente não informado"} ·{" "}
              {doc.modelo === "55"
                ? "NF-e 55"
                : doc.modelo === "65"
                  ? "NFC-e 65"
                  : `modelo ${doc.modelo}`}{" "}
              · emissão {doc.dhEmi?.slice(0, 10) ?? "—"} · {doc.itens.length} item(ns)
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge variant="outline">{resumo.erros} erro(s)</Badge>
            <Badge variant="outline">{resumo.riscos} risco(s)</Badge>
            <Badge variant="outline">{resumo.alertas} alerta(s)</Badge>
            {resumo.divergenciaTributaria > 0n && (
              <Badge variant="outline">
                divergência R$ {formatar(resumo.divergenciaTributaria)}
              </Badge>
            )}
          </div>
        </CardContent>
      </Card>

      {relatorio.diagnosticos.length > 0 && (
        <PainelDiagnostico relatorio={relatorio} recorrencia={recorrencia} />
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="text-sm">Achados ({relatorio.achados.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {relatorio.achados.length === 0 && (
              <p className="text-sm text-muted-foreground">
                Nenhum achado nas verificações desta versão.
              </p>
            )}
            {relatorio.achados.map((a, i) => {
              const cfg = CORES_SEVERIDADE[a.severidade];
              const Icone = cfg.icone;
              const ativo = selecionado?.id === a.id;
              return (
                <button
                  key={`${a.id}-${i}`}
                  onClick={() => onSelecionar(a)}
                  className={`w-full rounded-md border p-2.5 text-left transition-colors ${
                    ativo ? "border-primary/60 bg-accent" : "border-border hover:bg-accent/50"
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <Icone className="mt-0.5 h-4 w-4 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${cfg.classe}`}
                        >
                          {cfg.rotulo}
                        </span>
                        {a.regra && (
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {a.regra}
                          </span>
                        )}
                        {a.rejeicao && (
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                            rej. {a.rejeicao}
                          </span>
                        )}
                        {a.linha != null && (
                          <span className="font-mono text-[10px] text-muted-foreground">
                            linha {a.linha}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-sm leading-snug">{a.titulo}</p>
                    </div>
                  </div>
                </button>
              );
            })}
          </CardContent>
        </Card>

        <div className="min-w-0 space-y-4">
          {selecionado && <DetalheAchado achado={selecionado} />}
          {selecionado?.nItem != null && (
            <DecomposicaoBase
              item={relatorio.itens.find((i) => i.nItem === selecionado.nItem) ?? null}
            />
          )}
          {selecionado?.nItem == null && relatorio.itens[0] && (
            <DecomposicaoBase item={relatorio.itens[0]} />
          )}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <FileText className="h-4 w-4" /> Contexto do documento
          </CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-4">
            <Campo rotulo="Chave" valor={doc.chave ?? "—"} mono />
            <Campo rotulo="Emitente" valor={doc.emit.nome ?? "—"} />
            <Campo rotulo="CNPJ emitente" valor={doc.emit.cnpj ?? "—"} mono />
            <Campo rotulo="CRT" valor={doc.emit.crt ?? "—"} />
            <Campo rotulo="Destinatário" valor={doc.dest.nome ?? "—"} />
            <Campo rotulo="UF destino" valor={doc.dest.uf ?? "—"} />
            <Campo
              rotulo="Ambiente"
              valor={
                doc.tpAmb === "2"
                  ? "2 · homologação"
                  : doc.tpAmb === "1"
                    ? "1 · produção"
                    : (doc.tpAmb ?? "—")
              }
            />
            <Campo rotulo="Finalidade" valor={doc.finNFe ?? "—"} />
            <Campo rotulo="vNF" valor={doc.totais.vNF ?? "—"} />
            <Campo rotulo="Base IBS/CBS" valor={doc.totais.ibs?.vBCIBSCBS ?? "—"} />
            <Campo rotulo="IBS" valor={doc.totais.ibs?.vIBS ?? "—"} />
            <Campo rotulo="CBS" valor={doc.totais.ibs?.vCBS ?? "—"} />
          </dl>
          <p className="mt-3 text-[11px] text-muted-foreground">
            Tabelas usadas: {relatorio.versaoTabelas}. Emitente fictício de amostra quando o
            documento é de demonstração.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function Campo({ rotulo, valor, mono }: { rotulo: string; valor: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{rotulo}</dt>
      <dd className={`truncate ${mono ? "font-mono" : ""}`} title={valor}>
        {valor}
      </dd>
    </div>
  );
}

function DetalheAchado({ achado }: { achado: AchadoAuditoria }) {
  const cfg = CORES_SEVERIDADE[achado.severidade];
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${cfg.classe}`}
          >
            {cfg.rotulo}
          </span>
          {achado.regra && (
            <span className="font-mono text-[11px] text-muted-foreground">{achado.regra}</span>
          )}
          {achado.rejeicao && <Badge variant="outline">rejeição {achado.rejeicao}</Badge>}
          <span className="ml-auto font-mono text-[11px] text-muted-foreground">
            {achado.linha != null ? `linha ${achado.linha}` : ""}
          </span>
        </div>
        <CardTitle className="text-base leading-snug">{achado.titulo}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="rounded-md bg-muted/50 p-2.5">
          <p className="font-mono text-[11px] text-muted-foreground">{achado.caminho}</p>
          <div className="mt-1 grid grid-cols-2 gap-2">
            <div>
              <p className="text-[10px] uppercase text-muted-foreground">Encontrado</p>
              <p className="font-mono text-xs">{achado.encontrado ?? "—"}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase text-muted-foreground">Esperado</p>
              <p className="font-mono text-xs">{achado.esperado ?? "—"}</p>
            </div>
          </div>
        </div>

        <Secao titulo="Por que é erro" texto={achado.explicacao} />
        <Secao titulo="Como corrigir" texto={achado.correcao} />
        <Secao titulo="O que responder ao cliente" texto={achado.suporte} />

        <p className="text-[11px] text-muted-foreground">Fonte: {achado.fonte}</p>
      </CardContent>
    </Card>
  );
}

function Secao({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        {titulo}
      </p>
      <p className="text-sm leading-relaxed">{texto}</p>
    </div>
  );
}
