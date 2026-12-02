import type {
  AttemptRecord,
  BackupPayload,
  FavoriteRow,
  Gabarito,
  Question,
  SavedSession,
  SessionConfig,
  SolverMode,
  UserPrefs,
} from "@/types/decore";

const DB_NAME = "DecoreALeiDB";
const DB_VERSION = 1;
const PREFS_KEY = "decore_a_lei_prefs_v1";
const FALLBACK_KEY = "decore_a_lei_fallback_v1";

type StoreName = "attempts" | "sessions" | "favorites" | "customQuestions" | "lawNotes";

interface FallbackData {
  attempts: AttemptRecord[];
  sessions: SavedSession[];
  favorites: FavoriteRow[];
  customQuestions: Question[];
  lawNotes: Array<{ lawId: string; note: string }>;
}

export const DEFAULT_PREFS: UserPrefs = {
  sidebarCollapsed: false,
  shuffleDefault: true,
  keyboardShortcuts: true,
  showTimer: true,
  aiProvider: "openai_compatible",
  aiEndpoint: "",
  aiModel: "",
  aiApiKey: "",
  lastSessionConfig: null,
};

let dbInstance: IDBDatabase | null = null;
let useFallback = false;

function openDB(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") {
      useFallback = true;
      return resolve(null);
    }
    if (dbInstance) return resolve(dbInstance);
    if (!window.indexedDB) {
      useFallback = true;
      return resolve(null);
    }
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("attempts")) {
          const st = db.createObjectStore("attempts", { keyPath: "attemptId", autoIncrement: true });
          st.createIndex("questionId", "questionId", { unique: false });
          st.createIndex("diplomaId", "diplomaId", { unique: false });
          st.createIndex("timestamp", "timestamp", { unique: false });
        }
        if (!db.objectStoreNames.contains("sessions")) {
          db.createObjectStore("sessions", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("favorites")) {
          db.createObjectStore("favorites", { keyPath: "questionId" });
        }
        if (!db.objectStoreNames.contains("customQuestions")) {
          db.createObjectStore("customQuestions", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("lawNotes")) {
          db.createObjectStore("lawNotes", { keyPath: "lawId" });
        }
      };
      req.onsuccess = () => {
        dbInstance = req.result;
        resolve(dbInstance);
      };
      req.onerror = () => {
        useFallback = true;
        resolve(null);
      };
    } catch {
      useFallback = true;
      resolve(null);
    }
  });
}

function loadFallback(): FallbackData {
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(FALLBACK_KEY);
      if (raw) return JSON.parse(raw) as FallbackData;
    } catch {
      // ignore storage errors
    }
  }
  return { attempts: [], sessions: [], favorites: [], customQuestions: [], lawNotes: [] };
}

function saveFallback(data: FallbackData): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(data));
  } catch {
    // ignore quota errors
  }
}

