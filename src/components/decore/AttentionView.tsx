import { toast } from "sonner";
import { useDecore } from "@/context/decore-context";
import { fmtPct } from "@/lib/decore-analytics";

export function AttentionView() {
  const {
    analytics,
    lawCatalog,
    navigate,
    openLawReader,
    startArticleTraining,
    startSession,
  } = useDecore();

  const ov = analytics.overview;

  if (ov.totalAttempts === 0) {
    return (
      <div className="empty-state">
        <h3>Seu Mapa de Desempenho ainda está aguardando dados reais</h3>
        <p style={{ maxWidth: "560px", margin: "0 auto 18px" }}>
          O DECORE A LEI nunca exibe estatísticas fictícias. Assim que você responder às suas primeiras questões, o sistema identificará automaticamente os artigos, parágrafos e incisos que exigem nova leitura.
        </p>
        <button type="button" className="btn btn-primary btn-lg" onClick={() => navigate("artigos")}>
          Selecionar Artigos e Começar
        </button>
      </div>
    );
  }

  const diffDelta =
    ov.recent7Rate !== null && ov.prev7Rate !== null ? ov.recent7Rate - ov.prev7Rate : null;

  return (
    <div className="stack">
      <div className="grid-4">
        <div className="kpi-card accent-red">
          <span className="kpi-label">Dispositivos Críticos</span>
          <span className="kpi-value">
            {analytics.articles.filter((a) => a.status === "CRÍTICO").length}
          </span>
          <span className="kpi-meta">Abaixo de 70% (amostra confirmada)</span>
        </div>
        <div className="kpi-card accent-warn">
          <span className="kpi-label">Em Atenção</span>
          <span className="kpi-value">
            {analytics.articles.filter((a) => a.status === "ATENÇÃO").length}
          </span>
          <span className="kpi-meta">70–79% ou erro em amostra inicial</span>
        </div>
        <div className="kpi-card accent-green">
          <span className="kpi-label">Dominados</span>
          <span className="kpi-value">
            {analytics.articles.filter((a) => a.status === "DOMINADO").length}
          </span>
          <span className="kpi-meta">≥ 85% confirmado (≥ 3 resp.)</span>
        </div>
        <div className="kpi-card accent-blue">
          <span className="kpi-label">Últimos 7 dias</span>
          <span className="kpi-value">{fmtPct(ov.recent7Rate)}</span>
          <span className="kpi-meta">
            {diffDelta !== null
              ? `${diffDelta >= 0 ? "+" : ""}${diffDelta}pp vs semana anterior`
              : `${ov.recent7Total} respostas recentes`}
          </span>
        </div>
      </div>

      <div className="stack">
        <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 800 }}>
          Recomendações de Leitura da Legislação
        </h2>
        {analytics.recommendations.length === 0 ? (
          <div className="d-card d-card-success">
            <strong>Excelente desempenho!</strong> Nenhum dispositivo está em faixa de atenção ou crítica no momento. Continue resolvendo novos artigos para ampliar sua amostra.
          </div>
        ) : (
          analytics.recommendations.map((rg, idx) => {
            const artKeys = rg.articles.map((a) => a.artigo || "").filter(Boolean);
            return (
              <div
                key={`${rg.diplomaId}-${rg.intervaloTematico}-${idx}`}
                className={`recommendation-card ${rg.hasCritical ? "" : "level-warn"}`}
              >
                <div className="row-between">
                  <div>
                    <span className={`tag ${rg.hasCritical ? "tag-red" : "tag-warn"}`}>
                      VOCÊ PRECISA REVISAR
                    </span>
                    <div style={{ fontSize: "13px", color: "var(--text-muted)", marginTop: "6px" }}>
                      {rg.materia} › <strong>{rg.diploma}</strong> › {rg.intervaloTematico}
                    </div>
                  </div>
                  <span className={`status-badge status-${rg.hasCritical ? "CRÍTICO" : "ATENÇÃO"}`}>
                    {rg.hasCritical ? "CRÍTICO" : "ATENÇÃO"}
                  </span>
                </div>

                <div className="row" style={{ gap: "8px" }}>
                  {rg.articles.map((a) => (
                    <span
                      key={a.key}
                      className={`tag ${a.status === "CRÍTICO" ? "tag-red" : "tag-warn"}`}
                    >
                      {a.artigoLabel} — {a.rate}% ({a.hits}/{a.total} ·{" "}
                      {a.confirmed ? "confirmado" : "amostra inicial"})
                    </span>
                  ))}
                </div>

                <div
                  style={{
                    background: "var(--bg-subtle)",
                    padding: "12px 15px",
                    borderRadius: "var(--d-radius-sm)",
                    fontSize: "14px",
                  }}
                >
                  <strong>Recomendação do sistema:</strong> {rg.summaryText}
                </div>

                <div className="row">
                  <button
                    type="button"
                    className="btn btn-primary-soft btn-sm"
                    onClick={() => openLawReader(rg.diplomaId, artKeys)}
                  >
                    LER OS DISPOSITIVOS
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() =>
                      startArticleTraining(rg.diplomaId, artKeys, `Reforço — ${rg.diploma}`)
                    }
                  >
                    TREINAR ESSES ARTIGOS
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-soft btn-sm"
                    onClick={() => {
                      const artSet = new Set(artKeys.map(String));
                      const wrongQs = analytics.wrongSummary.items
                        .filter(
                          (w) =>
                            w.question.diplomaId === rg.diplomaId &&
                            artSet.has(String(w.question.artigo))
                        )
                        .map((w) => w.question);
                      if (wrongQs.length === 0) {
                        toast.error("Sem questões erradas nesse grupo.");
                        return;
                      }
                      startSession(wrongQs, {
                        mode: "treino",
                        title: `Refazer Erradas — ${rg.diploma}`,
                        shuffle: true,
                      });
                    }}
                  >
                    REFAZER QUESTÕES ERRADAS
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="grid-2">
        <div className="d-card">
          <div className="card-header">
            <h3 className="card-title">Matérias por Aproveitamento</h3>
          </div>
          <div className="bar-chart">
            {analytics.subjects.map((s) => (
              <div key={s.id} className="bar-row">
                <div className="bar-row-head">
                  <span>{s.name}</span>
                  <span>
                    {s.rate}% ({s.hits}/{s.total}) · 1ª tent.: {fmtPct(s.firstRate)}
                  </span>
                </div>
                <div className="progress-track">
                  <div
                    className={`progress-fill ${
                      (s.rate ?? 0) >= 85 ? "green" : (s.rate ?? 0) < 70 ? "red" : ""
                    }`}
                    style={{ width: `${s.rate ?? 0}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="d-card">
          <div className="card-header">
            <h3 className="card-title">Diplomas Legais com Pior Desempenho</h3>
          </div>
          <div className="bar-chart">
            {analytics.laws.slice(0, 7).map((l) => (
              <div key={l.id} className="bar-row">
                <div className="bar-row-head">
                  <span>{l.name}</span>
                  <span>
                    {l.rate}% ({l.hits}/{l.total})
                  </span>
                </div>
                <div className="progress-track">
                  <div
                    className={`progress-fill ${
                      (l.rate ?? 0) >= 85 ? "green" : (l.rate ?? 0) < 70 ? "red" : ""
                    }`}
                    style={{ width: `${l.rate ?? 0}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="d-card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Ranking Completo de Dispositivos Estudados</h3>
            <p className="card-subtitle">
              Ordenado por prioridade de atenção — considera aproveitamento, amostra mínima, questões únicas e recência dos erros
            </p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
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
              {analytics.articles.slice(0, 60).map((a) => {
                const meta = lawCatalog.find((l) => l.id === a.diplomaId);
                return (
                  <tr key={a.key}>
                    <td>
                      <strong>
                        {meta?.shortName ?? a.diploma} — {a.artigoLabel}
                      </strong>
                    </td>
                    <td>{a.materia}</td>
                    <td>
                      <strong>{a.rate}%</strong> ({a.hits}/{a.total})
                    </td>
                    <td>
                      {a.uniqueCount} q. únicas · {a.errors} erro(s)
                    </td>
                    <td>
                      <span className={`status-badge status-${a.css}`}>{a.status}</span>
                    </td>
                    <td style={{ fontSize: "12.5px", color: "var(--text-secondary)" }}>
                      {a.note ?? ""}
                    </td>
                    <td>
                      <div className="row" style={{ gap: "5px", flexWrap: "nowrap" }}>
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
                          onClick={() => startArticleTraining(a.diplomaId || "", [a.artigo || ""])}
                        >
                          Treinar
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}