import { useDecore } from "@/context/decore-context";
import { fmtPct } from "@/lib/decore-analytics";
import { DIFFICULTIES } from "@/types/decore";

export function StatsView() {
  const { analytics, lawCatalog, qByLaw } = useDecore();
  const ov = analytics.overview;

  return (
    <div className="stack">
      <div className="grid-3">
        <div className="kpi-card accent-blue">
          <span className="kpi-label">1ª Tentativa (Domínio Real)</span>
          <span className="kpi-value">{fmtPct(ov.firstAttemptRate)}</span>
          <span className="kpi-meta">{ov.firstAttemptTotal} questões inéditas respondidas</span>
        </div>
        <div className="kpi-card accent-green">
          <span className="kpi-label">Revisões (Retenção)</span>
          <span className="kpi-value">{fmtPct(ov.revisionRate)}</span>
          <span className="kpi-meta">{ov.revisionTotal} revisões realizadas</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Consolidado Geral</span>
          <span className="kpi-value">{fmtPct(ov.overallRate)}</span>
          <span className="kpi-meta">{ov.totalAttempts} respostas totais no histórico</span>
        </div>
      </div>

      <div className="grid-2">
        <div className="d-card">
          <div className="card-header">
            <h3 className="card-title">Desempenho por Dificuldade</h3>
          </div>
          <div className="bar-chart">
            {DIFFICULTIES.map((d) => {
              const st = analytics.difficulties.find((x) => x.name === d);
              return (
                <div key={d} className="bar-row">
                  <div className="bar-row-head">
                    <span>{d}</span>
                    <span>{st ? `${st.rate}% (${st.hits}/${st.total})` : "Sem dados"}</span>
                  </div>
                  <div className="progress-track">
                    <div
                      className={`progress-fill ${
                        st && (st.rate ?? 0) >= 80
                          ? "green"
                          : st && (st.rate ?? 0) < 70
                            ? "red"
                            : ""
                      }`}
                      style={{ width: `${st?.rate ?? 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="d-card">
          <div className="card-header">
            <h3 className="card-title">Evolução nos Últimos Dias</h3>
          </div>
          {analytics.dailyEvolution.length === 0 ? (
            <p style={{ color: "var(--text-muted)" }}>
              Resolva questões para visualizar sua curva diária.
            </p>
          ) : (
            <div className="bar-chart">
              {analytics.dailyEvolution.map((d) => (
                <div key={d.day} className="bar-row">
                  <div className="bar-row-head">
                    <span>{d.day.split("-").reverse().join("/")}</span>
                    <span>
                      {d.rate}% ({d.hits}C / {d.errors}E)
                    </span>
                  </div>
                  <div className="progress-track">
                    <div
                      className={`progress-fill ${
                        (d.rate ?? 0) >= 80 ? "green" : (d.rate ?? 0) < 70 ? "red" : ""
                      }`}
                      style={{ width: `${d.rate ?? 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="d-card">
        <div className="card-header">
          <h3 className="card-title">Cobertura do Banco Validado por Diploma Legal</h3>
        </div>
        <div className="table-wrap">
          <table className="data-table">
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
              {lawCatalog.map((l) => {
                const bankCnt = qByLaw.get(l.id) ?? 0;
                const st = analytics.laws.find((x) => x.id === l.id);
                return (
                  <tr key={l.id}>
                    <td>
                      <strong>{l.name}</strong> ({l.number})
                    </td>
                    <td>{l.subject}</td>
                    <td>{bankCnt}</td>
                    <td>{st ? `${st.total} (${st.uniqueCount} únicas)` : "0"}</td>
                    <td>{st ? <strong>{st.rate}%</strong> : "—"}</td>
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