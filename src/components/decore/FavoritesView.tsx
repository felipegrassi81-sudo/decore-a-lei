import { useDecore } from "@/context/decore-context";

export function FavoritesView() {
  const { allQuestions, favorites, startSession, openLawReader, toggleFavorite } = useDecore();
  const favQs = allQuestions.filter((q) => favorites.has(q.id));

  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <h2 style={{ margin: 0, fontSize: "20px", fontWeight: 800 }}>
            Questões Favoritas ({favQs.length})
          </h2>
          <p style={{ margin: "4px 0 0", color: "var(--text-muted)" }}>
            Questões salvas para revisão estratégica antes da prova.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          disabled={favQs.length === 0}
          onClick={() =>
            startSession(favQs, { mode: "treino", title: "Treino de Favoritas", shuffle: true })
          }
        >
          Treinar Favoritas ({favQs.length})
        </button>
      </div>

      {favQs.length === 0 ? (
        <div className="empty-state">
          <h3>Nenhuma questão favoritada</h3>
          <p>
            Clique em <strong>☆ Favoritar</strong> durante a resolução de qualquer questão para guardá-la aqui.
          </p>
        </div>
      ) : (
        <div className="stack">
          {favQs.map((q) => (
            <div key={q.id} className="d-card" style={{ padding: "18px 20px" }}>
              <div className="row-between" style={{ marginBottom: "8px" }}>
                <strong>
                  {q.fundamentoRef} · {q.materia}
                </strong>
                <div className="row">
                  <span className="tag tag-blue">{q.dificuldade}</span>
                  <button
                    type="button"
                    className="btn btn-primary-soft btn-sm"
                    onClick={() => openLawReader(q.diplomaId, [q.artigo])}
                  >
                    Ler Artigo
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() =>
                      startSession([q], {
                        mode: "treino",
                        title: `Favorita — ${q.fundamentoRef}`,
                        shuffle: false,
                      })
                    }
                  >
                    Resolver
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-soft btn-sm"
                    onClick={() => void toggleFavorite(q.id)}
                  >
                    Remover
                  </button>
                </div>
              </div>
              <p style={{ margin: 0, color: "var(--text-secondary)" }}>{q.enunciado}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}