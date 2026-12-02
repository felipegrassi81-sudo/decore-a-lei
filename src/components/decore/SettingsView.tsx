import { useState, type ChangeEvent } from "react";
import { BookOpen, Cloud, CloudOff, Leaf, LogOut, Moon, Palette, RefreshCw, Sparkles, Sun } from "lucide-react";
import { toast } from "sonner";
import { useDecore } from "@/context/decore-context";
import { useTheme, type ThemeMode } from "@/context/theme-context";
import { DecoreDB, downloadCSV, downloadJSON } from "@/lib/decore-db";
import type { BackupPayload, Question } from "@/types/decore";

export function SettingsView() {
  const {
    prefs,
    attempts,
    allQuestions,
    customQuestions,
    lawCatalog,
    updatePrefs,
    reloadDbCollections,
    cloudUser,
    syncStatus,
    lastSyncedAt,
    syncNow,
    signOutCloud,
    openAuthModal,
  } = useDecore();

  const { theme, setTheme } = useTheme();
  const [aiEndpoint, setAiEndpoint] = useState(prefs.aiEndpoint);
  const [aiModel, setAiModel] = useState(prefs.aiModel);
  const [aiApiKey, setAiApiKey] = useState(prefs.aiApiKey);

  const handleExportBackup = async () => {
    const data = await DecoreDB.exportBackup();
    downloadJSON(data, `decore-a-lei-backup-${new Date().toISOString().slice(0, 10)}.json`);
    toast.success("Backup completo exportado!");
  };

  const handleExportCsv = () => {
    const rows = attempts.map((a) => ({
      Data: a.timestamp,
      QuestaoID: a.questionId,
      Materia: a.materia,
      Diploma: a.diploma,
      Artigo: a.artigoLabel,
      RespostaUsuario: a.userAnswer,
      Gabarito: a.gabarito,
      Acertou: a.isCorrect ? "SIM" : "NAO",
      Tentativa: a.attemptNumber,
      Modo: a.mode,
    }));
    const ok = downloadCSV(rows, `decore-a-lei-historico-${new Date().toISOString().slice(0, 10)}.csv`);
    if (!ok) toast.error("Sem dados para exportar.");
  };

  const handleImportBackup = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const payload = JSON.parse(await file.text()) as Partial<BackupPayload>;
      const res = await DecoreDB.importBackup(payload, true);
      await reloadDbCollections(true);
      toast.success(
        `Backup mesclado! +${res.addedAttempts} tentativas, ${res.sessions} sessões.`
      );
    } catch (err) {
      toast.error(
        `Erro ao importar backup: ${err instanceof Error ? err.message : "Formato inválido"}`
      );
    } finally {
      e.target.value = "";
    }
  };

  const handleImportQuestions = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const arr = JSON.parse(await file.text()) as unknown;
      if (!Array.isArray(arr)) throw new Error("O arquivo deve conter um array JSON de questões.");
      let ok = 0;
      let rej = 0;
      const pool = [...allQuestions, ...customQuestions];
      for (const rawItem of arr) {
        const item = rawItem as Question;
        const check = DecoreDB.validateQuestionPayload(item, pool);
        if (check.valid) {
          const approved: Question = {
            ...item,
            situacaoValidacao: item.situacaoValidacao || "aprovada",
          };
          await DecoreDB.saveCustomQuestion(approved);
          pool.push(approved);
          ok++;
        } else {
          rej++;
        }
      }
      await reloadDbCollections(true);
      toast.success(
        `Importação concluída: ${ok} aprovada(s), ${rej} rejeitada(s) por validação/duplicidade.`
      );
    } catch (err) {
      toast.error(
        `Erro ao importar questões: ${err instanceof Error ? err.message : "Formato inválido"}`
      );
    } finally {
      e.target.value = "";
    }
  };

  return (
    <div className="stack">
      <div className="d-card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Aparência e Tema</h3>
            <p className="card-subtitle">
              Escolha o modo visual que melhor se adapta ao seu ambiente de estudo.
            </p>
          </div>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: "12px",
          }}
        >
          {(
            [
              {
                id: "light",
                label: "Claro (Padrão)",
                desc: "Visual limpo e iluminado",
                icon: <Sun size={18} />,
              },
              {
                id: "dark",
                label: "Noturno",
                desc: "Conforto visual à noite",
                icon: <Moon size={18} />,
              },
              {
                id: "sepia",
                label: "Sépia (Leitura)",
                desc: "Tom quente estilo papel",
                icon: <BookOpen size={18} />,
              },
              {
                id: "midnight",
                label: "Meia-Noite (OLED)",
                desc: "Preto profundo de alto contraste",
                icon: <Sparkles size={18} />,
              },
              {
                id: "emerald",
                label: "Foco Esmeralda",
                desc: "Verde escuro calmo e elegante",
                icon: <Leaf size={18} />,
              },
              {
                id: "nord",
                label: "Nórdico (Nord)",
                desc: "Azul-acinzentado suave",
                icon: <Palette size={18} />,
              },
            ] as Array<{ id: ThemeMode; label: string; desc: string; icon: JSX.Element }>
          ).map((opt) => {
            const active = theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTheme(opt.id)}
                className={active ? "btn btn-primary" : "btn btn-secondary"}
                style={{
                  justifyContent: "flex-start",
                  textAlign: "left",
                  padding: "12px 14px",
                  height: "auto",
                  gap: "10px",
                }}
              >
                {opt.icon}
                <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                  <span style={{ fontWeight: 600, fontSize: "14px" }}>{opt.label}</span>
                  <span style={{ fontSize: "12px", opacity: 0.8, fontWeight: 400 }}>
                    {opt.desc}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="d-card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Sincronização na Nuvem</h3>
            <p className="card-subtitle">
              {cloudUser
                ? "Seu histórico de questões, erros, favoritos, treinamentos salvos e preferências é sincronizado automaticamente entre dispositivos."
                : "Entre com seu e-mail e senha para salvar seu histórico na nuvem e continuar de onde parou em qualquer dispositivo."}
            </p>
          </div>
          <span
            className={`tag ${
              cloudUser
                ? syncStatus === "error"
                  ? "tag-red"
                  : "tag-green"
                : "tag-neutral"
            }`}
          >
            {cloudUser
              ? syncStatus === "syncing"
                ? "Sincronizando..."
                : syncStatus === "error"
                  ? "Erro de sincronização"
                  : "Conectado"
              : "Somente neste navegador"}
          </span>
        </div>

        {cloudUser ? (
          <div className="stack" style={{ gap: "12px" }}>
            <div className="row" style={{ gap: "10px", fontSize: "14px" }}>
              <Cloud size={18} />
              <strong>{cloudUser.email}</strong>
              {lastSyncedAt && (
                <span style={{ color: "var(--text-muted)", fontSize: "13px" }}>
                  Última sincronização:{" "}
                  {new Date(lastSyncedAt).toLocaleTimeString("pt-BR", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              )}
            </div>
            <div className="row">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void syncNow(false)}
                disabled={syncStatus === "syncing"}
              >
                <RefreshCw size={15} className={syncStatus === "syncing" ? "spin-icon" : ""} />
                <span>{syncStatus === "syncing" ? "Sincronizando..." : "Sincronizar agora"}</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void signOutCloud()}
              >
                <LogOut size={15} />
                <span>Sair da conta</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={openAuthModal}>
              <CloudOff size={16} />
              <span>Entrar ou criar conta na nuvem</span>
            </button>
          </div>
        )}
      </div>

      <div className="d-card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Backup Local, Restauração e Exportação de Dados</h3>
            <p className="card-subtitle">
              Seus dados ficam salvos em IndexedDB no seu navegador. Atualizações nunca apagam seu histórico.
            </p>
          </div>
        </div>
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={() => void handleExportBackup()}>
            Exportar Backup Completo (.json)
          </button>
          <button type="button" className="btn btn-secondary" onClick={handleExportCsv}>
            Exportar Histórico (.csv)
          </button>
          <label className="btn btn-primary-soft" style={{ cursor: "pointer" }}>
            Importar Backup (Mesclar)
            <input
              type="file"
              accept=".json"
              style={{ display: "none" }}
              onChange={(e) => void handleImportBackup(e)}
            />
          </label>
          <label className="btn btn-secondary" style={{ cursor: "pointer" }}>
            Importar Questões (.json)
            <input
              type="file"
              accept=".json"
              style={{ display: "none" }}
              onChange={(e) => void handleImportQuestions(e)}
            />
          </label>
        </div>
      </div>

      <div className="d-card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Integração de IA Externa (Opcional)</h3>
            <p className="card-subtitle">
              Chaves são salvas apenas no LocalStorage do seu navegador e nunca são embutidas no código-fonte nem exportadas em backups.
            </p>
          </div>
        </div>
        <div className="grid-3" style={{ marginBottom: "14px" }}>
          <div className="field">
            <label htmlFor="cfgAiEndpoint">Endpoint (compatível OpenAI Chat Completions)</label>
            <input
              id="cfgAiEndpoint"
              type="url"
              className="d-input"
              placeholder="https://api.openai.com/v1/chat/completions"
              value={aiEndpoint}
              onChange={(e) => setAiEndpoint(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="cfgAiModel">Modelo</label>
            <input
              id="cfgAiModel"
              type="text"
              className="d-input"
              placeholder="Ex: gpt-4o-mini"
              value={aiModel}
              onChange={(e) => setAiModel(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="cfgAiKey">Chave da API (armazenada apenas localmente)</label>
            <input
              id="cfgAiKey"
              type="password"
              className="d-input"
              placeholder="sk-..."
              value={aiApiKey}
              onChange={(e) => setAiApiKey(e.target.value)}
            />
          </div>
        </div>
        <div className="row">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              updatePrefs({
                aiEndpoint: aiEndpoint.trim(),
                aiModel: aiModel.trim(),
                aiApiKey: aiApiKey.trim(),
              });
              toast.success("Configurações salvas localmente!");
            }}
          >
            Salvar Configuração de IA
          </button>
          <label
            className="row"
            style={{ gap: "6px", marginLeft: "12px", fontSize: "13.5px", cursor: "pointer" }}
          >
            <input
              type="checkbox"
              className="chk"
              checked={prefs.keyboardShortcuts !== false}
              onChange={(e) => updatePrefs({ keyboardShortcuts: e.target.checked })}
            />
            Ativar atalhos de teclado (C / E / Enter / Espaço)
          </label>
        </div>
      </div>

      <div className="d-card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Controle de Versões Legislativas (Portal do Planalto)</h3>
            <p className="card-subtitle">
              Acompanhe a data da última conferência oficial de cada diploma e acesse a fonte oficial para verificação de alterações
            </p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Diploma</th>
                <th>Artigos Vigentes</th>
                <th>Revogados / Vetados</th>
                <th>Última Conferência</th>
                <th>Fonte Oficial</th>
              </tr>
            </thead>
            <tbody>
              {lawCatalog.map((l) => (
                <tr key={l.id}>
                  <td>
                    <strong>{l.name}</strong> ({l.number})
                  </td>
                  <td>{l.vigenteCount}</td>
                  <td>
                    {l.revogadoCount} rev. / {l.vetadoCount} vet.
                  </td>
                  <td>
                    <span className="tag tag-green">{l.verifiedAt}</span>
                  </td>
                  <td>
                    <a href={l.url} target="_blank" rel="noopener noreferrer">
                      Abrir no Planalto ↗
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}