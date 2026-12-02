import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { User } from "@supabase/supabase-js";
import { toast } from "sonner";
import { useAuth } from "@/context/auth-context";
import {
  getLocalSnapshot,
  pushAttemptsToCloud,
  pushStateToCloud,
  setStoredCloudOwner,
  syncWithCloud,
} from "@/lib/cloud-sync";
import { analyzePerformance, shuffleArray } from "@/lib/decore-analytics";
import { loadAllBaseQuestions, loadLawById, loadLawCatalog } from "@/lib/decore-data";
import { DEFAULT_PREFS, DecoreDB } from "@/lib/decore-db";
import type {
  AnalyticsResult,
  AttemptRecord,
  Gabarito,
  LawCatalogItem,
  LawData,
  Question,
  ReviewFilterState,
  SavedSession,
  SelectorState,
  SessionConfig,
  SolverMode,
  SolverState,
  UserPrefs,
  ViewId,
} from "@/types/decore";

export type LawReaderModalState =
  | { mode: "articles"; lawId: string; artKeys: string[] }
  | { mode: "browser"; initialLawId: string }
  | null;

export interface SaveSessionModalState {
  config: SessionConfig;
  defaultPrefix: string;
}

export interface SimuladoModalState {
  questions: Question[];
  config: SessionConfig;
}

export type CloudSyncStatus = "local" | "syncing" | "synced" | "error";

const INITIAL_SELECTOR: SelectorState = {
  subjectId: "direito-processual-penal",
  lawId: "cpp",
  selectedArticles: new Set<string>(),
  customRanges: [],
  expandedGroups: new Set<string>(["grp-1", "grp-2"]),
  searchArticle: "",
  difficulties: new Set<string>(),
  carreira: "",
  banca: "",
  origem: "",
  onlyUnanswered: false,
  onlyWrong: false,
  shuffle: true,
};

const INITIAL_SOLVER: SolverState = {
  active: false,
  mode: "treino",
  title: "Treinamento de Lei Seca",
  queue: [],
  index: 0,
  answers: {},
  flagged: new Set<string>(),
  simuladoFinished: false,
  startedAt: null,
  questionShownAt: null,
  sessionConfig: null,
};

const INITIAL_REVIEW_FILTER: ReviewFilterState = {
  mode: "all",
  materiaId: "",
  diplomaId: "",
  artStart: "",
  artEnd: "",
  shuffle: true,
};

interface DecoreContextValue {
  ready: boolean;
  loadError: string | null;
  view: ViewId;
  navigate: (next: ViewId) => void;
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  mobileMenuOpen: boolean;
  setMobileMenuOpen: (open: boolean) => void;

  lawCatalog: LawCatalogItem[];
  lawsById: Record<string, LawData>;
  ensureLawLoaded: (lawId: string) => Promise<LawData | null>;
  allQuestions: Question[];
  customQuestions: Question[];
  attempts: AttemptRecord[];
  sessions: SavedSession[];
  favorites: Set<string>;
  prefs: UserPrefs;
  analytics: AnalyticsResult;
  qByLawAndArt: Map<string, number>;
  qByLaw: Map<string, number>;

  selector: SelectorState;
  setSelector: React.Dispatch<React.SetStateAction<SelectorState>>;
  getFilteredQuestionsForSelector: (selOverride?: SelectorState) => Question[];

  solver: SolverState;
  startSession: (
    questions: Question[],
    opts: { mode?: SolverMode; title?: string; shuffle?: boolean; config?: SessionConfig | null }
  ) => void;
  startArticleTraining: (diplomaId: string, artKeys: string[], title?: string) => void;
  launchFromConfig: (cfg: SessionConfig | null | undefined, mode?: SolverMode, customTitle?: string) => void;
  submitAnswer: (choice: Gabarito) => Promise<void>;
  finishSimulado: () => Promise<void>;
  nextSolverQuestion: () => void;
  prevSolverQuestion: () => void;
  jumpSimuladoIndex: (index: number) => void;
  toggleFlagQuestion: (questionId: string) => void;