async function idbGetAll<T>(storeName: StoreName): Promise<T[]> {
  const db = await openDB();
  if (!db || useFallback) {
    return (loadFallback()[storeName] ?? []) as unknown as T[];
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut<T extends object>(storeName: StoreName, value: T): Promise<IDBValidKey | T> {
  const db = await openDB();
  if (!db || useFallback) {
    const data = loadFallback();
    const arr = (data[storeName] ?? []) as unknown as Array<Record<string, unknown>>;
    const rec = value as unknown as Record<string, unknown>;
    if (storeName === "attempts" && !rec["attemptId"]) {
      rec["attemptId"] = Date.now() + Math.floor(Math.random() * 10000);
      arr.push(rec);
    } else {
      const keyField = storeName === "favorites" ? "questionId" : storeName === "lawNotes" ? "lawId" : "id";
      const idx = arr.findIndex((x) => x[keyField] === rec[keyField]);
      if (idx >= 0) arr[idx] = rec;
      else arr.push(rec);
    }
    (data as unknown as Record<string, unknown>)[storeName] = arr;
    saveFallback(data);
    return value;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const req = tx.objectStore(storeName).put(value);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbAdd<T extends object>(storeName: StoreName, value: T): Promise<number> {
  const db = await openDB();
  if (!db || useFallback) {
    await idbPut(storeName, value);
    const rec = value as unknown as Record<string, unknown>;
    return Number(rec["attemptId"] ?? Date.now());
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const req = tx.objectStore(storeName).add(value);
    req.onsuccess = () => resolve(Number(req.result));
    req.onerror = () => reject(req.error);
  });
}

async function idbDelete(storeName: StoreName, key: IDBValidKey): Promise<void> {
  const db = await openDB();
  if (!db || useFallback) {
    const data = loadFallback();
    const keyField = storeName === "favorites" ? "questionId" : storeName === "lawNotes" ? "lawId" : "id";
    const arr = (data[storeName] ?? []) as unknown as Array<Record<string, unknown>>;
    (data as unknown as Record<string, unknown>)[storeName] = arr.filter((x) => x[keyField] !== key);
    saveFallback(data);
    return;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const req = tx.objectStore(storeName).delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function idbClear(storeName: StoreName): Promise<void> {
  const db = await openDB();
  if (!db || useFallback) {
    const data = loadFallback();
    (data as unknown as Record<string, unknown>)[storeName] = [];
    saveFallback(data);
    return;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const req = tx.objectStore(storeName).clear();
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export function normalizeText(str: string): string {
  return String(str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOP_WORDS = new Set([
  "a", "o", "as", "os", "de", "da", "do", "das", "dos", "em", "na", "no",
  "que", "e", "ou", "um", "uma", "para", "por", "com", "se", "ao", "nos",
  "termos", "acordo", "segundo", "conforme", "codigo", "lei", "art", "artigo",
]);

function tokenSet(str: string): Set<string> {
  return new Set(
    normalizeText(str)
      .split(" ")
      .filter((w) => w.length > 2 && !STOP_WORDS.has(w))
  );
}

export function jaccardSimilarity(a: string, b: string): number {
  const sa = tokenSet(a);
  const sb = tokenSet(b);
  if (!sa.size || !sb.size) return 0;
  let inter = 0;
  for (const w of sa) if (sb.has(w)) inter++;
  return inter / (sa.size + sb.size - inter);
}

export function validateQuestionPayload(
  q: Partial<Question>,
  existingQuestions: Question[]
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!q.diplomaId || !q.diploma) errors.push("Diploma legal ausente.");
  if (!q.artigo) errors.push("Artigo de referência não identificável.");
  if (!q.enunciado || q.enunciado.trim().length < 25) errors.push("Enunciado inválido ou muito curto.");
  if (q.gabarito !== "CERTO" && q.gabarito !== "ERRADO") errors.push("Gabarito deve ser CERTO ou ERRADO.");
  if (!q.fundamentoRef || !q.fundamentoTexto) errors.push("Fundamentação legal oficial obrigatória.");
  if (!q.explicacao || q.explicacao.trim().length < 15) errors.push("Explicação jurídica obrigatória.");
  if (q.origem === "Real" && (!q.fonte || !q.banca || !q.ano)) {
    errors.push("Questão classificada como Real exige fonte, banca e ano verificáveis.");
  }

  if (q.enunciado) {
    const normNew = normalizeText(q.enunciado);
    for (const ex of existingQuestions) {
      if (normalizeText(ex.enunciado) === normNew) {
        errors.push(`Duplicidade exata detectada com a questão ${ex.id}.`);
        break;
      }
      if (ex.diplomaId === q.diplomaId && String(ex.artigo) === String(q.artigo)) {
        const sim = jaccardSimilarity(q.enunciado, ex.enunciado);
        if (sim >= 0.88 && ex.gabarito === q.gabarito) {
          errors.push(`Alta similaridade semântica (${Math.round(sim * 100)}%) com ${ex.id} no mesmo artigo.`);
          break;
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

export interface RecordAttemptInput {
  questionId: string;
  materiaId: string;
  materia: string;
  diplomaId: string;
  diploma: string;
  artigo: string;
  artigoLabel: string;
  paragrafo?: string;
  inciso?: string;
  dificuldade?: string;
  intervaloTematico?: string;
  userAnswer: Gabarito;
  gabarito: Gabarito;
  attemptNumber?: number;
  mode?: SolverMode;
  responseTimeMs?: number;
  timestamp?: string;
}

export const DecoreDB = {
  async init(): Promise<boolean> {
    await openDB();
    return !useFallback;
  },

  getPrefs(): UserPrefs {
    if (typeof window === "undefined") return { ...DEFAULT_PREFS };
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      return { ...DEFAULT_PREFS, ...(raw ? (JSON.parse(raw) as Partial<UserPrefs>) : {}) };
    } catch {
      return { ...DEFAULT_PREFS };
    }
  },

  savePrefs(partial: Partial<UserPrefs>): UserPrefs {
    const next: UserPrefs = { ...this.getPrefs(), ...partial };
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
    }
    return next;
  },

  async getAttempts(): Promise<AttemptRecord[]> {
    return idbGetAll<AttemptRecord>("attempts");
  },

  async recordAttempt(attempt: RecordAttemptInput): Promise<AttemptRecord> {
    const record: AttemptRecord = {
      questionId: attempt.questionId,
      materiaId: attempt.materiaId,
      materia: attempt.materia,
      diplomaId: attempt.diplomaId,
      diploma: attempt.diploma,
      artigo: String(attempt.artigo),
      artigoLabel: attempt.artigoLabel,
      paragrafo: attempt.paragrafo || "",
      inciso: attempt.inciso || "",
      dificuldade: attempt.dificuldade || "",
      intervaloTematico: attempt.intervaloTematico || "",
      userAnswer: attempt.userAnswer,
      gabarito: attempt.gabarito,
      isCorrect: attempt.userAnswer === attempt.gabarito,
      attemptNumber: attempt.attemptNumber || 1,
      mode: attempt.mode || "treino",
      responseTimeMs: attempt.responseTimeMs || 0,
      timestamp: attempt.timestamp || new Date().toISOString(),
    };
    const id = await idbAdd("attempts", record);
    record.attemptId = id;
    return record;
  },

  async getSessions(): Promise<SavedSession[]> {
    return idbGetAll<SavedSession>("sessions");
  },

  async saveSession(session: SessionConfig & { id?: string; name: string; createdAt?: string }): Promise<SavedSession> {
    const now = new Date().toISOString();
    const full: SavedSession = {
      ...session,
      id: session.id || "sess-" + Date.now(),
      name: session.name,
      createdAt: session.createdAt || now,
      updatedAt: now,
    };
    await idbPut("sessions", full);
    return full;
  },

  async deleteSession(id: string): Promise<void> {
    await idbDelete("sessions", id);
  },

  async getFavorites(): Promise<Set<string>> {
    const rows = await idbGetAll<FavoriteRow>("favorites");
    return new Set(rows.map((r) => r.questionId));
  },

  async getFavoriteRows(): Promise<FavoriteRow[]> {
    return idbGetAll<FavoriteRow>("favorites");
  },

  async toggleFavorite(questionId: string): Promise<boolean> {
    const favs = await this.getFavorites();
    if (favs.has(questionId)) {
      await idbDelete("favorites", questionId);
      return false;
    }
    await idbPut("favorites", { questionId, savedAt: new Date().toISOString() });
    return true;
  },

  async getCustomQuestions(): Promise<Question[]> {
    return idbGetAll<Question>("customQuestions");
  },

  async saveCustomQuestion(q: Question): Promise<Question> {
    const item: Question = q.id
      ? q
      : { ...q, id: "DL-USR-" + Date.now() + "-" + Math.floor(Math.random() * 1000) };
    await idbPut("customQuestions", item);
    return item;
  },

  async deleteCustomQuestion(id: string): Promise<void> {
    await idbDelete("customQuestions", id);
  },

  async replaceStudyData(snapshot: {
    attempts: AttemptRecord[];
    sessions: SavedSession[];
    favorites: FavoriteRow[];
    customQuestions: Question[];
    prefs?: Partial<UserPrefs>;
  }): Promise<void> {
    await Promise.all([
      idbClear("attempts"),
      idbClear("sessions"),
      idbClear("favorites"),
      idbClear("customQuestions"),
    ]);
    for (const a of snapshot.attempts) {
      const { attemptId: _omit, ...copy } = a;
      await idbAdd("attempts", copy);
    }
    for (const s of snapshot.sessions) await idbPut("sessions", s);
    for (const f of snapshot.favorites) await idbPut("favorites", f);
    for (const q of snapshot.customQuestions) await idbPut("customQuestions", q);
    if (snapshot.prefs) {
      const current = this.getPrefs();
      this.savePrefs({ ...snapshot.prefs, aiApiKey: current.aiApiKey });
    }
  },

  async clearStudyData(): Promise<void> {
    await Promise.all([
      idbClear("attempts"),
      idbClear("sessions"),
      idbClear("favorites"),
      idbClear("customQuestions"),
    ]);
    const current = this.getPrefs();
    this.savePrefs({ ...DEFAULT_PREFS, aiApiKey: current.aiApiKey });
  },

  validateQuestionPayload,

  async exportBackup(): Promise<BackupPayload> {
    const [attempts, sessions, favorites, customQuestions] = await Promise.all([
      this.getAttempts(),
      this.getSessions(),
      idbGetAll<FavoriteRow>("favorites"),
      this.getCustomQuestions(),
    ]);
    const prefs = this.getPrefs();
    const safePrefs: UserPrefs = { ...prefs, aiApiKey: "" };
    return {
      app: "DECORE A LEI",
      backupVersion: 1,
      exportedAt: new Date().toISOString(),
      prefs: safePrefs,
      attempts,
      sessions,
      favorites,
      customQuestions,
    };
  },

  async importBackup(
    payload: Partial<BackupPayload>,
    mergeMode = true
  ): Promise<{ addedAttempts: number; sessions: number; favorites: number; customQuestions: number }> {
    if (!payload || payload.app !== "DECORE A LEI") {
      throw new Error("Arquivo de backup inválido para o DECORE A LEI.");
    }
    if (!mergeMode) {
      await Promise.all([
        idbClear("attempts"),
        idbClear("sessions"),
        idbClear("favorites"),
        idbClear("customQuestions"),
      ]);
    }

    const existingAttempts = await this.getAttempts();
    const existingSig = new Set(existingAttempts.map((a) => `${a.questionId}|${a.timestamp}`));

    let addedAttempts = 0;
    for (const a of payload.attempts || []) {
      const sig = `${a.questionId}|${a.timestamp}`;
      if (!existingSig.has(sig)) {
        const { attemptId: _omit, ...copy } = a;
        await idbAdd("attempts", copy);
        addedAttempts++;
      }
    }
    for (const s of payload.sessions || []) await idbPut("sessions", s);
    for (const f of payload.favorites || []) await idbPut("favorites", f);
    for (const q of payload.customQuestions || []) await idbPut("customQuestions", q);

    if (payload.prefs) {
      const current = this.getPrefs();
      this.savePrefs({ ...payload.prefs, aiApiKey: current.aiApiKey });
    }
    return {
      addedAttempts,
      sessions: (payload.sessions || []).length,
      favorites: (payload.favorites || []).length,
      customQuestions: (payload.customQuestions || []).length,
    };
  },
};

export function downloadJSON(data: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function downloadCSV(rows: Array<Record<string, string | number>>, filename: string): boolean {
  const first = rows[0];
  if (!first) return false;
  const headers = Object.keys(first);
  const csv = [
    headers.join(";"),
    ...rows.map((r) => headers.map((h) => `"${String(r[h] ?? "").replace(/"/g, '""')}"`).join(";")),
  ].join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return true;
}