export type ViewId =
  | "dashboard"
  | "resolver"
  | "artigos"
  | "treinamentos"
  | "revisao"
  | "atencao"
  | "ia"
  | "estatisticas"
  | "favoritos"
  | "configuracoes";

export type Gabarito = "CERTO" | "ERRADO";
export type SolverMode = "treino" | "simulado";
export type DeviceStatus = "DOMINADO" | "BOM" | "ATENÇÃO" | "CRÍTICO" | "SEM DADOS";

export interface SubjectDef {
  id: string;
  name: string;
}

export const SUBJECTS: SubjectDef[] = [
  { id: "direito-penal", name: "Direito Penal" },
  { id: "direito-processual-penal", name: "Direito Processual Penal" },
  { id: "direito-constitucional", name: "Direito Constitucional" },
  { id: "direito-administrativo", name: "Direito Administrativo" },
  { id: "direito-penal-especial", name: "Direito Penal Especial" },
];

export const DIFFICULTIES = ["Fácil", "Intermediário", "Difícil", "Muito difícil"] as const;
export const ORIGINS = ["Inédita", "Adaptada", "Real"] as const;

export interface LawCatalogItem {
  id: string;
  subject: string;
  subjectId: string;
  name: string;
  number: string;
  shortName: string;
  url: string;
  verifiedAt: string;
  version: string;
  totalArticles: number;
  vigenteCount: number;
  revogadoCount: number;
  vetadoCount: number;
  groupCount: number;
}

export interface LawGroup {
  id: string;
  name: string;
  parentPath: string;
  parte: string;
  livro: string;
  titulo: string;
  capitulo: string;
  official: boolean;
  articles: string[];
  rangeLabel: string;
  startNum: number;
  endNum: number;
}

export interface LawArticle {
  key: string;
  label: string;
  num: number;
  suffix: string;
  status: string;
  parte: string;
  livro: string;
  titulo: string;
  capitulo: string;
  secao: string;
  subsecao: string;
  text: string;
}

export interface LawData extends LawCatalogItem {
  groups: LawGroup[];
  articles: LawArticle[];
}

export interface QuestionManifest {
  generatedAt: string;
  totalQuestions: number;
  bySubject: Record<string, number>;
  byLaw: Record<string, number>;
  byDifficulty: Record<string, number>;
  byGabarito: Record<string, number>;
  files: string[];
}

export interface Question {
  id: string;
  materia: string;
  materiaId: string;
  diploma: string;
  diplomaId: string;
  numeroLei: string;
  livro: string;
  titulo: string;
  capitulo: string;
  secao: string;
  artigo: string;
  artigoLabel: string;
  artigoNum: number;
  paragrafo: string;
  inciso: string;
  alinea: string;
  intervaloTematico: string;
  dispositivosRelacionados?: string[];
  fundamentoRef: string;
  fundamentoTexto: string;
  banca: string;
  carreira: string;
  ano: number;
  origem: string;
  fonte: string;
  versaoLegislativa: string;
  dataValidacao: string;
  situacaoValidacao: "aprovada" | "pendente" | string;
  enunciado: string;
  gabarito: Gabarito;
  trechoIncorreto?: string;
  trechoCorreto?: string;
  pegadinha: string;
  dificuldade: string;
  explicacao: string;
}

export interface AttemptRecord {
  attemptId?: number;
  questionId: string;
  materiaId: string;
  materia: string;
  diplomaId: string;
  diploma: string;
  artigo: string;
  artigoLabel: string;
  paragrafo: string;
  inciso: string;
  dificuldade: string;
  intervaloTematico: string;
  userAnswer: Gabarito;
  gabarito: Gabarito;
  isCorrect: boolean;
  attemptNumber: number;
  mode: SolverMode;
  responseTimeMs: number;
  timestamp: string;
}

export interface CustomRange {
  lawId: string;
  start: number;
  end: number;
  label: string;
}

export interface SessionConfig {
  name?: string;
  subjectId?: string;
  lawId?: string;
  selectedArticles?: string[];
  customRanges?: CustomRange[];
  difficulties?: string[];
  carreira?: string;
  banca?: string;
  origem?: string;
  onlyUnanswered?: boolean;
  onlyWrong?: boolean;
  shuffle?: boolean;
}

