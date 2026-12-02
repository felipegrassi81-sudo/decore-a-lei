import { useMemo, useState } from "react";
import { ChevronRight, Eye } from "lucide-react";
import { toast } from "sonner";
import { useDecore } from "@/context/decore-context";
import { DIFFICULTIES, ORIGINS, SUBJECTS, type SessionConfig } from "@/types/decore";

export function ArticleSelectorView() {
  const {
    lawCatalog,
    lawsById,
    ensureLawLoaded,
    allQuestions,
    qByLawAndArt,
    qByLaw,
    selector,
    setSelector,
    getFilteredQuestionsForSelector,
    startSession,
    openLawReader,
    openSaveSessionModal,
    openSimuladoConfigModal,
  } = useDecore();

  const [artStartInput, setArtStartInput] = useState("");
  const [artEndInput, setArtEndInput] = useState("");

  const subjectLaws = useMemo(
    () => lawCatalog.filter((l) => l.subjectId === selector.subjectId),
    [lawCatalog, selector.subjectId]
  );

  const activeLawId = subjectLaws.some((l) => l.id === selector.lawId)
    ? selector.lawId
    : (subjectLaws[0]?.id ?? selector.lawId);

  const currentLaw = lawsById[activeLawId];
  const currentLawMeta = lawCatalog.find((l) => l.id === activeLawId);
  const subjectObj = SUBJECTS.find((s) => s.id === selector.subjectId);

  const matchingQuestions = useMemo(
    () => getFilteredQuestionsForSelector({ ...selector, lawId: activeLawId }),
    [getFilteredQuestionsForSelector, selector, activeLawId]
  );

  const allCarreiras = useMemo(
    () => [...new Set(allQuestions.map((q) => q.carreira).filter(Boolean))].sort(),
    [allQuestions]
  );
  const allBancas = useMemo(
    () => [...new Set(allQuestions.map((q) => q.banca).filter(Boolean))].sort(),
    [allQuestions]
  );

  const artByKey = useMemo(() => {
    const map = new Map<string, NonNullable<typeof currentLaw>["articles"][number]>();
    if (currentLaw) {
      for (const a of currentLaw.articles) map.set(a.key, a);
    }
    return map;
  }, [currentLaw]);

  const totalSelectedArts = selector.selectedArticles.size;
  const selectedLabel =
    totalSelectedArts > 0
      ? `${totalSelectedArts} artigo(s) selecionado(s)`
      : `Toda a lei (${currentLawMeta?.vigenteCount ?? 0} vigentes)`;

  const buildCurrentConfig = (): SessionConfig => ({
    subjectId: selector.subjectId,
    lawId: activeLawId,
    selectedArticles: [...selector.selectedArticles],
    customRanges: [...selector.customRanges],
    difficulties: [...selector.difficulties],
    carreira: selector.carreira,
    banca: selector.banca,
    origem: selector.origem,
    onlyUnanswered: selector.onlyUnanswered,
    onlyWrong: selector.onlyWrong,
    shuffle: selector.shuffle,
  });

  const handleSelectSubject = (subjId: string) => {
    const firstLaw = lawCatalog.find((l) => l.subjectId === subjId);
    const nextLawId = firstLaw?.id ?? selector.lawId;
    if (nextLawId) void ensureLawLoaded(nextLawId);
    setSelector((prev) => ({
      ...prev,
      subjectId: subjId,
      lawId: nextLawId,
      expandedGroups: new Set(["grp-1", "grp-2"]),
      searchArticle: "",
    }));
  };

  const handleSelectLaw = (lid: string) => {
    void ensureLawLoaded(lid);
    setSelector((prev) => ({
      ...prev,
      lawId: lid,
      expandedGroups: new Set(["grp-1", "grp-2"]),
      searchArticle: "",
    }));
  };

  const handleAddRange = () => {
    if (!currentLaw) return;
    const sVal = parseInt(artStartInput, 10);
    const eVal = parseInt(artEndInput || artStartInput, 10);
    if (Number.isNaN(sVal) || sVal < 1) {
      toast.error("Informe pelo menos o artigo inicial.");
      return;
    }
    const start = Math.min(sVal, Number.isNaN(eVal) ? sVal : eVal);
    const end = Math.max(sVal, Number.isNaN(eVal) ? sVal : eVal);
    const toAdd: string[] = [];
    for (const a of currentLaw.articles) {
      if (a.status === "vigente" && a.num >= start && a.num <= end) {
        toAdd.push(`${currentLaw.id}|${a.key}`);
      }
    }
    if (toAdd.length === 0) {
      toast.error(`Nenhum artigo vigente encontrado entre ${start} e ${end} nesta lei.`);
      return;
    }
    setSelector((prev) => {
      const nextSet = new Set(prev.selectedArticles);
      for (const fk of toAdd) nextSet.add(fk);
      return {
        ...prev,
        selectedArticles: nextSet,
        customRanges: [
          ...prev.customRanges,
          {
            lawId: currentLaw.id,
            start,
            end,
            label: start === end ? `Art. ${start}` : `Arts. ${start} a ${end}`,
          },
        ],
      };
    });
    setArtStartInput("");
    setArtEndInput("");
    toast.success(`${toAdd.length} artigo(s) adicionado(s) do intervalo ${start} a ${end}.`);
  };

  const handleRemoveRange = (idx: number) => {
    const r = selector.customRanges[idx];
    if (!r) return;
    const lawObj = lawsById[r.lawId];
    setSelector((prev) => {
      const nextSet = new Set(prev.selectedArticles);
      if (lawObj) {
        for (const a of lawObj.articles) {
          if (a.num >= r.start && a.num <= r.end) {
            nextSet.delete(`${r.lawId}|${a.key}`);
          }
        }
      }
      return {
        ...prev,
        selectedArticles: nextSet,
        customRanges: prev.customRanges.filter((_, i) => i !== idx),
      };
    });
  };

  const query = selector.searchArticle.trim().toLowerCase();

  return (
    <>
      <div className="selector-sticky-bar">
        <div className="sticky-metrics">
          <div className="sticky-metric">
            <span className="sticky-metric-label">Matéria</span>
            <span className="sticky-metric-val">{subjectObj?.name ?? ""}</span>
          </div>
          <div className="sticky-metric">
            <span className="sticky-metric-label">Diploma Legal</span>
            <span className="sticky-metric-val">{currentLawMeta?.shortName ?? ""}</span>
          </div>
          <div className="sticky-metric">
            <span className="sticky-metric-label">Dispositivos</span>
            <span className="sticky-metric-val">{selectedLabel}</span>
          </div>
          <div className="sticky-metric">
            <span className="sticky-metric-label">Questões Disponíveis</span>
            <span className="sticky-metric-val sticky-metric-accent">
              {matchingQuestions.length.toLocaleString("pt-BR")}
            </span>
          </div>
        </div>
        <div className="row">
          {totalSelectedArts > 0 && (
            <button
              type="button"
              className="btn btn-sm btn-hero-glass"
              onClick={() =>
                setSelector((prev) => ({
                  ...prev,
                  selectedArticles: new Set(),
                  customRanges: [],
                }))
              }
            >
              Limpar seleção
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm btn-hero-glass"
            onClick={() => openSaveSessionModal(buildCurrentConfig(), currentLawMeta?.shortName ?? "")}
          >
            Salvar Sessão
          </button>
          <button
            type="button"
            className="btn btn-sm btn-hero-glass"
            disabled={matchingQuestions.length === 0}
            onClick={() => openSimuladoConfigModal(matchingQuestions, buildCurrentConfig())}
          >
            Modo Simulado
          </button>
          <button
            type="button"
            className="btn btn-lg btn-hero-solid"
            disabled={matchingQuestions.length === 0}
            onClick={() => {
              const cfg = buildCurrentConfig();
              const title =
                selector.selectedArticles.size > 0
                  ? `${currentLawMeta?.shortName ?? ""} — ${selector.selectedArticles.size} artigo(s) selecionado(s)`
                  : `${currentLawMeta?.name ?? subjectObj?.name ?? "Treinamento"}`;
              startSession(matchingQuestions, {
                mode: "treino",
                title,
                shuffle: selector.shuffle,
                config: cfg,
              });
            }}
          >
            INICIAR TREINAMENTO ({matchingQuestions.length})
          </button>
        </div>
      </div>

      <div className="stack">
        <div className="d-card">
          <div className="card-header" style={{ marginBottom: "12px" }}>
            <div>
              <h3 className="card-title">1. Selecione a Matéria</h3>
              <p className="card-subtitle">Escolha a disciplina para visualizar seus diplomas legais oficiais</p>
            </div>
          </div>
          <div className="subject-tabs">
            {SUBJECTS.map((s) => {
              const cnt = allQuestions.filter((q) => q.materiaId === s.id).length;
              return (
                <button
                  key={s.id}
                  type="button"
                  className={`subject-tab ${selector.subjectId === s.id ? "active" : ""}`}
                  onClick={() => handleSelectSubject(s.id)}
                >
                  {s.name} <span style={{ opacity: 0.75, fontSize: "12px" }}>({cnt})</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="d-card">
          <div className="card-header" style={{ marginBottom: "12px" }}>
            <div>
              <h3 className="card-title">2. Selecione o Diploma Legal</h3>
              <p className="card-subtitle">
                Estrutura oficial extraída do Portal do Planalto (compilação vigente em 01/12/2026)
              </p>
            </div>
          </div>
          <div className="diploma-grid">
            {subjectLaws.map((l) => {
              const qCnt = qByLaw.get(l.id) ?? 0;
              const selInLaw = [...selector.selectedArticles].filter((k) =>
                k.startsWith(`${l.id}|`)
              ).length;
              return (
                <button
                  key={l.id}
                  type="button"
                  className={`diploma-card ${activeLawId === l.id ? "active" : ""}`}
                  onClick={() => handleSelectLaw(l.id)}
                >
                  <div className="diploma-card-top">
                    <span className="diploma-short">{l.shortName}</span>
                    <span className={`tag ${selInLaw > 0 ? "tag-blue" : "tag-muted"}`}>
                      {selInLaw > 0 ? `${selInLaw} arts. marc.` : `${qCnt} questões`}
                    </span>
                  </div>
                  <div className="diploma-name">{l.name}</div>
                  <div className="diploma-meta">
                    {l.number} · {l.totalArticles} artigos ({l.groupCount} grupos)
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="d-card">
          <div className="card-header">
            <div>
              <h3 className="card-title">
                3. Estrutura Real da Lei e Seleção de Artigos — {currentLawMeta?.name ?? ""}
              </h3>
              <p className="card-subtitle">
                {currentLawMeta?.number ?? ""} · Marque grupos completos, artigos individuais ou adicione múltiplos intervalos personalizados
              </p>
            </div>
            <div className="row">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  if (!currentLaw) return;
                  setSelector((prev) => ({
                    ...prev,
                    expandedGroups: new Set(currentLaw.groups.map((g) => g.id)),
                  }));
                }}
              >
                Expandir todos
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSelector((prev) => ({ ...prev, expandedGroups: new Set() }))}
              >
                Recolher todos
              </button>
              <button
                type="button"
                className="btn btn-primary-soft btn-sm"
                onClick={() => {
                  if (!currentLaw) return;
                  setSelector((prev) => {
                    const next = new Set(prev.selectedArticles);
                    for (const a of currentLaw.articles) {
                      if (a.status === "vigente") next.add(`${currentLaw.id}|${a.key}`);
                    }
                    return { ...prev, selectedArticles: next };
                  });
                }}
              >
                Selecionar toda esta lei
              </button>
            </div>
          </div>

          <div className="range-builder" style={{ marginBottom: "18px" }}>
            <div className="row-between">
              <div style={{ fontWeight: 700, fontSize: "13.5px" }}>
                Seleção por Intervalo Personalizado (combinável com outros intervalos)
              </div>
              <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                Ex: Arts. 4 a 20, depois Arts. 24 a 28, depois Arts. 574 a 592
              </span>
            </div>
            <div className="row">
              <div className="field" style={{ width: "130px" }}>
                <label htmlFor="inpArtStart">Artigo inicial</label>
                <input
                  id="inpArtStart"
                  type="number"
                  className="d-input"
                  min={1}
                  placeholder="Ex: 4"
                  value={artStartInput}
                  onChange={(e) => setArtStartInput(e.target.value)}
                />
              </div>
              <div className="field" style={{ width: "130px" }}>
                <label htmlFor="inpArtEnd">Artigo final</label>
                <input
                  id="inpArtEnd"
                  type="number"
                  className="d-input"
                  min={1}
                  placeholder="Ex: 20"
                  value={artEndInput}
                  onChange={(e) => setArtEndInput(e.target.value)}
                />
              </div>
              <div className="field" style={{ justifyContent: "flex-end" }}>
                <label>&nbsp;</label>
                <button type="button" className="btn btn-primary" onClick={handleAddRange}>
                  + Adicionar Intervalo
                </button>
              </div>
              <div className="field" style={{ flex: 1, minWidth: "220px" }}>
                <label htmlFor="inpSearchArt">Buscar artigo, capítulo ou palavra na lei</label>
                <input
                  id="inpSearchArt"
                  type="text"
                  className="d-input"
                  placeholder="Ex: Art. 10, inquérito, prisão..."
                  value={selector.searchArticle}
                  onChange={(e) =>
                    setSelector((prev) => ({ ...prev, searchArticle: e.target.value }))
                  }
                />
              </div>
            </div>
            {selector.customRanges.length > 0 && (
              <div className="range-chips">
                {selector.customRanges.map((r, idx) => {
                  const meta = lawCatalog.find((l) => l.id === r.lawId);
                  return (
                    <span key={`${r.lawId}-${r.start}-${r.end}-${idx}`} className="range-chip">
                      {meta?.shortName ?? r.lawId}: {r.label}
                      <button type="button" title="Remover intervalo" onClick={() => handleRemoveRange(idx)}>
                        ×
                      </button>
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          <div className="range-builder range-builder-white" style={{ marginBottom: "18px" }}>
            <div style={{ fontWeight: 700, fontSize: "13.5px" }}>
              4. Filtros Complementares (Banca, Carreira, Origem e Dificuldade)
            </div>
            <div className="row">
              <div className="field" style={{ minWidth: "170px" }}>
                <label>Carreira</label>
                <select
                  className="d-select"
                  value={selector.carreira}
                  onChange={(e) => setSelector((prev) => ({ ...prev, carreira: e.target.value }))}
                >
                  <option value="">Todas as carreiras</option>
                  {allCarreiras.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field" style={{ minWidth: "170px" }}>
                <label>Padrão / Banca</label>
                <select
                  className="d-select"
                  value={selector.banca}
                  onChange={(e) => setSelector((prev) => ({ ...prev, banca: e.target.value }))}
                >
                  <option value="">Todos os padrões</option>
                  {allBancas.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field" style={{ minWidth: "150px" }}>
                <label>Origem</label>
                <select
                  className="d-select"
                  value={selector.origem}
                  onChange={(e) => setSelector((prev) => ({ ...prev, origem: e.target.value }))}
                >
                  <option value="">Todas</option>
                  {ORIGINS.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field" style={{ flex: 1, minWidth: "260px" }}>
                <label>Dificuldade</label>
                <div className="row" style={{ gap: "6px", paddingTop: "4px" }}>
                  {DIFFICULTIES.map((d) => (
                    <label
                      key={d}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "5px",
                        fontWeight: 500,
                        fontSize: "13px",
                        cursor: "pointer",
                        background: "var(--bg-subtle)",
                        padding: "5px 10px",
                        borderRadius: "999px",
                      }}
                    >
                      <input
                        type="checkbox"
                        className="chk"
                        checked={selector.difficulties.has(d)}
                        onChange={(e) => {
                          setSelector((prev) => {
                            const next = new Set(prev.difficulties);
                            if (e.target.checked) next.add(d);
                            else next.delete(d);
                            return { ...prev, difficulties: next };
                          });
                        }}
                      />
                      {d}
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div className="row" style={{ gap: "18px" }}>
              <label className="row" style={{ gap: "6px", fontSize: "13.5px", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  className="chk"
                  checked={selector.onlyUnanswered}
                  onChange={(e) =>
                    setSelector((prev) => ({ ...prev, onlyUnanswered: e.target.checked }))
                  }
                />
                Somente ainda não respondidas
              </label>
              <label className="row" style={{ gap: "6px", fontSize: "13.5px", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  className="chk"
                  checked={selector.onlyWrong}
                  onChange={(e) =>
                    setSelector((prev) => ({ ...prev, onlyWrong: e.target.checked }))
                  }
                />
                Somente questões que já errei
              </label>
              <label className="row" style={{ gap: "6px", fontSize: "13.5px", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  className="chk"
                  checked={selector.shuffle}
                  onChange={(e) =>
                    setSelector((prev) => ({ ...prev, shuffle: e.target.checked }))
                  }
                />
                Embaralhar ordem das questões
              </label>
            </div>
          </div>

          <div className="law-tree">
            {!currentLaw ? (
              <div className="loading-screen" style={{ minHeight: "160px" }}>
                <div className="spinner" />
                <p>Carregando estrutura oficial do diploma...</p>
              </div>
            ) : (
              (() => {
                const rendered = currentLaw.groups
                  .map((grp) => {
                    const grpArts = grp.articles
                      .map((k) => artByKey.get(k))
                      .filter((x): x is NonNullable<typeof x> => Boolean(x));
                    const filteredArts = query
                      ? grpArts.filter(
                          (a) =>
                            a.label.toLowerCase().includes(query) ||
                            a.key.toLowerCase().includes(query) ||
                            a.text.toLowerCase().includes(query) ||
                            grp.name.toLowerCase().includes(query)
                        )
                      : grpArts;
                    if (query && filteredArts.length === 0) return null;

                    const selectedInGrp = grp.articles.filter((k) =>
                      selector.selectedArticles.has(`${currentLaw.id}|${k}`)
                    ).length;
                    const vigenteInGrp = grpArts.filter((a) => a.status === "vigente").length;
                    const allSelectedInGrp = vigenteInGrp > 0 && selectedInGrp >= vigenteInGrp;
                    const qCountInGrp = grp.articles.reduce(
                      (acc, k) => acc + (qByLawAndArt.get(`${currentLaw.id}|${k}`) ?? 0),
                      0
                    );
                    const isExpanded = selector.expandedGroups.has(grp.id) || Boolean(query);

                    return (
                      <div
                        key={grp.id}
                        className={`law-group ${isExpanded ? "expanded" : ""} ${selectedInGrp > 0 ? "has-selected" : ""}`}
                      >
                        <div
                          className="law-group-header"
                          onClick={() =>
                            setSelector((prev) => {
                              const next = new Set(prev.expandedGroups);
                              if (next.has(grp.id)) next.delete(grp.id);
                              else next.add(grp.id);
                              return { ...prev, expandedGroups: next };
                            })
                          }
                        >
                          <span className="law-group-chevron">
                            <ChevronRight size={16} />
                          </span>
                          <input
                            type="checkbox"
                            className="chk"
                            checked={allSelectedInGrp}
                            title="Selecionar todos os artigos deste grupo"
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setSelector((prev) => {
                                const next = new Set(prev.selectedArticles);
                                for (const ak of grp.articles) {
                                  const art = artByKey.get(ak);
                                  if (art && art.status !== "vigente") continue;
                                  const fk = `${currentLaw.id}|${ak}`;
                                  if (checked) next.add(fk);
                                  else next.delete(fk);
                                }
                                return { ...prev, selectedArticles: next };
                              });
                            }}
                          />
                          <div className="law-group-info">
                            {grp.parentPath && <div className="law-group-parent">{grp.parentPath}</div>}
                            <div className="law-group-title">
                              {grp.name}
                              <span className="law-group-range">— {grp.rangeLabel}</span>
                            </div>
                          </div>
                          <div className="law-group-stats">
                            {selectedInGrp > 0 && (
                              <span className="tag tag-blue">
                                {selectedInGrp}/{grp.articles.length} marc.
                              </span>
                            )}
                            <span className="tag tag-muted">{qCountInGrp} questões</span>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="law-group-body">
                            <div className="articles-grid">
                              {filteredArts.map((a) => {
                                const fullKey = `${currentLaw.id}|${a.key}`;
                                const checked = selector.selectedArticles.has(fullKey);
                                const qCnt = qByLawAndArt.get(fullKey) ?? 0;
                                const inactive = a.status !== "vigente";
                                return (
                                  <div
                                    key={a.key}
                                    className={`article-item ${checked ? "selected" : ""} ${inactive ? "inactive-law" : ""}`}
                                    onClick={() => {
                                      if (inactive) return;
                                      setSelector((prev) => {
                                        const next = new Set(prev.selectedArticles);
                                        if (next.has(fullKey)) next.delete(fullKey);
                                        else next.add(fullKey);
                                        return { ...prev, selectedArticles: next };
                                      });
                                    }}
                                  >
                                    <div className="article-item-left">
                                      <input
                                        type="checkbox"
                                        className="chk"
                                        checked={checked}
                                        disabled={inactive}
                                        readOnly
                                        tabIndex={-1}
                                      />
                                      <span>{a.label}</span>
                                      {inactive && (
                                        <span
                                          className="tag tag-muted"
                                          style={{ fontSize: "10px", padding: "1px 5px" }}
                                        >
                                          {a.status}
                                        </span>
                                      )}
                                    </div>
                                    <div className="row" style={{ gap: "4px" }}>
                                      <span className="article-q-count" title="Questões disponíveis">
                                        {qCnt}q
                                      </span>
                                      <button
                                        type="button"
                                        className="article-read-btn"
                                        title={`Ler texto oficial do ${a.label}`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openLawReader(currentLaw.id, [a.key]);
                                        }}
                                      >
                                        <Eye size={14} />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                  .filter(Boolean);

                return rendered.length > 0 ? (
                  rendered
                ) : (
                  <div className="empty-state">
                    <p>Nenhum dispositivo encontrado para &ldquo;{selector.searchArticle}&rdquo;.</p>
                  </div>
                );
              })()
            )}
          </div>
        </div>
      </div>
    </>
  );
}