import { useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

type AuthTab = "signin" | "signup" | "forgot";

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
}

function mapAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "E-mail ou senha incorretos.";
  if (m.includes("email not confirmed")) return "Confirme seu e-mail pelo link enviado antes de entrar.";
  if (m.includes("already registered") || m.includes("already exists")) {
    return "Este e-mail já possui uma conta. Faça login ou recupere a senha.";
  }
  if (m.includes("rate limit")) return "Muitas tentativas seguidas. Aguarde um momento e tente novamente.";
  return message;
}

export function AuthModal({ open, onClose }: AuthModalProps) {
  const [tab, setTab] = useState<AuthTab>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  if (!open) return null;

  const switchTab = (next: AuthTab) => {
    setTab(next);
    setErrorMsg(null);
    setInfoMsg(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setErrorMsg("Informe um e-mail válido.");
      return;
    }

    setBusy(true);
    try {
      if (tab === "signin") {
        if (!password) {
          setErrorMsg("Informe sua senha.");
          return;
        }
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) {
          setErrorMsg(mapAuthError(error.message));
          return;
        }
        toast.success("Login realizado! Sincronizando seu histórico na nuvem...");
        setPassword("");
        setConfirm("");
        onClose();
      } else if (tab === "signup") {
        if (password.length < 6) {
          setErrorMsg("A senha deve ter pelo menos 6 caracteres.");
          return;
        }
        if (password !== confirm) {
          setErrorMsg("As senhas não conferem.");
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) {
          setErrorMsg(mapAuthError(error.message));
          return;
        }
        if (data.session) {
          toast.success("Conta criada! Sincronizando seu histórico na nuvem...");
          onClose();
        } else {
          setInfoMsg(
            "Conta criada! Enviamos um link de confirmação para o seu e-mail. Confirme o cadastro e depois faça login para sincronizar."
          );
          setPassword("");
          setConfirm("");
        }
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) {
          setErrorMsg(mapAuthError(error.message));
          return;
        }
        setInfoMsg(
          "Se existir uma conta com esse e-mail, enviamos um link para você criar uma nova senha."
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const heading =
    tab === "signin"
      ? "Entrar na sua conta"
      : tab === "signup"
        ? "Criar conta na nuvem"
        : "Recuperar senha";

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        style={{ maxWidth: "460px" }}
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <div className="modal-kicker">Sincronização na nuvem</div>
            <h3 className="modal-title">{heading}</h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="modal-body stack" style={{ gap: "14px" }}>
            <div className="row" style={{ gap: "8px" }}>
              <button
                type="button"
                className={`btn btn-sm ${tab === "signin" ? "btn-primary" : "btn-secondary"}`}
                onClick={() => switchTab("signin")}
              >
                Entrar
              </button>
              <button
                type="button"
                className={`btn btn-sm ${tab === "signup" ? "btn-primary" : "btn-secondary"}`}
                onClick={() => switchTab("signup")}
              >
                Criar conta
              </button>
            </div>

            <p className="card-subtitle" style={{ margin: 0 }}>
              {tab === "forgot"
                ? "Informe o e-mail da sua conta para receber o link de redefinição."
                : "Seu histórico de questões, erros, favoritos e treinamentos salvos fica sincronizado em qualquer dispositivo."}
            </p>

            <div className="field">
              <label htmlFor="authEmail">E-mail</label>
              <input
                id="authEmail"
                type="email"
                className="d-input"
                placeholder="voce@exemplo.com"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            {tab !== "forgot" && (
              <div className="field">
                <label htmlFor="authPassword">Senha</label>
                <input
                  id="authPassword"
                  type="password"
                  className="d-input"
                  placeholder={tab === "signup" ? "Mínimo de 6 caracteres" : "Sua senha"}
                  autoComplete={tab === "signin" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            )}

            {tab === "signup" && (
              <div className="field">
                <label htmlFor="authConfirm">Confirmar senha</label>
                <input
                  id="authConfirm"
                  type="password"
                  className="d-input"
                  placeholder="Repita a senha"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  required
                />
              </div>
            )}

            {tab === "signin" && (
              <div>
                <button
                  type="button"
                  className="auth-link-btn"
                  onClick={() => switchTab("forgot")}
                >
                  Esqueci minha senha
                </button>
              </div>
            )}

            {errorMsg && <div className="auth-error">{errorMsg}</div>}
            {infoMsg && <div className="auth-info">{infoMsg}</div>}
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy
                ? "Aguarde..."
                : tab === "signin"
                  ? "Entrar e sincronizar"
                  : tab === "signup"
                    ? "Criar conta"
                    : "Enviar link"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}