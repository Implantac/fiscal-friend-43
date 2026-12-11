import { Link, useRouterState } from "@tanstack/react-router";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  ChevronDown,
  Inbox,
  FileSearch,
  ShieldCheck,
  FileText,
  ShoppingCart,
  Briefcase,
  Truck,
  Bus,
  ClipboardList,
  BookOpen,
  Bug,
  Code2,
  Calculator,
  ShieldAlert,
  Route as RouteIcon,
  Scale,
  GraduationCap,
  Map,
  Library,
  Grid3x3,
  FlaskConical,
  LifeBuoy,
  NotebookPen,
  Gauge,
  Rocket,
  FolderOpen,
} from "lucide-react";
import { useSimulator } from "@/blueprint/SimulatorProvider";

const secoes = [
  {
    titulo: "Resolver um problema",
    itens: [
      {
        to: "/auditor",
        label: "Conferir um XML",
        desc: "Ver cálculos, classificação e totais",
        icon: FileSearch,
      },
      {
        to: "/cstat",
        label: "Entender uma rejeição",
        desc: "Pesquisar código e passos de suporte",
        icon: ShieldAlert,
      },
      {
        to: "/conferir-xml",
        label: "Verificar estrutura da NF-e",
        desc: "Conferência estrutural do XML",
        icon: FileText,
      },
    ],
  },
  {
    titulo: "Área de trabalho",
    itens: [
      { to: "/", label: "Notas recebidas", desc: "Praticar manifestação", icon: Inbox },
      {
        to: "/documentos",
        label: "Documentos",
        desc: "Consultar o ciclo de vida",
        icon: FolderOpen,
      },
    ],
  },
  {
    titulo: "Simuladores de documentos",
    colapsavel: true,
    itens: [
      { to: "/nfe", label: "NF-e 55", desc: "Produtos", icon: FileText },
      { to: "/nfce", label: "NFC-e 65", desc: "Varejo / PDV", icon: ShoppingCart },
      { to: "/nfse", label: "NFS-e", desc: "Serviços", icon: Briefcase },
      { to: "/cte", label: "CT-e 57", desc: "Carga", icon: Truck },
      { to: "/cte-os", label: "CT-e OS 67", desc: "Pessoas e valores", icon: Bus },
      { to: "/mdfe", label: "MDF-e 58", desc: "Manifesto", icon: ClipboardList },
    ],
  },
  {
    titulo: "Aprender e consultar",
    colapsavel: true,
    itens: [
      {
        to: "/comece-aqui",
        label: "Comece aqui",
        desc: "Orientação para iniciantes",
        icon: Rocket,
      },
      { to: "/cobertura", label: "Cobertura", desc: "O que o laboratório faz", icon: Grid3x3 },
      { to: "/matriz", label: "Matriz fiscal", desc: "Cenário → regras", icon: Grid3x3 },
      { to: "/mapa", label: "Mapa fiscal", desc: "Do documento aos eventos", icon: Map },
      { to: "/conhecimento", label: "Base fiscal", desc: "Campos, regras e XML", icon: BookOpen },
      { to: "/cenarios", label: "Cenários", desc: "Operação passo a passo", icon: RouteIcon },
      { to: "/reforma", label: "Reforma", desc: "IBS, CBS e IS", icon: Scale },
      { to: "/fontes", label: "Fontes", desc: "Manuais e legislação", icon: Library },
      { to: "/academia", label: "Academia", desc: "Trilhas e desafios", icon: GraduationCap },
    ],
  },
  {
    titulo: "Ajuda e diagnóstico",
    colapsavel: true,
    itens: [
      {
        to: "/conferir-xml",
        label: "Conferir XML legado",
        desc: "Carregar NF-e com erro",
        icon: FileSearch,
      },
      {
        to: "/diagnostico-ia",
        label: "Diagnóstico com IA",
        desc: "XML + descrição do erro",
        icon: FileSearch,
      },
    ],
  },
  {
    titulo: "Engenharia",
    colapsavel: true,
    itens: [
      { to: "/debugger", label: "Debugger", desc: "Regras e diagnóstico", icon: Bug },
      { to: "/xml-lab", label: "XML Lab", desc: "Tag → campo → regra", icon: Code2 },
      { to: "/regressao", label: "Regressão", desc: "Casos de teste", icon: FlaskConical },
      { to: "/suporte", label: "Modo suporte", desc: "Roteiro do analista", icon: LifeBuoy },
      { to: "/incidentes", label: "Incidentes", desc: "Caso → conhecimento", icon: NotebookPen },
      { to: "/qualidade", label: "Qualidade", desc: "Lacunas e completude", icon: Gauge },
      { to: "/governanca", label: "Governança", desc: "Revisão e base oficial", icon: ShieldCheck },
      { to: "/math-lab", label: "Cálculos", desc: "Fórmula e resultado", icon: Calculator },
    ],
    somenteDev: true,
  },
] as const;

