/**
 * Cabeçalho do laudo de auditoria.
 *
 * O que o suporte faz com isto: copiar a identificação do documento e o
 * veredito direto para o ticket, sem reescrever nada à mão. Por isso o botão
 * gera um resumo em texto corrido com os achados, e o download salva o próprio
 * XML analisado com o nome que identifica a nota.
 */

import { useMemo, useState } from "react";
import { Copy, Check, Download, FileDown, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { RelatorioAuditoria } from "@/auditor/tipos";
import { formatar } from "@/lib/money";
import { gerarLaudoPdf, laudoEmTexto } from "@/auditor/laudo-pdf";
import { Input } from "@/components/ui/input";

export function AnalyzerHeader({
  relatorio,
  origem,
  xml,
}: {
  relatorio: RelatorioAuditoria;
  origem: "colado" | "simulado";
  xml: string;
}) {
  const [copiado, setCopiado] = useState(false);
  const [marca, setMarca] = useState("");
  const [gerando, setGerando] = useState(false);
  const doc = relatorio.documento;

  const resumoTexto = useMemo(() => {
    const l: string[] = [];
    l.push(`AUDITORIA FISCAL — ${doc.modelo === "65" ? "NFC-e 65" : `NF-e ${doc.modelo ?? ""}`}`);
    l.push(`Chave: ${doc.chave ?? "—"}`);
    l.push(
      `Emitente: ${doc.emit.nome ?? "—"} (CNPJ ${doc.emit.cnpj ?? "—"}, CRT ${doc.emit.crt ?? "—"})`,
    );
    l.push(`Emissão: ${doc.dhEmi ?? "—"} · Ambiente ${doc.tpAmb ?? "—"}`);
    l.push("");
    l.push(`VEREDITO: ${relatorio.resumo.veredito}`);
    l.push(
      `Achados: ${relatorio.resumo.erros} erro(s), ${relatorio.resumo.riscos} risco(s), ${relatorio.resumo.alertas} alerta(s), ${relatorio.resumo.infos} info.`,
    );
    if (relatorio.resumo.divergenciaTributaria > 0n) {
      l.push(
        `Divergência tributária apurada: R$ ${formatar(relatorio.resumo.divergenciaTributaria)}`,
      );
    }
    l.push("");
    for (const a of relatorio.achados) {
      l.push(`[${a.severidade.toUpperCase()}] ${a.titulo}`);
      if (a.regra || a.rejeicao) {
        l.push(`  Regra: ${a.regra ?? "—"}${a.rejeicao ? ` · Rejeição: ${a.rejeicao}` : ""}`);
      }
      l.push(`  Caminho: ${a.caminho}${a.linha != null ? ` (linha ${a.linha})` : ""}`);
      if (a.encontrado != null)
        l.push(`  Encontrado: ${a.encontrado} · Esperado: ${a.esperado ?? "—"}`);
      l.push(`  Correção: ${a.correcao}`);
      l.push("");
    }
    l.push(`Tabelas: ${relatorio.versaoTabelas}`);
    l.push(`Gerado em ${relatorio.geradoEm}`);
    return l.join("\n");
  }, [relatorio, doc]);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(resumoTexto);
      setCopiado(true);
      toast.success("Resumo copiado — pronto para o ticket.");
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      toast.error("Não foi possível copiar neste navegador.");
    }
  };

  const gerarPdf = async () => {
    setGerando(true);
    try {
      await gerarLaudoPdf(relatorio, { marca: marca.trim() || undefined });
      toast.success("Laudo em PDF gerado.");
    } catch {
      toast.error("Falha ao gerar o PDF neste navegador.");
    } finally {
      setGerando(false);
    }
  };

  const baixar = () => {
    const blob = new Blob([xml], { type: "application/xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `auditoria-${doc.chave ?? "documento"}.xml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copiarTexto = async (texto: string, mensagem: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      toast.success(mensagem);
    } catch {
      toast.error("Não foi possível copiar neste navegador.");
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant={origem === "simulado" ? "secondary" : "outline"}>
        {origem === "simulado" ? "Cenário simulado" : "XML informado"}
      </Badge>
      <Badge variant="outline">{relatorio.versaoTabelas.split("·")[0]?.trim()}</Badge>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <Input
          value={marca}
          onChange={(e) => setMarca(e.target.value)}
          placeholder="Marca no laudo (opcional)"
          className="h-8 w-48 text-xs"
        />
        <Button variant="outline" size="sm" onClick={copiar}>
          {copiado ? <Check className="mr-1 h-4 w-4" /> : <Copy className="mr-1 h-4 w-4" />}
          Copiar resumo do chamado
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void copiarTexto(laudoEmTexto(relatorio), "Laudo em texto copiado.")}
        >
          <Copy className="mr-1 h-4 w-4" /> Copiar laudo
        </Button>
        <Button size="sm" onClick={() => void gerarPdf()} disabled={gerando}>
          {gerando ? (
            <Loader2 className="mr-1 h-4 w-4 animate-spin" />
          ) : (
            <FileDown className="mr-1 h-4 w-4" />
          )}
          Baixar laudo PDF
        </Button>
        <Button variant="outline" size="sm" onClick={baixar}>
          <Download className="mr-1 h-4 w-4" /> Baixar XML analisado
        </Button>
      </div>
    </div>
  );
}
