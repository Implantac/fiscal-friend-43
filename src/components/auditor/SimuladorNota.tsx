/**
 * SIMULADOR DE NOTA PARA AUDITORIA
 *
 * A segunda porta de entrada: quando não há XML do cliente, o suporte monta o
 * cenário aqui, gera o XML que um emissor produziria e manda o próprio
 * simulador para a auditoria. Também serve para treinar: escolher o defeito e
 * ver o auditor encontrá-lo prova que a análise funciona antes do chamado.
 */

import { useMemo, useState } from "react";
import { FlaskConical, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  CENARIOS_PADRAO,
  aliquotasPendentes,
  gerarXmlCenario,
  type DadosSimulacao,
} from "@/auditor/simulacao-xml";
import { formatar } from "@/lib/money";

const DEFEITOS: { valor: DadosSimulacao["defeito"]; rotulo: string }[] = [
  { valor: "correto", rotulo: "Sem divergências conhecidas" },
  { valor: "base-com-icms", rotulo: "Diferença na base do IBS/CBS" },
  { valor: "cst-incompativel", rotulo: "Possível incompatibilidade de classificação" },
  { valor: "arredondamento", rotulo: "Diferença de arredondamento (1 centavo)" },
  { valor: "sem-grupo", rotulo: "Grupo IBS/CBS ausente" },
];

const UFS = [
  "AC",
  "AL",
  "AM",
  "AP",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MG",
  "MS",
  "MT",
  "PA",
  "PB",
  "PE",
  "PI",
  "PR",
  "RJ",
  "RN",
  "RO",
  "RR",
  "RS",
  "SC",
  "SE",
  "SP",
  "TO",
];

export function SimuladorNota({ onGerado }: { onGerado: (xml: string) => void }) {
  const [d, setD] = useState<DadosSimulacao>(CENARIOS_PADRAO);

  const atualizar = <K extends keyof DadosSimulacao>(chave: K, valor: DadosSimulacao[K]) =>
    setD((atual) => ({ ...atual, [chave]: valor }));

  const resultado = useMemo(() => {
    try {
      return gerarXmlCenario(d);
    } catch {
      return null;
    }
  }, [d]);

  const ano = Number(d.dataEmissao.slice(0, 4)) || 2026;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <FlaskConical className="h-4 w-4" /> Simular nota e auditar
        </CardTitle>
        <CardDescription>
          Crie um XML fictício para praticar. Escolha uma situação de exemplo e confira quais
          verificações locais a identificam; o resultado não prevê autorização nem rejeição.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Campo rotulo="Valor do produto (R$)">
            <Input
              value={d.valorProduto}
              onChange={(e) => atualizar("valorProduto", e.target.value)}
            />
          </Campo>
          <Campo rotulo="Frete (R$)">
            <Input value={d.frete} onChange={(e) => atualizar("frete", e.target.value)} />
          </Campo>
          <Campo rotulo="Desconto incondicional (R$)">
            <Input value={d.desconto} onChange={(e) => atualizar("desconto", e.target.value)} />
          </Campo>
          <Campo rotulo="Data de emissão">
            <Input
              type="date"
              value={d.dataEmissao}
              onChange={(e) => atualizar("dataEmissao", e.target.value)}
            />
          </Campo>
          <Campo rotulo="ICMS % (cenário)">
            <Input value={d.pIcms} onChange={(e) => atualizar("pIcms", e.target.value)} />
          </Campo>
          <Campo rotulo="PIS % (cenário)">
            <Input value={d.pPis} onChange={(e) => atualizar("pPis", e.target.value)} />
          </Campo>
          <Campo rotulo="COFINS % (cenário)">
            <Input value={d.pCofins} onChange={(e) => atualizar("pCofins", e.target.value)} />
          </Campo>
          <Campo rotulo="Regime">
            <Select value={d.crt} onValueChange={(v) => atualizar("crt", v as "1" | "3")}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="3">Regime normal (CRT 3)</SelectItem>
                <SelectItem value="1">Simples Nacional (CRT 1)</SelectItem>
              </SelectContent>
            </Select>
          </Campo>
          <Campo rotulo="UF emitente">
            <Select value={d.ufEmitente} onValueChange={(v) => atualizar("ufEmitente", v)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {UFS.map((uf) => (
                  <SelectItem key={uf} value={uf}>
                    {uf}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Campo>
          <Campo rotulo="UF destino">
            <Select value={d.ufDestino} onValueChange={(v) => atualizar("ufDestino", v)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {UFS.map((uf) => (
                  <SelectItem key={uf} value={uf}>
                    {uf}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Campo>
          <Campo rotulo="Defeito a simular" className="sm:col-span-2">
            <Select
              value={d.defeito}
              onValueChange={(v) => atualizar("defeito", v as DadosSimulacao["defeito"])}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DEFEITOS.map((o) => (
                  <SelectItem key={o.valor} value={o.valor}>
                    {o.rotulo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Campo>
        </div>

        {resultado && (
          <div className="rounded-md border border-border bg-muted/30 p-3">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Badge variant="outline">CFOP {resultado.resumo.cfop}</Badge>
              <Badge variant="outline">IBS UF {resultado.resumo.pIBSUF}%</Badge>
              <Badge variant="outline">IBS Mun {resultado.resumo.pIBSMun}%</Badge>
              <Badge variant="outline">CBS {resultado.resumo.pCBS}%</Badge>
              {aliquotasPendentes(ano) && (
                <Badge variant="secondary">alíquota de {ano} pendente de resolução</Badge>
              )}
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
              <Item rotulo="ICMS (cenário)" valor={resultado.resumo.vIcms} />
              <Item
                rotulo="PIS + COFINS"
                valor={resultado.resumo.vPis + resultado.resumo.vCofins}
              />
              <Item rotulo="Base pela lei" valor={resultado.resumo.baseLei} />
              <Item rotulo="CBS calculada" valor={resultado.resumo.vCbs} />
            </dl>
            <p className="mt-2 text-[11px] text-muted-foreground">
              {resultado.resumo.versaoAliquotas}
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => resultado && onGerado(resultado.xml)} disabled={!resultado}>
            <Play className="mr-1 h-4 w-4" /> Gerar XML e auditar
          </Button>
          <span className="text-xs text-muted-foreground">
            Documento de simulação: tpAmb=2, sem assinatura, emitente fictício.
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

function Campo({
  rotulo,
  children,
  className,
}: {
  rotulo: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`space-y-1 ${className ?? ""}`}>
      <Label className="text-xs text-muted-foreground">{rotulo}</Label>
      {children}
    </div>
  );
}

function Item({ rotulo, valor }: { rotulo: string; valor: bigint }) {
  return (
    <div>
      <dt className="text-muted-foreground">{rotulo}</dt>
      <dd className="font-mono">R$ {formatar(valor)}</dd>
    </div>
  );
}
