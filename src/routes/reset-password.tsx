import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Scale } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Redefinir senha — DECORE A LEI" },
      {
        name: "description",
        content: "Defina uma nova senha para acessar seu histórico de estudos na nuvem do DECORE A LEI.",
      },
      { property: "og:title", content: "Redefinir senha — DECORE A LEI" },
      {
        property: "og:description",
        content: "Defina uma nova senha para acessar seu histórico de estudos na nuvem do DECORE A LEI.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [checking, setChecking] = useState(true);
  const [canReset, setCanReset] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const hash = window.location.hash || "";
    const search = window.location.search || "";
    const hasRecoveryParam = hash.includes("type=recovery") || search.includes("type=recovery");

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        if (hasRecoveryParam || data.session) {
          setCanReset(true);
        }
      })
      .finally(() => {
        if (active) setChecking(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (password.length < 6) {
      setErrorMsg("A nova senha deve ter pelo menos 6 caracteres.");
      return;
    }
    if (password !== confirm) {
      setErrorMsg("As senhas não conferem.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setErrorMsg(error.message || "Não foi possível atualizar a senha.");
        return;
      }
      setDone(true);
      toast.success("Senha atualizada com sucesso!");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="d-card auth-page-card">
        <div className="row" style={{ marginBottom: "18px" }}>
          <div className="brand-logo" aria-hidden="true">
            <Scale size={20} />
          </div>
          <div>
            <div className="brand-name">DECORE A LEI</div>
            <div className="brand-tagline">Recuperação de senha</div>
          </div>
        </div>

        {checking ? (
          <p className="card-subtitle">Verificando link de recuperação...</p>
        ) : done ? (
          <div className="stack">
            <h1 className="card-title">Senha redefinida</h1>
            <p className="card-subtitle">
              Sua nova senha já está ativa e seu histórico na nuvem pode ser acessado normalmente.
            </p>
            <button type="button" className="btn btn-primary" onClick={() => void navigate({ to: "/" })}>
              Voltar para a plataforma
            </button>
          </div>
        ) : !canReset ? (
          <div className="stack">
            <h1 className="card-title">Link inválido ou expirado</h1>
            <p className="card-subtitle">
              Solicite um novo link de recuperação na tela de login para definir outra senha.
            </p>
            <Link to="/" className="btn btn-primary">
              Voltar para o início
            </Link>
          </div>
        ) : (
          <form className="stack" onSubmit={(e) => void handleSubmit(e)}>
            <div>
              <h1 className="card-title">Criar nova senha</h1>
              <p className="card-subtitle">Digite sua nova senha abaixo (mínimo de 6 caracteres).</p>
            </div>
            <div className="field">
              <label htmlFor="resetPassword">Nova senha</label>
              <input
                id="resetPassword"
                type="password"
                className="d-input"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="resetPasswordConfirm">Confirmar nova senha</label>
              <input
                id="resetPasswordConfirm"
                type="password"
                className="d-input"
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                required
              />
            </div>
            {errorMsg && <p className="auth-error">{errorMsg}</p>}
            <div className="row-between">
              <Link to="/" className="btn btn-ghost btn-sm">
                Cancelar
              </Link>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? "Salvando..." : "Salvar nova senha"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}