  reviewFilter: ReviewFilterState;
  setReviewFilter: React.Dispatch<React.SetStateAction<ReviewFilterState>>;

  toggleFavorite: (questionId: string) => Promise<void>;
  saveSession: (config: SessionConfig, name: string) => Promise<void>;
  duplicateSession: (id: string) => Promise<void>;
  deleteSession: (id: string) => Promise<void>;
  updatePrefs: (partial: Partial<UserPrefs>) => void;
  reloadDbCollections: (pushToCloud?: boolean) => Promise<void>;

  cloudUser: User | null;
  authLoading: boolean;
  syncStatus: CloudSyncStatus;
  lastSyncedAt: string | null;
  syncNow: (silent?: boolean) => Promise<void>;
  signOutCloud: () => Promise<void>;
  authModalOpen: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;

  lawReaderModal: LawReaderModalState;
  openLawReader: (lawId: string, artKeys?: string[]) => void;
  openLawBrowser: () => void;
  closeLawReader: () => void;

  saveSessionModal: SaveSessionModalState | null;
  openSaveSessionModal: (config: SessionConfig, defaultPrefix: string) => void;
  closeSaveSessionModal: () => void;

  simuladoModal: SimuladoModalState | null;
  openSimuladoConfigModal: (questions: Question[], config: SessionConfig) => void;
  closeSimuladoConfigModal: () => void;
}

const DecoreContext = createContext<DecoreContextValue | null>(null);