export interface SavedSession extends SessionConfig {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface FavoriteRow {
  questionId: string;
  savedAt: string;
}

export interface UserPrefs {
  sidebarCollapsed: boolean;
  shuffleDefault: boolean;
  keyboardShortcuts: boolean;
  showTimer: boolean;
  aiProvider: string;
  aiEndpoint: string;
  aiModel: string;
  aiApiKey: string;
  lastSessionConfig: SessionConfig | null;
}

export interface BackupPayload {
  app: "DECORE A LEI";
  backupVersion: number;
  exportedAt: string;
  prefs: UserPrefs;
  attempts: AttemptRecord[];
  sessions: SavedSession[];
  favorites: FavoriteRow[];
  customQuestions: Question[];
}

export interface DeviceClassification {
  status: DeviceStatus;
  css: string;
  confirmed: boolean;
  note?: string;
  priorityScore: number;
}

export interface StatBucket extends DeviceClassification {
  id?: string;
  key?: string;
  name?: string;
  diplomaId?: string;
  diploma?: string;
  materiaId?: string;
  materia?: string;
  artigo?: string;
  artigoLabel?: string;
  intervaloTematico?: string;
  subRef?: string;
  total: number;
  hits: number;
  errors: number;
  firstTotal: number;
  firstHits: number;
  uniqueCount: number;
  recentErrors: number;
  lastAttemptAt: string | null;
  lastErrorAt: string | null;
  rate: number | null;
  firstRate: number | null;
}

export interface WrongItem {
  question: Question;
  totalAttempts: number;
  errorCount: number;
  hitCount: number;
  lastErrorAt: string;
  lastAttemptAt: string;
  lastWasCorrect: boolean;
  revisedAfterLastError: boolean;
  stillWrong: boolean;
  history: AttemptRecord[];
}

export interface ReadingRecommendation {
  diplomaId: string;
  diploma: string;
  materiaId: string;
  materia: string;
  intervaloTematico: string;
  articles: StatBucket[];
  maxPriority: number;
  hasCritical: boolean;
  summaryText: string;
}

export interface DailyStat {
  day: string;
  total: number;
  hits: number;
  errors: number;
  rate: number | null;
}

export interface AnalyticsResult {
  overview: {
    totalAttempts: number;
    totalHits: number;
    totalErrors: number;
    overallRate: number | null;
    firstAttemptRate: number | null;
    firstAttemptTotal: number;
    revisionRate: number | null;
    revisionTotal: number;
    uniqueAnswered: number;
    totalBank: number;
    unansweredCount: number;
    articlesStudied: number;
    bestSubject: StatBucket | null;
    worstSubject: StatBucket | null;
    recent7Rate: number | null;
    recent7Total: number;
    prev7Rate: number | null;
    prev7Total: number;
  };
  wrongSummary: {
    totalWrongQuestions: number;
    unreviewedWrongCount: number;
    stillWrongCount: number;
    devicesInvolved: number;
    lastTrySuccessRate: number | null;
    items: WrongItem[];
  };
  subjects: StatBucket[];
  laws: StatBucket[];
  articles: StatBucket[];
  subdevices: StatBucket[];
  difficulties: StatBucket[];
  problemArticles: StatBucket[];
  recommendations: ReadingRecommendation[];
  dailyEvolution: DailyStat[];
  byQuestion: Map<string, AttemptRecord[]>;
}

export interface SelectorState {
  subjectId: string;
  lawId: string;
  selectedArticles: Set<string>;
  customRanges: CustomRange[];
  expandedGroups: Set<string>;
  searchArticle: string;
  difficulties: Set<string>;
  carreira: string;
  banca: string;
  origem: string;
  onlyUnanswered: boolean;
  onlyWrong: boolean;
  shuffle: boolean;
}

export interface SolverAnswer {
  userAnswer: Gabarito;
  isCorrect: boolean;
  locked: boolean;
}

export interface SolverState {
  active: boolean;
  mode: SolverMode;
  title: string;
  queue: Question[];
  index: number;
  answers: Record<string, SolverAnswer>;
  flagged: Set<string>;
  simuladoFinished: boolean;
  startedAt: number | null;
  questionShownAt: number | null;
  sessionConfig: SessionConfig | null;
}

export interface ReviewFilterState {
  mode: "all" | "recent" | "still_wrong" | "unreviewed";
  materiaId: string;
  diplomaId: string;
  artStart: string;
  artEnd: string;
  shuffle: boolean;
}