function NavigationLinks({ onNavigate }: { onNavigate?: () => void }) {
  const { devMode } = useSimulator();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const visiveis = secoes.filter((s) => devMode || !("somenteDev" in s && s.somenteDev));

  return (
    <nav aria-label="Navegação principal" className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="px-4 py-4">
        <p className="text-sm font-semibold tracking-tight">Simulador Fiscal</p>
        <p className="text-xs text-nav-muted">Bíblia fiscal interativa</p>
      </div>

      <div className="flex-1 space-y-4 px-2 pb-6">
        {visiveis.map((s) => {
          const links = (
            <ul className="space-y-0.5">
              {s.itens.map((m) => (
                <li key={m.to}>
                  <Link
                    to={m.to}
                    activeOptions={{ exact: m.to === "/" }}
                    onClick={onNavigate}
                    className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-nav-muted transition-colors hover:bg-nav-active hover:text-nav-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&.active]:bg-nav-active [&.active]:text-nav-foreground"
                  >
                    <m.icon className="size-4 shrink-0" aria-hidden />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{m.label}</span>
                      <span className="block truncate text-xs opacity-70">{m.desc}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          );

          return (
            <section key={s.titulo}>
              {"colapsavel" in s && s.colapsavel ? (
                <details
                  className="group rounded-md"
                  open={s.itens.some((item) => item.to === path)}
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between rounded-md px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-nav-muted hover:bg-nav-active focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                    <span>{s.titulo}</span>
                    <span className="flex items-center gap-1 text-[10px] opacity-70">
                      {s.itens.length}
                      <ChevronDown
                        className="size-3 transition-transform group-open:rotate-180"
                        aria-hidden
                      />
                    </span>
                  </summary>
                  <div className="pt-1">{links}</div>
                </details>
              ) : (
                <>
                  <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-nav-muted">
                    {s.titulo}
                  </p>
                  {links}
                </>
              )}
            </section>
          );
        })}

        {devMode ? null : (
          <p className="px-3 pt-2 text-[11px] leading-relaxed text-nav-muted">
            O modo técnico libera ferramentas de diagnóstico e detalhes de engenharia.
          </p>
        )}
      </div>
    </nav>
  );
}

export function Sidebar({
  mobileOpen,
  onMobileOpenChange,
}: {
  mobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
}) {
  return (
    <>
      <aside className="hidden w-60 shrink-0 flex-col overflow-hidden bg-nav text-nav-foreground md:flex">
        <NavigationLinks />
      </aside>

      <Dialog open={mobileOpen} onOpenChange={onMobileOpenChange}>
        <DialogContent className="fixed inset-y-0 left-0 top-0 block h-dvh w-[min(18rem,85vw)] max-w-none translate-x-0 translate-y-0 overflow-hidden rounded-none border-0 bg-nav p-0 text-nav-foreground shadow-xl md:hidden">
          <DialogTitle className="sr-only">Menu de navegação</DialogTitle>
          <DialogDescription className="sr-only">
            Escolha uma área do simulador fiscal.
          </DialogDescription>
          <NavigationLinks onNavigate={() => onMobileOpenChange(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}
