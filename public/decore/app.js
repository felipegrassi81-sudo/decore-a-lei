/* ==========================================================================
   DECORE A LEI — Controlador Principal da Plataforma
   ========================================================================== */

(function () {
  const SUBJECTS = [
    { id: "direito-penal", name: "Direito Penal" },
    { id: "direito-processual-penal", name: "Direito Processual Penal" },
    { id: "direito-constitucional", name: "Direito Constitucional" },
    { id: "direito-administrativo", name: "Direito Administrativo" },
    { id: "direito-penal-especial", name: "Direito Penal Especial" },
  ];

  const DIFFICULTIES = ["Fácil", "Intermediário", "Difícil", "Muito difícil"];
  const ORIGINS = ["Derivada de prova oficial", "Inédita — fundamentada na legislação"];

  // Estado global da aplicação
  const state = {
    view: "dashboard",
    allQuestions: [],
    customQuestions: [],
    attempts: [],
    sessions: [],
    favorites: new Set(),
    prefs: {},
    analytics: null,

    // Índices rápidos
    lawCatalog: [],
    lawsById: {},
    qByLawAndArt: new Map(), // key: lawId|artKey -> count
    qByLaw: new Map(),

    // Estado do Seletor de Artigos (16 filtros combináveis reais)
    selector: {
      subjectId: "direito-processual-penal",
      lawId: "cpp",
      titulo: "",
      capitulo: "",
      secao: "",
      selectedArticles: new Set(), // chaves no formato "lawId|artKey"
      customRanges: [], // [{ lawId, start, end, label }]
      paragrafo: "",
      inciso: "",
      alinea: "",
      expandedGroups: new Set(["grp-1", "grp-2"]),
      searchArticle: "",
      difficulties: new Set(),
      carreiras: new Set(),
      bancas: new Set(),
      concurso: "",
      anoMin: "",
      anoMax: "",
      origem: "",
      situacaoQuestao: "nao_respondidas", // Padrão: excluir questões já respondidas nas novas rodadas
      onlyUnanswered: true,
      onlyWrong: false,
      shuffle: true,
    },

    // Estado do Resolvedor (Treinamento ou Simulado)
    solver: {
      active: false,
      mode: "treino", // "treino" | "simulado"
      title: "Treinamento de Lei Seca",
      queue: [],
      index: 0,
      answers: {}, // qId -> { userAnswer, isCorrect, locked }
      flagged: new Set(), // para simulado
      simuladoFinished: false,
      startedAt: null,
      questionShownAt: null,
      sessionConfig: null,
    },

    // Filtros da aba Revisar Erradas
    reviewFilter: {
      mode: "all", // all | recent | still_wrong | unreviewed
      materiaId: "",
      diplomaId: "",
      artStart: "",
      artEnd: "",
      shuffle: true,
    },

    // Estado da aba IA
    aiDrafts: [],
    aiBusy: false,
  };

  // =========================================================================
  // UTILITÁRIOS
  // =========================================================================

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function fmtDate(iso) {
    if (!iso) return "—";
    try {
      return new Date(iso).toLocaleString("pt-BR", {
        day: "2-digit", month: "2-digit", year: "numeric",
        hour: "2-digit", minute: "2-digit",
      });
    } catch (_) {
      return iso;
    }
  }

  function fmtPct(val) {
    return val === null || val === undefined ? "—" : `${val}%`;
  }

  function shuffleArray(arr) {
    // Embaralhamento equilibrado: sem IDs repetidos e sem >3 gabaritos iguais consecutivos
    const seenIds = new Set();
    const unique = [];
    for (const q of arr) {
      if (!seenIds.has(q.id)) {
        seenIds.add(q.id);
        unique.push(q);
      }
    }
    for (let i = unique.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [unique[i], unique[j]] = [unique[j], unique[i]];
    }
    // Quebrar sequências > 3 do mesmo gabarito (olhando à frente ou atrás quando no fim da fila)
    for (let i = 3; i < unique.length; i++) {
      const g = unique[i].gabarito;
      if (unique[i - 1].gabarito === g && unique[i - 2].gabarito === g && unique[i - 3].gabarito === g) {
        let swapIdx = -1;
        for (let k = i + 1; k < unique.length; k++) {
          if (unique[k].gabarito !== g) {
            swapIdx = k;
            break;
          }
        }
        if (swapIdx === -1) {
          for (let k = 3; k < i - 3; k++) {
            if (unique[k].gabarito !== g && unique[k - 1].gabarito !== g && unique[k + 1].gabarito !== g) {
              swapIdx = k;
              break;
            }
          }
        }
        if (swapIdx !== -1) {
          [unique[i], unique[swapIdx]] = [unique[swapIdx], unique[i]];
        }
      }
    }
    return unique;
  }

  function showToast(msg, type = "") {
    const box = document.getElementById("toastContainer");
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => el.remove(), 3400);
  }

  function downloadJSON(data, filename) {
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

  function downloadCSV(rows, filename) {
    if (!rows.length) return showToast("Sem dados para exportar.", "error");
    const headers = Object.keys(rows[0]);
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
  }

  // =========================================================================
  // INICIALIZAÇÃO E REINDEXAÇÃO
  // =========================================================================

  function rebuildIndexes() {
    const base = window.DECORE_QUESTIONS || [];
    const approvedCustom = state.customQuestions.filter((q) => q.situacaoValidacao === "aprovada");
    state.allQuestions = [...base, ...approvedCustom];

    state.qByLawAndArt.clear();
    state.qByLaw.clear();
    for (const q of state.allQuestions) {
      const k = `${q.diplomaId}|${q.artigo}`;
      state.qByLawAndArt.set(k, (state.qByLawAndArt.get(k) || 0) + 1);
      state.qByLaw.set(q.diplomaId, (state.qByLaw.get(q.diplomaId) || 0) + 1);
    }

    state.analytics = window.DecoreAnalytics.analyze(state.attempts, state.allQuestions);
    updateSidebarBadges();
  }

  function updateSidebarBadges() {
    const bankText = document.getElementById("sidebarBankText");
    if (bankText) {
      bankText.textContent = `${state.allQuestions.length.toLocaleString("pt-BR")} questões validadas`;
    }
    const wrongBadge = document.getElementById("badgeWrongCount");
    const wCount = state.analytics?.wrongSummary?.stillWrongCount || 0;
    if (wrongBadge) {
      wrongBadge.textContent = wCount;
      wrongBadge.style.display = wCount > 0 ? "inline-flex" : "none";
    }
    const attBadge = document.getElementById("badgeAttentionCount");
    const aCount = state.analytics?.problemArticles?.length || 0;
    if (attBadge) {
      attBadge.textContent = aCount;
      attBadge.style.display = aCount > 0 ? "inline-flex" : "none";
    }
    const favBadge = document.getElementById("badgeFavCount");
    const fCount = state.favorites.size;
    if (favBadge) {
      favBadge.textContent = fCount;
      favBadge.style.display = fCount > 0 ? "inline-flex" : "none";
    }
  }

  async function initApp() {
    await window.DecoreDB.init();
    state.lawCatalog = window.DECORE_LAW_CATALOG || [];
    state.lawsById = window.DECORE_LAWS || {};
    state.prefs = window.DecoreDB.getPrefs();
    state.attempts = await window.DecoreDB.getAttempts();
    state.sessions = await window.DecoreDB.getSessions();
    state.favorites = await window.DecoreDB.getFavorites();
    state.customQuestions = await window.DecoreDB.getCustomQuestions();

    if (state.prefs.sidebarCollapsed) {
      document.getElementById("sidebar").classList.add("collapsed");
      document.getElementById("app").classList.add("sidebar-collapsed");
    }

    rebuildIndexes();
    bindGlobalEvents();
    navigate("dashboard");
  }

  // =========================================================================
  // NAVEGAÇÃO E EVENTOS GLOBAIS
  // =========================================================================

  const VIEW_HEADERS = {
    dashboard: ["Dashboard", "Treine a lei. Domine os detalhes. Acerte na prova."],
    resolver: ["Resolução de Questões", "Treinamento CERTO ou ERRADO com fundamentação legal imediata"],
    artigos: ["Selecionar Artigos", "Escolha exatamente os dispositivos e intervalos da legislação que deseja estudar"],
    treinamentos: ["Meus Treinamentos", "Sessões personalizadas salvas para treinar sem limites"],
    revisao: ["Revisar Questões Erradas", "Todas as questões que você errou reunidas automaticamente com histórico preservado"],
    atencao: ["Onde Preciso Prestar Atenção", "Diagnóstico inteligente dos dispositivos que você precisa reler e reforçar"],
    ia: ["Questões Geradas por IA", "Produção assistida com conferência jurídica e controle de duplicidade"],
    estatisticas: ["Estatísticas Avançadas", "Primeira tentativa vs. revisões, evolução temporal e mapa por diploma"],
    auditoria: ["Auditoria e Procedência", "Rastreabilidade completa das provas oficiais, bancas, páginas de PDF e controle de duplicidade"],
    favoritos: ["Favoritos", "Questões marcadas para revisão estratégica"],
    configuracoes: ["Configurações e Dados", "Backup local, importação de questões, atualização legislativa e API externa"],
  };

  function navigate(view) {
    state.view = view;
    const [title, sub] = VIEW_HEADERS[view] || ["DECORE A LEI", ""];
    document.getElementById("topbarTitle").textContent = title;
    document.getElementById("topbarSubtitle").textContent = sub;

    document.querySelectorAll("#sidebarNav .nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === view);
    });

    // Fechar drawer mobile se aberto
    document.getElementById("sidebar").classList.remove("mobile-open");
    document.getElementById("sidebarOverlay").classList.remove("open");

    renderCurrentView();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function renderCurrentView() {
    const main = document.getElementById("mainContent");
    switch (state.view) {
      case "dashboard": renderDashboard(main); break;
      case "resolver": renderSolverView(main); break;
      case "artigos": renderArticleSelector(main); break;
      case "treinamentos": renderSavedSessions(main); break;
      case "revisao": renderWrongReview(main); break;
      case "atencao": renderAttentionView(main); break;
      case "ia": renderAIView(main); break;
      case "estatisticas": renderStatsView(main); break;
      case "auditoria": renderAuditView(main); break;
      case "favoritos": renderFavoritesView(main); break;
      case "configuracoes": renderSettingsView(main); break;
    }
  }

  function bindGlobalEvents() {
    document.querySelectorAll("#sidebarNav .nav-item").forEach((btn) => {
      btn.addEventListener("click", () => navigate(btn.dataset.view));
    });

    document.getElementById("brandHome").addEventListener("click", () => navigate("dashboard"));
    document.getElementById("btnQuickStartArticles").addEventListener("click", () => navigate("artigos"));
    document.getElementById("btnOpenVadeMecum").addEventListener("click", () => openLawBrowserModal());

    document.getElementById("btnToggleSidebar").addEventListener("click", () => {
      const sb = document.getElementById("sidebar");
      const app = document.getElementById("app");
      const collapsed = sb.classList.toggle("collapsed");
      app.classList.toggle("sidebar-collapsed", collapsed);
      state.prefs = window.DecoreDB.savePrefs({ sidebarCollapsed: collapsed });
    });

    const toggleMobile = (open) => {
      document.getElementById("sidebar").classList.toggle("mobile-open", open);
      document.getElementById("sidebarOverlay").classList.toggle("open", open);
    };
    document.getElementById("btnMobileMenu").addEventListener("click", () => toggleMobile(true));
    document.getElementById("sidebarOverlay").addEventListener("click", () => toggleMobile(false));

    // Fechar modais
    document.getElementById("btnCloseLawReader").addEventListener("click", closeLawReader);
    document.getElementById("lawReaderModal").addEventListener("click", (e) => {
      if (e.target.id === "lawReaderModal") closeLawReader();
    });
    document.getElementById("btnCloseGenericModal").addEventListener("click", closeGenericModal);
    document.getElementById("genericModal").addEventListener("click", (e) => {
      if (e.target.id === "genericModal") closeGenericModal();
    });

    // Atalhos de teclado na tela de resolução (Enter ou Espaço para avançar; C/E para responder)
    document.addEventListener("keydown", (e) => {
      if (state.view !== "resolver" || !state.solver.active) return;
      if (e.target && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
      if (document.querySelector(".modal-backdrop.open")) return;
      if (state.prefs.keyboardShortcuts === false) return;

      const curQ = state.solver.queue[state.solver.index];
      if (!curQ) return;
      const ans = state.solver.answers[curQ.id];

      if (e.key === "Enter" || e.code === "Space") {
        if (state.solver.mode === "treino" && ans?.locked) {
          e.preventDefault();
          nextSolverQuestion();
        } else if (state.solver.mode === "simulado" && !state.solver.simuladoFinished) {
          e.preventDefault();
          if (state.solver.index < state.solver.queue.length - 1) {
            state.solver.index++;
            renderCurrentView();
          }
        }
      } else if ((e.key === "c" || e.key === "C") && (!ans || state.solver.mode === "simulado")) {
        e.preventDefault();
        submitAnswer("CERTO");
      } else if ((e.key === "e" || e.key === "E") && (!ans || state.solver.mode === "simulado")) {
        e.preventDefault();
        submitAnswer("ERRADO");
      }
    });
  }

  // =========================================================================
  // 1. DASHBOARD PRINCIPAL
  // =========================================================================

  function renderDashboard(el) {
    const ov = state.analytics.overview;
    const ws = state.analytics.wrongSummary;
    const probs = state.analytics.problemArticles;

    const subjectRows = SUBJECTS.map((s) => {
      const st = state.analytics.subjects.find((x) => x.id === s.id);
      const bankCount = state.allQuestions.filter((q) => q.materiaId === s.id).length;
      const rate = st ? st.rate : null;
      const barColor = rate === null ? "" : rate >= 85 ? "green" : rate >= 70 ? "" : "red";
      return `
        <div class="bar-row">
          <div class="bar-row-head">
            <span>${esc(s.name)} <span style="color:var(--text-muted);font-weight:500;">(${bankCount} no banco)</span></span>
            <span>${st ? `${st.rate}% (${st.hits}/${st.total})` : "Sem respostas"}</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${barColor}" style="width:${rate ?? 0}%"></div>
          </div>
        </div>
      `;
    }).join("");

    const topAttentionHtml = probs.length
      ? probs.slice(0, 5).map((a) => `
          <div class="row-between" style="padding:10px 0;border-bottom:1px solid var(--border);">
            <div>
              <div style="font-weight:700;">${esc(a.diploma)} — ${esc(a.artigoLabel)}</div>
              <div style="font-size:12.5px;color:var(--text-muted);">${esc(a.materia)} · ${a.hits}/${a.total} acertos (${a.rate}%)</div>
            </div>
            <div class="row">
              <span class="status-badge status-${a.css}">${esc(a.status)}</span>
              <button class="btn btn-primary-soft btn-sm" data-read-art="${esc(a.diplomaId)}|${esc(a.artigo)}">Ler</button>
              <button class="btn btn-primary btn-sm" data-train-art="${esc(a.diplomaId)}|${esc(a.artigo)}">Treinar</button>
            </div>
          </div>
        `).join("")
      : `<div style="padding:18px 0;color:var(--text-muted);font-size:14px;">Nenhum dispositivo crítico identificado ainda. Resolva questões para que o sistema mapeie automaticamente seus pontos de atenção.</div>`;

    const hasLast = Boolean(state.prefs.lastSessionConfig);

    el.innerHTML = `
      <div class="stack">
        <!-- ACESSO RÁPIDO -->
        <div class="card" style="background:linear-gradient(135deg,#0f172a 0%,#1e3a8a 100%);color:#fff;border:none;">
          <div class="row-between">
            <div>
              <div style="font-size:12px;font-weight:700;letter-spacing:.08em;opacity:.78;text-transform:uppercase;">PLATAFORMA DE LEI SECA · ${state.lawCatalog.length} DIPLOMAS OFICIAIS</div>
              <h2 style="margin:6px 0 4px;font-size:24px;font-weight:800;">Pronto para dominar a legislação hoje?</h2>
              <p style="margin:0;opacity:.85;font-size:14px;">${ov.totalBank.toLocaleString("pt-BR")} questões validadas de CERTO ou ERRADO vinculadas diretamente aos artigos oficiais do Planalto.</p>
            </div>
            <div class="row">
              <button class="btn btn-lg" style="background:#fff;color:#1e3a8a;" id="dashBtnSelectArticles">Selecionar Artigos</button>
              <button class="btn btn-lg" style="background:rgba(255,255,255,.14);color:#fff;border-color:rgba(255,255,255,.28);" id="dashBtnStartQuick">Iniciar Treinamento</button>
              ${hasLast ? `<button class="btn btn-lg" style="background:rgba(16,185,129,.22);color:#ecfdf5;border-color:rgba(167,243,208,.4);" id="dashBtnResume">Continuar Último</button>` : ""}
            </div>
          </div>
        </div>

        <!-- KPIs PRINCIPAIS (100% DADOS REAIS) -->
        <div class="grid-4">
          <div class="kpi-card accent-blue">
            <span class="kpi-label">Questões Resolvidas</span>
            <span class="kpi-value">${ov.totalAttempts.toLocaleString("pt-BR")}</span>
            <span class="kpi-meta">${ov.uniqueAnswered.toLocaleString("pt-BR")} únicas · ${ov.unansweredCount.toLocaleString("pt-BR")} inéditas p/ você</span>
          </div>
          <div class="kpi-card ${ov.overallRate === null ? "" : ov.overallRate >= 80 ? "accent-green" : ov.overallRate >= 70 ? "accent-warn" : "accent-red"}">
            <span class="kpi-label">Aproveitamento Geral</span>
            <span class="kpi-value">${fmtPct(ov.overallRate)}</span>
            <span class="kpi-meta">1ª tentativa: ${fmtPct(ov.firstAttemptRate)} · Revisões: ${fmtPct(ov.revisionRate)}</span>
          </div>
          <div class="kpi-card accent-green">
            <span class="kpi-label">Acertos / Erros</span>
            <span class="kpi-value">${ov.totalHits} <span style="font-size:18px;color:var(--text-muted);font-weight:600;">/</span> <span style="color:var(--danger);">${ov.totalErrors}</span></span>
            <span class="kpi-meta">${ov.articlesStudied} artigos distintos estudados</span>
          </div>
          <div class="kpi-card accent-warn">
            <span class="kpi-label">Pontos de Atenção</span>
            <span class="kpi-value">${probs.length}</span>
            <span class="kpi-meta">${ws.stillWrongCount} erradas pendentes de revisão</span>
          </div>
        </div>

        <!-- MELHOR / PIOR MATÉRIA + ATALHOS -->
        <div class="grid-3">
          <div class="card">
            <span class="kpi-label">Melhor Desempenho</span>
            <div style="font-size:18px;font-weight:800;margin:6px 0 2px;color:var(--success);">${ov.bestSubject ? esc(ov.bestSubject.name) : "Sem dados ainda"}</div>
            <div style="font-size:13px;color:var(--text-muted);">${ov.bestSubject ? `${ov.bestSubject.rate}% em ${ov.bestSubject.total} respostas` : "Responda questões para calcular"}</div>
          </div>
          <div class="card">
            <span class="kpi-label">Matéria que Exige Mais Atenção</span>
            <div style="font-size:18px;font-weight:800;margin:6px 0 2px;color:var(--danger);">${ov.worstSubject ? esc(ov.worstSubject.name) : "Sem dados ainda"}</div>
            <div style="font-size:13px;color:var(--text-muted);">${ov.worstSubject ? `${ov.worstSubject.rate}% em ${ov.worstSubject.total} respostas` : "Responda questões para calcular"}</div>
          </div>
          <div class="card">
            <span class="kpi-label">Atalhos Rápidos</span>
            <div class="row" style="margin-top:8px;">
              <button class="btn btn-danger-soft btn-sm" id="dashBtnReviewWrong">Revisar Erradas (${ws.totalWrongQuestions})</button>
              <button class="btn btn-primary-soft btn-sm" id="dashBtnAttention">Mapa de Atenção</button>
              <button class="btn btn-secondary btn-sm" id="dashBtnSaved">Sessões Salvas (${state.sessions.length})</button>
            </div>
          </div>
        </div>

        <!-- GRÁFICO POR MATÉRIA + DISPOSITIVOS EM ATENÇÃO -->
        <div class="grid-2">
          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Desempenho por Matéria</h3>
                <p class="card-subtitle">Aproveitamento real acumulado por disciplina</p>
              </div>
              <button class="btn btn-ghost btn-sm" id="dashBtnAllStats">Ver estatísticas</button>
            </div>
            <div class="bar-chart">${subjectRows}</div>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Dispositivos que Precisam de Atenção</h3>
                <p class="card-subtitle">Artigos com maior incidência de erros</p>
              </div>
              <button class="btn btn-ghost btn-sm" id="dashBtnAllAttention">Ver tudo</button>
            </div>
            <div>${topAttentionHtml}</div>
          </div>
        </div>
      </div>
    `;

    el.querySelector("#dashBtnSelectArticles").onclick = () => navigate("artigos");
    el.querySelector("#dashBtnStartQuick").onclick = () => navigate("resolver");
    el.querySelector("#dashBtnReviewWrong").onclick = () => navigate("revisao");
    el.querySelector("#dashBtnAttention").onclick = () => navigate("atencao");
    el.querySelector("#dashBtnSaved").onclick = () => navigate("treinamentos");
    el.querySelector("#dashBtnAllStats").onclick = () => navigate("estatisticas");
    el.querySelector("#dashBtnAllAttention").onclick = () => navigate("atencao");

    const btnRes = el.querySelector("#dashBtnResume");
    if (btnRes) {
      btnRes.onclick = () => launchFromConfig(state.prefs.lastSessionConfig, "treino");
    }

    el.querySelectorAll("[data-read-art]").forEach((btn) => {
      btn.onclick = () => {
        const [lid, ak] = btn.dataset.readArt.split("|");
        openLawReader(lid, [ak]);
      };
    });
    el.querySelectorAll("[data-train-art]").forEach((btn) => {
      btn.onclick = () => {
        const [lid, ak] = btn.dataset.trainArt.split("|");
        startArticleTraining(lid, [ak], `Reforço — ${state.lawsById[lid]?.shortName || lid} Art. ${ak}`);
      };
    });
  }

  // =========================================================================
  // 2. SELECIONAR ARTIGOS (FUNCIONALIDADE PRINCIPAL DO PROJETO)
  // =========================================================================

  function getFilteredQuestionsForSelector(overrideSituacao = null) {
    const sel = state.selector;
    const selectedSet = sel.selectedArticles;
    const hasSpecificArticles = selectedSet.size > 0;
    const sit = overrideSituacao !== null ? overrideSituacao : sel.situacaoQuestao;

    const anoMinNum = sel.anoMin ? parseInt(sel.anoMin, 10) : null;
    const anoMaxNum = sel.anoMax ? parseInt(sel.anoMax, 10) : null;
    const parQ = (sel.paragrafo || "").trim().toLowerCase();
    const incQ = (sel.inciso || "").trim().toLowerCase();
    const aliQ = (sel.alinea || "").trim().toLowerCase();

    return state.allQuestions.filter((q) => {
      if (hasSpecificArticles) {
        if (!selectedSet.has(`${q.diplomaId}|${q.artigo}`)) return false;
      } else if (sel.lawId) {
        if (q.diplomaId !== sel.lawId) return false;
      } else if (sel.subjectId) {
        if (q.materiaId !== sel.subjectId) return false;
      }

      if (sel.titulo && q.titulo !== sel.titulo) return false;
      if (sel.capitulo && q.capitulo !== sel.capitulo) return false;
      if (sel.secao && q.secao !== sel.secao) return false;
      if (parQ && !(q.paragrafo || "").toLowerCase().includes(parQ)) return false;
      if (incQ && (q.inciso || "").toLowerCase() !== incQ) return false;
      if (aliQ && (q.alinea || "").toLowerCase() !== aliQ) return false;

      if (sel.difficulties.size > 0 && !sel.difficulties.has(q.dificuldade)) return false;
      if (sel.carreiras.size > 0 && !sel.carreiras.has(q.carreira)) return false;
      if (sel.bancas.size > 0 && !sel.bancas.has(q.banca)) return false;
      if (sel.concurso && q.concurso !== sel.concurso) return false;
      if (anoMinNum && (!q.ano || q.ano < anoMinNum)) return false;
      if (anoMaxNum && (!q.ano || q.ano > anoMaxNum)) return false;
      if (sel.origem && q.origem !== sel.origem) return false;

      if (sit === "nao_respondidas" && state.analytics.byQuestion.has(q.id)) return false;
      if (sit === "respondidas" && !state.analytics.byQuestion.has(q.id)) return false;
      if (sit === "erradas") {
        const hist = state.analytics.byQuestion.get(q.id);
        if (!hist || !hist.some((h) => !h.isCorrect)) return false;
      }
      return true;
    });
  }

  function renderArticleSelector(el) {
    const sel = state.selector;
    const subjectLaws = state.lawCatalog.filter((l) => l.subjectId === sel.subjectId);
    if (!subjectLaws.some((l) => l.id === sel.lawId) && subjectLaws.length) {
      sel.lawId = subjectLaws[0].id;
    }
    const currentLaw = state.lawsById[sel.lawId];
    const matchingQuestions = getFilteredQuestionsForSelector();
    const subjectObj = SUBJECTS.find((s) => s.id === sel.subjectId);

    // Carreiras, bancas, concursos e divisões reais disponíveis na lei atual
    const allCarreiras = [...new Set(state.allQuestions.map((q) => q.carreira).filter(Boolean))].sort();
    const allBancas = [...new Set(state.allQuestions.map((q) => q.banca).filter(Boolean))].sort();
    const allConcursos = [...new Set(state.allQuestions.map((q) => q.concurso).filter(Boolean))].sort();
    const lawTitulos = currentLaw ? [...new Set(currentLaw.articles.map((a) => a.titulo).filter(Boolean))] : [];
    const lawCapitulos = currentLaw ? [...new Set(currentLaw.articles.filter((a) => !sel.titulo || a.titulo === sel.titulo).map((a) => a.capitulo).filter(Boolean))] : [];
    const lawSecoes = currentLaw ? [...new Set(currentLaw.articles.filter((a) => (!sel.titulo || a.titulo === sel.titulo) && (!sel.capitulo || a.capitulo === sel.capitulo)).map((a) => a.secao).filter(Boolean))] : [];
    const totalInFilterIgnoringSituacao = sel.situacaoQuestao === "nao_respondidas" ? getFilteredQuestionsForSelector("todas").length : matchingQuestions.length;

    // Contar artigos selecionados na lei atual e no total
    const totalSelectedArts = sel.selectedArticles.size;
    const selectedLabel = totalSelectedArts > 0
      ? `${totalSelectedArts} artigo(s) selecionado(s)`
      : `Toda a lei (${currentLaw ? currentLaw.vigenteCount : 0} vigentes)`;

    // Filtrar grupos/artigos pela busca
    const query = sel.searchArticle.trim().toLowerCase();
    const artByKey = new Map();
    if (currentLaw) {
      for (const a of currentLaw.articles) artByKey.set(a.key, a);
    }

    const groupsHtml = currentLaw ? currentLaw.groups.map((grp) => {
      const grpArts = grp.articles.map((k) => artByKey.get(k)).filter(Boolean);
      const filteredArts = query
        ? grpArts.filter((a) =>
            a.label.toLowerCase().includes(query) ||
            a.key.toLowerCase().includes(query) ||
            a.text.toLowerCase().includes(query) ||
            grp.name.toLowerCase().includes(query)
          )
        : grpArts;

      if (query && filteredArts.length === 0) return "";

      const selectedInGrp = grp.articles.filter((k) => sel.selectedArticles.has(`${currentLaw.id}|${k}`)).length;
      const allSelectedInGrp = grp.articles.length > 0 && selectedInGrp === grp.articles.length;
      const qCountInGrp = grp.articles.reduce((acc, k) => acc + (state.qByLawAndArt.get(`${currentLaw.id}|${k}`) || 0), 0);
      const isExpanded = sel.expandedGroups.has(grp.id) || Boolean(query);

      const articlesGridHtml = isExpanded
        ? `<div class="articles-grid">
            ${filteredArts.map((a) => {
              const fullKey = `${currentLaw.id}|${a.key}`;
              const checked = sel.selectedArticles.has(fullKey);
              const qCnt = state.qByLawAndArt.get(fullKey) || 0;
              const inactive = a.status !== "vigente";
              return `
                <div class="article-item ${checked ? "selected" : ""} ${inactive ? "inactive-law" : ""}" data-art-toggle="${esc(fullKey)}">
                  <div class="article-item-left">
                    <input type="checkbox" class="chk" ${checked ? "checked" : ""} ${inactive ? "disabled" : ""} tabindex="-1" />
                    <span>${esc(a.label)}</span>
                    ${inactive ? `<span class="tag tag-muted" style="font-size:10px;padding:1px 5px;">${esc(a.status)}</span>` : ""}
                  </div>
                  <div class="row" style="gap:4px;">
                    <span class="article-q-count" title="Questões disponíveis">${qCnt}q</span>
                    <button class="article-read-btn" data-quick-read="${esc(currentLaw.id)}|${esc(a.key)}" title="Ler texto oficial do ${esc(a.label)}">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                    </button>
                  </div>
                </div>
              `;
            }).join("")}
          </div>`
        : "";

      return `
        <div class="law-group ${isExpanded ? "expanded" : ""} ${selectedInGrp > 0 ? "has-selected" : ""}">
          <div class="law-group-header" data-group-expand="${esc(grp.id)}">
            <span class="law-group-chevron">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="16" height="16"><polyline points="9 18 15 12 9 6"/></svg>
            </span>
            <input type="checkbox" class="chk" data-group-check="${esc(grp.id)}" ${allSelectedInGrp ? "checked" : ""} title="Selecionar todos os artigos deste grupo" />
            <div class="law-group-info">
              ${grp.parentPath ? `<div class="law-group-parent">${esc(grp.parentPath)}</div>` : ""}
              <div class="law-group-title">
                ${esc(grp.name)}
                <span class="law-group-range">— ${esc(grp.rangeLabel)}</span>
              </div>
            </div>
            <div class="law-group-stats">
              ${selectedInGrp > 0 ? `<span class="tag tag-blue">${selectedInGrp}/${grp.articles.length} marc.</span>` : ""}
              <span class="tag tag-muted">${qCountInGrp} questões</span>
            </div>
          </div>
          <div class="law-group-body">${articlesGridHtml}</div>
        </div>
      `;
    }).join("") : "";

    const rangeChipsHtml = sel.customRanges.map((r, idx) => `
      <span class="range-chip">
        ${esc(state.lawsById[r.lawId]?.shortName || r.lawId)}: ${esc(r.label)}
        <button data-remove-range="${idx}" title="Remover intervalo">×</button>
      </span>
    `).join("");

    el.innerHTML = `
      <!-- BARRA FIXA DE RESUMO E AÇÃO -->
      <div class="selector-sticky-bar">
        <div class="sticky-metrics">
          <div class="sticky-metric">
            <span class="sticky-metric-label">Matéria</span>
            <span class="sticky-metric-val">${esc(subjectObj?.name || "")}</span>
          </div>
          <div class="sticky-metric">
            <span class="sticky-metric-label">Diploma Legal</span>
            <span class="sticky-metric-val">${esc(currentLaw?.shortName || "")}</span>
          </div>
          <div class="sticky-metric">
            <span class="sticky-metric-label">Dispositivos</span>
            <span class="sticky-metric-val">${esc(selectedLabel)}</span>
          </div>
          <div class="sticky-metric">
            <span class="sticky-metric-label">Questões Disponíveis</span>
            <span class="sticky-metric-val" style="color:#93c5fd;">${matchingQuestions.length.toLocaleString("pt-BR")}</span>
          </div>
        </div>
        <div class="row">
          ${totalSelectedArts > 0 ? `<button class="btn btn-sm" style="background:rgba(255,255,255,.12);color:#fff;" id="btnClearArtSelection">Limpar seleção</button>` : ""}
          <button class="btn btn-sm" style="background:rgba(255,255,255,.15);color:#fff;" id="btnSaveSessionModal">Salvar Sessão</button>
          <button class="btn btn-sm" style="background:rgba(255,255,255,.15);color:#fff;" id="btnStartSimuladoSel" ${matchingQuestions.length === 0 ? "disabled" : ""}>Modo Simulado</button>
          <button class="btn btn-lg" style="background:#fff;color:#1e3a8a;font-weight:800;" id="btnStartTrainingSel" ${matchingQuestions.length === 0 ? "disabled" : ""}>INICIAR TREINAMENTO (${matchingQuestions.length})</button>
        </div>
      </div>

      <div class="stack">
        <!-- NÍVEL 1 — MATÉRIA -->
        <div class="card">
          <div class="card-header" style="margin-bottom:12px;">
            <div>
              <h3 class="card-title">1. Selecione a Matéria</h3>
              <p class="card-subtitle">Escolha a disciplina para visualizar seus diplomas legais oficiais</p>
            </div>
          </div>
          <div class="subject-tabs">
            ${SUBJECTS.map((s) => {
              const cnt = state.allQuestions.filter((q) => q.materiaId === s.id).length;
              return `<button class="subject-tab ${sel.subjectId === s.id ? "active" : ""}" data-sel-subject="${s.id}">${esc(s.name)} <span style="opacity:.75;font-size:12px;">(${cnt})</span></button>`;
            }).join("")}
          </div>
        </div>

        <!-- NÍVEL 2 — DIPLOMA LEGAL -->
        <div class="card">
          <div class="card-header" style="margin-bottom:12px;">
            <div>
              <h3 class="card-title">2. Selecione o Diploma Legal</h3>
              <p class="card-subtitle">Estrutura oficial extraída do Portal do Planalto (compilação vigente em 01/12/2026)</p>
            </div>
          </div>
          <div class="diploma-grid">
            ${subjectLaws.map((l) => {
              const qCnt = state.qByLaw.get(l.id) || 0;
              const selInLaw = [...sel.selectedArticles].filter((k) => k.startsWith(l.id + "|")).length;
              return `
                <button class="diploma-card ${sel.lawId === l.id ? "active" : ""}" data-sel-law="${l.id}">
                  <div class="diploma-card-top">
                    <span class="diploma-short">${esc(l.shortName)}</span>
                    <span class="tag ${selInLaw > 0 ? "tag-blue" : "tag-muted"}">${selInLaw > 0 ? `${selInLaw} arts. marc.` : `${qCnt} questões`}</span>
                  </div>
                  <div class="diploma-name">${esc(l.name)}</div>
                  <div class="diploma-meta">${esc(l.number)} · ${l.totalArticles} artigos (${l.groupCount} grupos)</div>
                </button>
              `;
            }).join("")}
          </div>
        </div>

        <!-- NÍVEL 3 E 4 — INTERVALOS PERSONALIZADOS + ÁRVORE OFICIAL -->
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">3. Estrutura Real da Lei e Seleção de Artigos — ${esc(currentLaw?.name || "")}</h3>
              <p class="card-subtitle">${esc(currentLaw?.number || "")} · Marque grupos completos, artigos individuais ou adicione múltiplos intervalos personalizados</p>
            </div>
            <div class="row">
              <button class="btn btn-secondary btn-sm" id="btnExpandAllGroups">Expandir todos</button>
              <button class="btn btn-secondary btn-sm" id="btnCollapseAllGroups">Recolher todos</button>
              <button class="btn btn-primary-soft btn-sm" id="btnSelectAllLaw">Selecionar toda esta lei</button>
            </div>
          </div>

          <!-- INTERVALOS PERSONALIZADOS MÚLTIPLOS -->
          <div class="range-builder" style="margin-bottom:18px;">
            <div class="row-between">
              <div style="font-weight:700;font-size:13.5px;">Seleção por Intervalo Personalizado (combinável com outros intervalos)</div>
              <span style="font-size:12px;color:var(--text-muted);">Ex: Arts. 4 a 20, depois Arts. 24 a 28, depois Arts. 574 a 592</span>
            </div>
            <div class="row">
              <div class="field" style="width:130px;">
                <label for="inpArtStart">Artigo inicial</label>
                <input type="number" id="inpArtStart" class="input" min="1" placeholder="Ex: 4" />
              </div>
              <div class="field" style="width:130px;">
                <label for="inpArtEnd">Artigo final</label>
                <input type="number" id="inpArtEnd" class="input" min="1" placeholder="Ex: 20" />
              </div>
              <div class="field" style="justify-content:flex-end;">
                <label>&nbsp;</label>
                <button class="btn btn-primary" id="btnAddRange">+ Adicionar Intervalo</button>
              </div>
              <div class="field" style="flex:1;min-width:220px;">
                <label for="inpSearchArt">Buscar artigo, capítulo ou palavra na lei</label>
                <input type="text" id="inpSearchArt" class="input" placeholder="Ex: Art. 10, inquérito, prisão..." value="${esc(sel.searchArticle)}" />
              </div>
            </div>
            ${rangeChipsHtml ? `<div class="range-chips">${rangeChipsHtml}</div>` : ""}
          </div>

          <!-- FILTROS COMPLEMENTARES (16 CRITÉRIOS COMBINÁVEIS) -->
          <div class="range-builder" style="margin-bottom:18px;background:#fff;">
            <div class="row-between">
              <div style="font-weight:700;font-size:13.5px;">4. Filtros Avançados Combináveis (Estrutura, Banca, Concurso, Período, Carreira e Origem)</div>
              <button class="btn btn-ghost btn-sm" id="btnResetAllFilters">Limpar todos os filtros</button>
            </div>
            <div class="row">
              <div class="field" style="min-width:170px;flex:1;">
                <label>Título da Lei</label>
                <select id="selFilterTitulo" class="select">
                  <option value="">Todos os títulos</option>
                  ${lawTitulos.map((t) => `<option value="${esc(t)}" ${sel.titulo === t ? "selected" : ""}>${esc(t)}</option>`).join("")}
                </select>
              </div>
              <div class="field" style="min-width:170px;flex:1;">
                <label>Capítulo da Lei</label>
                <select id="selFilterCapitulo" class="select">
                  <option value="">Todos os capítulos</option>
                  ${lawCapitulos.map((c) => `<option value="${esc(c)}" ${sel.capitulo === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
                </select>
              </div>
              <div class="field" style="min-width:160px;flex:1;">
                <label>Seção</label>
                <select id="selFilterSecao" class="select">
                  <option value="">Todas as seções</option>
                  ${lawSecoes.map((s) => `<option value="${esc(s)}" ${sel.secao === s ? "selected" : ""}>${esc(s)}</option>`).join("")}
                </select>
              </div>
              <div class="field" style="width:110px;">
                <label>Parágrafo</label>
                <input type="text" id="inpFilterPar" class="input" placeholder="Ex: § 1º" value="${esc(sel.paragrafo)}" />
              </div>
              <div class="field" style="width:95px;">
                <label>Inciso</label>
                <input type="text" id="inpFilterInc" class="input" placeholder="Ex: IV" value="${esc(sel.inciso)}" />
              </div>
              <div class="field" style="width:85px;">
                <label>Alínea</label>
                <input type="text" id="inpFilterAli" class="input" placeholder="Ex: a" value="${esc(sel.alinea)}" />
              </div>
            </div>
            <div class="row">
              <div class="field" style="min-width:190px;flex:1;">
                <label>Concurso Oficial</label>
                <select id="selFilterConcurso" class="select">
                  <option value="">Todos os concursos</option>
                  ${allConcursos.map((c) => `<option value="${esc(c)}" ${sel.concurso === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
                </select>
              </div>
              <div class="field" style="width:105px;">
                <label>Ano inicial</label>
                <input type="number" id="inpAnoMin" class="input" min="2016" max="2026" placeholder="2016" value="${esc(sel.anoMin)}" />
              </div>
              <div class="field" style="width:105px;">
                <label>Ano final</label>
                <input type="number" id="inpAnoMax" class="input" min="2016" max="2026" placeholder="2026" value="${esc(sel.anoMax)}" />
              </div>
              <div class="field" style="min-width:190px;">
                <label>Origem da Questão</label>
                <select id="selFilterOrigem" class="select">
                  <option value="">Todas as origens</option>
                  ${ORIGINS.map((o) => `<option value="${esc(o)}" ${sel.origem === o ? "selected" : ""}>${esc(o)}</option>`).join("")}
                </select>
              </div>
              <div class="field" style="min-width:190px;">
                <label>Situação da Questão</label>
                <select id="selFilterSituacao" class="select">
                  <option value="nao_respondidas" ${sel.situacaoQuestao === "nao_respondidas" ? "selected" : ""}>Não respondidas (padrão)</option>
                  <option value="todas" ${sel.situacaoQuestao === "todas" ? "selected" : ""}>Todas do filtro</option>
                  <option value="respondidas" ${sel.situacaoQuestao === "respondidas" ? "selected" : ""}>Já respondidas</option>
                  <option value="erradas" ${sel.situacaoQuestao === "erradas" ? "selected" : ""}>Somente que já errei</option>
                </select>
              </div>
            </div>
            <div class="row">
              <div class="field" style="min-width:220px;">
                <label>Bancas (multi-seleção)</label>
                <div class="row" style="gap:6px;padding-top:4px;">
                  ${allBancas.map((b) => `
                    <label style="display:inline-flex;align-items:center;gap:5px;font-weight:500;font-size:13px;cursor:pointer;background:var(--bg-subtle);padding:5px 10px;border-radius:999px;">
                      <input type="checkbox" class="chk" data-filter-banca="${esc(b)}" ${sel.bancas.has(b) ? "checked" : ""} />
                      ${esc(b)}
                    </label>
                  `).join("")}
                </div>
              </div>
              <div class="field" style="flex:1;min-width:260px;">
                <label>Dificuldade (multi-seleção)</label>
                <div class="row" style="gap:6px;padding-top:4px;">
                  ${DIFFICULTIES.map((d) => `
                    <label style="display:inline-flex;align-items:center;gap:5px;font-weight:500;font-size:13px;cursor:pointer;background:var(--bg-subtle);padding:5px 10px;border-radius:999px;">
                      <input type="checkbox" class="chk" data-filter-diff="${d}" ${sel.difficulties.has(d) ? "checked" : ""} />
                      ${d}
                    </label>
                  `).join("")}
                </div>
              </div>
            </div>
            <div class="field">
              <label>Carreiras (multi-seleção)</label>
              <div class="row" style="gap:6px;padding-top:2px;">
                ${allCarreiras.map((c) => `
                  <label style="display:inline-flex;align-items:center;gap:5px;font-weight:500;font-size:12.5px;cursor:pointer;background:var(--bg-subtle);padding:4px 9px;border-radius:999px;">
                    <input type="checkbox" class="chk" data-filter-carreira="${esc(c)}" ${sel.carreiras.has(c) ? "checked" : ""} />
                    ${esc(c)}
                  </label>
                `).join("")}
              </div>
            </div>
            <div class="row" style="gap:18px;align-items:center;">
              <label class="row" style="gap:6px;font-size:13.5px;cursor:pointer;">
                <input type="checkbox" class="chk" id="chkShuffleSel" ${sel.shuffle ? "checked" : ""} /> Embaralhar ordem das questões (máx. 3 gabaritos iguais seguidos)
              </label>
              ${matchingQuestions.length === 0 ? `<span class="tag tag-red">Nenhuma questão encontrada para os critérios selecionados${totalInFilterIgnoringSituacao > 0 ? ` (${totalInFilterIgnoringSituacao} já respondida(s) anteriormente)` : ""}.</span>` : ""}
            </div>
          </div>

          <!-- ÁRVORE HIERÁRQUICA OFICIAL -->
          <div class="law-tree">
            ${groupsHtml || `<div class="empty-state"><p>Nenhum dispositivo encontrado para "${esc(sel.searchArticle)}".</p></div>`}
          </div>
        </div>
      </div>
    `;

    // Bind eventos da tela de seleção
    el.querySelectorAll("[data-sel-subject]").forEach((btn) => {
      btn.onclick = () => {
        sel.subjectId = btn.dataset.selSubject;
        const firstLaw = state.lawCatalog.find((l) => l.subjectId === sel.subjectId);
        if (firstLaw) sel.lawId = firstLaw.id;
        sel.expandedGroups = new Set(["grp-1", "grp-2"]);
        sel.searchArticle = "";
        renderArticleSelector(el);
      };
    });

    el.querySelectorAll("[data-sel-law]").forEach((btn) => {
      btn.onclick = () => {
        sel.lawId = btn.dataset.selLaw;
        sel.expandedGroups = new Set(["grp-1", "grp-2"]);
        sel.searchArticle = "";
        renderArticleSelector(el);
      };
    });

    el.querySelectorAll("[data-group-expand]").forEach((hdr) => {
      hdr.onclick = (e) => {
        if (e.target.matches("input[type='checkbox']")) return;
        const gid = hdr.dataset.groupExpand;
        if (sel.expandedGroups.has(gid)) sel.expandedGroups.delete(gid);
        else sel.expandedGroups.add(gid);
        renderArticleSelector(el);
      };
    });

    el.querySelectorAll("[data-group-check]").forEach((chk) => {
      chk.onchange = (e) => {
        e.stopPropagation();
        const gid = chk.dataset.groupCheck;
        const grp = currentLaw.groups.find((g) => g.id === gid);
        if (!grp) return;
        for (const ak of grp.articles) {
          const art = artByKey.get(ak);
          if (art && art.status !== "vigente") continue;
          const fk = `${currentLaw.id}|${ak}`;
          if (chk.checked) sel.selectedArticles.add(fk);
          else sel.selectedArticles.delete(fk);
        }
        renderArticleSelector(el);
      };
    });

    el.querySelectorAll("[data-art-toggle]").forEach((item) => {
      item.onclick = (e) => {
        if (e.target.closest("[data-quick-read]")) return;
        const fk = item.dataset.artToggle;
        const [lid, ak] = fk.split("|");
        const art = state.lawsById[lid]?.articles.find((a) => a.key === ak);
        if (art && art.status !== "vigente") return;
        if (sel.selectedArticles.has(fk)) sel.selectedArticles.delete(fk);
        else sel.selectedArticles.add(fk);
        renderArticleSelector(el);
      };
    });

    el.querySelectorAll("[data-quick-read]").forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const [lid, ak] = btn.dataset.quickRead.split("|");
        openLawReader(lid, [ak]);
      };
    });

    el.querySelector("#btnAddRange").onclick = () => {
      const sVal = parseInt(el.querySelector("#inpArtStart").value, 10);
      const eVal = parseInt(el.querySelector("#inpArtEnd").value || sVal, 10);
      if (isNaN(sVal) || sVal < 1) {
        return showToast("Informe pelo menos o artigo inicial.", "error");
      }
      const start = Math.min(sVal, eVal);
      const end = Math.max(sVal, eVal);
      let added = 0;
      for (const a of currentLaw.articles) {
        if (a.status === "vigente" && a.num >= start && a.num <= end) {
          sel.selectedArticles.add(`${currentLaw.id}|${a.key}`);
          added++;
        }
      }
      if (added === 0) {
        return showToast(`Nenhum artigo vigente encontrado entre ${start} e ${end} nesta lei.`, "error");
      }
      sel.customRanges.push({
        lawId: currentLaw.id,
        start,
        end,
        label: start === end ? `Art. ${start}` : `Arts. ${start} a ${end}`,
      });
      showToast(`${added} artigo(s) adicionado(s) do intervalo ${start} a ${end}.`, "success");
      renderArticleSelector(el);
    };

    el.querySelectorAll("[data-remove-range]").forEach((btn) => {
      btn.onclick = () => {
        const idx = parseInt(btn.dataset.removeRange, 10);
        const r = sel.customRanges[idx];
        if (r) {
          const lawObj = state.lawsById[r.lawId];
          if (lawObj) {
            for (const a of lawObj.articles) {
              if (a.num >= r.start && a.num <= r.end) {
                sel.selectedArticles.delete(`${r.lawId}|${a.key}`);
              }
            }
          }
          sel.customRanges.splice(idx, 1);
          renderArticleSelector(el);
        }
      };
    });

    const searchInput = el.querySelector("#inpSearchArt");
    searchInput.oninput = () => {
      sel.searchArticle = searchInput.value;
      renderArticleSelector(el);
      const nextInp = el.querySelector("#inpSearchArt");
      if (nextInp) {
        nextInp.focus();
        nextInp.setSelectionRange(nextInp.value.length, nextInp.value.length);
      }
    };

    el.querySelector("#btnExpandAllGroups").onclick = () => {
      if (currentLaw) currentLaw.groups.forEach((g) => sel.expandedGroups.add(g.id));
      renderArticleSelector(el);
    };
    el.querySelector("#btnCollapseAllGroups").onclick = () => {
      sel.expandedGroups.clear();
      renderArticleSelector(el);
    };
    el.querySelector("#btnSelectAllLaw").onclick = () => {
      if (currentLaw) {
        currentLaw.articles.forEach((a) => {
          if (a.status === "vigente") sel.selectedArticles.add(`${currentLaw.id}|${a.key}`);
        });
      }
      renderArticleSelector(el);
    };

    const btnClr = el.querySelector("#btnClearArtSelection");
    if (btnClr) {
      btnClr.onclick = () => {
        sel.selectedArticles.clear();
        sel.customRanges = [];
        renderArticleSelector(el);
      };
    }

    el.querySelector("#selFilterTitulo").onchange = (e) => { sel.titulo = e.target.value; sel.capitulo = ""; sel.secao = ""; renderArticleSelector(el); };
    el.querySelector("#selFilterCapitulo").onchange = (e) => { sel.capitulo = e.target.value; sel.secao = ""; renderArticleSelector(el); };
    el.querySelector("#selFilterSecao").onchange = (e) => { sel.secao = e.target.value; renderArticleSelector(el); };
    el.querySelector("#inpFilterPar").onchange = (e) => { sel.paragrafo = e.target.value; renderArticleSelector(el); };
    el.querySelector("#inpFilterInc").onchange = (e) => { sel.inciso = e.target.value; renderArticleSelector(el); };
    el.querySelector("#inpFilterAli").onchange = (e) => { sel.alinea = e.target.value; renderArticleSelector(el); };
    el.querySelector("#selFilterConcurso").onchange = (e) => { sel.concurso = e.target.value; renderArticleSelector(el); };
    el.querySelector("#inpAnoMin").onchange = (e) => { sel.anoMin = e.target.value; renderArticleSelector(el); };
    el.querySelector("#inpAnoMax").onchange = (e) => { sel.anoMax = e.target.value; renderArticleSelector(el); };
    el.querySelector("#selFilterOrigem").onchange = (e) => { sel.origem = e.target.value; renderArticleSelector(el); };
    el.querySelector("#selFilterSituacao").onchange = (e) => { sel.situacaoQuestao = e.target.value; renderArticleSelector(el); };

    el.querySelectorAll("[data-filter-banca]").forEach((chk) => {
      chk.onchange = () => {
        if (chk.checked) sel.bancas.add(chk.dataset.filterBanca);
        else sel.bancas.delete(chk.dataset.filterBanca);
        renderArticleSelector(el);
      };
    });
    el.querySelectorAll("[data-filter-carreira]").forEach((chk) => {
      chk.onchange = () => {
        if (chk.checked) sel.carreiras.add(chk.dataset.filterCarreira);
        else sel.carreiras.delete(chk.dataset.filterCarreira);
        renderArticleSelector(el);
      };
    });
    el.querySelectorAll("[data-filter-diff]").forEach((chk) => {
      chk.onchange = () => {
        if (chk.checked) sel.difficulties.add(chk.dataset.filterDiff);
        else sel.difficulties.delete(chk.dataset.filterDiff);
        renderArticleSelector(el);
      };
    });
    el.querySelector("#chkShuffleSel").onchange = (e) => { sel.shuffle = e.target.checked; };

    el.querySelector("#btnResetAllFilters").onclick = () => {
      sel.titulo = ""; sel.capitulo = ""; sel.secao = "";
      sel.paragrafo = ""; sel.inciso = ""; sel.alinea = "";
      sel.selectedArticles.clear(); sel.customRanges = [];
      sel.difficulties.clear(); sel.carreiras.clear(); sel.bancas.clear();
      sel.concurso = ""; sel.anoMin = ""; sel.anoMax = "";
      sel.origem = ""; sel.situacaoQuestao = "nao_respondidas";
      sel.searchArticle = "";
      showToast("Todos os filtros foram restaurados para o padrão.", "success");
      renderArticleSelector(el);
    };

    const buildCurrentConfig = () => ({
      subjectId: sel.subjectId,
      lawId: sel.lawId,
      titulo: sel.titulo,
      capitulo: sel.capitulo,
      secao: sel.secao,
      paragrafo: sel.paragrafo,
      inciso: sel.inciso,
      alinea: sel.alinea,
      selectedArticles: [...sel.selectedArticles],
      customRanges: [...sel.customRanges],
      difficulties: [...sel.difficulties],
      carreiras: [...sel.carreiras],
      bancas: [...sel.bancas],
      concurso: sel.concurso,
      anoMin: sel.anoMin,
      anoMax: sel.anoMax,
      origem: sel.origem,
      situacaoQuestao: sel.situacaoQuestao,
      shuffle: sel.shuffle,
    });

    el.querySelector("#btnStartTrainingSel").onclick = () => {
      const cfg = buildCurrentConfig();
      const title = sel.selectedArticles.size > 0
        ? `${currentLaw?.shortName || ""} — ${sel.selectedArticles.size} artigo(s) selecionado(s)`
        : `${currentLaw?.name || subjectObj?.name}`;
      startSession(matchingQuestions, { mode: "treino", title, shuffle: sel.shuffle, config: cfg });
    };

    el.querySelector("#btnStartSimuladoSel").onclick = () => {
      openSimuladoConfigModal(matchingQuestions, buildCurrentConfig());
    };

    el.querySelector("#btnSaveSessionModal").onclick = () => {
      openSaveSessionModal(buildCurrentConfig(), currentLaw?.shortName || "");
    };
  }

  // =========================================================================
  // 3. ENGINE DE RESOLUÇÃO (TREINAMENTO CERTO/ERRADO & MODO SIMULADO)
  // =========================================================================

  function startSession(questions, { mode = "treino", title = "Treinamento", shuffle = true, config = null }) {
    if (!questions || !questions.length) {
      return showToast("Nenhuma questão encontrada para os filtros selecionados.", "error");
    }
    const queue = shuffle ? shuffleArray(questions) : [...questions];
    state.solver = {
      active: true,
      mode,
      title,
      queue,
      index: 0,
      answers: {},
      flagged: new Set(),
      simuladoFinished: false,
      startedAt: Date.now(),
      questionShownAt: Date.now(),
      sessionConfig: config,
    };
    if (config) {
      state.prefs = window.DecoreDB.savePrefs({ lastSessionConfig: config });
    }
    navigate("resolver");
  }

  function startArticleTraining(diplomaId, artKeys, title) {
    const keySet = new Set(artKeys.map(String));
    const qs = state.allQuestions.filter((q) => q.diplomaId === diplomaId && keySet.has(String(q.artigo)));
    if (!qs.length) {
      return showToast("Não há questões cadastradas para esse(s) dispositivo(s) específico(s).", "error");
    }
    startSession(qs, {
      mode: "treino",
      title: title || `Treino Direcionado — ${state.lawsById[diplomaId]?.shortName || diplomaId}`,
      shuffle: true,
      config: { lawId: diplomaId, selectedArticles: artKeys.map((k) => `${diplomaId}|${k}`), shuffle: true },
    });
  }

  function launchFromConfig(cfg, mode = "treino", customTitle = null) {
    if (!cfg) return navigate("artigos");
    state.selector.subjectId = cfg.subjectId || state.selector.subjectId;
    state.selector.lawId = cfg.lawId || state.selector.lawId;
    state.selector.titulo = cfg.titulo || "";
    state.selector.capitulo = cfg.capitulo || "";
    state.selector.secao = cfg.secao || "";
    state.selector.paragrafo = cfg.paragrafo || "";
    state.selector.inciso = cfg.inciso || "";
    state.selector.alinea = cfg.alinea || "";
    state.selector.selectedArticles = new Set(cfg.selectedArticles || []);
    state.selector.customRanges = cfg.customRanges || [];
    state.selector.difficulties = new Set(cfg.difficulties || []);
    state.selector.carreiras = new Set(cfg.carreiras || (cfg.carreira ? [cfg.carreira] : []));
    state.selector.bancas = new Set(cfg.bancas || (cfg.banca ? [cfg.banca] : []));
    state.selector.concurso = cfg.concurso || "";
    state.selector.anoMin = cfg.anoMin || "";
    state.selector.anoMax = cfg.anoMax || "";
    state.selector.origem = cfg.origem || "";
    state.selector.situacaoQuestao = cfg.situacaoQuestao || "nao_respondidas";
    state.selector.shuffle = cfg.shuffle !== false;

    const qs = getFilteredQuestionsForSelector();
    startSession(qs, {
      mode,
      title: customTitle || cfg.name || "Treinamento Personalizado",
      shuffle: state.selector.shuffle,
      config: cfg,
    });
  }

  async function submitAnswer(choice) {
    const s = state.solver;
    const q = s.queue[s.index];
    if (!q) return;

    if (s.mode === "treino") {
      // Trava contra clique acidental após responder
      if (s.answers[q.id]?.locked) return;

      const isCorrect = choice === q.gabarito;
      const elapsed = Date.now() - (s.questionShownAt || Date.now());
      const prevCount = (state.analytics.byQuestion.get(q.id) || []).length;

      s.answers[q.id] = { userAnswer: choice, isCorrect, locked: true };

      const saved = await window.DecoreDB.recordAttempt({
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

      state.attempts.push(saved);
      rebuildIndexes();
      renderCurrentView();
    } else {
      // Modo Simulado: registra escolha sem revelar gabarito até finalizar
      if (s.simuladoFinished) return;
      s.answers[q.id] = { userAnswer: choice, isCorrect: choice === q.gabarito, locked: false };
      renderCurrentView();
    }
  }

  async function finishSimulado() {
    const s = state.solver;
    if (s.simuladoFinished) return;
    s.simuladoFinished = true;

    // Registrar todas as respostas do simulado no histórico permanente
    for (const q of s.queue) {
      const a = s.answers[q.id];
      if (!a) continue;
      const prevCount = (state.analytics.byQuestion.get(q.id) || []).length;
      const saved = await window.DecoreDB.recordAttempt({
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
      state.attempts.push(saved);
    }
    rebuildIndexes();
    showToast("Simulado finalizado! Erros enviados automaticamente para revisão.", "success");
    renderCurrentView();
  }

  function nextSolverQuestion() {
    const s = state.solver;
    if (s.index < s.queue.length - 1) {
      s.index++;
      s.questionShownAt = Date.now();
      renderCurrentView();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      showToast("Você concluiu todas as questões desta sessão!", "success");
      renderCurrentView();
    }
  }

  function highlightStatementError(q, ans) {
    const safeStmt = esc(q.enunciado);
    if (ans && q.gabarito === "ERRADO" && q.trechoIncorreto) {
      const target = esc(q.trechoIncorreto);
      if (safeStmt.includes(target)) {
        return safeStmt.replace(target, `<span class="highlight-wrong">${target}</span>`);
      }
    }
    return safeStmt;
  }

  function renderSolverView(el) {
    const s = state.solver;
    if (!s.active || !s.queue.length) {
      // Tela de início rápido quando não há sessão ativa
      el.innerHTML = `
        <div class="solver-wrap">
          <div class="card">
            <h2 style="margin:0 0 8px;">Iniciar Sessão de Questões</h2>
            <p style="margin:0 0 20px;color:var(--text-secondary);">Escolha um treinamento rápido por matéria ou selecione exatamente os artigos desejados no índice oficial da legislação.</p>
            <div class="grid-2" style="margin-bottom:20px;">
              ${SUBJECTS.map((sub) => {
                const cnt = state.allQuestions.filter((q) => q.materiaId === sub.id).length;
                return `
                  <button class="diploma-card" data-quick-subj="${sub.id}">
                    <div class="diploma-card-top">
                      <span class="diploma-short">TREINO RÁPIDO</span>
                      <span class="tag tag-blue">${cnt} questões</span>
                    </div>
                    <div class="diploma-name">${esc(sub.name)}</div>
                    <div class="diploma-meta">Iniciar agora (ordem embaralhada)</div>
                  </button>
                `;
              }).join("")}
            </div>
            <div class="row">
              <button class="btn btn-primary btn-lg" id="btnGoToArticleSelector">Escolher Artigos Específicos (Recomendado)</button>
              <button class="btn btn-secondary btn-lg" id="btnStartAllRandom">Treino Geral (Todas as 5 Matérias)</button>
            </div>
          </div>
        </div>
      `;
      el.querySelectorAll("[data-quick-subj]").forEach((btn) => {
        btn.onclick = () => {
          const sid = btn.dataset.quickSubj;
          const sub = SUBJECTS.find((x) => x.id === sid);
          const qs = state.allQuestions.filter((q) => q.materiaId === sid);
          startSession(qs, { mode: "treino", title: sub.name, shuffle: true });
        };
      });
      el.querySelector("#btnGoToArticleSelector").onclick = () => navigate("artigos");
      el.querySelector("#btnStartAllRandom").onclick = () => {
        startSession(state.allQuestions, { mode: "treino", title: "Treinamento Geral — Todas as Matérias", shuffle: true });
      };
      return;
    }

    // Se Simulado foi finalizado, exibir relatório completo do simulado
    if (s.mode === "simulado" && s.simuladoFinished) {
      renderSimuladoReport(el);
      return;
    }

    const q = s.queue[s.index];
    const ans = s.answers[q.id];
    const answeredList = Object.values(s.answers);
    const hitsCount = answeredList.filter((a) => a.isCorrect).length;
    const sessionRate = answeredList.length ? Math.round((hitsCount / answeredList.length) * 100) : 0;
    const progressPct = Math.round(((s.index + 1) / s.queue.length) * 100);
    const isFav = state.favorites.has(q.id);
    const isFlagged = s.flagged.has(q.id);

    const showFeedback = s.mode === "treino" && Boolean(ans?.locked);

    const certoBtnClass = showFeedback
      ? (ans.userAnswer === "CERTO" ? (ans.isCorrect ? "chosen-correct" : "chosen-wrong") : (q.gabarito === "CERTO" ? "reveal-right" : ""))
      : (s.mode === "simulado" && ans?.userAnswer === "CERTO" ? "chosen-simulado" : "");

    const erradoBtnClass = showFeedback
      ? (ans.userAnswer === "ERRADO" ? (ans.isCorrect ? "chosen-correct" : "chosen-wrong") : (q.gabarito === "ERRADO" ? "reveal-right" : ""))
      : (s.mode === "simulado" && ans?.userAnswer === "ERRADO" ? "chosen-simulado" : "");

    const deviceSub = [q.artigoLabel, q.paragrafo, q.inciso ? `Inciso ${q.inciso}` : ""].filter(Boolean).join(", ");
    const chapterCrumb = q.capitulo || q.titulo || q.intervaloTematico;

    el.innerHTML = `
      <div class="solver-wrap">
        <!-- TOPO DA SESSÃO -->
        <div class="row-between">
          <div class="row">
            <span class="tag tag-blue">${s.mode === "simulado" ? "MODO SIMULADO" : "MODO TREINAMENTO"}</span>
            <strong style="font-size:15px;">${esc(s.title)}</strong>
          </div>
          <div class="row">
            ${s.mode === "simulado"
              ? `<button class="btn btn-primary btn-sm" id="btnFinishSimulado">Finalizar Simulado (${answeredList.length}/${s.queue.length})</button>`
              : `<button class="btn btn-secondary btn-sm" id="btnChangeFilters">Alterar Artigos</button>`}
          </div>
        </div>

        <!-- CARTÃO PRINCIPAL DA QUESTÃO -->
        <div class="question-card">
          <div class="q-breadcrumb">
            <span>${esc(q.materia)}</span>
            <span class="sep">›</span>
            <span>${esc(q.diploma)} (${esc(q.numeroLei)})</span>
            ${chapterCrumb ? `<span class="sep">›</span><span>${esc(chapterCrumb)}</span>` : ""}
            <span class="sep">›</span>
            <span class="bc-device">${esc(deviceSub)}</span>
          </div>

          <div class="q-meta-bar">
            <div class="row" style="gap:6px;">
              <span class="tag tag-blue">Questão ${s.index + 1} de ${s.queue.length}</span>
              <span class="tag">${esc(q.id)}</span>
              ${q.origem === "Derivada de prova oficial"
                ? `<span class="tag tag-green">Derivada de Prova Oficial</span>
                   <span class="tag tag-blue">${esc(q.banca)} · ${esc(q.orgao || "")} · ${q.ano}</span>
                   <span class="tag">${esc(q.cargo || q.carreira)}</span>`
                : `<span class="tag tag-muted">Inédita — Legislação</span>`}
              <span class="tag ${q.dificuldade === "Muito difícil" ? "tag-red" : q.dificuldade === "Difícil" ? "tag-warn" : "tag-muted"}">${esc(q.dificuldade)}</span>
            </div>
            <div class="row" style="gap:6px;">
              ${s.mode === "simulado" ? `<button class="btn btn-sm ${isFlagged ? "btn-primary-soft" : "btn-ghost"}" id="btnFlagQuestion">${isFlagged ? "Marcada p/ revisão" : "Marcar p/ revisão"}</button>` : ""}
              <button class="btn btn-ghost btn-sm" id="btnReadCurrentArt" title="Ler artigo completo">Ler Artigo</button>
              <button class="btn btn-ghost btn-sm" id="btnFavQuestion">${isFav ? "★ Favorita" : "☆ Favoritar"}</button>
            </div>
          </div>

          <p class="q-statement">${highlightStatementError(q, showFeedback ? ans : null)}</p>

          <div class="answer-actions">
            <button class="btn-answer btn-answer-certo ${certoBtnClass}" id="btnAnsCerto" ${showFeedback ? "disabled" : ""}>
              <span>✓</span> CERTO
            </button>
            <button class="btn-answer btn-answer-errado ${erradoBtnClass}" id="btnAnsErrado" ${showFeedback ? "disabled" : ""}>
              <span>✕</span> ERRADO
            </button>
          </div>

          ${showFeedback ? `
            <div class="feedback-panel">
              <div class="feedback-banner ${ans.isCorrect ? "correct" : "wrong"}">
                <span>${ans.isCorrect ? "Parabéns! Você acertou!" : "Resposta incorreta. Vamos analisar o fundamento legal."}</span>
                <span>Gabarito oficial: ${q.gabarito}</span>
              </div>

              <div class="legal-card">
                <div class="legal-card-label">Fundamento Legal</div>
                <div class="legal-card-ref">${esc(q.fundamentoRef)}</div>
                <p class="legal-card-text">${esc(q.fundamentoTexto)}</p>
              </div>

              <div class="explanation-card">
                <div class="legal-card-label" style="color:var(--text-secondary);">Explicação Jurídica</div>
                <p style="margin:0 0 8px;">${esc(q.explicacao)}</p>
                ${q.trechoIncorreto ? `<div style="font-size:13px;margin-bottom:6px;"><strong>Ponto da pegadinha:</strong> <span class="highlight-wrong">${esc(q.trechoIncorreto)}</span> → correto: <span class="highlight-right">${esc(q.trechoCorreto)}</span></div>` : ""}
                <div style="font-size:12px;color:var(--text-muted);">
                  <strong>Pegadinha:</strong> ${esc(q.pegadinha)} · <strong>Versão:</strong> ${esc(q.versaoLegislativa)} · <strong>Validada em:</strong> ${esc(q.dataValidacao)}
                </div>
                ${q.origem === "Derivada de prova oficial" ? `
                  <div style="margin-top:8px;padding-top:8px;border-top:1px solid var(--border);font-size:12.5px;color:var(--text-secondary);">
                    <strong>Procedência Oficial:</strong> ${esc(q.banca)} — ${esc(q.concurso)} (${esc(q.cargo)}, ${q.ano}) · ${esc(q.questaoOriginal)} (Pág. ${q.paginaPdf || "—"} do PDF) ·
                    <a href="${esc(q.urlProva)}" target="_blank" rel="noopener">Caderno Oficial ↗</a> ·
                    <a href="${esc(q.urlGabarito)}" target="_blank" rel="noopener">Gabarito Definitivo ↗</a>
                  </div>
                ` : ""}
              </div>
            </div>
          ` : ""}
        </div>

        ${s.mode === "simulado" ? `
          <div class="card" style="padding:16px 20px;">
            <div style="font-size:12.5px;font-weight:700;color:var(--text-muted);margin-bottom:10px;">NAVEGAÇÃO DO SIMULADO</div>
            <div class="sim-grid">
              ${s.queue.map((sq, idx) => {
                const isCur = idx === s.index;
                const isAns = Boolean(s.answers[sq.id]);
                const isFlg = s.flagged.has(sq.id);
                return `<button class="sim-dot ${isCur ? "current" : ""} ${isFlg ? "flagged" : isAns ? "answered" : ""}" data-sim-jump="${idx}">${idx + 1}</button>`;
              }).join("")}
            </div>
          </div>
        ` : ""}

        <!-- BARRA INFERIOR DE PROGRESSO -->
        <div class="solver-footer">
          <div style="flex:1;min-width:220px;">
            <div class="solver-stats" style="margin-bottom:8px;">
              <span>Respondidas: <strong>${answeredList.length}/${s.queue.length}</strong></span>
              ${s.mode === "treino" ? `<span>Aproveitamento na sessão: <strong>${answeredList.length ? sessionRate + "%" : "—"}</strong></span>` : `<span>Marcadas p/ revisão: <strong>${s.flagged.size}</strong></span>`}
              <span style="font-size:12px;color:var(--text-muted);">Atalhos: C (Certo) · E (Errado) · Enter/Espaço (Próxima)</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style="width:${progressPct}%"></div>
            </div>
          </div>

          <div class="row">
            ${s.index > 0 ? `<button class="btn btn-secondary" id="btnPrevQ">← Anterior</button>` : ""}
            ${s.index < s.queue.length - 1
              ? `<button class="btn btn-primary btn-lg" id="btnNextQ">PRÓXIMA QUESTÃO →</button>`
              : s.mode === "simulado"
                ? `<button class="btn btn-success btn-lg" id="btnFinishSimBottom">FINALIZAR SIMULADO</button>`
                : `<button class="btn btn-success btn-lg" id="btnEndTraining">CONCLUIR SESSÃO</button>`}
          </div>
        </div>
      </div>
    `;

    el.querySelector("#btnAnsCerto").onclick = () => submitAnswer("CERTO");
    el.querySelector("#btnAnsErrado").onclick = () => submitAnswer("ERRADO");

    el.querySelector("#btnReadCurrentArt").onclick = () => openLawReader(q.diplomaId, [q.artigo]);
    el.querySelector("#btnFavQuestion").onclick = async () => {
      const added = await window.DecoreDB.toggleFavorite(q.id);
      if (added) state.favorites.add(q.id);
      else state.favorites.delete(q.id);
      updateSidebarBadges();
      renderSolverView(el);
    };

    const btnFlag = el.querySelector("#btnFlagQuestion");
    if (btnFlag) {
      btnFlag.onclick = () => {
        if (s.flagged.has(q.id)) s.flagged.delete(q.id);
        else s.flagged.add(q.id);
        renderSolverView(el);
      };
    }

    const btnPrev = el.querySelector("#btnPrevQ");
    if (btnPrev) btnPrev.onclick = () => { s.index--; s.questionShownAt = Date.now(); renderSolverView(el); };

    const btnNext = el.querySelector("#btnNextQ");
    if (btnNext) btnNext.onclick = nextSolverQuestion;

    const btnEnd = el.querySelector("#btnEndTraining");
    if (btnEnd) btnEnd.onclick = () => {
      showToast(`Sessão concluída! Aproveitamento: ${sessionRate}% (${hitsCount}/${answeredList.length}).`, "success");
      navigate("atencao");
    };

    const btnChg = el.querySelector("#btnChangeFilters");
    if (btnChg) btnChg.onclick = () => navigate("artigos");

    const btnFinTop = el.querySelector("#btnFinishSimulado");
    if (btnFinTop) btnFinTop.onclick = finishSimulado;
    const btnFinBot = el.querySelector("#btnFinishSimBottom");
    if (btnFinBot) btnFinBot.onclick = finishSimulado;

    el.querySelectorAll("[data-sim-jump]").forEach((b) => {
      b.onclick = () => { s.index = parseInt(b.dataset.simJump, 10); renderSolverView(el); };
    });
  }

  function renderSimuladoReport(el) {
    const s = state.solver;
    let hits = 0, errors = 0, blank = 0;
    const artStats = new Map();

    for (const q of s.queue) {
      const a = s.answers[q.id];
      const k = `${q.diplomaId}|${q.artigo}`;
      const st = artStats.get(k) || { diplomaId: q.diplomaId, diploma: q.diploma, artigo: q.artigo, artigoLabel: q.artigoLabel, hits: 0, total: 0 };
      if (!a) {
        blank++;
      } else {
        st.total++;
        if (a.isCorrect) { hits++; st.hits++; }
        else errors++;
      }
      artStats.set(k, st);
    }

    const answered = hits + errors;
    const rate = answered ? Math.round((hits / answered) * 100) : 0;
    const worstArts = [...artStats.values()].filter((x) => x.total > 0 && x.hits < x.total).sort((a, b) => (a.hits / a.total) - (b.hits / b.total));

    el.innerHTML = `
      <div class="solver-wrap">
        <div class="card">
          <div class="row-between" style="margin-bottom:18px;">
            <div>
              <span class="tag tag-green">SIMULADO CONCLUÍDO</span>
              <h2 style="margin:6px 0 2px;">${esc(s.title)}</h2>
              <p style="margin:0;color:var(--text-muted);">Todos os erros foram registrados automaticamente na aba Revisar Questões Erradas.</p>
            </div>
            <div class="row">
              <button class="btn btn-danger-soft" id="btnSimGoReview">Revisar Erros</button>
              <button class="btn btn-primary" id="btnSimNew">Novo Treinamento</button>
            </div>
          </div>

          <div class="grid-4" style="margin-bottom:20px;">
            <div class="kpi-card accent-blue"><span class="kpi-label">Aproveitamento</span><span class="kpi-value">${rate}%</span></div>
            <div class="kpi-card accent-green"><span class="kpi-label">Acertos</span><span class="kpi-value">${hits}</span></div>
            <div class="kpi-card accent-red"><span class="kpi-label">Erros</span><span class="kpi-value">${errors}</span></div>
            <div class="kpi-card"><span class="kpi-label">Em branco</span><span class="kpi-value">${blank}</span></div>
          </div>

          ${worstArts.length ? `
            <div style="margin-bottom:20px;">
              <h3 class="card-title" style="margin-bottom:10px;">Dispositivos com Pior Desempenho no Simulado</h3>
              <div class="row" style="gap:8px;">
                ${worstArts.slice(0, 8).map((wa) => `
                  <button class="btn btn-danger-soft btn-sm" data-sim-read="${esc(wa.diplomaId)}|${esc(wa.artigo)}">
                    ${esc(state.lawsById[wa.diplomaId]?.shortName || wa.diploma)} ${esc(wa.artigoLabel)} (${wa.hits}/${wa.total}) · Ler
                  </button>
                `).join("")}
              </div>
            </div>
          ` : ""}

          <h3 class="card-title" style="margin-bottom:12px;">Gabarito Comentado e Fundamentação</h3>
          <div class="stack">
            ${s.queue.map((q, idx) => {
              const a = s.answers[q.id];
              const statusTag = !a ? `<span class="tag tag-muted">Em branco</span>` : a.isCorrect ? `<span class="tag tag-green">Acertou (${a.userAnswer})</span>` : `<span class="tag tag-red">Errou (marcou ${a.userAnswer})</span>`;
              return `
                <div class="card" style="padding:16px 18px;">
                  <div class="row-between" style="margin-bottom:8px;">
                    <strong>#${idx + 1} · ${esc(q.fundamentoRef)}</strong>
                    <div class="row">${statusTag}<span class="tag tag-blue">Gabarito: ${q.gabarito}</span></div>
                  </div>
                  <p style="margin:0 0 10px;">${esc(q.enunciado)}</p>
                  <div class="legal-card" style="padding:12px 14px;margin-bottom:8px;">
                    <p class="legal-card-text" style="font-size:14px;">${esc(q.fundamentoTexto)}</p>
                  </div>
                  <div style="font-size:13.5px;color:var(--text-secondary);">${esc(q.explicacao)}</div>
                </div>
              `;
            }).join("")}
          </div>
        </div>
      </div>
    `;

    el.querySelector("#btnSimGoReview").onclick = () => navigate("revisao");
    el.querySelector("#btnSimNew").onclick = () => navigate("artigos");
    el.querySelectorAll("[data-sim-read]").forEach((b) => {
      b.onclick = () => {
        const [lid, ak] = b.dataset.simRead.split("|");
        openLawReader(lid, [ak]);
      };
    });
  }

  // =========================================================================
  // 4. MEUS TREINAMENTOS (SESSÕES PERSONALIZADAS SALVAS)
  // =========================================================================

  function renderSavedSessions(el) {
    const list = [...state.sessions].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));

    el.innerHTML = `
      <div class="stack">
        <div class="row-between">
          <div>
            <h2 style="margin:0;font-size:20px;">Sessões Personalizadas Salvas</h2>
            <p style="margin:4px 0 0;color:var(--text-muted);">Salve combinações de artigos, intervalos, carreiras e dificuldades para treinar ilimitadamente.</p>
          </div>
          <button class="btn btn-primary" id="btnNewSavedSession">+ Criar Nova Sessão</button>
        </div>

        ${list.length === 0 ? `
          <div class="empty-state">
            <h3>Nenhuma sessão salva ainda</h3>
            <p>Vá em <strong>Selecionar Artigos</strong>, escolha os dispositivos desejados e clique em <strong>Salvar Sessão</strong>.</p>
            <button class="btn btn-primary" id="btnEmptyGoSel">Ir para Selecionar Artigos</button>
          </div>
        ` : `
          <div class="grid-2">
            ${list.map((sess) => {
              const law = state.lawsById[sess.lawId];
              const artCnt = (sess.selectedArticles || []).length;
              return `
                <div class="card">
                  <div class="row-between" style="margin-bottom:8px;">
                    <h3 class="card-title">${esc(sess.name)}</h3>
                    <span class="tag tag-blue">${esc(law?.shortName || "Multileis")}</span>
                  </div>
                  <div style="font-size:13px;color:var(--text-secondary);margin-bottom:14px;">
                    <div><strong>Dispositivos:</strong> ${artCnt > 0 ? `${artCnt} artigo(s) selecionado(s)` : "Toda a lei"}</div>
                    ${sess.difficulties?.length ? `<div><strong>Dificuldade:</strong> ${esc(sess.difficulties.join(", "))}</div>` : ""}
                    ${sess.carreira ? `<div><strong>Carreira:</strong> ${esc(sess.carreira)}</div>` : ""}
                    <div style="font-size:12px;color:var(--text-muted);margin-top:4px;">Atualizada em ${fmtDate(sess.updatedAt)}</div>
                  </div>
                  <div class="row">
                    <button class="btn btn-primary btn-sm" data-run-sess="${esc(sess.id)}">Iniciar Treino</button>
                    <button class="btn btn-primary-soft btn-sm" data-sim-sess="${esc(sess.id)}">Simulado</button>
                    <button class="btn btn-secondary btn-sm" data-edit-sess="${esc(sess.id)}">Editar Filtros</button>
                    <button class="btn btn-ghost btn-sm" data-dup-sess="${esc(sess.id)}">Duplicar</button>
                    <button class="btn btn-danger-soft btn-sm" data-del-sess="${esc(sess.id)}">Excluir</button>
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        `}
      </div>
    `;

    el.querySelector("#btnNewSavedSession").onclick = () => navigate("artigos");
    const emptyBtn = el.querySelector("#btnEmptyGoSel");
    if (emptyBtn) emptyBtn.onclick = () => navigate("artigos");

    el.querySelectorAll("[data-run-sess]").forEach((b) => {
      b.onclick = () => {
        const s = state.sessions.find((x) => x.id === b.dataset.runSess);
        if (s) launchFromConfig(s, "treino", s.name);
      };
    });
    el.querySelectorAll("[data-sim-sess]").forEach((b) => {
      b.onclick = () => {
        const s = state.sessions.find((x) => x.id === b.dataset.simSess);
        if (s) launchFromConfig(s, "simulado", `Simulado — ${s.name}`);
      };
    });
    el.querySelectorAll("[data-edit-sess]").forEach((b) => {
      b.onclick = () => {
        const s = state.sessions.find((x) => x.id === b.dataset.editSess);
        if (!s) return;
        state.selector.subjectId = s.subjectId || state.selector.subjectId;
        state.selector.lawId = s.lawId || state.selector.lawId;
        state.selector.selectedArticles = new Set(s.selectedArticles || []);
        state.selector.customRanges = s.customRanges || [];
        state.selector.difficulties = new Set(s.difficulties || []);
        state.selector.carreira = s.carreira || "";
        state.selector.banca = s.banca || "";
        state.selector.origem = s.origem || "";
        navigate("artigos");
        showToast(`Filtros de "${s.name}" carregados para edição.`, "success");
      };
    });
    el.querySelectorAll("[data-dup-sess]").forEach((b) => {
      b.onclick = async () => {
        const s = state.sessions.find((x) => x.id === b.dataset.dupSess);
        if (!s) return;
        const copy = { ...s, id: "sess-" + Date.now(), name: `${s.name} (Cópia)` };
        await window.DecoreDB.saveSession(copy);
        state.sessions = await window.DecoreDB.getSessions();
        showToast("Sessão duplicada!", "success");
        renderSavedSessions(el);
      };
    });
    el.querySelectorAll("[data-del-sess]").forEach((b) => {
      b.onclick = async () => {
        await window.DecoreDB.deleteSession(b.dataset.delSess);
        state.sessions = await window.DecoreDB.getSessions();
        showToast("Sessão removida.");
        renderSavedSessions(el);
      };
    });
  }

  // =========================================================================
  // 5. ABA "REVISAR QUESTÕES ERRADAS"
  // =========================================================================

  function renderWrongReview(el) {
    const ws = state.analytics.wrongSummary;
    const rf = state.reviewFilter;

    // Filtrar itens errados
    let filtered = ws.items.filter((item) => {
      const q = item.question;
      if (rf.mode === "still_wrong" && !item.stillWrong) return false;
      if (rf.mode === "unreviewed" && item.revisedAfterLastError) return false;
      if (rf.materiaId && q.materiaId !== rf.materiaId) return false;
      if (rf.diplomaId && q.diplomaId !== rf.diplomaId) return false;
      if (rf.artStart) {
        const s = parseInt(rf.artStart, 10);
        if (!isNaN(s) && q.artigoNum < s) return false;
      }
      if (rf.artEnd) {
        const e = parseInt(rf.artEnd, 10);
        if (!isNaN(e) && q.artigoNum > e) return false;
      }
      return true;
    });

    if (rf.mode === "recent") {
      filtered = filtered.slice(0, 20);
    }

    const lawsForSubj = rf.materiaId
      ? state.lawCatalog.filter((l) => l.subjectId === rf.materiaId)
      : state.lawCatalog;

    el.innerHTML = `
      <div class="stack">
        <div class="grid-4">
          <div class="kpi-card accent-red">
            <span class="kpi-label">Total de Questões Erradas</span>
            <span class="kpi-value">${ws.totalWrongQuestions}</span>
            <span class="kpi-meta">Histórico permanente preservado</span>
          </div>
          <div class="kpi-card accent-warn">
            <span class="kpi-label">Ainda Não Revisadas</span>
            <span class="kpi-value">${ws.unreviewedWrongCount}</span>
            <span class="kpi-meta">${ws.stillWrongCount} que ainda erro na última tentativa</span>
          </div>
          <div class="kpi-card accent-blue">
            <span class="kpi-label">Dispositivos Envolvidos</span>
            <span class="kpi-value">${ws.devicesInvolved}</span>
            <span class="kpi-meta">Artigos distintos com erro registrado</span>
          </div>
          <div class="kpi-card accent-green">
            <span class="kpi-label">Acerto na Última Tentativa</span>
            <span class="kpi-value">${fmtPct(ws.lastTrySuccessRate)}</span>
            <span class="kpi-meta">Recuperação das questões erradas</span>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Filtros de Revisão Automática</h3>
              <p class="card-subtitle">Refaça todas, somente as últimas, por matéria, lei, artigo, intervalo ou apenas as que você continua errando</p>
            </div>
            <div class="row">
              <button class="btn btn-primary" id="btnStartFilteredWrong" ${filtered.length === 0 ? "disabled" : ""}>
                Refazer Selecionadas (${filtered.length})
              </button>
            </div>
          </div>

          <div class="row" style="margin-bottom:14px;">
            <div class="field" style="min-width:190px;">
              <label>Modo de Revisão</label>
              <select id="revMode" class="select">
                <option value="all" ${rf.mode === "all" ? "selected" : ""}>Todas as questões já erradas</option>
                <option value="still_wrong" ${rf.mode === "still_wrong" ? "selected" : ""}>Somente as que continuo errando</option>
                <option value="unreviewed" ${rf.mode === "unreviewed" ? "selected" : ""}>Ainda não revisadas após o erro</option>
                <option value="recent" ${rf.mode === "recent" ? "selected" : ""}>Somente as últimas 20 erradas</option>
              </select>
            </div>
            <div class="field" style="min-width:180px;">
              <label>Matéria</label>
              <select id="revMateria" class="select">
                <option value="">Todas as matérias</option>
                ${SUBJECTS.map((s) => `<option value="${s.id}" ${rf.materiaId === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}
              </select>
            </div>
            <div class="field" style="min-width:200px;">
              <label>Diploma Legal</label>
              <select id="revDiploma" class="select">
                <option value="">Todas as leis</option>
                ${lawsForSubj.map((l) => `<option value="${l.id}" ${rf.diplomaId === l.id ? "selected" : ""}>${esc(l.shortName)} — ${esc(l.name)}</option>`).join("")}
              </select>
            </div>
            <div class="field" style="width:110px;">
              <label>Art. inicial</label>
              <input type="number" id="revArtStart" class="input" value="${esc(rf.artStart)}" placeholder="Ex: 4" />
            </div>
            <div class="field" style="width:110px;">
              <label>Art. final</label>
              <input type="number" id="revArtEnd" class="input" value="${esc(rf.artEnd)}" placeholder="Ex: 23" />
            </div>
            <label class="row" style="gap:6px;padding-top:18px;font-size:13.5px;cursor:pointer;">
              <input type="checkbox" class="chk" id="revShuffle" ${rf.shuffle ? "checked" : ""} /> Embaralhar
            </label>
          </div>

          ${filtered.length === 0 ? `
            <div class="empty-state">
              <h3>Nenhuma questão errada neste filtro</h3>
              <p>Sempre que você errar uma questão em qualquer treinamento ou simulado, ela aparecerá aqui automaticamente.</p>
            </div>
          ` : `
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Dispositivo</th>
                    <th>Matéria / Lei</th>
                    <th>Enunciado</th>
                    <th>Tentativas</th>
                    <th>Último Erro</th>
                    <th>Situação</th>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  ${filtered.slice(0, 100).map((it) => {
                    const q = it.question;
                    return `
                      <tr>
                        <td><strong>${esc(q.artigoLabel)}</strong>${q.paragrafo ? `<br><span style="font-size:12px;color:var(--text-muted);">${esc(q.paragrafo)}</span>` : ""}${q.inciso ? `<br><span style="font-size:12px;color:var(--text-muted);">Inc. ${esc(q.inciso)}</span>` : ""}</td>
                        <td>${esc(q.materia)}<br><span style="font-size:12px;color:var(--text-muted);">${esc(q.diploma)}</span></td>
                        <td style="max-width:340px;">${esc(q.enunciado.slice(0, 115))}${q.enunciado.length > 115 ? "..." : ""}</td>
                        <td>${it.hitCount}C / <strong style="color:var(--danger);">${it.errorCount}E</strong> (${it.totalAttempts})</td>
                        <td style="font-size:12.5px;white-space:nowrap;">${fmtDate(it.lastErrorAt)}</td>
                        <td>${it.lastWasCorrect ? `<span class="tag tag-green">Recuperada</span>` : `<span class="tag tag-red">Ainda errando</span>`}</td>
                        <td>
                          <div class="row" style="gap:5px;flex-wrap:nowrap;">
                            <button class="btn btn-primary-soft btn-sm" data-rev-read="${esc(q.diplomaId)}|${esc(q.artigo)}">Ler</button>
                            <button class="btn btn-primary btn-sm" data-rev-one="${esc(q.id)}">Refazer</button>
                          </div>
                        </td>
                      </tr>
                    `;
                  }).join("")}
                </tbody>
              </table>
            </div>
          `}
        </div>
      </div>
    `;

    el.querySelector("#revMode").onchange = (e) => { rf.mode = e.target.value; renderWrongReview(el); };
    el.querySelector("#revMateria").onchange = (e) => { rf.materiaId = e.target.value; rf.diplomaId = ""; renderWrongReview(el); };
    el.querySelector("#revDiploma").onchange = (e) => { rf.diplomaId = e.target.value; renderWrongReview(el); };
    el.querySelector("#revArtStart").onchange = (e) => { rf.artStart = e.target.value; renderWrongReview(el); };
    el.querySelector("#revArtEnd").onchange = (e) => { rf.artEnd = e.target.value; renderWrongReview(el); };
    el.querySelector("#revShuffle").onchange = (e) => { rf.shuffle = e.target.checked; };

    el.querySelector("#btnStartFilteredWrong").onclick = () => {
      startSession(filtered.map((x) => x.question), {
        mode: "treino",
        title: `Revisão de Erros (${filtered.length} questões)`,
        shuffle: rf.shuffle,
      });
    };

    el.querySelectorAll("[data-rev-read]").forEach((b) => {
      b.onclick = () => {
        const [lid, ak] = b.dataset.revRead.split("|");
        openLawReader(lid, [ak]);
      };
    });
    el.querySelectorAll("[data-rev-one]").forEach((b) => {
      b.onclick = () => {
        const q = state.allQuestions.find((x) => x.id === b.dataset.revOne);
        if (q) startSession([q], { mode: "treino", title: `Revisão — ${q.fundamentoRef}`, shuffle: false });
      };
    });
  }

  // =========================================================================
  // 6. ABA INTELIGENTE — "ONDE PRECISO PRESTAR ATENÇÃO"
  // =========================================================================

  function renderAttentionView(el) {
    const an = state.analytics;
    const ov = an.overview;

    if (ov.totalAttempts === 0) {
      el.innerHTML = `
        <div class="empty-state">
          <h3>Seu Mapa de Desempenho ainda está aguardando dados reais</h3>
          <p style="max-width:560px;margin:0 auto 18px;">O DECORE A LEI nunca exibe estatísticas fictícias. Assim que você responder às suas primeiras questões, o sistema identificará automaticamente os artigos, parágrafos e incisos que exigem nova leitura.</p>
          <button class="btn btn-primary btn-lg" id="btnAttStartNow">Selecionar Artigos e Começar</button>
        </div>
      `;
      el.querySelector("#btnAttStartNow").onclick = () => navigate("artigos");
      return;
    }

    const diffDelta = (ov.recent7Rate !== null && ov.prev7Rate !== null)
      ? ov.recent7Rate - ov.prev7Rate
      : null;

    const recsHtml = an.recommendations.length
      ? an.recommendations.map((rg, idx) => {
          const artKeys = rg.articles.map((a) => a.artigo);
          return `
            <div class="recommendation-card ${rg.hasCritical ? "" : "level-warn"}">
              <div class="row-between">
                <div>
                  <span class="tag ${rg.hasCritical ? "tag-red" : "tag-warn"}">VOCÊ PRECISA REVISAR</span>
                  <div style="font-size:13px;color:var(--text-muted);margin-top:6px;">
                    ${esc(rg.materia)} › <strong>${esc(rg.diploma)}</strong> › ${esc(rg.intervaloTematico)}
                  </div>
                </div>
                <span class="status-badge status-${rg.hasCritical ? "CRÍTICO" : "ATENÇÃO"}">${rg.hasCritical ? "CRÍTICO" : "ATENÇÃO"}</span>
              </div>

              <div class="row" style="gap:8px;">
                ${rg.articles.map((a) => `
                  <span class="tag ${a.status === "CRÍTICO" ? "tag-red" : "tag-warn"}">
                    ${esc(a.artigoLabel)} — ${a.rate}% (${a.hits}/${a.total} · ${a.confirmed ? "confirmado" : "amostra inicial"})
                  </span>
                `).join("")}
              </div>

              <div style="background:var(--bg-subtle);padding:12px 15px;border-radius:var(--radius-sm);font-size:14px;">
                <strong>Recomendação do sistema:</strong> ${esc(rg.summaryText)}
              </div>

              <div class="row">
                <button class="btn btn-primary-soft btn-sm" data-rec-read="${idx}">LER OS DISPOSITIVOS</button>
                <button class="btn btn-primary btn-sm" data-rec-train="${idx}">TREINAR ESSES ARTIGOS</button>
                <button class="btn btn-danger-soft btn-sm" data-rec-wrong="${idx}">REFAZER QUESTÕES ERRADAS</button>
              </div>
            </div>
          `;
        }).join("")
      : `<div class="card" style="background:var(--success-bg);border-color:var(--success-border);color:var(--success-text);">
          <strong>Excelente desempenho!</strong> Nenhum dispositivo está em faixa de atenção ou crítica no momento. Continue resolvendo novos artigos para ampliar sua amostra.
        </div>`;

    el.innerHTML = `
      <div class="stack">
        <!-- CABEÇALHO DO MAPA DE DESEMPENHO -->
        <div class="grid-4">
          <div class="kpi-card accent-red">
            <span class="kpi-label">Dispositivos Críticos</span>
            <span class="kpi-value">${an.articles.filter((a) => a.status === "CRÍTICO").length}</span>
            <span class="kpi-meta">Abaixo de 70% (amostra confirmada)</span>
          </div>
          <div class="kpi-card accent-warn">
            <span class="kpi-label">Em Atenção</span>
            <span class="kpi-value">${an.articles.filter((a) => a.status === "ATENÇÃO").length}</span>
            <span class="kpi-meta">70–79% ou erro em amostra inicial</span>
          </div>
          <div class="kpi-card accent-green">
            <span class="kpi-label">Dominados</span>
            <span class="kpi-value">${an.articles.filter((a) => a.status === "DOMINADO").length}</span>
            <span class="kpi-meta">≥ 85% confirmado (≥ 3 resp.)</span>
          </div>
          <div class="kpi-card accent-blue">
            <span class="kpi-label">Últimos 7 dias</span>
            <span class="kpi-value">${fmtPct(ov.recent7Rate)}</span>
            <span class="kpi-meta">${diffDelta !== null ? `${diffDelta >= 0 ? "+" : ""}${diffDelta}pp vs semana anterior` : `${ov.recent7Total} respostas recentes`}</span>
          </div>
        </div>

        <!-- RECOMENDAÇÕES DE LEITURA DA LEI -->
        <div class="stack">
          <h2 style="margin:0;font-size:18px;">Recomendações de Leitura da Legislação</h2>
          ${recsHtml}
        </div>

        <!-- MATÉRIAS E LEIS COM PIOR DESEMPENHO -->
        <div class="grid-2">
          <div class="card">
            <div class="card-header"><h3 class="card-title">Matérias por Aproveitamento</h3></div>
            <div class="bar-chart">
              ${an.subjects.map((s) => `
                <div class="bar-row">
                  <div class="bar-row-head">
                    <span>${esc(s.name)}</span>
                    <span>${s.rate}% (${s.hits}/${s.total}) · 1ª tent.: ${fmtPct(s.firstRate)}</span>
                  </div>
                  <div class="progress-track">
                    <div class="progress-fill ${s.rate >= 85 ? "green" : s.rate < 70 ? "red" : ""}" style="width:${s.rate}%"></div>
                  </div>
                </div>
              `).join("")}
            </div>
          </div>

          <div class="card">
            <div class="card-header"><h3 class="card-title">Diplomas Legais com Pior Desempenho</h3></div>
            <div class="bar-chart">
              ${an.laws.slice(0, 7).map((l) => `
                <div class="bar-row">
                  <div class="bar-row-head">
                    <span>${esc(l.name)}</span>
                    <span>${l.rate}% (${l.hits}/${l.total})</span>
                  </div>
                  <div class="progress-track">
                    <div class="progress-fill ${l.rate >= 85 ? "green" : l.rate < 70 ? "red" : ""}" style="width:${l.rate}%"></div>
                  </div>
                </div>
              `).join("")}
            </div>
          </div>
        </div>

        <!-- TABELA COMPLETA DE DISPOSITIVOS ANALISADOS -->
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Ranking Completo de Dispositivos Estudados</h3>
              <p class="card-subtitle">Ordenado por prioridade de atenção — considera aproveitamento, amostra mínima, questões únicas e recência dos erros</p>
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Dispositivo</th>
                  <th>Matéria</th>
                  <th>Aproveitamento</th>
                  <th>Amostra</th>
                  <th>Classificação</th>
                  <th>Diagnóstico</th>
                  <th>Ação Direta</th>
                </tr>
              </thead>
              <tbody>
                ${an.articles.slice(0, 60).map((a) => `
                  <tr>
                    <td><strong>${esc(state.lawsById[a.diplomaId]?.shortName || a.diploma)} — ${esc(a.artigoLabel)}</strong></td>
                    <td>${esc(a.materia)}</td>
                    <td><strong>${a.rate}%</strong> (${a.hits}/${a.total})</td>
                    <td>${a.uniqueCount} q. únicas · ${a.errors} erro(s)</td>
                    <td><span class="status-badge status-${a.css}">${esc(a.status)}</span></td>
                    <td style="font-size:12.5px;color:var(--text-secondary);">${esc(a.note || "")}</td>
                    <td>
                      <div class="row" style="gap:5px;flex-wrap:nowrap;">
                        <button class="btn btn-primary-soft btn-sm" data-att-read="${esc(a.diplomaId)}|${esc(a.artigo)}">Ler</button>
                        <button class="btn btn-primary btn-sm" data-att-train="${esc(a.diplomaId)}|${esc(a.artigo)}">Treinar</button>
                      </div>
                    </td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    el.querySelectorAll("[data-rec-read]").forEach((b) => {
      b.onclick = () => {
        const rg = an.recommendations[parseInt(b.dataset.recRead, 10)];
        if (rg) openLawReader(rg.diplomaId, rg.articles.map((a) => a.artigo));
      };
    });
    el.querySelectorAll("[data-rec-train]").forEach((b) => {
      b.onclick = () => {
        const rg = an.recommendations[parseInt(b.dataset.recTrain, 10)];
        if (rg) startArticleTraining(rg.diplomaId, rg.articles.map((a) => a.artigo), `Reforço — ${rg.diploma}`);
      };
    });
    el.querySelectorAll("[data-rec-wrong]").forEach((b) => {
      b.onclick = () => {
        const rg = an.recommendations[parseInt(b.dataset.recWrong, 10)];
        if (!rg) return;
        const artSet = new Set(rg.articles.map((a) => String(a.artigo)));
        const wrongQs = an.wrongSummary.items
          .filter((w) => w.question.diplomaId === rg.diplomaId && artSet.has(String(w.question.artigo)))
          .map((w) => w.question);
        if (!wrongQs.length) return showToast("Sem questões erradas nesse grupo.", "error");
        startSession(wrongQs, { mode: "treino", title: `Refazer Erradas — ${rg.diploma}`, shuffle: true });
      };
    });

    el.querySelectorAll("[data-att-read]").forEach((b) => {
      b.onclick = () => {
        const [lid, ak] = b.dataset.attRead.split("|");
        openLawReader(lid, [ak]);
      };
    });
    el.querySelectorAll("[data-att-train]").forEach((b) => {
      b.onclick = () => {
        const [lid, ak] = b.dataset.attTrain.split("|");
        startArticleTraining(lid, [ak]);
      };
    });
  }

  // =========================================================================
  // 7. GERAÇÃO DE NOVAS QUESTÕES POR IA (SEM SIMULAÇÃO FAKE)
  // =========================================================================

  function renderAIView(el) {
    const hasApi = Boolean(state.prefs.aiEndpoint && state.prefs.aiApiKey && state.prefs.aiModel);
    const pendingList = state.customQuestions.filter((q) => q.situacaoValidacao === "pendente");
    const approvedList = state.customQuestions.filter((q) => q.situacaoValidacao === "aprovada");

    el.innerHTML = `
      <div class="stack">
        ${!hasApi ? `
          <div class="card" style="background:var(--warn-bg);border-color:var(--warn-border);color:var(--warn-text);">
            <div class="row-between">
              <div>
                <strong>API de IA externa não configurada.</strong>
                <div style="font-size:13.5px;margin-top:4px;">O DECORE A LEI nunca simula uma geração artificial. Para gerar questões inéditas por IA sob demanda sobre artigos selecionados, configure seu endpoint e chave de API em <strong>Configurações</strong> (armazenados apenas localmente no seu navegador).</div>
              </div>
              <button class="btn btn-primary btn-sm" id="btnAiGoConfig">Configurar API</button>
            </div>
          </div>
        ` : ""}

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Gerar Questões Inéditas por IA</h3>
              <p class="card-subtitle">A IA consulta o texto oficial vigente dos artigos selecionados, elabora assertivas CERTO/ERRADO e envia para sua conferência jurídica</p>
            </div>
            <span class="tag ${hasApi ? "tag-green" : "tag-warn"}">${hasApi ? `Conectada: ${esc(state.prefs.aiModel)}` : "Aguardando API"}</span>
          </div>

          <div class="grid-3" style="margin-bottom:14px;">
            <div class="field">
              <label>Diploma Legal</label>
              <select id="aiLaw" class="select">
                ${state.lawCatalog.map((l) => `<option value="${l.id}">${esc(l.subject)} — ${esc(l.shortName)}</option>`).join("")}
              </select>
            </div>
            <div class="field">
              <label>Artigo Inicial</label>
              <input type="number" id="aiArtStart" class="input" value="1" min="1" />
            </div>
            <div class="field">
              <label>Artigo Final</label>
              <input type="number" id="aiArtEnd" class="input" value="5" min="1" />
            </div>
            <div class="field">
              <label>Dificuldade</label>
              <select id="aiDiff" class="select">
                ${DIFFICULTIES.map((d) => `<option value="${d}" ${d === "Muito difícil" ? "selected" : ""}>${d}</option>`).join("")}
              </select>
            </div>
            <div class="field">
              <label>Carreira-alvo</label>
              <select id="aiCareer" class="select">
                <option>Promotor de Justiça</option>
                <option>Magistratura</option>
                <option>Delegado de Polícia</option>
                <option>Analista Judiciário</option>
                <option>Defensor Público</option>
              </select>
            </div>
            <div class="field">
              <label>Quantidade de questões (1 a 10)</label>
              <input type="number" id="aiQty" class="input" value="5" min="1" max="10" />
            </div>
          </div>

          <button class="btn btn-primary" id="btnGenerateAI" ${!hasApi || state.aiBusy ? "disabled" : ""}>
            ${state.aiBusy ? "Gerando e validando questões..." : "Gerar Questões com Base na Legislação Oficial"}
          </button>
        </div>

        <!-- FILA DE CONFERÊNCIA JURÍDICA (PENDENTES / APROVADAS) -->
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Fila de Conferência Jurídica e Controle de Duplicidade</h3>
              <p class="card-subtitle">Questões pendentes não entram no banco validado até sua aprovação explícita (${pendingList.length} pendente(s) · ${approvedList.length} aprovada(s))</p>
            </div>
          </div>

          ${pendingList.length === 0 ? `
            <div style="color:var(--text-muted);font-size:14px;">Nenhuma questão pendente de aprovação no momento.</div>
          ` : `
            <div class="stack">
              ${pendingList.map((q) => `
                <div class="card" style="padding:16px;background:var(--bg-subtle);">
                  <div class="row-between" style="margin-bottom:8px;">
                    <strong>${esc(q.fundamentoRef)} · ${esc(q.dificuldade)}</strong>
                    <span class="tag tag-warn">PENDENTE DE APROVAÇÃO</span>
                  </div>
                  <p style="margin:0 0 8px;font-weight:500;">${esc(q.enunciado)}</p>
                  <div style="font-size:13px;margin-bottom:10px;"><strong>Gabarito:</strong> ${q.gabarito} · <strong>Explicação:</strong> ${esc(q.explicacao)}</div>
                  <div class="row">
                    <button class="btn btn-success btn-sm" data-approve-q="${esc(q.id)}">Aprovar e Incorporar ao Banco</button>
                    <button class="btn btn-danger-soft btn-sm" data-reject-q="${esc(q.id)}">Rejeitar e Excluir</button>
                  </div>
                </div>
              `).join("")}
            </div>
          `}
        </div>
      </div>
    `;

    const btnCfg = el.querySelector("#btnAiGoConfig");
    if (btnCfg) btnCfg.onclick = () => navigate("configuracoes");

    el.querySelector("#btnGenerateAI").onclick = async () => {
      const lid = el.querySelector("#aiLaw").value;
      const aStart = parseInt(el.querySelector("#aiArtStart").value, 10) || 1;
      const aEnd = parseInt(el.querySelector("#aiArtEnd").value, 10) || aStart;
      const diff = el.querySelector("#aiDiff").value;
      const career = el.querySelector("#aiCareer").value;
      const qty = Math.min(10, Math.max(1, parseInt(el.querySelector("#aiQty").value, 10) || 5));

      const law = state.lawsById[lid];
      const arts = law.articles.filter((a) => a.status === "vigente" && a.num >= Math.min(aStart, aEnd) && a.num <= Math.max(aStart, aEnd)).slice(0, 12);
      if (!arts.length) return showToast("Nenhum artigo vigente encontrado nesse intervalo.", "error");

      const legalContext = arts.map((a) => `[${a.label}]\n${a.text}`).join("\n\n").slice(0, 12000);
      const prompt = `Você é examinador de concursos jurídicos (${career}, nível ${diff}). Com base EXCLUSIVAMENTE nos dispositivos oficiais abaixo da ${law.name} (${law.number}), crie ${qty} questões inéditas de CERTO ou ERRADO em JSON (array de objetos com campos: artigo, paragrafo, inciso, enunciado, gabarito ("CERTO" ou "ERRADO"), fundamentoTexto, explicacao, pegadinha). Não invente dispositivos. Texto oficial:\n\n${legalContext}`;

      state.aiBusy = true;
      renderAIView(el);
      try {
        const resp = await fetch(state.prefs.aiEndpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${state.prefs.aiApiKey}`,
          },
          body: JSON.stringify({
            model: state.prefs.aiModel,
            messages: [{ role: "user", content: prompt }],
            temperature: 0.4,
          }),
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        const content = data.choices?.[0]?.message?.content || "";
        const match = content.match(/\[[\s\S]*\]/);
        if (!match) throw new Error("A API não retornou um array JSON válido.");
        const parsed = JSON.parse(match[0]);

        let savedCount = 0;
        let rejectedCount = 0;
        for (const item of parsed) {
          const artKey = String(item.artigo || arts[0].key).replace(/[^0-9A-Za-z-]/g, "");
          const artObj = law.articles.find((a) => a.key === artKey) || arts[0];
          const qObj = {
            id: "DL-IA-" + Date.now() + "-" + Math.floor(Math.random() * 10000),
            materia: law.subject,
            materiaId: law.subjectId,
            diploma: law.name,
            diplomaId: law.id,
            numeroLei: law.number,
            livro: artObj.livro || "",
            titulo: artObj.titulo || "",
            capitulo: artObj.capitulo || "",
            secao: artObj.secao || "",
            artigo: artObj.key,
            artigoLabel: artObj.label,
            artigoNum: artObj.num,
            paragrafo: item.paragrafo || "",
            inciso: item.inciso || "",
            alinea: "",
            intervaloTematico: artObj.capitulo || artObj.titulo || "Disposições Gerais",
            enunciado: String(item.enunciado || "").trim(),
            gabarito: item.gabarito === "ERRADO" ? "ERRADO" : "CERTO",
            fundamentoRef: `${law.shortName}, ${artObj.label}`,
            fundamentoTexto: String(item.fundamentoTexto || artObj.text).trim(),
            explicacao: String(item.explicacao || "").trim(),
            pegadinha: String(item.pegadinha || "Elaborada por IA").trim(),
            dificuldade: diff,
            carreira: career,
            banca: "Gerada por IA",
            ano: new Date().getFullYear(),
            origem: "Inédita",
            fonte: `Portal do Planalto (${law.url})`,
            versaoLegislativa: law.version,
            dataValidacao: new Date().toISOString().slice(0, 10),
            situacaoValidacao: "pendente",
          };
          const check = window.DecoreDB.validateQuestionPayload(qObj, [...state.allQuestions, ...state.customQuestions]);
          if (check.valid) {
            await window.DecoreDB.saveCustomQuestion(qObj);
            savedCount++;
          } else {
            rejectedCount++;
          }
        }
        state.customQuestions = await window.DecoreDB.getCustomQuestions();
        showToast(`${savedCount} questão(ões) enviada(s) para conferência (${rejectedCount} bloqueada(s) por validação/duplicidade).`, "success");
      } catch (err) {
        showToast(`Erro na chamada da API de IA: ${err.message}`, "error");
      } finally {
        state.aiBusy = false;
        renderAIView(el);
      }
    };

    el.querySelectorAll("[data-approve-q]").forEach((b) => {
      b.onclick = async () => {
        const q = state.customQuestions.find((x) => x.id === b.dataset.approveQ);
        if (!q) return;
        q.situacaoValidacao = "aprovada";
        await window.DecoreDB.saveCustomQuestion(q);
        state.customQuestions = await window.DecoreDB.getCustomQuestions();
        rebuildIndexes();
        showToast("Questão aprovada e incorporada ao banco validado!", "success");
        renderAIView(el);
      };
    });

    el.querySelectorAll("[data-reject-q]").forEach((b) => {
      b.onclick = async () => {
        await window.DecoreDB.deleteCustomQuestion(b.dataset.rejectQ);
        state.customQuestions = await window.DecoreDB.getCustomQuestions();
        showToast("Questão rejeitada e descartada.");
        renderAIView(el);
      };
    });
  }

  // =========================================================================
  // 8. ESTATÍSTICAS AVANÇADAS
  // =========================================================================

  function renderStatsView(el) {
    const an = state.analytics;
    const ov = an.overview;

    el.innerHTML = `
      <div class="stack">
        <div class="grid-3">
          <div class="kpi-card accent-blue">
            <span class="kpi-label">1ª Tentativa (Domínio Real)</span>
            <span class="kpi-value">${fmtPct(ov.firstAttemptRate)}</span>
            <span class="kpi-meta">${ov.firstAttemptTotal} questões inéditas respondidas</span>
          </div>
          <div class="kpi-card accent-green">
            <span class="kpi-label">Revisões (Retenção)</span>
            <span class="kpi-value">${fmtPct(ov.revisionRate)}</span>
            <span class="kpi-meta">${ov.revisionTotal} revisões realizadas</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">Consolidado Geral</span>
            <span class="kpi-value">${fmtPct(ov.overallRate)}</span>
            <span class="kpi-meta">${ov.totalAttempts} respostas totais no histórico</span>
          </div>
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-header"><h3 class="card-title">Desempenho por Dificuldade</h3></div>
            <div class="bar-chart">
              ${DIFFICULTIES.map((d) => {
                const st = an.difficulties.find((x) => x.name === d);
                return `
                  <div class="bar-row">
                    <div class="bar-row-head">
                      <span>${d}</span>
                      <span>${st ? `${st.rate}% (${st.hits}/${st.total})` : "Sem dados"}</span>
                    </div>
                    <div class="progress-track">
                      <div class="progress-fill ${st && st.rate >= 80 ? "green" : st && st.rate < 70 ? "red" : ""}" style="width:${st ? st.rate : 0}%"></div>
                    </div>
                  </div>
                `;
              }).join("")}
            </div>
          </div>

          <div class="card">
            <div class="card-header"><h3 class="card-title">Evolução nos Últimos Dias</h3></div>
            ${an.dailyEvolution.length === 0 ? `<p style="color:var(--text-muted);">Resolva questões para visualizar sua curva diária.</p>` : `
              <div class="bar-chart">
                ${an.dailyEvolution.map((d) => `
                  <div class="bar-row">
                    <div class="bar-row-head">
                      <span>${d.day.split("-").reverse().join("/")}</span>
                      <span>${d.rate}% (${d.hits}C / ${d.errors}E)</span>
                    </div>
                    <div class="progress-track">
                      <div class="progress-fill ${d.rate >= 80 ? "green" : d.rate < 70 ? "red" : ""}" style="width:${d.rate}%"></div>
                    </div>
                  </div>
                `).join("")}
              </div>
            `}
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">Cobertura do Banco Validado por Diploma Legal</h3></div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Diploma Legal</th>
                  <th>Matéria</th>
                  <th>Questões no Banco</th>
                  <th>Respondidas</th>
                  <th>Aproveitamento</th>
                </tr>
              </thead>
              <tbody>
                ${state.lawCatalog.map((l) => {
                  const bankCnt = state.qByLaw.get(l.id) || 0;
                  const st = an.laws.find((x) => x.id === l.id);
                  return `
                    <tr>
                      <td><strong>${esc(l.name)}</strong> (${esc(l.number)})</td>
                      <td>${esc(l.subject)}</td>
                      <td>${bankCnt}</td>
                      <td>${st ? `${st.total} (${st.uniqueCount} únicas)` : "0"}</td>
                      <td>${st ? `<strong>${st.rate}%</strong>` : "—"}</td>
                    </tr>
                  `;
                }).join("")}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // 8B. AUDITORIA E PROCEDÊNCIA DAS QUESTÕES
  // =========================================================================

  function renderAuditView(el) {
    const rep = window.DECORE_AUDIT_REPORT || {};
    const derivedQs = state.allQuestions.filter((q) => q.origem === "Derivada de prova oficial");
    const legQs = state.allQuestions.filter((q) => q.origem !== "Derivada de prova oficial");
    const pendingCnt = state.customQuestions.filter((q) => q.situacaoValidacao === "pendente").length;
    const bancasList = rep.bancasConsulted || [...new Set(derivedQs.map((q) => q.banca).filter(Boolean))];
    const examsList = rep.examsList || [];

    const filterBanca = state.auditFilterBanca || "";
    const filterMatter = state.auditFilterMatter || "";
    const filteredDerived = derivedQs.filter((q) => {
      if (filterBanca && q.banca !== filterBanca) return false;
      if (filterMatter && q.materiaId !== filterMatter) return false;
      return true;
    });

    el.innerHTML = `
      <div class="stack">
        <div class="grid-4">
          <div class="kpi-card accent-green">
            <span class="kpi-label">Derivadas de Provas Oficiais</span>
            <span class="kpi-value">${derivedQs.length.toLocaleString("pt-BR")}</span>
            <span class="kpi-meta">${examsList.length} provas oficiais analisadas</span>
          </div>
          <div class="kpi-card accent-blue">
            <span class="kpi-label">Bancas Consultadas</span>
            <span class="kpi-value">${bancasList.length}</span>
            <span class="kpi-meta">${esc(bancasList.join(", "))}</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">Inéditas (Legislação)</span>
            <span class="kpi-value">${legQs.length.toLocaleString("pt-BR")}</span>
            <span class="kpi-meta">Sem atribuição falsa de banca</span>
          </div>
          <div class="kpi-card accent-warn">
            <span class="kpi-label">Duplicidades Bloqueadas</span>
            <span class="kpi-value">${((rep.duplicatesRemovedV1 || 0) + (rep.derivedDuplicatesBlocked || 0) + (rep.legislativeVsDerivedBlocked || 0)).toLocaleString("pt-BR")}</span>
            <span class="kpi-meta">${pendingCnt} pendente(s) · ${rep.derivedRejectedInvalid || 0} rejeitada(s)</span>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Rastreabilidade de Procedência — Questões Derivadas de Provas Oficiais</h3>
              <p class="card-subtitle">Mostrando ${Math.min(120, filteredDerived.length)} de ${filteredDerived.length} questões derivadas com vínculo verificável</p>
            </div>
            <div class="row">
              <select id="audBanca" class="select">
                <option value="">Todas as bancas</option>
                ${bancasList.map((b) => `<option value="${esc(b)}" ${filterBanca === b ? "selected" : ""}>${esc(b)}</option>`).join("")}
              </select>
              <select id="audMatter" class="select">
                <option value="">Todas as matérias</option>
                ${SUBJECTS.map((s) => `<option value="${s.id}" ${filterMatter === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}
              </select>
            </div>
          </div>

          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Banca</th>
                  <th>Concurso / Órgão</th>
                  <th>Cargo</th>
                  <th>Ano</th>
                  <th>Orig. / Pág.</th>
                  <th>Dispositivo</th>
                  <th>Gabarito Fonte</th>
                  <th>Links</th>
                </tr>
              </thead>
              <tbody>
                ${filteredDerived.slice(0, 120).map((q) => `
                  <tr>
                    <td><strong>${esc(q.id)}</strong></td>
                    <td><span class="tag tag-blue">${esc(q.banca)}</span></td>
                    <td style="max-width:220px;">${esc(q.concurso)}</td>
                    <td>${esc(q.cargo || q.carreira)}</td>
                    <td>${q.ano}</td>
                    <td>${esc(q.questaoOriginal)}<br><span style="font-size:11.5px;color:var(--text-muted);">Pág. ${q.paginaPdf || "—"}</span></td>
                    <td><strong>${esc(q.fundamentoRef)}</strong></td>
                    <td style="font-size:12px;">${esc(q.gabaritoFonte || "Conferido")}</td>
                    <td style="white-space:nowrap;font-size:12px;">
                      <a href="${esc(q.urlProva)}" target="_blank" rel="noopener">Prova ↗</a> ·
                      <a href="${esc(q.urlGabarito)}" target="_blank" rel="noopener">Gab. ↗</a>
                    </td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Provas Oficiais Analisadas (${examsList.length})</h3>
              <p class="card-subtitle">Cadernos de provas e gabaritos oficiais definitivos efetivamente baixados e conferidos</p>
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr><th>Banca</th><th>Concurso</th><th>Ano</th><th>Caderno Oficial</th><th>Gabarito Definitivo</th></tr>
              </thead>
              <tbody>
                ${examsList.map((ex) => `
                  <tr>
                    <td><span class="tag tag-blue">${esc(ex.banca)}</span></td>
                    <td>${esc(ex.concurso)}</td>
                    <td>${ex.ano}</td>
                    <td><a href="${esc(ex.urlProva)}" target="_blank" rel="noopener">Abrir PDF da Prova ↗</a></td>
                    <td><a href="${esc(ex.urlGabarito)}" target="_blank" rel="noopener">Abrir PDF do Gabarito ↗</a></td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    el.querySelector("#audBanca").onchange = (e) => { state.auditFilterBanca = e.target.value; renderAuditView(el); };
    el.querySelector("#audMatter").onchange = (e) => { state.auditFilterMatter = e.target.value; renderAuditView(el); };
  }

  // =========================================================================
  // 9. FAVORITOS
  // =========================================================================

  function renderFavoritesView(el) {
    const favQs = state.allQuestions.filter((q) => state.favorites.has(q.id));

    el.innerHTML = `
      <div class="stack">
        <div class="row-between">
          <div>
            <h2 style="margin:0;font-size:20px;">Questões Favoritas (${favQs.length})</h2>
            <p style="margin:4px 0 0;color:var(--text-muted);">Questões salvas para revisão estratégica antes da prova.</p>
          </div>
          <button class="btn btn-primary" id="btnTrainFavs" ${favQs.length === 0 ? "disabled" : ""}>Treinar Favoritas (${favQs.length})</button>
        </div>

        ${favQs.length === 0 ? `
          <div class="empty-state">
            <h3>Nenhuma questão favoritada</h3>
            <p>Clique em <strong>☆ Favoritar</strong> durante a resolução de qualquer questão para guardá-la aqui.</p>
          </div>
        ` : `
          <div class="stack">
            ${favQs.map((q) => `
              <div class="card" style="padding:18px 20px;">
                <div class="row-between" style="margin-bottom:8px;">
                  <strong>${esc(q.fundamentoRef)} · ${esc(q.materia)}</strong>
                  <div class="row">
                    <span class="tag tag-blue">${esc(q.dificuldade)}</span>
                    <button class="btn btn-primary-soft btn-sm" data-fav-read="${esc(q.diplomaId)}|${esc(q.artigo)}">Ler Artigo</button>
                    <button class="btn btn-primary btn-sm" data-fav-run="${esc(q.id)}">Resolver</button>
                    <button class="btn btn-danger-soft btn-sm" data-fav-rm="${esc(q.id)}">Remover</button>
                  </div>
                </div>
                <p style="margin:0;color:var(--text-secondary);">${esc(q.enunciado)}</p>
              </div>
            `).join("")}
          </div>
        `}
      </div>
    `;

    el.querySelector("#btnTrainFavs").onclick = () => {
      startSession(favQs, { mode: "treino", title: "Treino de Favoritas", shuffle: true });
    };
    el.querySelectorAll("[data-fav-read]").forEach((b) => {
      b.onclick = () => {
        const [lid, ak] = b.dataset.favRead.split("|");
        openLawReader(lid, [ak]);
      };
    });
    el.querySelectorAll("[data-fav-run]").forEach((b) => {
      b.onclick = () => {
        const q = state.allQuestions.find((x) => x.id === b.dataset.favRun);
        if (q) startSession([q], { mode: "treino", title: `Favorita — ${q.fundamentoRef}`, shuffle: false });
      };
    });
    el.querySelectorAll("[data-fav-rm]").forEach((b) => {
      b.onclick = async () => {
        await window.DecoreDB.toggleFavorite(b.dataset.favRm);
        state.favorites.delete(b.dataset.favRm);
        updateSidebarBadges();
        renderFavoritesView(el);
      };
    });
  }

  // =========================================================================
  // 10. CONFIGURAÇÕES, BACKUPS, IMPORTAÇÃO E ATUALIZAÇÃO LEGISLATIVA
  // =========================================================================

  function renderSettingsView(el) {
    const p = state.prefs;
    el.innerHTML = `
      <div class="stack">
        <!-- BACKUP E EXPORTAÇÃO -->
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Backup Local, Restauração e Exportação de Dados</h3>
              <p class="card-subtitle">Seus dados ficam salvos em IndexedDB no seu computador. Atualizações nunca apagam seu histórico.</p>
            </div>
          </div>
          <div class="row">
            <button class="btn btn-primary" id="btnExportBackup">Exportar Backup Completo (.json)</button>
            <button class="btn btn-secondary" id="btnExportHistoryCsv">Exportar Histórico (.csv)</button>
            <label class="btn btn-primary-soft" style="cursor:pointer;">
              Importar Backup (Mesclar)
              <input type="file" id="inpImportBackup" accept=".json" style="display:none;" />
            </label>
            <label class="btn btn-secondary" style="cursor:pointer;">
              Importar Questões (.json)
              <input type="file" id="inpImportQuestions" accept=".json" style="display:none;" />
            </label>
          </div>
        </div>

        <!-- CONFIGURAÇÃO DE API DE IA EXTERNA -->
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Integração de IA Externa (Opcional)</h3>
              <p class="card-subtitle">Chaves são salvas apenas no LocalStorage do seu navegador e nunca são embutidas no código-fonte nem exportadas em backups.</p>
            </div>
          </div>
          <div class="grid-3" style="margin-bottom:14px;">
            <div class="field">
              <label>Endpoint (compatível OpenAI Chat Completions)</label>
              <input type="url" id="cfgAiEndpoint" class="input" value="${esc(p.aiEndpoint || "")}" placeholder="https://api.openai.com/v1/chat/completions" />
            </div>
            <div class="field">
              <label>Modelo</label>
              <input type="text" id="cfgAiModel" class="input" value="${esc(p.aiModel || "")}" placeholder="Ex: gpt-4o-mini" />
            </div>
            <div class="field">
              <label>Chave da API (armazenada apenas localmente)</label>
              <input type="password" id="cfgAiKey" class="input" value="${esc(p.aiApiKey || "")}" placeholder="sk-..." />
            </div>
          </div>
          <div class="row">
            <button class="btn btn-primary btn-sm" id="btnSaveAiCfg">Salvar Configuração de IA</button>
            <label class="row" style="gap:6px;margin-left:12px;font-size:13.5px;cursor:pointer;">
              <input type="checkbox" class="chk" id="cfgShortcuts" ${p.keyboardShortcuts !== false ? "checked" : ""} /> Ativar atalhos de teclado (C / E / Enter / Espaço)
            </label>
          </div>
        </div>

        <!-- ATUALIZAÇÃO LEGISLATIVA E VERSÕES -->
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Controle de Versões Legislativas (Portal do Planalto)</h3>
              <p class="card-subtitle">Acompanhe a data da última conferência oficial de cada diploma e acesse a fonte oficial para verificação de alterações</p>
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Diploma</th>
                  <th>Artigos Vigentes</th>
                  <th>Revogados / Vetados</th>
                  <th>Última Conferência</th>
                  <th>Fonte Oficial</th>
                </tr>
              </thead>
              <tbody>
                ${state.lawCatalog.map((l) => `
                  <tr>
                    <td><strong>${esc(l.name)}</strong> (${esc(l.number)})</td>
                    <td>${l.vigenteCount}</td>
                    <td>${l.revogadoCount} rev. / ${l.vetadoCount} vet.</td>
                    <td><span class="tag tag-green">${esc(l.verifiedAt)}</span></td>
                    <td><a href="${esc(l.url)}" target="_blank" rel="noopener">Abrir no Planalto ↗</a></td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    el.querySelector("#btnExportBackup").onclick = async () => {
      const data = await window.DecoreDB.exportBackup();
      downloadJSON(data, `decore-a-lei-backup-${new Date().toISOString().slice(0, 10)}.json`);
      showToast("Backup completo exportado!", "success");
    };

    el.querySelector("#btnExportHistoryCsv").onclick = () => {
      const rows = state.attempts.map((a) => ({
        Data: a.timestamp,
        QuestaoID: a.questionId,
        Materia: a.materia,
        Diploma: a.diploma,
        Artigo: a.artigoLabel,
        RespostaUsuario: a.userAnswer,
        Gabarito: a.gabarito,
        Acertou: a.isCorrect ? "SIM" : "NAO",
        Tentativa: a.attemptNumber,
        Modo: a.mode,
      }));
      downloadCSV(rows, `decore-a-lei-historico-${new Date().toISOString().slice(0, 10)}.csv`);
    };

    el.querySelector("#inpImportBackup").onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const payload = JSON.parse(text);
        const res = await window.DecoreDB.importBackup(payload, true);
        state.attempts = await window.DecoreDB.getAttempts();
        state.sessions = await window.DecoreDB.getSessions();
        state.favorites = await window.DecoreDB.getFavorites();
        state.customQuestions = await window.DecoreDB.getCustomQuestions();
        rebuildIndexes();
        showToast(`Backup mesclado! +${res.addedAttempts} tentativas, ${res.sessions} sessões.`, "success");
      } catch (err) {
        showToast(`Erro ao importar backup: ${err.message}`, "error");
      }
    };

    el.querySelector("#inpImportQuestions").onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const arr = JSON.parse(await file.text());
        if (!Array.isArray(arr)) throw new Error("O arquivo deve conter um array JSON de questões.");
        let ok = 0, rej = 0;
        for (const item of arr) {
          const check = window.DecoreDB.validateQuestionPayload(item, [...state.allQuestions, ...state.customQuestions]);
          if (check.valid) {
            item.situacaoValidacao = item.situacaoValidacao || "aprovada";
            await window.DecoreDB.saveCustomQuestion(item);
            ok++;
          } else {
            rej++;
          }
        }
        state.customQuestions = await window.DecoreDB.getCustomQuestions();
        rebuildIndexes();
        showToast(`Importação concluída: ${ok} aprovada(s), ${rej} rejeitada(s) por validação/duplicidade.`, "success");
      } catch (err) {
        showToast(`Erro ao importar questões: ${err.message}`, "error");
      }
    };

    el.querySelector("#btnSaveAiCfg").onclick = () => {
      state.prefs = window.DecoreDB.savePrefs({
        aiEndpoint: el.querySelector("#cfgAiEndpoint").value.trim(),
        aiModel: el.querySelector("#cfgAiModel").value.trim(),
        aiApiKey: el.querySelector("#cfgAiKey").value.trim(),
        keyboardShortcuts: el.querySelector("#cfgShortcuts").checked,
      });
      showToast("Configurações salvas localmente!", "success");
    };

    el.querySelector("#cfgShortcuts").onchange = (e) => {
      state.prefs = window.DecoreDB.savePrefs({ keyboardShortcuts: e.target.checked });
    };
  }

  // =========================================================================
  // MODAIS: LEITOR DE LEGISLAÇÃO OFICIAL, SALVAR SESSÃO E SIMULADO
  // =========================================================================

  function openLawReader(lawId, artKeys = []) {
    const law = state.lawsById[lawId];
    if (!law) return showToast("Diploma não encontrado.", "error");

    const keySet = new Set(artKeys.map(String));
    const arts = artKeys.length
      ? law.articles.filter((a) => keySet.has(String(a.key)))
      : law.articles.slice(0, 30);

    document.getElementById("lawReaderKicker").textContent = `${law.subject.toUpperCase()} · ${law.number}`;
    document.getElementById("lawReaderTitle").textContent = `${law.name}${artKeys.length ? ` (${arts.map((a) => a.label).join(", ")})` : ""}`;

    const body = document.getElementById("lawReaderBody");
    body.innerHTML = arts.map((a) => `
      <div class="law-article-box">
        <h4>${esc(a.label)} ${a.capitulo || a.titulo ? `<span style="font-weight:500;color:var(--text-muted);">— ${esc(a.capitulo || a.titulo)}</span>` : ""}</h4>
        <pre>${esc(a.text)}</pre>
      </div>
    `).join("") + `
      <div style="font-size:12px;color:var(--text-muted);margin-top:8px;">
        Fonte oficial: <a href="${esc(law.url)}" target="_blank" rel="noopener">${esc(law.url)}</a> · ${esc(law.version)}
      </div>
    `;

    const footer = document.getElementById("lawReaderFooter");
    footer.innerHTML = `
      <button class="btn btn-secondary" id="lrClose">Fechar</button>
      ${artKeys.length ? `<button class="btn btn-primary" id="lrTrain">TREINAR ESSES ARTIGOS</button>` : ""}
    `;
    footer.querySelector("#lrClose").onclick = closeLawReader;
    const btnTrain = footer.querySelector("#lrTrain");
    if (btnTrain) {
      btnTrain.onclick = () => {
        closeLawReader();
        startArticleTraining(lawId, artKeys, `Treino Pós-Leitura — ${law.shortName}`);
      };
    }

    document.getElementById("lawReaderModal").classList.add("open");
  }

  function openLawBrowserModal() {
    const firstLaw = state.lawsById[state.selector.lawId] || state.lawsById["cpp"];
    document.getElementById("lawReaderKicker").textContent = "VADE MECUM OFICIAL LOCAL — PORTAL DO PLANALTO";
    document.getElementById("lawReaderTitle").textContent = "Consultar Legislação Oficial";

    const body = document.getElementById("lawReaderBody");
    body.innerHTML = `
      <div class="row" style="margin-bottom:14px;">
        <select id="vmLawSelect" class="select" style="flex:1;">
          ${state.lawCatalog.map((l) => `<option value="${l.id}" ${l.id === firstLaw.id ? "selected" : ""}>${esc(l.subject)} — ${esc(l.name)} (${esc(l.number)})</option>`).join("")}
        </select>
        <input type="text" id="vmArtSearch" class="input" placeholder="Buscar nº do artigo ou termo..." style="width:240px;" />
      </div>
      <div id="vmResults"></div>
    `;

    const renderVm = () => {
      const lid = body.querySelector("#vmLawSelect").value;
      const q = body.querySelector("#vmArtSearch").value.trim().toLowerCase();
      const law = state.lawsById[lid];
      const matches = (q
        ? law.articles.filter((a) => a.key.toLowerCase() === q || a.label.toLowerCase().includes(q) || a.text.toLowerCase().includes(q))
        : law.articles
      ).slice(0, 25);

      body.querySelector("#vmResults").innerHTML = matches.length
        ? matches.map((a) => `
            <div class="law-article-box">
              <div class="row-between" style="margin-bottom:6px;">
                <h4 style="margin:0;">${esc(a.label)}</h4>
                <button class="btn btn-primary-soft btn-sm" data-vm-train="${esc(lid)}|${esc(a.key)}">Treinar este artigo</button>
              </div>
              <pre>${esc(a.text)}</pre>
            </div>
          `).join("")
        : `<p style="color:var(--text-muted);">Nenhum artigo encontrado.</p>`;

      body.querySelectorAll("[data-vm-train]").forEach((b) => {
        b.onclick = () => {
          const [lId, ak] = b.dataset.vmTrain.split("|");
          closeLawReader();
          startArticleTraining(lId, [ak]);
        };
      });
    };

    body.querySelector("#vmLawSelect").onchange = renderVm;
    body.querySelector("#vmArtSearch").oninput = renderVm;
    renderVm();

    const footer = document.getElementById("lawReaderFooter");
    footer.innerHTML = `<button class="btn btn-secondary" id="vmClose">Fechar</button>`;
    footer.querySelector("#vmClose").onclick = closeLawReader;
    document.getElementById("lawReaderModal").classList.add("open");
  }

  function closeLawReader() {
    document.getElementById("lawReaderModal").classList.remove("open");
  }

  function openSaveSessionModal(config, defaultPrefix) {
    document.getElementById("genericModalTitle").textContent = "Salvar Treinamento Personalizado";
    document.getElementById("genericModalBody").innerHTML = `
      <div class="field">
        <label>Nome do Treinamento</label>
        <input type="text" id="inpSessionName" class="input" placeholder="Ex: ${esc(defaultPrefix)} — Inquérito Policial (Arts. 4º a 23)" value="${esc(defaultPrefix)} — Sessão Personalizada" />
      </div>
    `;
    document.getElementById("genericModalFooter").innerHTML = `
      <button class="btn btn-secondary" id="gmCancel">Cancelar</button>
      <button class="btn btn-primary" id="gmSave">Salvar Sessão</button>
    `;
    document.getElementById("gmCancel").onclick = closeGenericModal;
    document.getElementById("gmSave").onclick = async () => {
      const name = document.getElementById("inpSessionName").value.trim();
      if (!name) return showToast("Informe um nome para a sessão.", "error");
      await window.DecoreDB.saveSession({ ...config, name });
      state.sessions = await window.DecoreDB.getSessions();
      closeGenericModal();
      showToast(`Sessão "${name}" salva em Meus Treinamentos!`, "success");
    };
    document.getElementById("genericModal").classList.add("open");
  }

  function openSimuladoConfigModal(questions, config) {
    const maxQ = questions.length;
    const defQ = Math.min(20, maxQ);
    document.getElementById("genericModalTitle").textContent = "Configurar Modo Simulado";
    document.getElementById("genericModalBody").innerHTML = `
      <p style="margin:0 0 14px;color:var(--text-secondary);">No Modo Simulado, o gabarito só é exibido ao finalizar. Você pode avançar, voltar e marcar questões para revisão.</p>
      <div class="field">
        <label>Quantidade de questões (disponíveis: ${maxQ})</label>
        <input type="number" id="inpSimQty" class="input" value="${defQ}" min="1" max="${maxQ}" />
      </div>
    `;
    document.getElementById("genericModalFooter").innerHTML = `
      <button class="btn btn-secondary" id="gmCancel">Cancelar</button>
      <button class="btn btn-primary" id="gmStartSim">Iniciar Simulado</button>
    `;
    document.getElementById("gmCancel").onclick = closeGenericModal;
    document.getElementById("gmStartSim").onclick = () => {
      const qty = Math.min(maxQ, Math.max(1, parseInt(document.getElementById("inpSimQty").value, 10) || defQ));
      const picked = shuffleArray(questions).slice(0, qty);
      closeGenericModal();
      startSession(picked, { mode: "simulado", title: `Simulado (${qty} questões)`, shuffle: false, config });
    };
    document.getElementById("genericModal").classList.add("open");
  }

  function closeGenericModal() {
    document.getElementById("genericModal").classList.remove("open");
  }

  // Boot
  window.addEventListener("DOMContentLoaded", initApp);
})();
