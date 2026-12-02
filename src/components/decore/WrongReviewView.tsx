import { useDecore } from "@/context/decore-context";
import { fmtDate, fmtPct } from "@/lib/decore-analytics";
import { SUBJECTS, type ReviewFilterState } from "@/types/decore";

export function WrongReviewView() {
  const {
    analytics,
    lawCatalog,
    reviewFilter,
    setReviewFilter,
    startSession,
    openLawReader,
  } = useDecore();

  const ws = analytics.wrongSummary;
  const rf = reviewFilter;

  let filtered = ws.items.filter((item) => {
    const q = item.question;
    if (rf.mode === "still_wrong" && !item.stillWrong) return false;
    if (rf.mode === "unreviewed" && item.revisedAfterLastError) return false;
    if (rf.materiaId && q.materiaId !== rf.materiaId) return false;
    if (rf.diplomaId && q.diplomaId !== rf.diplomaId) return false;
    if (rf.artStart) {
      const s = parseInt(rf.artStart, 10);
      if (!Number.isNaN(s) && q.artigoNum < s) return false;
    }
    if (rf.artEnd) {
      const e = parseInt(rf.artEnd, 10);
      if (!Number.isNaN(e) && q.artigoNum > e) return false;
    }
    return true;
  });

  if (rf.mode === "recent") {
    filtered = filtered.slice(0, 20);
  }

  const lawsForSubj = rf.materiaId
    ? lawCatalog.filter((l) => l.subjectId === rf.materiaId)
    : lawCatalog;

  return (
    <div className="stack">
      <div className="grid-4">
        <div className="kpi-card accent-red">
          <span className="kpi-label">Total de Questões Erradas</span>
          <span className="kpi-value">{ws.totalWrongQuestions}</span>
          <span className="kpi-meta">Histórico permanente preservado</span>
        </div>
        <div className="kpi-card accent-warn">
          <span className="kpi-label">Ainda Não Revisadas</span>
          <span className="kpi-value">{ws.unreviewedWrongCount}</span>
          <span className="kpi-meta">{ws.stillWrongCount} que ainda erro na última tentativa</span>
        </div>
        <div className="kpi-card accent-blue">
          <span className="kpi-label">Dispositivos Envolvidos</span>
          <span className="kpi-value">{ws.devicesInvolved}</span>
          <span className="kpi-meta">Artigos distintos com erro registrado</span>
        </div>
        <div className="kpi-card accent-green">
          <span className="kpi-label">Acerto na Última Tentativa</span>
          <span className="kpi-value">{fmtPct(ws.lastTrySuccessRate)}</span>
          <span className="kpi-meta">Recuperação das questões erradas</span>
        </div>
      </div>

      <div className="d-card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Filtros de Revisão Automática</h3>
            <p className="card-subtitle">
              Refaça todas, somente as últimas, por matéria, lei, artigo, intervalo ou apenas as que você continua errando
            </p>
          </div>
          <div className="row">
            <button
              type="button"
              className="btn btn-primary"
              disabled={filtered.length === 0}
              onClick={() =>
                startSession(
                  filtered.map((x) => x.question),
                  {
                    mode: "treino",
                    title: `Revisão de Erros (${filtered.length} questões)`,
                    shuffle: rf.shuffle,
                  }
                )
              }
            >
              Refazer Selecionadas ({filtered.length})
            </button>
          </div>
        </div>

        <div className="row" style={{ marginBottom: "14px" }}>
          <div className="field" style={{ minWidth: "190px" }}>
            <label>Modo de Revisão</label>
            <select
              className="d-select"
              value={rf.mode}
              onChange={(e) =>
                setReviewFilter((prev) => ({
                  ...prev,
                  mode: e.target.value as ReviewFilterState["mode"],
                }))
              }
            >
              <option value="all">Todas as questões já erradas</option>
              <option value="still_wrong">Somente as que continuo errando</option>
              <option value="unreviewed">Ainda não revisadas após o erro</option>
              <option value="recent">Somente as últimas 20 erradas</option>
            </select>
          </div>
          <div className="field" style={{ minWidth: "180px" }}>
            <label>Matéria</label>
            <select
              className="d-select"
              value={rf.materiaId}
              onChange={(e) =>
                setReviewFilter((prev) => ({
                  ...prev,
                  materiaId: e.target.value,
                  diplomaId: "",
                }))
              }
            >
              <option value="">Todas as matérias</option>
              {SUBJECTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ minWidth: "200px" }}>
            <label>Diploma Legal</label>
            <select
              className="d-select"
              value={rf.diplomaId}
              onChange={(e) =>
                setReviewFilter((prev) => ({ ...prev, diplomaId: e.target.value }))
              }
            >
              <option value="">Todas as leis</option>
              {lawsForSubj.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.shortName} — {l.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ width: "110px" }}>
            <label>Art. inicial</label>
            <input
              type="number"
              className="d-input"
              placeholder="Ex: 4"
              value={rf.artStart}
              onChange={(e) => setReviewFilter((prev) => ({ ...prev, artStart: e.target.value }))}
            />
          </div>
          <div className="field" style={{ width: "110px" }}>
            <label>Art. final</label>
            <input
              type="number"
              className="d-input"
              placeholder="Ex: 23"
              value={rf.artEnd}
              onChange={(e) => setReviewFilter((prev) => ({ ...prev, artEnd: e.target.value }))}
            />
          </div>
          <label className="row" style={{ gap: "6px", paddingTop: "18px", fontSize: "13.5px", cursor: "pointer" }}>
            <input
              type="checkbox"
              className="chk"
              checked={rf.shuffle}
              onChange={(e) => setReviewFilter((prev) => ({ ...prev, shuffle: e.target.checked }))}
            />
            Embaralhar
          </label>
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">
            <h3>Nenhuma questão errada neste filtro</h3>
            <p>
              Sempre que você errar uma questão em qualquer treinamento ou simulado, ela aparecerá aqui automaticamente.
            </p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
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
                {filtered.slice(0, 100).map((it) => {
                  const q = it.question;
                  return (
                    <tr key={q.id}>
                      <td>
                        <strong>{q.artigoLabel}</strong>
                        {q.paragrafo && (
                          <>
                            <br />
                            <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                              {q.paragrafo}
                            </span>
                          </>
                        )}
                        {q.inciso && (
                          <>
                            <br />
                            <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                              Inc. {q.inciso}
                            </span>
                          </>
                        )}
                      </td>
                      <td>
                        {q.materia}
                        <br />
                        <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                          {q.diploma}
                        </span>
                      </td>
                      <td style={{ maxWidth: "340px" }}>
                        {q.enunciado.slice(0, 115)}
                        {q.enunciado.length > 115 ? "..." : ""}
                      </td>
                      <td>
                        {it.hitCount}C /{" "}
                        <strong style={{ color: "var(--danger)" }}>{it.errorCount}E</strong> (
                        {it.totalAttempts})
                      </td>
                      <td style={{ fontSize: "12.5px", whiteSpace: "nowrap" }}>
                        {fmtDate(it.lastErrorAt)}
                      </td>
                      <td>
                        {it.lastWasCorrect ? (
                          <span className="tag tag-green">Recuperada</span>
                        ) : (
                          <span className="tag tag-red">Ainda errando</span>
                        )}
                      </td>
                      <td>
                        <div className="row" style={{ gap: "5px", flexWrap: "nowrap" }}>
                          <button
                            type="button"
                            className="btn btn-primary-soft btn-sm"
                            onClick={() => openLawReader(q.diplomaId, [q.artigo])}
                          >
                            Ler
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() =>
                              startSession([q], {
                                mode: "treino",
                                title: `Revisão — ${q.fundamentoRef}`,
                                shuffle: false,
                              })
                            }
                          >
                            Refazer
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}