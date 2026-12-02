import { useEffect } from "react";
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Bookmark,
  ChevronLeft,
  Cloud,
  CloudOff,
  LayoutDashboard,
  Menu,
  Moon,
  Play,
  RefreshCw,
  RotateCcw,
  Scale,
  ScrollText,
  Settings,
  Sparkles,
  Star,
  Sun,
} from "lucide-react";
import { useDecore } from "@/context/decore-context";
import { useTheme } from "@/context/theme-context";
import type { ViewId } from "@/types/decore";
import { ArticleSelectorView } from "./ArticleSelectorView";
import { AttentionView } from "./AttentionView";
import { AuthModal } from "./AuthModal";
import { DashboardView } from "./DashboardView";
import { DecoreModals } from "./DecoreModals";
import { FavoritesView } from "./FavoritesView";
import { SavedSessionsView } from "./SavedSessionsView";
import { SettingsView } from "./SettingsView";
import { SolverView } from "./SolverView";
import { StatsView } from "./StatsView";
import { WrongReviewView } from "./WrongReviewView";

const VIEW_HEADERS: Record<ViewId, [string, string]> = {
  dashboard: ["Dashboard", "Treine a lei. Domine os detalhes. Acerte na prova."],
  resolver: ["Resolução de Questões", "Treinamento CERTO ou ERRADO com fundamentação legal imediata"],
  artigos: ["Selecionar Artigos", "Escolha exatamente os dispositivos e intervalos da legislação que deseja estudar"],
  treinamentos: ["Meus Treinamentos", "Sessões personalizadas salvas para treinar sem limites"],
  revisao: ["Revisar Questões Erradas", "Todas as questões que você errou reunidas automaticamente com histórico preservado"],
  atencao: ["Onde Preciso Prestar Atenção", "Diagnóstico inteligente dos dispositivos que você precisa reler e reforçar"],
  ia: ["Questões Geradas por IA", "Produção assistida com conferência jurídica e controle de duplicidade"],
  estatisticas: ["Estatísticas Avançadas", "Primeira tentativa vs. revisões, evolução temporal e mapa por diploma"],
  favoritos: ["Favoritos", "Questões marcadas para revisão estratégica"],
  configuracoes: ["Configurações e Dados", "Backup local, importação de questões, atualização legislativa e API externa"],
};

