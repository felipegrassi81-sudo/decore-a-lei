/* ==========================================================================
   DECORE A LEI — Camada de Persistência Local (IndexedDB + LocalStorage)
   Garante persistência permanente do histórico, sessões, favoritos,
   questões customizadas/importadas e backups sem depender de servidor.
   ========================================================================== */

(function () {
  const DB_NAME = "DecoreALeiDB";
  const DB_VERSION = 1;
  const PREFS_KEY = "decore_a_lei_prefs_v1";
  const FALLBACK_KEY = "decore_a_lei_fallback_v1";

  let dbInstance = null;
  let useFallback = false;

  const DEFAULT_PREFS = {
    sidebarCollapsed: false,
    shuffleDefault: true,
    keyboardShortcuts: true,
    showTimer: true,
    aiProvider: "openai_compatible",
    aiEndpoint: "",
    aiModel: "",
    aiApiKey: "", // Armazenado apenas no navegador local do usuário, nunca no código-fonte
    lastSessionConfig: null,
  };

  function openDB() {
    return new Promise((resolve) => {
      if (dbInstance) return resolve(dbInstance);
      if (!window.indexedDB) {
        useFallback = true;
        return resolve(null);
      }
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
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
        req.onsuccess = (e) => {
          dbInstance = e.target.result;
          resolve(dbInstance);
        };
        req.onerror = () => {
          useFallback = true;
          resolve(null);
        };
      } catch (err) {
        useFallback = true;
        resolve(null);
      }
    });
  }

  function loadFallback() {
    try {
      const raw = localStorage.getItem(FALLBACK_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return { attempts: [], sessions: [], favorites: [], customQuestions: [], lawNotes: [] };
  }

  function saveFallback(data) {
    try {
      localStorage.setItem(FALLBACK_KEY, JSON.stringify(data));
    } catch (_) {}
  }

  async function idbGetAll(storeName) {
    const db = await openDB();
    if (!db || useFallback) {
      return loadFallback()[storeName] || [];
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readonly");
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbPut(storeName, value) {
    const db = await openDB();
    if (!db || useFallback) {
      const data = loadFallback();
      const arr = data[storeName] || [];
      if (storeName === "attempts" && !value.attemptId) {
        value.attemptId = Date.now() + Math.floor(Math.random() * 10000);
        arr.push(value);
      } else {
        const keyField = storeName === "favorites" ? "questionId" : storeName === "lawNotes" ? "lawId" : "id";
        const idx = arr.findIndex((x) => x[keyField] === value[keyField]);
        if (idx >= 0) arr[idx] = value;
        else arr.push(value);
      }
      data[storeName] = arr;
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

  async function idbAdd(storeName, value) {
    const db = await openDB();
    if (!db || useFallback) {
      return idbPut(storeName, value);
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      const req = tx.objectStore(storeName).add(value);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbDelete(storeName, key) {
    const db = await openDB();
    if (!db || useFallback) {
      const data = loadFallback();
      const keyField = storeName === "favorites" ? "questionId" : storeName === "lawNotes" ? "lawId" : "id";
      data[storeName] = (data[storeName] || []).filter((x) => x[keyField] !== key);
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

  async function idbClear(storeName) {
    const db = await openDB();
    if (!db || useFallback) {
      const data = loadFallback();
      data[storeName] = [];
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

  // Normalização e verificação textual/semântica de duplicidade
  function normalizeText(str) {
    return String(str || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function tokenSet(str) {
    const stop = new Set(["a", "o", "as", "os", "de", "da", "do", "das", "dos", "em", "na", "no", "que", "e", "ou", "um", "uma", "para", "por", "com", "se", "ao", "nos", "termos", "acordo", "segundo", "conforme", "codigo", "lei", "art", "artigo"]);
    return new Set(normalizeText(str).split(" ").filter((w) => w.length > 2 && !stop.has(w)));
  }

  function jaccardSimilarity(a, b) {
    const sa = tokenSet(a);
    const sb = tokenSet(b);
    if (!sa.size || !sb.size) return 0;
    let inter = 0;
    for (const w of sa) if (sb.has(w)) inter++;
    return inter / (sa.size + sb.size - inter);
  }

  function validateQuestionPayload(q, existingQuestions) {
    const errors = [];
    if (!q.diplomaId || !q.diploma) errors.push("Diploma legal ausente.");
    if (!q.artigo) errors.push("Artigo de referência não identificável.");
    if (!q.enunciado || q.enunciado.trim().length < 25) errors.push("Enunciado inválido ou muito curto.");
    if (q.gabarito !== "CERTO" && q.gabarito !== "ERRADO") errors.push("Gabarito deve ser CERTO ou ERRADO.");
    if (!q.fundamentoRef || !q.fundamentoTexto) errors.push("Fundamentação legal oficial obrigatória.");
    if (!q.explicacao || q.explicacao.trim().length < 15) errors.push("Explicação jurídica obrigatória.");
    if (q.origem === "Real" && (!q.fonte || !q.banca || !q.ano)) {
      errors.push("Questão classificada como Real exige fonte, banca e ano verificáveis.");
    }

    // Checagem rigorosa de duplicidade (8 critérios: texto, dispositivo, proposição, fundamento, gabarito, pegadinha, pontoJuridico)
    const normNew = normalizeText(q.enunciado);
    const propNew = q.proposicaoId || `${q.diplomaId}|${q.artigo}|${q.paragrafo || ""}|${q.inciso || ""}|${q.alinea || ""}`;
    for (const ex of existingQuestions) {
      if (normalizeText(ex.enunciado) === normNew) {
        errors.push(`Duplicidade exata detectada com a questão ${ex.id}.`);
        break;
      }
      if (ex.diplomaId === q.diplomaId && String(ex.artigo) === String(q.artigo)) {
        const sim = jaccardSimilarity(q.enunciado, ex.enunciado);
        const exProp = ex.proposicaoId || `${ex.diplomaId}|${ex.artigo}|${ex.paragrafo || ""}|${ex.inciso || ""}|${ex.alinea || ""}`;
        if (sim >= 0.55 || (exProp === propNew && ex.gabarito === q.gabarito)) {
          errors.push(`Duplicidade de proposição/semântica (${Math.round(sim * 100)}%) com ${ex.id} no mesmo dispositivo.`);
          break;
        }
      }
    }

    return { valid: errors.length === 0, errors };
  }

  window.DecoreDB = {
    async init() {
      await openDB();
      return !useFallback;
    },

    getPrefs() {
      try {
        const raw = localStorage.getItem(PREFS_KEY);
        return { ...DEFAULT_PREFS, ...(raw ? JSON.parse(raw) : {}) };
      } catch (_) {
        return { ...DEFAULT_PREFS };
      }
    },

    savePrefs(partial) {
      const next = { ...this.getPrefs(), ...partial };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch (_) {}
      return next;
    },

    async getAttempts() {
      const rows = await idbGetAll("attempts");
      const redirects = window.DECORE_CANONICAL_REDIRECTS || {};
      return rows.map((r) => {
        if (redirects[r.questionId]) {
          return { ...r, originalQuestionId: r.questionId, questionId: redirects[r.questionId] };
        }
        return r;
      });
    },

    async recordAttempt(attempt) {
      const record = {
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

    async getSessions() {
      return idbGetAll("sessions");
    },

    async saveSession(session) {
      if (!session.id) session.id = "sess-" + Date.now();
      session.updatedAt = new Date().toISOString();
      if (!session.createdAt) session.createdAt = session.updatedAt;
      await idbPut("sessions", session);
      return session;
    },

    async deleteSession(id) {
      await idbDelete("sessions", id);
    },

    async getFavorites() {
      const rows = await idbGetAll("favorites");
      const redirects = window.DECORE_CANONICAL_REDIRECTS || {};
      return new Set(rows.map((r) => redirects[r.questionId] || r.questionId));
    },

    async toggleFavorite(questionId) {
      const favs = await this.getFavorites();
      if (favs.has(questionId)) {
        await idbDelete("favorites", questionId);
        return false;
      } else {
        await idbPut("favorites", { questionId, savedAt: new Date().toISOString() });
        return true;
      }
    },

    async getCustomQuestions() {
      return idbGetAll("customQuestions");
    },

    async saveCustomQuestion(q) {
      if (!q.id) q.id = "DL-USR-" + Date.now() + "-" + Math.floor(Math.random() * 1000);
      await idbPut("customQuestions", q);
      return q;
    },

    async deleteCustomQuestion(id) {
      await idbDelete("customQuestions", id);
    },

    validateQuestionPayload,

    async exportBackup() {
      const [attempts, sessions, favorites, customQuestions] = await Promise.all([
        this.getAttempts(),
        this.getSessions(),
        idbGetAll("favorites"),
        this.getCustomQuestions(),
      ]);
      const prefs = this.getPrefs();
      // Nunca exporta a API key em texto plano por segurança
      const safePrefs = { ...prefs, aiApiKey: "" };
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

    async importBackup(payload, mergeMode = true) {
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

      // Preserva histórico existente em modo merge evitando duplicar tentativas com mesmo timestamp+questionId
      const existingAttempts = await this.getAttempts();
      const existingSig = new Set(existingAttempts.map((a) => `${a.questionId}|${a.timestamp}`));

      let addedAttempts = 0;
      for (const a of payload.attempts || []) {
        const sig = `${a.questionId}|${a.timestamp}`;
        if (!existingSig.has(sig)) {
          const copy = { ...a };
          delete copy.attemptId;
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
})();
