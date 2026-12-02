import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { useDecore } from "@/context/decore-context";
import { shuffleArray } from "@/lib/decore-analytics";

export function DecoreModals() {
  const {
    lawCatalog,
    lawsById,
    ensureLawLoaded,
    lawReaderModal,
    closeLawReader,
    saveSessionModal,
    closeSaveSessionModal,
    simuladoModal,
    closeSimuladoConfigModal,
    startArticleTraining,
    saveSession,
    startSession,
  } = useDecore();

  const [vmLawId, setVmLawId] = useState("cpp");
  const [vmSearch, setVmSearch] = useState("");
  const [sessionName, setSessionName] = useState("");
  const [simQty, setSimQty] = useState("20");

  useEffect(() => {
    if (lawReaderModal?.mode === "browser") {
      setVmLawId(lawReaderModal.initialLawId);
      setVmSearch("");
      void ensureLawLoaded(lawReaderModal.initialLawId);
    } else if (lawReaderModal?.mode === "articles") {
      void ensureLawLoaded(lawReaderModal.lawId);
    }
  }, [lawReaderModal, ensureLawLoaded]);

  useEffect(() => {
    if (lawReaderModal?.mode === "browser" && vmLawId && !lawsById[vmLawId]) {
      void ensureLawLoaded(vmLawId);
    }
  }, [lawReaderModal, vmLawId, lawsById, ensureLawLoaded]);

  useEffect(() => {
    if (saveSessionModal) {
      setSessionName(`${saveSessionModal.defaultPrefix} — Sessão Personalizada`);
    }
  }, [saveSessionModal]);

  useEffect(() => {
    if (simuladoModal) {
      setSimQty(String(Math.min(20, simuladoModal.questions.length)));
    }
  }, [simuladoModal]);

  const renderLawReader = () => {
    if (!lawReaderModal) return null;

    if (lawReaderModal.mode === "articles") {
      const law = lawsById[lawReaderModal.lawId];
      const keySet = new Set(lawReaderModal.artKeys.map(String));
      const arts = law
        ? lawReaderModal.artKeys.length
          ? law.articles.filter((a) => keySet.has(String(a.key)))
          : law.articles.slice(0, 30)
        : [];

      return (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeLawReader();
          }}
        >
          <div className="modal-dialog modal-lg">
            <div className="modal-header">
              <div>
                <span className="modal-kicker">
                  {law ? `${law.subject.toUpperCase()} · ${law.number}` : "LEGISLAÇÃO OFICIAL"}
                </span>
                <h2 className="modal-title">
                  {law
                    ? `${law.name}${lawReaderModal.artKeys.length ? ` (${arts.map((a) => a.label).join(", ")})` : ""}`
                    : "Carregando diploma..."}
                </h2>
              </div>
              <button type="button" className="icon-btn" aria-label="Fechar leitor" onClick={closeLawReader}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              {!law ? (
                <div className="loading-screen" style={{ minHeight: "180px" }}>
                  <div className="spinner" />
                  <p>Carregando texto oficial...</p>
                </div>
              ) : (
                <>
                  {arts.map((a) => (
                    <div key={a.key} className="law-article-box">
                      <h4>
                        {a.label}{" "}
                        {(a.capitulo || a.titulo) && (
                          <span style={{ fontWeight: 500, color: "var(--text-muted)" }}>
                            — {a.capitulo || a.titulo}
                          </span>
                        )}
                      </h4>
                      <pre>{a.text}</pre>
                    </div>
                  ))}
                  <div style={{ fontSize: "12px", color: "var(--text-muted)", marginTop: "8px" }}>
                    Fonte oficial:{" "}
                    <a href={law.url} target="_blank" rel="noopener noreferrer">
                      {law.url}
                    </a>{" "}
                    · {law.version}
                  </div>
                </>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={closeLawReader}>
                Fechar
              </button>
              {law && lawReaderModal.artKeys.length > 0 && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    closeLawReader();
                    startArticleTraining(
                      law.id,
                      lawReaderModal.artKeys,
                      `Treino Pós-Leitura — ${law.shortName}`
                    );
                  }}
                >
                  TREINAR ESSES ARTIGOS
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    const law = lawsById[vmLawId];
    const q = vmSearch.trim().toLowerCase();
    const matches = law
      ? (q
          ? law.articles.filter(
              (a) =>
                a.key.toLowerCase() === q ||
                a.label.toLowerCase().includes(q) ||
                a.text.toLowerCase().includes(q)
            )
          : law.articles
        ).slice(0, 25)
      : [];

    return (
      <div
        className="modal-backdrop"
        onClick={(e) => {
          if (e.target === e.currentTarget) closeLawReader();
        }}
      >
        <div className="modal-dialog modal-lg">
          <div className="modal-header">
            <div>
              <span className="modal-kicker">VADE MECUM OFICIAL LOCAL — PORTAL DO PLANALTO</span>
              <h2 className="modal-title">Consultar Legislação Oficial</h2>
            </div>
            <button type="button" className="icon-btn" aria-label="Fechar leitor" onClick={closeLawReader}>
              <X size={18} />
            </button>
          </div>
          <div className="modal-body">
            <div className="row" style={{ marginBottom: "14px" }}>
              <select
                className="d-select"
                style={{ flex: 1 }}
                value={vmLawId}
                onChange={(e) => setVmLawId(e.target.value)}
              >
                {lawCatalog.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.subject} — {l.name} ({l.number})
                  </option>
                ))}
              </select>
              <input
                type="text"
                className="d-input"
                placeholder="Buscar nº do artigo ou termo..."
                style={{ width: "240px" }}
                value={vmSearch}
                onChange={(e) => setVmSearch(e.target.value)}
              />
            </div>
            {!law ? (
              <div className="loading-screen" style={{ minHeight: "160px" }}>
                <div className="spinner" />
                <p>Carregando diploma...</p>
              </div>
            ) : matches.length === 0 ? (
              <p style={{ color: "var(--text-muted)" }}>Nenhum artigo encontrado.</p>
            ) : (
              matches.map((a) => (
                <div key={a.key} className="law-article-box">
                  <div className="row-between" style={{ marginBottom: "6px" }}>
                    <h4 style={{ margin: 0 }}>{a.label}</h4>
                    <button
                      type="button"
                      className="btn btn-primary-soft btn-sm"
                      onClick={() => {
                        closeLawReader();
                        startArticleTraining(vmLawId, [a.key]);
                      }}
                    >
                      Treinar este artigo
                    </button>
                  </div>
                  <pre>{a.text}</pre>
                </div>
              ))
            )}
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={closeLawReader}>
              Fechar
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderSaveSession = () => {
    if (!saveSessionModal) return null;
    const handleSave = async () => {
      const trimmed = sessionName.trim();
      if (!trimmed) {
        toast.error("Informe um nome para a sessão.");
        return;
      }
      await saveSession(saveSessionModal.config, trimmed);
      closeSaveSessionModal();
    };
    return (
      <div
        className="modal-backdrop"
        onClick={(e) => {
          if (e.target === e.currentTarget) closeSaveSessionModal();
        }}
      >
        <div className="modal-dialog">
          <div className="modal-header">
            <h2 className="modal-title">Salvar Treinamento Personalizado</h2>
            <button type="button" className="icon-btn" aria-label="Fechar" onClick={closeSaveSessionModal}>
              <X size={18} />
            </button>
          </div>
          <div className="modal-body">
            <div className="field">
              <label htmlFor="inpSessionName">Nome do Treinamento</label>
              <input
                id="inpSessionName"
                type="text"
                className="d-input"
                placeholder={`Ex: ${saveSessionModal.defaultPrefix} — Inquérito Policial (Arts. 4º a 23)`}
                value={sessionName}
                onChange={(e) => setSessionName(e.target.value)}
              />
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={closeSaveSessionModal}>
              Cancelar
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void handleSave()}>
              Salvar Sessão
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderSimuladoConfig = () => {
    if (!simuladoModal) return null;
    const maxQ = simuladoModal.questions.length;
    const defQ = Math.min(20, maxQ);
    const handleStart = () => {
      const parsed = parseInt(simQty, 10);
      const qty = Math.min(maxQ, Math.max(1, Number.isNaN(parsed) ? defQ : parsed));
      const picked = shuffleArray(simuladoModal.questions).slice(0, qty);
      closeSimuladoConfigModal();
      startSession(picked, {
        mode: "simulado",
        title: `Simulado (${qty} questões)`,
        shuffle: false,
        config: simuladoModal.config,
      });
    };
    return (
      <div
        className="modal-backdrop"
        onClick={(e) => {
          if (e.target === e.currentTarget) closeSimuladoConfigModal();
        }}
      >
        <div className="modal-dialog">
          <div className="modal-header">
            <h2 className="modal-title">Configurar Modo Simulado</h2>
            <button type="button" className="icon-btn" aria-label="Fechar" onClick={closeSimuladoConfigModal}>
              <X size={18} />
            </button>
          </div>
          <div className="modal-body">
            <p style={{ margin: "0 0 14px", color: "var(--text-secondary)" }}>
              No Modo Simulado, o gabarito só é exibido ao finalizar. Você pode avançar, voltar e marcar questões para revisão.
            </p>
            <div className="field">
              <label htmlFor="inpSimQty">Quantidade de questões (disponíveis: {maxQ})</label>
              <input
                id="inpSimQty"
                type="number"
                className="d-input"
                min={1}
                max={maxQ}
                value={simQty}
                onChange={(e) => setSimQty(e.target.value)}
              />
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={closeSimuladoConfigModal}>
              Cancelar
            </button>
            <button type="button" className="btn btn-primary" onClick={handleStart}>
              Iniciar Simulado
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      {renderLawReader()}
      {renderSaveSession()}
      {renderSimuladoConfig()}
    </>
  );
}