export function AppShell() {
  const {
    ready,
    loadError,
    view,
    navigate,
    sidebarCollapsed,
    toggleSidebar,
    mobileMenuOpen,
    setMobileMenuOpen,
    allQuestions,
    analytics,
    favorites,
    prefs,
    solver,
    submitAnswer,
    nextSolverQuestion,
    jumpSimuladoIndex,
    openLawBrowser,
    lawReaderModal,
    saveSessionModal,
    simuladoModal,
    cloudUser,
    syncStatus,
    syncNow,
    authModalOpen,
    openAuthModal,
    closeAuthModal,
  } = useDecore();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (view !== "resolver" || !solver.active) return;
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (lawReaderModal || saveSessionModal || simuladoModal || authModalOpen) return;
      if (prefs.keyboardShortcuts === false) return;

      const curQ = solver.queue[solver.index];
      if (!curQ) return;
      const ans = solver.answers[curQ.id];

      if (e.key === "Enter" || e.code === "Space") {
        if (solver.mode === "treino" && ans?.locked) {
          e.preventDefault();
          nextSolverQuestion();
        } else if (solver.mode === "simulado" && !solver.simuladoFinished) {
          e.preventDefault();
          if (solver.index < solver.queue.length - 1) {
            jumpSimuladoIndex(solver.index + 1);
          }
        }
      } else if ((e.key === "c" || e.key === "C") && (!ans || solver.mode === "simulado")) {
        e.preventDefault();
        void submitAnswer("CERTO");
      } else if ((e.key === "e" || e.key === "E") && (!ans || solver.mode === "simulado")) {
        e.preventDefault();
        void submitAnswer("ERRADO");
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [
    view,
    solver,
    prefs.keyboardShortcuts,
    lawReaderModal,
    saveSessionModal,
    simuladoModal,
    authModalOpen,
    submitAnswer,
    nextSolverQuestion,
    jumpSimuladoIndex,
  ]);

  const [title, subtitle] = VIEW_HEADERS[view];
  const { theme, toggleTheme } = useTheme();
  const wrongCount = analytics.wrongSummary.stillWrongCount;
  const attentionCount = analytics.problemArticles.length;
  const favCount = favorites.size;

  const navItems: Array<{
    id: ViewId;
    label: string;
    icon: React.ReactNode;
    badge?: { count: number; tone: string };
  }> = [
    { id: "dashboard", label: "Dashboard", icon: <LayoutDashboard size={18} /> },
    { id: "resolver", label: "Iniciar questões", icon: <Play size={18} /> },
    { id: "artigos", label: "Selecionar artigos", icon: <ScrollText size={18} /> },
    { id: "treinamentos", label: "Meus treinamentos", icon: <Bookmark size={18} /> },
    {
      id: "revisao",
      label: "Revisar erradas",
      icon: <RotateCcw size={18} />,
      ...(wrongCount > 0 ? { badge: { count: wrongCount, tone: "badge-danger" } } : {}),
    },
    {
      id: "atencao",
      label: "Onde prestar atenção",
      icon: <AlertTriangle size={18} />,
      ...(attentionCount > 0 ? { badge: { count: attentionCount, tone: "badge-warn" } } : {}),
    },
    { id: "estatisticas", label: "Estatísticas", icon: <BarChart3 size={18} /> },
    {
      id: "favoritos",
      label: "Favoritos",
      icon: <Star size={18} />,
      ...(favCount > 0 ? { badge: { count: favCount, tone: "badge-neutral" } } : {}),
    },
    { id: "configuracoes", label: "Configurações", icon: <Settings size={18} /> },
  ];

  return (
    <div className={`app-shell ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
      <aside
        className={`decore-sidebar ${sidebarCollapsed ? "collapsed" : ""} ${mobileMenuOpen ? "mobile-open" : ""}`}
        aria-label="Menu principal"
      >
        <div className="sidebar-header">
          <button type="button" className="brand" onClick={() => navigate("dashboard")} title="Voltar ao Dashboard">
            <div className="brand-logo" aria-hidden="true">
              <Scale size={21} />
            </div>
            <div className="brand-text">
              <span className="brand-name">DECORE A LEI</span>
              <span className="brand-tagline">Lei Seca de Alto Nível</span>
            </div>
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={toggleSidebar}
            title={sidebarCollapsed ? "Expandir menu" : "Recolher menu"}
            aria-label={sidebarCollapsed ? "Expandir menu" : "Recolher menu"}
          >
            <ChevronLeft size={18} className="sidebar-toggle-icon" />
          </button>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-item ${view === item.id ? "active" : ""}`}
              onClick={() => navigate(item.id)}
            >
              <span className="nav-icon">{item.icon}</span>
              <span className="nav-label">{item.label}</span>
              {item.badge && (
                <span className={`nav-badge ${item.badge.tone}`}>{item.badge.count}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          {cloudUser ? (
            <button
              type="button"
              className="cloud-pill cloud-pill-synced"
              onClick={() => navigate("configuracoes")}
              title={`Conta conectada: ${cloudUser.email ?? ""}`}
            >
              <Cloud size={15} />
              <span className="nav-label cloud-pill-email">
                {syncStatus === "syncing"
                  ? "Sincronizando..."
                  : syncStatus === "error"
                    ? "Erro ao sincronizar"
                    : cloudUser.email ?? "Nuvem ativa"}
              </span>
            </button>
          ) : (
            <button
              type="button"
              className="cloud-pill"
              onClick={openAuthModal}
              title="Entrar para salvar seu histórico na nuvem"
            >
              <CloudOff size={15} />
              <span className="nav-label">Entrar e sincronizar</span>
            </button>
          )}
          <div className="bank-pill">
            <span className="status-dot" />
            <span className="nav-label">
              {ready
                ? `${allQuestions.length.toLocaleString("pt-BR")} questões validadas`
                : "Carregando banco..."}
            </span>
          </div>
        </div>
      </aside>

      <div
        className={`sidebar-overlay ${mobileMenuOpen ? "open" : ""}`}
        onClick={() => setMobileMenuOpen(false)}
      />

      <div className="main-wrapper">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-only"
              aria-label="Abrir menu"
              onClick={() => setMobileMenuOpen(true)}
            >
              <Menu size={18} />
            </button>
            <div>
              <h1 className="topbar-title">{title}</h1>
              <p className="topbar-subtitle">{subtitle}</p>
            </div>
          </div>
          <div className="topbar-right">
            <button
              type="button"
              className="icon-btn"
              onClick={toggleTheme}
              title={theme === "dark" ? "Ativar modo claro" : "Ativar modo noturno"}
              aria-label={theme === "dark" ? "Ativar modo claro" : "Ativar modo noturno"}
            >
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            {cloudUser ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => void syncNow(false)}
                disabled={syncStatus === "syncing"}
                title="Atualizar histórico na nuvem"
              >
                <RefreshCw size={15} className={syncStatus === "syncing" ? "spin-icon" : ""} />
                <span>{syncStatus === "syncing" ? "Sincronizando" : "Nuvem"}</span>
              </button>
            ) : (
              <button type="button" className="btn btn-secondary btn-sm" onClick={openAuthModal}>
                <Cloud size={15} />
                <span>Entrar</span>
              </button>
            )}
            <button type="button" className="btn btn-ghost btn-sm" onClick={openLawBrowser} disabled={!ready}>
              <BookOpen size={16} />
              <span>Ler Legislação</span>
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate("artigos")} disabled={!ready}>
              <span>Selecionar Artigos</span>
            </button>
          </div>
        </header>

        <main className="main-content" role="main">
          {loadError ? (
            <div className="empty-state">
              <h3>Erro ao carregar o banco de legislação</h3>
              <p>{loadError}</p>
            </div>
          ) : !ready ? (
            <div className="loading-screen">
              <div className="spinner" />
              <p>Carregando legislação oficial e banco validado...</p>
            </div>
          ) : (
            <>
              {view === "dashboard" && <DashboardView />}
              {view === "resolver" && <SolverView />}
              {view === "artigos" && <ArticleSelectorView />}
              {view === "treinamentos" && <SavedSessionsView />}
              {view === "revisao" && <WrongReviewView />}
              {view === "atencao" && <AttentionView />}
              {view === "estatisticas" && <StatsView />}
              {view === "favoritos" && <FavoritesView />}
              {view === "configuracoes" && <SettingsView />}
            </>
          )}
        </main>
      </div>

      <DecoreModals />
      <AuthModal open={authModalOpen} onClose={closeAuthModal} />
    </div>
  );
}