export function DecoreProvider({ children }: { children: ReactNode }) {
  const { user: cloudUser, authLoading, signOut } = useAuth();
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<ViewId>("dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>("local");
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const syncInFlightRef = useRef(false);
  const lastSyncMsRef = useRef(0);
  const syncedUserIdRef = useRef<string | null>(null);

  const [lawCatalog, setLawCatalog] = useState<LawCatalogItem[]>([]);
  const [lawsById, setLawsById] = useState<Record<string, LawData>>({});
  const [baseQuestions, setBaseQuestions] = useState<Question[]>([]);
  const [customQuestions, setCustomQuestions] = useState<Question[]>([]);
  const [attempts, setAttempts] = useState<AttemptRecord[]>([]);
  const [sessions, setSessions] = useState<SavedSession[]>([]);
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set());
  const [prefs, setPrefs] = useState<UserPrefs>(DEFAULT_PREFS);

  const [selector, setSelector] = useState<SelectorState>(INITIAL_SELECTOR);
  const [solver, setSolver] = useState<SolverState>(INITIAL_SOLVER);
  const [reviewFilter, setReviewFilter] = useState<ReviewFilterState>(INITIAL_REVIEW_FILTER);

  const [lawReaderModal, setLawReaderModal] = useState<LawReaderModalState>(null);
  const [saveSessionModal, setSaveSessionModal] = useState<SaveSessionModalState | null>(null);
  const [simuladoModal, setSimuladoModal] = useState<SimuladoModalState | null>(null);

  const ensureLawLoaded = useCallback(async (lawId: string): Promise<LawData | null> => {
    if (!lawId) return null;
    const loaded = await loadLawById(lawId);
    if (loaded) {
      setLawsById((prev) => (prev[lawId] ? prev : { ...prev, [lawId]: loaded }));
    }
    return loaded;
  }, []);

  const reloadDbCollections = useCallback(async () => {
    const [atts, sess, favs, cust] = await Promise.all([
      DecoreDB.getAttempts(),
      DecoreDB.getSessions(),
      DecoreDB.getFavorites(),
      DecoreDB.getCustomQuestions(),
    ]);
    setAttempts(atts);
    setSessions(sess);
    setFavorites(favs);
    setCustomQuestions(cust);
    setPrefs(DecoreDB.getPrefs());
  }, []);

  const pushCurrentStateIfSignedIn = useCallback(async () => {
    if (!cloudUser) return;
    try {
      const snap = await getLocalSnapshot();
      await pushStateToCloud(cloudUser.id, snap);
      const now = new Date().toISOString();
      lastSyncMsRef.current = Date.now();
      setLastSyncedAt(now);
      setSyncStatus("synced");
    } catch {
      setSyncStatus("error");
    }
  }, [cloudUser]);

  const pushAttemptsIfSignedIn = useCallback(
    async (records: AttemptRecord[]) => {
      if (!cloudUser || records.length === 0) return;
      try {
        await pushAttemptsToCloud(cloudUser.id, records);
        const now = new Date().toISOString();
        lastSyncMsRef.current = Date.now();
        setLastSyncedAt(now);
        setSyncStatus("synced");
      } catch {
        setSyncStatus("error");
      }
    },
    [cloudUser]
  );

  const reloadDbCollectionsWithSync = useCallback(
    async (pushToCloud = false) => {
      await reloadDbCollections();
      if (pushToCloud && cloudUser) {
        try {
          setSyncStatus("syncing");
          const snap = await getLocalSnapshot();
          await Promise.all([
            pushAttemptsToCloud(cloudUser.id, snap.attempts),
            pushStateToCloud(cloudUser.id, snap),
          ]);
          lastSyncMsRef.current = Date.now();
          setLastSyncedAt(new Date().toISOString());
          setSyncStatus("synced");
        } catch {
          setSyncStatus("error");
          toast.error("Salvo localmente, mas falhou ao enviar para a nuvem. Tente sincronizar novamente.");
        }
      }
    },
    [reloadDbCollections, cloudUser]
  );

  const syncNow = useCallback(
    async (silent = false) => {
      if (!cloudUser || syncInFlightRef.current) return;
      syncInFlightRef.current = true;
      setSyncStatus("syncing");
      try {
        const res = await syncWithCloud(cloudUser.id);
        await reloadDbCollections();
        lastSyncMsRef.current = Date.now();
        setLastSyncedAt(new Date().toISOString());
        setSyncStatus("synced");
        if (!silent) {
          toast.success(
            res.uploadedAttempts > 0
              ? `Sincronizado! ${res.totalAttempts} resposta(s) na nuvem (+${res.uploadedAttempts} enviadas).`
              : `Histórico atualizado na nuvem (${res.totalAttempts} resposta(s)).`
          );
        }
      } catch {
        setSyncStatus("error");
        if (!silent) {
          toast.error("Não foi possível sincronizar com a nuvem agora. Seus dados continuam salvos localmente.");
        }
      } finally {
        syncInFlightRef.current = false;
      }
    },
    [cloudUser, reloadDbCollections]
  );

  const signOutCloud = useCallback(async () => {
    await signOut();
    syncedUserIdRef.current = null;
    setStoredCloudOwner(null);
    await DecoreDB.clearStudyData();
    await reloadDbCollections();
    setSyncStatus("local");
    setLastSyncedAt(null);
    toast.success("Você saiu da conta. Seu histórico permanece salvo na nuvem.");
  }, [signOut, reloadDbCollections]);

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        await DecoreDB.init();
        const [catalog, qBundle, defaultLaw, atts, sess, favs, cust] = await Promise.all([
          loadLawCatalog(),
          loadAllBaseQuestions(),
          loadLawById("cpp"),
          DecoreDB.getAttempts(),
          DecoreDB.getSessions(),
          DecoreDB.getFavorites(),
          DecoreDB.getCustomQuestions(),
        ]);
        if (cancelled) return;
        setLawCatalog(catalog);
        setBaseQuestions(qBundle.questions);
        if (defaultLaw) {
          setLawsById({ [defaultLaw.id]: defaultLaw });
        }
        setAttempts(atts);
        setSessions(sess);
        setFavorites(favs);
        setCustomQuestions(cust);
        setPrefs(DecoreDB.getPrefs());
        setReady(true);
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Erro ao carregar dados da plataforma.");
        }
      }
    }
    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (ready && selector.lawId && !lawsById[selector.lawId]) {
      void ensureLawLoaded(selector.lawId);
    }
  }, [ready, selector.lawId, lawsById, ensureLawLoaded]);

  useEffect(() => {
    if (!ready || authLoading) return;
    if (!cloudUser) {
      syncedUserIdRef.current = null;
      setSyncStatus("local");
      return;
    }
    if (syncedUserIdRef.current === cloudUser.id) return;
    syncedUserIdRef.current = cloudUser.id;
    void syncNow(true);
  }, [ready, authLoading, cloudUser, syncNow]);

  useEffect(() => {
    if (!cloudUser) return;
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastSyncMsRef.current > 30_000) {
        void syncNow(true);
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [cloudUser, syncNow]);

  const allQuestions = useMemo(() => {
    const approvedCustom = customQuestions.filter((q) => q.situacaoValidacao === "aprovada");
    return [...baseQuestions, ...approvedCustom];
  }, [baseQuestions, customQuestions]);

  const { qByLawAndArt, qByLaw } = useMemo(() => {
    const byLawArt = new Map<string, number>();
    const byLaw = new Map<string, number>();
    for (const q of allQuestions) {
      const k = `${q.diplomaId}|${q.artigo}`;
      byLawArt.set(k, (byLawArt.get(k) ?? 0) + 1);
      byLaw.set(q.diplomaId, (byLaw.get(q.diplomaId) ?? 0) + 1);
    }
    return { qByLawAndArt: byLawArt, qByLaw: byLaw };
  }, [allQuestions]);

  const analytics = useMemo(
    () => analyzePerformance(attempts, allQuestions),
    [attempts, allQuestions]
  );

  const navigate = useCallback((next: ViewId) => {
    setView(next);
    setMobileMenuOpen(false);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    }
  }, []);

  const updatePrefs = useCallback((partial: Partial<UserPrefs>) => {
    const next = DecoreDB.savePrefs(partial);
    setPrefs(next);
    void pushCurrentStateIfSignedIn();
  }, [pushCurrentStateIfSignedIn]);

  const toggleSidebar = useCallback(() => {
    setPrefs((prev) => DecoreDB.savePrefs({ sidebarCollapsed: !prev.sidebarCollapsed }));
  }, []);

  const getFilteredQuestionsForSelector = useCallback(
    (selOverride?: SelectorState): Question[] => {
      const sel = selOverride ?? selector;
      const hasSpecificArticles = sel.selectedArticles.size > 0;
      return allQuestions.filter((q) => {
        if (hasSpecificArticles) {
          if (!sel.selectedArticles.has(`${q.diplomaId}|${q.artigo}`)) return false;
        } else if (sel.lawId) {
          if (q.diplomaId !== sel.lawId) return false;
        } else if (sel.subjectId) {
          if (q.materiaId !== sel.subjectId) return false;
        }
        if (sel.difficulties.size > 0 && !sel.difficulties.has(q.dificuldade)) return false;
        if (sel.carreira && q.carreira !== sel.carreira) return false;
        if (sel.banca && q.banca !== sel.banca) return false;
        if (sel.origem && q.origem !== sel.origem) return false;
        if (sel.onlyUnanswered && analytics.byQuestion.has(q.id)) return false;
        if (sel.onlyWrong) {
          const hist = analytics.byQuestion.get(q.id);
          if (!hist || !hist.some((h) => !h.isCorrect)) return false;
        }
        return true;
      });
    },
    [selector, allQuestions, analytics]
  );

  const startSession = useCallback(
    (
      questions: Question[],
      opts: { mode?: SolverMode; title?: string; shuffle?: boolean; config?: SessionConfig | null }
    ) => {
      if (!questions || questions.length === 0) {
        toast.error("Nenhuma questão encontrada para os filtros selecionados.");
        return;
      }
      const mode = opts.mode ?? "treino";
      const shouldShuffle = opts.shuffle !== false;
      const queue = shouldShuffle ? shuffleArray(questions) : [...questions];
      setSolver({
        active: true,
        mode,
        title: opts.title ?? "Treinamento",
        queue,
        index: 0,
        answers: {},
        flagged: new Set<string>(),
        simuladoFinished: false,
        startedAt: Date.now(),
        questionShownAt: Date.now(),
        sessionConfig: opts.config ?? null,
      });
      if (opts.config) {
        updatePrefs({ lastSessionConfig: opts.config });
      }
      navigate("resolver");
    },
    [navigate, updatePrefs]
  );

  const startArticleTraining = useCallback(
    (diplomaId: string, artKeys: string[], title?: string) => {
      const keySet = new Set(artKeys.map(String));
      const qs = allQuestions.filter(
        (q) => q.diplomaId === diplomaId && keySet.has(String(q.artigo))
      );
      if (qs.length === 0) {
        toast.error("Não há questões cadastradas para esse(s) dispositivo(s) específico(s).");
        return;
      }
      const lawMeta = lawCatalog.find((l) => l.id === diplomaId);
      startSession(qs, {
        mode: "treino",
        title: title ?? `Treino Direcionado — ${lawMeta?.shortName ?? diplomaId}`,
        shuffle: true,
        config: {
          lawId: diplomaId,
          selectedArticles: artKeys.map((k) => `${diplomaId}|${k}`),
          shuffle: true,
        },
      });
    },
    [allQuestions, lawCatalog, startSession]
  );

  const launchFromConfig = useCallback(
    (cfg: SessionConfig | null | undefined, mode: SolverMode = "treino", customTitle?: string) => {
      if (!cfg) {
        navigate("artigos");
        return;
      }
      const nextSel: SelectorState = {
        ...selector,
        subjectId: cfg.subjectId || selector.subjectId,
        lawId: cfg.lawId || selector.lawId,
        selectedArticles: new Set(cfg.selectedArticles ?? []),
        customRanges: cfg.customRanges ?? [],
        difficulties: new Set(cfg.difficulties ?? []),
        carreira: cfg.carreira ?? "",
        banca: cfg.banca ?? "",
        origem: cfg.origem ?? "",
        onlyUnanswered: Boolean(cfg.onlyUnanswered),
        onlyWrong: Boolean(cfg.onlyWrong),
        shuffle: cfg.shuffle !== false,
      };
      setSelector(nextSel);
      const qs = getFilteredQuestionsForSelector(nextSel);
      startSession(qs, {
        mode,
        title: customTitle ?? cfg.name ?? "Treinamento Personalizado",
        shuffle: nextSel.shuffle,
        config: cfg,
      });
    },
    [selector, getFilteredQuestionsForSelector, startSession, navigate]
  );

  const submitAnswer = useCallback(
    async (choice: Gabarito) => {
      const q = solver.queue[solver.index];
      if (!q) return;
      if (solver.mode === "treino") {
        if (solver.answers[q.id]?.locked) return;
        const isCorrect = choice === q.gabarito;
        const elapsed = Date.now() - (solver.questionShownAt ?? Date.now());
        const prevCount = (analytics.byQuestion.get(q.id) ?? []).length;

        setSolver((prev) => ({
          ...prev,
          answers: {
            ...prev.answers,
            [q.id]: { userAnswer: choice, isCorrect, locked: true },
          },
        }));

        const saved = await DecoreDB.recordAttempt({
          questionId: q.id,
          materiaId: q.materiaId,
          materia: q.materia,
          diplomaId: q.diplomaId,
          diploma: q.diploma,
          artigo: q.artigo,
          artigoLabel: q.artigoLabel,
          paragrafo: q.paragrafo,
          inciso: q.inciso,
          dificuldade: q.dificuldade,
          intervaloTematico: q.intervaloTematico,
          userAnswer: choice,
          gabarito: q.gabarito,
          attemptNumber: prevCount + 1,
          mode: "treino",
          responseTimeMs: elapsed,
        });
        setAttempts((prev) => [...prev, saved]);
        void pushAttemptsIfSignedIn([saved]);
      } else {
        if (solver.simuladoFinished) return;
        setSolver((prev) => ({
          ...prev,
          answers: {
            ...prev.answers,
            [q.id]: { userAnswer: choice, isCorrect: choice === q.gabarito, locked: false },
          },
        }));
      }
    },
    [solver, analytics, pushAttemptsIfSignedIn]
  );

  const finishSimulado = useCallback(async () => {
    if (solver.simuladoFinished) return;
    setSolver((prev) => ({ ...prev, simuladoFinished: true }));

    const newAttempts: AttemptRecord[] = [];
    const countByQ = new Map<string, number>();
    for (const q of solver.queue) {
      const a = solver.answers[q.id];
      if (!a) continue;
      const prevCount = (analytics.byQuestion.get(q.id) ?? []).length + (countByQ.get(q.id) ?? 0);
      countByQ.set(q.id, (countByQ.get(q.id) ?? 0) + 1);
      const saved = await DecoreDB.recordAttempt({
        questionId: q.id,
        materiaId: q.materiaId,
        materia: q.materia,
        diplomaId: q.diplomaId,
        diploma: q.diploma,
        artigo: q.artigo,
        artigoLabel: q.artigoLabel,
        paragrafo: q.paragrafo,
        inciso: q.inciso,
        dificuldade: q.dificuldade,
        intervaloTematico: q.intervaloTematico,
        userAnswer: a.userAnswer,
        gabarito: q.gabarito,
        attemptNumber: prevCount + 1,
        mode: "simulado",
        responseTimeMs: 0,
      });
      newAttempts.push(saved);
    }
    if (newAttempts.length > 0) {
      setAttempts((prev) => [...prev, ...newAttempts]);
      void pushAttemptsIfSignedIn(newAttempts);
    }
    toast.success("Simulado finalizado! Erros enviados automaticamente para revisão.");
  }, [solver, analytics, pushAttemptsIfSignedIn]);

  const nextSolverQuestion = useCallback(() => {
    setSolver((prev) => {
      if (prev.index < prev.queue.length - 1) {
        if (typeof window !== "undefined") {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
        return { ...prev, index: prev.index + 1, questionShownAt: Date.now() };
      }
      toast.success("Você concluiu todas as questões desta sessão!");
      return prev;
    });
  }, []);

  const prevSolverQuestion = useCallback(() => {
    setSolver((prev) =>
      prev.index > 0 ? { ...prev, index: prev.index - 1, questionShownAt: Date.now() } : prev
    );
  }, []);

  const jumpSimuladoIndex = useCallback((index: number) => {
    setSolver((prev) => ({ ...prev, index, questionShownAt: Date.now() }));
  }, []);

  const toggleFlagQuestion = useCallback((questionId: string) => {
    setSolver((prev) => {
      const next = new Set(prev.flagged);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      return { ...prev, flagged: next };
    });
  }, []);

  const toggleFavorite = useCallback(async (questionId: string) => {
    const added = await DecoreDB.toggleFavorite(questionId);
    setFavorites((prev) => {
      const next = new Set(prev);
      if (added) next.add(questionId);
      else next.delete(questionId);
      return next;
    });
    void pushCurrentStateIfSignedIn();
  }, [pushCurrentStateIfSignedIn]);

  const saveSession = useCallback(async (config: SessionConfig, name: string) => {
    await DecoreDB.saveSession({ ...config, name });
    const updated = await DecoreDB.getSessions();
    setSessions(updated);
    toast.success(`Sessão "${name}" salva em Meus Treinamentos!`);
    void pushCurrentStateIfSignedIn();
  }, [pushCurrentStateIfSignedIn]);

  const duplicateSession = useCallback(async (id: string) => {
    const target = sessions.find((s) => s.id === id);
    if (!target) return;
    await DecoreDB.saveSession({
      ...target,
      id: "sess-" + Date.now(),
      name: `${target.name} (Cópia)`,
    });
    const updated = await DecoreDB.getSessions();
    setSessions(updated);
    toast.success("Sessão duplicada!");
    void pushCurrentStateIfSignedIn();
  }, [sessions, pushCurrentStateIfSignedIn]);

  const deleteSession = useCallback(async (id: string) => {
    await DecoreDB.deleteSession(id);
    const updated = await DecoreDB.getSessions();
    setSessions(updated);
    toast("Sessão removida.");
    void pushCurrentStateIfSignedIn();
  }, [pushCurrentStateIfSignedIn]);

  const openAuthModal = useCallback(() => setAuthModalOpen(true), []);
  const closeAuthModal = useCallback(() => setAuthModalOpen(false), []);

  const openLawReader = useCallback(
    (lawId: string, artKeys: string[] = []) => {
      void ensureLawLoaded(lawId);
      setLawReaderModal({ mode: "articles", lawId, artKeys });
    },
    [ensureLawLoaded]
  );

  const openLawBrowser = useCallback(() => {
    const initialLawId = selector.lawId || "cpp";
    void ensureLawLoaded(initialLawId);
    setLawReaderModal({ mode: "browser", initialLawId });
  }, [selector.lawId, ensureLawLoaded]);

  const closeLawReader = useCallback(() => setLawReaderModal(null), []);

  const openSaveSessionModal = useCallback((config: SessionConfig, defaultPrefix: string) => {
    setSaveSessionModal({ config, defaultPrefix });
  }, []);
  const closeSaveSessionModal = useCallback(() => setSaveSessionModal(null), []);

  const openSimuladoConfigModal = useCallback((questions: Question[], config: SessionConfig) => {
    setSimuladoModal({ questions, config });
  }, []);
  const closeSimuladoConfigModal = useCallback(() => setSimuladoModal(null), []);

  const value: DecoreContextValue = {
    ready,
    loadError,
    view,
    navigate,
    sidebarCollapsed: prefs.sidebarCollapsed,
    toggleSidebar,
    mobileMenuOpen,
    setMobileMenuOpen,
    lawCatalog,
    lawsById,
    ensureLawLoaded,
    allQuestions,
    customQuestions,
    attempts,
    sessions,
    favorites,
    prefs,
    analytics,
    qByLawAndArt,
    qByLaw,
    selector,
    setSelector,
    getFilteredQuestionsForSelector,
    solver,
    startSession,
    startArticleTraining,
    launchFromConfig,
    submitAnswer,
    finishSimulado,
    nextSolverQuestion,
    prevSolverQuestion,
    jumpSimuladoIndex,
    toggleFlagQuestion,
    reviewFilter,
    setReviewFilter,
    toggleFavorite,
    saveSession,
    duplicateSession,
    deleteSession,
    updatePrefs,
    reloadDbCollections: reloadDbCollectionsWithSync,
    cloudUser,
    authLoading,
    syncStatus,
    lastSyncedAt,
    syncNow,
    signOutCloud,
    authModalOpen,
    openAuthModal,
    closeAuthModal,
    lawReaderModal,
    openLawReader,
    openLawBrowser,
    closeLawReader,
    saveSessionModal,
    openSaveSessionModal,
    closeSaveSessionModal,
    simuladoModal,
    openSimuladoConfigModal,
    closeSimuladoConfigModal,
  };

  return <DecoreContext.Provider value={value}>{children}</DecoreContext.Provider>;
}

export function useDecore(): DecoreContextValue {
  const ctx = useContext(DecoreContext);
  if (!ctx) throw new Error("useDecore must be used inside DecoreProvider");
  return ctx;
}