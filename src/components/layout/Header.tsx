import { Building2, FlaskConical, Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { empresaSimulada } from "@/simulation/mock-data";
import { formatCnpj } from "@/lib/format";
import { useSimulator } from "@/blueprint/SimulatorProvider";
import { Documented } from "@/components/blueprint/Documented";
import { GlobalSearch } from "@/components/knowledge/GlobalSearch";

export function Header({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { devMode, setDevMode } = useSimulator();

  return (
    <header className="flex min-h-14 shrink-0 items-center justify-between gap-2 border-b bg-surface px-2.5 sm:gap-4 sm:px-4">
      <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-3">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="shrink-0 md:hidden"
          aria-label="Abrir menu de navegação"
          onClick={onOpenMenu}
        >
          <Menu className="size-5" aria-hidden />
        </Button>
        <Building2 className="hidden size-5 shrink-0 text-muted-foreground sm:block" aria-hidden />
        <div className="min-w-0">
          <p className="max-w-[150px] truncate text-xs font-semibold sm:max-w-[260px] sm:text-sm lg:max-w-none">
            {empresaSimulada.razaoSocial}
          </p>
          <p className="hidden truncate text-xs text-muted-foreground sm:block">
            CNPJ fictício {formatCnpj(empresaSimulada.cnpj)} · {empresaSimulada.municipio}/
            {empresaSimulada.uf}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1 sm:gap-3">
        <GlobalSearch />

        <Documented docId="global.ambiente" inline>
          <span
            title="Este ambiente usa dados fictícios e não transmite documentos fiscais reais."
            className="inline-flex items-center gap-1 rounded-full bg-sim-surface px-2 py-1 text-[10px] font-semibold text-sim-foreground sm:gap-1.5 sm:px-3 sm:text-xs"
          >
            <FlaskConical className="size-3.5" aria-hidden />
            <span className="sm:hidden">TESTE</span>
            <span className="hidden sm:inline lg:hidden">Simulação</span>
            <span className="hidden lg:inline">Ambiente de Simulação</span>
          </span>
        </Documented>

        <Documented docId="global.modo-desenvolvedor" inline>
          <div className="flex items-center gap-1.5 px-1 sm:gap-2">
            <Label
              htmlFor="dev-mode"
              title="Mostra ferramentas de diagnóstico e informações técnicas adicionais."
              className="cursor-pointer text-[10px] font-medium sm:text-xs"
            >
              <span className="sm:hidden">Técnico</span>
              <span className="hidden sm:inline">Modo técnico</span>
            </Label>
            <Switch
              id="dev-mode"
              aria-label="Ativar modo técnico: ferramentas de diagnóstico e engenharia"
              checked={devMode}
              onCheckedChange={setDevMode}
            />
          </div>
        </Documented>
      </div>
    </header>
  );
}
