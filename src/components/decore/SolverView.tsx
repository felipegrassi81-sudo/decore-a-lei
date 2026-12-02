import { toast } from "sonner";
import { useDecore } from "@/context/decore-context";
import { SUBJECTS, type Question } from "@/types/decore";

function HighlightedStatement({ q, reveal }: { q: Question; reveal: boolean }) {
  if (reveal && q.gabarito === "ERRADO" && q.trechoIncorreto) {
    const idx = q.enunciado.indexOf(q.trechoIncorreto);
    if (idx >= 0) {
      const before = q.enunciado.slice(0, idx);
      const match = q.enunciado.slice(idx, idx + q.trechoIncorreto.length);
      const after = q.enunciado.slice(idx + q.trechoIncorreto.length);
      return (
        <>
          {before}
          <span className="highlight-wrong">{match}</span>
          {after}
        </>
      );
    }
  }
  return <>{q.enunciado}</>;
}

export function SolverView() {
  const {
    allQuestions,
    lawCatalog,
    favorites,
    solver,
    navigate,
    startSession,
    submitAnswer,
    finishSimulado,
    nextSolverQuestion,
    prevSolverQuestion,
    jumpSimuladoIndex,
    toggleFlagQuestion,
    toggleFavorite,
    openLawReader,
  } = useDecore();

  if (!solver.active || solver.queue.length === 0) {
    return (
      <div className="solver-wrap">
        <div className="d-card">
          <h2 style={{ margin: "0 0 8px", fontSize: "20px", fontWeight: 800 }}>
            Iniciar Sessão de Questões
          </h2>
          <p style={{ margin: "0 0 20px", color: "var(--text-secondary)" }}>
            Escolha um treinamento rápido por matéria ou selecione exatamente os artigos desejados no índice oficial da legislação.
          </p>
          <div className="grid-2" style={{ marginBottom: "20px" }}>
            {SUBJECTS.map((sub) => {
              const cnt = allQuestions.filter((q) => q.materiaId === sub.id).length;
              return (
                <button
                  key={sub.id}
                  type="button"
                  className="diploma-card"
                  onClick={() => {
                    const qs = allQuestions.filter((q) => q.materiaId === sub.id);
                    startSession(qs, { mode: "treino", title: sub.name, shuffle: true });
                  }}
                >
                  <div className="diploma-card-top">
                    <span className="diploma-short">TREINO RÁPIDO</span>
                    <span className="tag tag-blue">{cnt} questões</span>
                  </div>
                  <div className="diploma-name">{sub.name}</div>
                  <div className="diploma-meta">Iniciar agora (ordem embaralhada)</div>
                </button>
              );
            })}
          </div>
          <div className="row">
            <button type="button" className="btn btn-primary btn-lg" onClick={() => navigate("artigos")}>
              Escolher Artigos Específicos (Recomendado)
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-lg"
              onClick={() =>
                startSession(allQuestions, {
                  mode: "treino",
                  title: "Treinamento Geral — Todas as Matérias",
                  shuffle: true,
                })
              }
            >
              Treino Geral (Todas as 5 Matérias)
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (solver.mode === "simulado" && solver.simuladoFinished) {
    let hits = 0;
    let errors = 0;
    let blank = 0;
    const artStats = new Map<
      string,
      { diplomaId: string; diploma: string; artigo: string; artigoLabel: string; hits: number; total: number }
    >();

    for (const q of solver.queue) {
      const a = solver.answers[q.id];
      const k = `${q.diplomaId}|${q.artigo}`;
      const st = artStats.get(k) ?? {
        diplomaId: q.diplomaId,
        diploma: q.diploma,
        artigo: q.artigo,
        artigoLabel: q.artigoLabel,
        hits: 0,
        total: 0,
      };
      if (!a) {
        blank++;
      } else {
        st.total++;
        if (a.isCorrect) {
          hits++;
          st.hits++;
        } else {
          errors++;
        }
      }
      artStats.set(k, st);
    }

    const answered = hits + errors;
    const rate = answered ? Math.round((hits / answered) * 100) : 0;
    const worstArts = [...artStats.values()]
      .filter((x) => x.total > 0 && x.hits < x.total)
      .sort((a, b) => a.hits / a.total - b.hits / b.total);

    return (
      <div className="solver-wrap">
        <div className="d-card">
          <div className="row-between" style={{ marginBottom: "18px" }}>
            <div>
              <span className="tag tag-green">SIMULADO CONCLUÍDO</span>
              <h2 style={{ margin: "6px 0 2px", fontSize: "20px", fontWeight: 800 }}>
                {solver.title}
              </h2>
              <p style={{ margin: 0, color: "var(--text-muted)" }}>
                Todos os erros foram registrados automaticamente na aba Revisar Questões Erradas.
              </p>
            </div>
            <div className="row">
              <button type="button" className="btn btn-danger-soft" onClick={() => navigate("revisao")}>
                Revisar Erros
              </button>
              <button type="button" className="btn btn-primary" onClick={() => navigate("artigos")}>
                Novo Treinamento
              </button>
            </div>
          </div>

          <div className="grid-4" style={{ marginBottom: "20px" }}>
            <div className="kpi-card accent-blue">
              <span className="kpi-label">Aproveitamento</span>
              <span className="kpi-value">{rate}%</span>
            </div>
            <div className="kpi-card accent-green">
              <span className="kpi-label">Acertos</span>
              <span className="kpi-value">{hits}</span>
            </div>
            <div className="kpi-card accent-red">
              <span className="kpi-label">Erros</span>
              <span className="kpi-value">{errors}</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Em branco</span>
              <span className="kpi-value">{blank}</span>
            </div>
          </div>

          {worstArts.length > 0 && (
            <div style={{ marginBottom: "20px" }}>
              <h3 className="card-title" style={{ marginBottom: "10px" }}>
                Dispositivos com Pior Desempenho no Simulado
              </h3>
              <div className="row" style={{ gap: "8px" }}>
                {worstArts.slice(0, 8).map((wa) => {
                  const meta = lawCatalog.find((l) => l.id === wa.diplomaId);
                  return (
                    <button
                      key={`${wa.diplomaId}|${wa.artigo}`}
                      type="button"
                      className="btn btn-danger-soft btn-sm"
                      onClick={() => openLawReader(wa.diplomaId, [wa.artigo])}
                    >
                      {meta?.shortName ?? wa.diploma} {wa.artigoLabel} ({wa.hits}/{wa.total}) · Ler
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <h3 className="card-title" style={{ marginBottom: "12px" }}>
            Gabarito Comentado e Fundamentação
          </h3>
          <div className="stack">
            {solver.queue.map((q, idx) => {
              const a = solver.answers[q.id];
              return (
                <div key={q.id} className="d-card" style={{ padding: "16px 18px" }}>
                  <div className="row-between" style={{ marginBottom: "8px" }}>
                    <strong>
                      #{idx + 1} · {q.fundamentoRef}
                    </strong>
                    <div className="row">
                      {!a ? (
                        <span className="tag tag-muted">Em branco</span>
                      ) : a.isCorrect ? (
                        <span className="tag tag-green">Acertou ({a.userAnswer})</span>
                      ) : (
                        <span className="tag tag-red">Errou (marcou {a.userAnswer})</span>
                      )}
                      <span className="tag tag-blue">Gabarito: {q.gabarito}</span>
                    </div>
                  </div>
                  <p style={{ margin: "0 0 10px" }}>{q.enunciado}</p>
                  <div className="legal-card" style={{ padding: "12px 14px", marginBottom: "8px" }}>
                    <p className="legal-card-text" style={{ fontSize: "14px" }}>
                      {q.fundamentoTexto}
                    </p>
                  </div>
                  <div style={{ fontSize: "13.5px", color: "var(--text-secondary)" }}>
                    {q.explicacao}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  const q = solver.queue[solver.index];
  if (!q) return null;
  const ans = solver.answers[q.id];
  const answeredList = Object.values(solver.answers);
  const hitsCount = answeredList.filter((a) => a.isCorrect).length;
  const sessionRate = answeredList.length ? Math.round((hitsCount / answeredList.length) * 100) : 0;
  const progressPct = Math.round(((solver.index + 1) / solver.queue.length) * 100);
  const isFav = favorites.has(q.id);
  const isFlagged = solver.flagged.has(q.id);
  const showFeedback = solver.mode === "treino" && Boolean(ans?.locked);

  const certoBtnClass = showFeedback
    ? ans?.userAnswer === "CERTO"
      ? ans.isCorrect
        ? "chosen-correct"
        : "chosen-wrong"
      : q.gabarito === "CERTO"
        ? "reveal-right"
        : ""
    : solver.mode === "simulado" && ans?.userAnswer === "CERTO"
      ? "chosen-simulado"
      : "";

  const erradoBtnClass = showFeedback
    ? ans?.userAnswer === "ERRADO"
      ? ans.isCorrect
        ? "chosen-correct"
        : "chosen-wrong"
      : q.gabarito === "ERRADO"
        ? "reveal-right"
        : ""
    : solver.mode === "simulado" && ans?.userAnswer === "ERRADO"
      ? "chosen-simulado"
      : "";

  const deviceSub = [q.artigoLabel, q.paragrafo, q.inciso ? `Inciso ${q.inciso}` : ""]
    .filter(Boolean)
    .join(", ");
  const chapterCrumb = q.capitulo || q.titulo || q.intervaloTematico;

  return (
    <div className="solver-wrap">
      <div className="row-between">
        <div className="row">
          <span className="tag tag-blue">
            {solver.mode === "simulado" ? "MODO SIMULADO" : "MODO TREINAMENTO"}
          </span>
          <strong style={{ fontSize: "15px" }}>{solver.title}</strong>
        </div>
        <div className="row">
          {solver.mode === "simulado" ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void finishSimulado()}
            >
              Finalizar Simulado ({answeredList.length}/{solver.queue.length})
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => navigate("artigos")}
            >
              Alterar Artigos
            </button>
          )}
        </div>
      </div>

      <div className="question-card">
        <div className="q-breadcrumb">
          <span>{q.materia}</span>
          <span className="sep">›</span>
          <span>
            {q.diploma} ({q.numeroLei})
          </span>
          {chapterCrumb && (
            <>
              <span className="sep">›</span>
              <span>{chapterCrumb}</span>
            </>
          )}
          <span className="sep">›</span>
          <span className="bc-device">{deviceSub}</span>
        </div>

        <div className="q-meta-bar">
          <div className="row" style={{ gap: "6px" }}>
            <span className="tag tag-blue">
              Questão {solver.index + 1} de {solver.queue.length}
            </span>
            <span className="tag">{q.id}</span>
            <span className="tag">{q.banca}</span>
            <span className="tag">{q.carreira}</span>
            <span
              className={`tag ${
                q.dificuldade === "Muito difícil"
                  ? "tag-red"
                  : q.dificuldade === "Difícil"
                    ? "tag-warn"
                    : "tag-muted"
              }`}
            >
              {q.dificuldade}
            </span>
            <span className="tag tag-muted">
              {q.origem} · {q.ano}
            </span>
          </div>
          <div className="row" style={{ gap: "6px" }}>
            {solver.mode === "simulado" && (
              <button
                type="button"
                className={`btn btn-sm ${isFlagged ? "btn-primary-soft" : "btn-ghost"}`}
                onClick={() => toggleFlagQuestion(q.id)}
              >
                {isFlagged ? "Marcada p/ revisão" : "Marcar p/ revisão"}
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              title="Ler artigo completo"
              onClick={() => openLawReader(q.diplomaId, [q.artigo])}
            >
              Ler Artigo
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void toggleFavorite(q.id)}
            >
              {isFav ? "★ Favorita" : "☆ Favoritar"}
            </button>
          </div>
        </div>

        <p className="q-statement">
          <HighlightedStatement q={q} reveal={showFeedback} />
        </p>

        <div className="answer-actions">
          <button
            type="button"
            className={`btn-answer btn-answer-certo ${certoBtnClass}`}
            disabled={showFeedback}
            onClick={() => void submitAnswer("CERTO")}
          >
            <span>✓</span> CERTO
          </button>
          <button
            type="button"
            className={`btn-answer btn-answer-errado ${erradoBtnClass}`}
            disabled={showFeedback}
            onClick={() => void submitAnswer("ERRADO")}
          >
            <span>✕</span> ERRADO
          </button>
        </div>

        {showFeedback && ans && (
          <div className="feedback-panel">
            <div className={`feedback-banner ${ans.isCorrect ? "correct" : "wrong"}`}>
              <span>
                {ans.isCorrect
                  ? "Parabéns! Você acertou!"
                  : "Resposta incorreta. Vamos analisar o fundamento legal."}
              </span>
              <span>Gabarito oficial: {q.gabarito}</span>
            </div>

            <div className="legal-card">
              <div className="legal-card-label">Fundamento Legal</div>
              <div className="legal-card-ref">{q.fundamentoRef}</div>
              <p className="legal-card-text">{q.fundamentoTexto}</p>
            </div>

            <div className="explanation-card">
              <div className="legal-card-label" style={{ color: "var(--text-secondary)" }}>
                Explicação Jurídica
              </div>
              <p style={{ margin: "0 0 8px" }}>{q.explicacao}</p>
              {q.trechoIncorreto && (
                <div style={{ fontSize: "13px", marginBottom: "6px" }}>
                  <strong>Ponto da pegadinha:</strong>{" "}
                  <span className="highlight-wrong">{q.trechoIncorreto}</span> → correto:{" "}
                  <span className="highlight-right">{q.trechoCorreto}</span>
                </div>
              )}
              <div style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                <strong>Pegadinha:</strong> {q.pegadinha} · <strong>Versão:</strong>{" "}
                {q.versaoLegislativa} · <strong>Validada em:</strong> {q.dataValidacao}
              </div>
            </div>
          </div>
        )}
      </div>

      {solver.mode === "simulado" && (
        <div className="d-card" style={{ padding: "16px 20px" }}>
          <div
            style={{
              fontSize: "12.5px",
              fontWeight: 700,
              color: "var(--text-muted)",
              marginBottom: "10px",
            }}
          >
            NAVEGAÇÃO DO SIMULADO
          </div>
          <div className="sim-grid">
            {solver.queue.map((sq, idx) => {
              const isCur = idx === solver.index;
              const isAns = Boolean(solver.answers[sq.id]);
              const isFlg = solver.flagged.has(sq.id);
              return (
                <button
                  key={sq.id}
                  type="button"
                  className={`sim-dot ${isCur ? "current" : ""} ${
                    isFlg ? "flagged" : isAns ? "answered" : ""
                  }`}
                  onClick={() => jumpSimuladoIndex(idx)}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="solver-footer">
        <div style={{ flex: 1, minWidth: "220px" }}>
          <div className="solver-stats" style={{ marginBottom: "8px" }}>
            <span>
              Respondidas: <strong>{answeredList.length}/{solver.queue.length}</strong>
            </span>
            {solver.mode === "treino" ? (
              <span>
                Aproveitamento na sessão:{" "}
                <strong>{answeredList.length ? `${sessionRate}%` : "—"}</strong>
              </span>
            ) : (
              <span>
                Marcadas p/ revisão: <strong>{solver.flagged.size}</strong>
              </span>
            )}
            <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
              Atalhos: C (Certo) · E (Errado) · Enter/Espaço (Próxima)
            </span>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${progressPct}%` }} />
          </div>
        </div>

        <div className="row">
          {solver.index > 0 && (
            <button type="button" className="btn btn-secondary" onClick={prevSolverQuestion}>
              ← Anterior
            </button>
          )}
          {solver.index < solver.queue.length - 1 ? (
            <button type="button" className="btn btn-primary btn-lg" onClick={nextSolverQuestion}>
              PRÓXIMA QUESTÃO →
            </button>
          ) : solver.mode === "simulado" ? (
            <button
              type="button"
              className="btn btn-success btn-lg"
              onClick={() => void finishSimulado()}
            >
              FINALIZAR SIMULADO
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-success btn-lg"
              onClick={() => {
                toast.success(
                  `Sessão concluída! Aproveitamento: ${sessionRate}% (${hitsCount}/${answeredList.length}).`
                );
                navigate("atencao");
              }}
            >
              CONCLUIR SESSÃO
            </button>
          )}
        </div>
      </div>
    </div>
  );
}