import { useState } from "react";
import { toast } from "sonner";
import { useDecore } from "@/context/decore-context";
import { DecoreDB } from "@/lib/decore-db";
import { DIFFICULTIES, type Question } from "@/types/decore";

const CAREERS = [
  "Promotor de Justiça",
  "Magistratura",
  "Delegado de Polícia",
  "Analista Judiciário",
  "Defensor Público",
];

export function AIQuestionsView() {
  const {
    lawCatalog,
    ensureLawLoaded,
    allQuestions,
    customQuestions,
    prefs,
    navigate,
    reloadDbCollections,
  } = useDecore();

  const [lawId, setLawId] = useState(lawCatalog[0]?.id ?? "cp");
  const [artStart, setArtStart] = useState("1");
  const [artEnd, setArtEnd] = useState("5");
  const [difficulty, setDifficulty] = useState<string>("Muito difícil");
  const [career, setCareer] = useState(CAREERS[0] ?? "Promotor de Justiça");
  const [qty, setQty] = useState("5");
  const [busy, setBusy] = useState(false);

  const hasApi = Boolean(prefs.aiEndpoint && prefs.aiApiKey && prefs.aiModel);
  const pendingList = customQuestions.filter((q) => q.situacaoValidacao === "pendente");
  const approvedList = customQuestions.filter((q) => q.situacaoValidacao === "aprovada");

  const handleGenerate = async () => {
    const aStart = parseInt(artStart, 10) || 1;
    const aEnd = parseInt(artEnd, 10) || aStart;
    const count = Math.min(10, Math.max(1, parseInt(qty, 10) || 5));

    const law = await ensureLawLoaded(lawId);
    if (!law) {
      toast.error("Não foi possível carregar o texto oficial deste diploma.");
      return;
    }
    const arts = law.articles
      .filter(
        (a) => a.status === "vigente" && a.num >= Math.min(aStart, aEnd) && a.num <= Math.max(aStart, aEnd)
      )
      .slice(0, 12);

    if (arts.length === 0) {
      toast.error("Nenhum artigo vigente encontrado nesse intervalo.");
      return;
    }

    const legalContext = arts
      .map((a) => `[${a.label}]\n${a.text}`)
      .join("\n\n")
      .slice(0, 12000);

    const prompt = `Você é examinador de concursos jurídicos (${career}, nível ${difficulty}). Com base EXCLUSIVAMENTE nos dispositivos oficiais abaixo da ${law.name} (${law.number}), crie ${count} questões inéditas de CERTO ou ERRADO em JSON (array de objetos com campos: artigo, paragrafo, inciso, enunciado, gabarito ("CERTO" ou "ERRADO"), fundamentoTexto, explicacao, pegadinha). Não invente dispositivos. Texto oficial:\n\n${legalContext}`;

    setBusy(true);
    try {
      const resp = await fetch(prefs.aiEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${prefs.aiApiKey}`,
        },
        body: JSON.stringify({
          model: prefs.aiModel,
          messages: [{ role: "user", content: prompt }],
          temperature: 0.4,
        }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content ?? "";
      const match = content.match(/\[[\s\S]*\]/);
      if (!match) throw new Error("A API não retornou um array JSON válido.");
      const parsed = JSON.parse(match[0]) as Array<Record<string, unknown>>;

      let savedCount = 0;
      let rejectedCount = 0;
      const fallbackArt = arts[0];
      if (!fallbackArt) return;

      const pool = [...allQuestions, ...customQuestions];
      for (const item of parsed) {
        const artKey = String(item["artigo"] ?? fallbackArt.key).replace(/[^0-9A-Za-z-]/g, "");
        const artObj = law.articles.find((a) => a.key === artKey) ?? fallbackArt;
        const qObj: Question = {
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
          paragrafo: String(item["paragrafo"] ?? ""),
          inciso: String(item["inciso"] ?? ""),
          alinea: "",
          intervaloTematico: artObj.capitulo || artObj.titulo || "Disposições Gerais",
          enunciado: String(item["enunciado"] ?? "").trim(),
          gabarito: item["gabarito"] === "ERRADO" ? "ERRADO" : "CERTO",
          fundamentoRef: `${law.shortName}, ${artObj.label}`,
          fundamentoTexto: String(item["fundamentoTexto"] ?? artObj.text).trim(),
          explicacao: String(item["explicacao"] ?? "").trim(),
          pegadinha: String(item["pegadinha"] ?? "Elaborada por IA").trim(),
          dificuldade: difficulty,
          carreira: career,
          banca: "Gerada por IA",
          ano: new Date().getFullYear(),
          origem: "Inédita",
          fonte: `Portal do Planalto (${law.url})`,
          versaoLegislativa: law.version,
          dataValidacao: new Date().toISOString().slice(0, 10),
          situacaoValidacao: "pendente",
        };
        const check = DecoreDB.validateQuestionPayload(qObj, pool);
        if (check.valid) {
          await DecoreDB.saveCustomQuestion(qObj);
          pool.push(qObj);
          savedCount++;
        } else {
          rejectedCount++;
        }
      }
      await reloadDbCollections(true);
      toast.success(
        `${savedCount} questão(ões) enviada(s) para conferência (${rejectedCount} bloqueada(s) por validação/duplicidade).`
      );
    } catch (err) {
      toast.error(
        `Erro na chamada da API de IA: ${err instanceof Error ? err.message : "Erro desconhecido"}`
      );
    } finally {
      setBusy(false);
    }
  };

  const handleApprove = async (q: Question) => {
    await DecoreDB.saveCustomQuestion({ ...q, situacaoValidacao: "aprovada" });
    await reloadDbCollections(true);
    toast.success("Questão aprovada e incorporada ao banco validado!");
  };

  const handleReject = async (id: string) => {
    await DecoreDB.deleteCustomQuestion(id);
    await reloadDbCollections(true);
    toast("Questão rejeitada e descartada.");
  };

  return (
    <div className="stack">
      {!hasApi && (
        <div className="d-card d-card-warn">
          <div className="row-between">
            <div>
              <strong>API de IA externa não configurada.</strong>
              <div style={{ fontSize: "13.5px", marginTop: "4px" }}>
                O DECORE A LEI nunca simula uma geração artificial. Para gerar questões inéditas por IA sob demanda sobre artigos selecionados, configure seu endpoint e chave de API em <strong>Configurações</strong> (armazenados apenas localmente no seu navegador).
              </div>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => navigate("configuracoes")}
            >
              Configurar API
            </button>
          </div>
        </div>
      )}

      <div className="d-card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Gerar Questões Inéditas por IA</h3>
            <p className="card-subtitle">
              A IA consulta o texto oficial vigente dos artigos selecionados, elabora assertivas CERTO/ERRADO e envia para sua conferência jurídica
            </p>
          </div>
          <span className={`tag ${hasApi ? "tag-green" : "tag-warn"}`}>
            {hasApi ? `Conectada: ${prefs.aiModel}` : "Aguardando API"}
          </span>
        </div>

        <div className="grid-3" style={{ marginBottom: "14px" }}>
          <div className="field">
            <label>Diploma Legal</label>
            <select className="d-select" value={lawId} onChange={(e) => setLawId(e.target.value)}>
              {lawCatalog.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.subject} — {l.shortName}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Artigo Inicial</label>
            <input
              type="number"
              className="d-input"
              min={1}
              value={artStart}
              onChange={(e) => setArtStart(e.target.value)}
            />
          </div>
          <div className="field">
            <label>Artigo Final</label>
            <input
              type="number"
              className="d-input"
              min={1}
              value={artEnd}
              onChange={(e) => setArtEnd(e.target.value)}
            />
          </div>
          <div className="field">
            <label>Dificuldade</label>
            <select
              className="d-select"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
            >
              {DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Carreira-alvo</label>
            <select className="d-select" value={career} onChange={(e) => setCareer(e.target.value)}>
              {CAREERS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Quantidade de questões (1 a 10)</label>
            <input
              type="number"
              className="d-input"
              min={1}
              max={10}
              value={qty}
              onChange={(e) => setQty(e.target.value)}
            />
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          disabled={!hasApi || busy}
          onClick={() => void handleGenerate()}
        >
          {busy ? "Gerando e validando questões..." : "Gerar Questões com Base na Legislação Oficial"}
        </button>
      </div>

      <div className="d-card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Fila de Conferência Jurídica e Controle de Duplicidade</h3>
            <p className="card-subtitle">
              Questões pendentes não entram no banco validado até sua aprovação explícita ({pendingList.length} pendente(s) · {approvedList.length} aprovada(s))
            </p>
          </div>
        </div>

        {pendingList.length === 0 ? (
          <div style={{ color: "var(--text-muted)", fontSize: "14px" }}>
            Nenhuma questão pendente de aprovação no momento.
          </div>
        ) : (
          <div className="stack">
            {pendingList.map((q) => (
              <div key={q.id} className="d-card d-card-subtle">
                <div className="row-between" style={{ marginBottom: "8px" }}>
                  <strong>
                    {q.fundamentoRef} · {q.dificuldade}
                  </strong>
                  <span className="tag tag-warn">PENDENTE DE APROVAÇÃO</span>
                </div>
                <p style={{ margin: "0 0 8px", fontWeight: 500 }}>{q.enunciado}</p>
                <div style={{ fontSize: "13px", marginBottom: "10px" }}>
                  <strong>Gabarito:</strong> {q.gabarito} · <strong>Explicação:</strong> {q.explicacao}
                </div>
                <div className="row">
                  <button
                    type="button"
                    className="btn btn-success btn-sm"
                    onClick={() => void handleApprove(q)}
                  >
                    Aprovar e Incorporar ao Banco
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-soft btn-sm"
                    onClick={() => void handleReject(q.id)}
                  >
                    Rejeitar e Excluir
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}