import { useDecore } from "@/context/decore-context";
import { fmtPct } from "@/lib/decore-analytics";
import { SUBJECTS } from "@/types/decore";

export function DashboardView() {
  const {
    lawCatalog,
    allQuestions,
    sessions,
    prefs,
    analytics,
    navigate,
    launchFromConfig,
    openLawReader,
    startArticleTraining,
  } = useDecore();

  const ov = analytics.overview;
  const ws = analytics.wrongSummary;
  const probs = analytics.problemArticles;
  const hasLast = Boolean(prefs.lastSessionConfig);

  const rateAccent =
    ov.overallRate === null
      ? ""
      : ov.overallRate >= 80
        ? "accent-green"
        : ov.overallRate >= 70
          ? "accent-warn"
          : "accent-red";

  return (
    <div className="stack">
      <div className="d-card d-card-hero">
        <div className="row-between">
          <div>
            <div
              style={{
                fontSize: "12px",
                fontWeight: 700,
                letterSpacing: "0.08em",
                opacity: 0.78,
                textTransform: "uppercase",
              }}
            >
              PLATAFORMA DE LEI SECA · {lawCatalog.length} DIPLOMAS OFICIAIS
            </div>
            <h2 style={{ margin: "6px 0 4px", fontSize: "24px", fontWeight: 800 }}>
              Pronto para dominar a legislação hoje?
            </h2>
            <p style={{ margin: 0, opacity: 0.85, fontSize: "14px" }}>
              {ov.totalBank.toLocaleString("pt-BR")} questões validadas de CERTO ou ERRADO vinculadas diretamente aos artigos oficiais do Planalto.
            </p>
          </div>
          <div className="row">
            <button type="button" className="btn btn-lg btn-hero-solid" onClick={() => navigate("artigos")}>
              Selecionar Artigos
            </button>
            <button type="button" className="btn btn-lg btn-hero-glass" onClick={() => navigate("resolver")}>
              Iniciar Treinamento
            </button>
            {hasLast && (
              <button
                type="button"
                className="btn btn-lg btn-hero-emerald"
                onClick={() => launchFromConfig(prefs.lastSessionConfig, "treino")}
              >
                Continuar Último
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="grid-4">
        <div className="kpi-card accent-blue">
          <span className="kpi-label">Questões Resolvidas</span>
          <span className="kpi-value">{ov.totalAttempts.toLocaleString("pt-BR")}</span>
          <span className="kpi-meta">
            {ov.uniqueAnswered.toLocaleString("pt-BR")} únicas · {ov.unansweredCount.toLocaleString("pt-BR")} inéditas p/ você
          </span>
        </div>
        <div className={`kpi-card ${rateAccent}`}>
          <span className="kpi-label">Aproveitamento Geral</span>
          <span className="kpi-value">{fmtPct(ov.overallRate)}</span>
          <span className="kpi-meta">
            1ª tentativa: {fmtPct(ov.firstAttemptRate)} · Revisões: {fmtPct(ov.revisionRate)}
          </span>
        </div>
        <div className="kpi-card accent-green">
          <span className="kpi-label">Acertos / Erros</span>
          <span className="kpi-value">
            {ov.totalHits}{" "}
            <span style={{ fontSize: "18px", color: "var(--text-muted)", fontWeight: 600 }}>/</span>{" "}
            <span style={{ color: "var(--danger)" }}>{ov.totalErrors}</span>
          </span>
          <span className="kpi-meta">{ov.articlesStudied} artigos distintos estudados</span>
        </div>
        <div className="kpi-card accent-warn">
          <span className="kpi-label">Pontos de Atenção</span>
          <span className="kpi-value">{probs.length}</span>
          <span className="kpi-meta">{ws.stillWrongCount} erradas pendentes de revisão</span>
        </div>
      </div>

      <div className="grid-3">
        <div className="d-card">
          <span className="kpi-label">Melhor Desempenho</span>
          <div style={{ fontSize: "18px", fontWeight: 800, margin: "6px 0 2px", color: "var(--success)" }}>
            {ov.bestSubject ? ov.bestSubject.name : "Sem dados ainda"}
          </div>
          <div style={{ fontSize: "13px", color: "var(--text-muted)" }}>
            {ov.bestSubject
              ? `${ov.bestSubject.rate}% em ${ov.bestSubject.total} respostas`
              : "Responda questões para calcular"}
          </div>
        </div>
        <div className="d-card">
          <span className="kpi-label">Matéria que Exige Mais Atenção</span>
          <div style={{ fontSize: "18px", fontWeight: 800, margin: "6px 0 2px", color: "var(--danger)" }}>
            {ov.worstSubject ? ov.worstSubject.name : "Sem dados ainda"}
          </div>
          <div style={{ fontSize: "13px", color: "var(--text-muted)" }}>
            {ov.worstSubject
              ? `${ov.worstSubject.rate}% em ${ov.worstSubject.total} respostas`
              : "Responda questões para calcular"}
          </div>
        </div>
        <div className="d-card">
          <span className="kpi-label">Atalhos Rápidos</span>
          <div className="row" style={{ marginTop: "8px" }}>
            <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => navigate("revisao")}>
              Revisar Erradas ({ws.totalWrongQuestions})
            </button>
            <button type="button" className="btn btn-primary-soft btn-sm" onClick={() => navigate("atencao")}>
              Mapa de Atenção
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate("treinamentos")}>
              Sessões Salvas ({sessions.length})
            </button>
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="d-card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Desempenho por Matéria</h3>
              <p className="card-subtitle">Aproveitamento real acumulado por disciplina</p>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate("estatisticas")}>
              Ver estatísticas
            </button>
          </div>
          <div className="bar-chart">
            {SUBJECTS.map((s) => {
              const st = analytics.subjects.find((x) => x.id === s.id);
              const bankCount = allQuestions.filter((q) => q.materiaId === s.id).length;
              const rate = st ? st.rate : null;
              const barColor = rate === null ? "" : rate >= 85 ? "green" : rate >= 70 ? "" : "red";
              return (
                <div key={s.id} className="bar-row">
                  <div className="bar-row-head">
                    <span>
                      {s.name}{" "}
                      <span style={{ color: "var(--text-muted)", fontWeight: 500 }}>
                        ({bankCount} no banco)
                      </span>
                    </span>
                    <span>{st ? `${st.rate}% (${st.hits}/${st.total})` : "Sem respostas"}</span>
                  </div>
                  <div className="progress-track">
                    <div className={`progress-fill ${barColor}`} style={{ width: `${rate ?? 0}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="d-card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Dispositivos que Precisam de Atenção</h3>
              <p className="card-subtitle">Artigos com maior incidência de erros</p>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate("atencao")}>
              Ver tudo
            </button>
          </div>
          {probs.length === 0 ? (
            <div style={{ padding: "18px 0", color: "var(--text-muted)", fontSize: "14px" }}>
              Nenhum dispositivo crítico identificado ainda. Resolva questões para que o sistema mapeie automaticamente seus pontos de atenção.
            </div>
          ) : (
            <div>
              {probs.slice(0, 5).map((a) => {
                const lawMeta = lawCatalog.find((l) => l.id === a.diplomaId);
                return (
                  <div
                    key={a.key}
                    className="row-between"
                    style={{ padding: "10px 0", borderBottom: "1px solid var(--border)" }}
                  >
                    <div>
                      <div style={{ fontWeight: 700 }}>
                        {a.diploma} — {a.artigoLabel}
                      </div>
                      <div style={{ fontSize: "12.5px", color: "var(--text-muted)" }}>
                        {a.materia} · {a.hits}/{a.total} acertos ({a.rate}%)
                      </div>
                    </div>
                    <div className="row">
                      <span className={`status-badge status-${a.css}`}>{a.status}</span>
                      <button
                        type="button"
                        className="btn btn-primary-soft btn-sm"
                        onClick={() => openLawReader(a.diplomaId || "", [a.artigo || ""])}
                      >
                        Ler
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() =>
                          startArticleTraining(
                            a.diplomaId || "",
                            [a.artigo || ""],
                            `Reforço — ${lawMeta?.shortName || a.diplomaId} Art. ${a.artigo}`
                          )
                        }
                      >
                        Treinar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}