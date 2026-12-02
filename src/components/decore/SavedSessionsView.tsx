import { toast } from "sonner";
import { useDecore } from "@/context/decore-context";
import { fmtDate } from "@/lib/decore-analytics";

export function SavedSessionsView() {
  const {
    sessions,
    lawCatalog,
    navigate,
    launchFromConfig,
    setSelector,
    duplicateSession,
    deleteSession,
  } = useDecore();

  const list = [...sessions].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );

  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <h2 style={{ margin: 0, fontSize: "20px", fontWeight: 800 }}>
            Sessões Personalizadas Salvas
          </h2>
          <p style={{ margin: "4px 0 0", color: "var(--text-muted)" }}>
            Salve combinações de artigos, intervalos, carreiras e dificuldades para treinar ilimitadamente.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => navigate("artigos")}>
          + Criar Nova Sessão
        </button>
      </div>

      {list.length === 0 ? (
        <div className="empty-state">
          <h3>Nenhuma sessão salva ainda</h3>
          <p>
            Vá em <strong>Selecionar Artigos</strong>, escolha os dispositivos desejados e clique em{" "}
            <strong>Salvar Sessão</strong>.
          </p>
          <button type="button" className="btn btn-primary" style={{ marginTop: "14px" }} onClick={() => navigate("artigos")}>
            Ir para Selecionar Artigos
          </button>
        </div>
      ) : (
        <div className="grid-2">
          {list.map((sess) => {
            const law = lawCatalog.find((l) => l.id === sess.lawId);
            const artCnt = (sess.selectedArticles ?? []).length;
            return (
              <div key={sess.id} className="d-card">
                <div className="row-between" style={{ marginBottom: "8px" }}>
                  <h3 className="card-title">{sess.name}</h3>
                  <span className="tag tag-blue">{law?.shortName ?? "Multileis"}</span>
                </div>
                <div style={{ fontSize: "13px", color: "var(--text-secondary)", marginBottom: "14px" }}>
                  <div>
                    <strong>Dispositivos:</strong>{" "}
                    {artCnt > 0 ? `${artCnt} artigo(s) selecionado(s)` : "Toda a lei"}
                  </div>
                  {sess.difficulties && sess.difficulties.length > 0 && (
                    <div>
                      <strong>Dificuldade:</strong> {sess.difficulties.join(", ")}
                    </div>
                  )}
                  {sess.carreira && (
                    <div>
                      <strong>Carreira:</strong> {sess.carreira}
                    </div>
                  )}
                  <div style={{ fontSize: "12px", color: "var(--text-muted)", marginTop: "4px" }}>
                    Atualizada em {fmtDate(sess.updatedAt)}
                  </div>
                </div>
                <div className="row">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => launchFromConfig(sess, "treino", sess.name)}
                  >
                    Iniciar Treino
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary-soft btn-sm"
                    onClick={() => launchFromConfig(sess, "simulado", `Simulado — ${sess.name}`)}
                  >
                    Simulado
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setSelector((prev) => ({
                        ...prev,
                        subjectId: sess.subjectId || prev.subjectId,
                        lawId: sess.lawId || prev.lawId,
                        selectedArticles: new Set(sess.selectedArticles ?? []),
                        customRanges: sess.customRanges ?? [],
                        difficulties: new Set(sess.difficulties ?? []),
                        carreira: sess.carreira ?? "",
                        banca: sess.banca ?? "",
                        origem: sess.origem ?? "",
                      }));
                      navigate("artigos");
                      toast.success(`Filtros de "${sess.name}" carregados para edição.`);
                    }}
                  >
                    Editar Filtros
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => void duplicateSession(sess.id)}
                  >
                    Duplicar
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-soft btn-sm"
                    onClick={() => void deleteSession(sess.id)}
                  >
                    Excluir
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}