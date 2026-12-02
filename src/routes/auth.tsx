import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/auth")({
  head: () => ({ meta: [{ title: "Entrar — DECORE A LEI" }] }),
  component: AuthPage,
});

type Mode = "signin" | "signup" | "forgot";

function GoogleLogo() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
  );
}

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        navigate({ to: "/app" });
      } else if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email, password, options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        if (data.session) navigate({ to: "/app" });
        else setMsg({ kind: "ok", text: "Conta criada! Confirme pelo link enviado ao seu e-mail e depois entre." });
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        setMsg({ kind: "ok", text: "Enviamos um link para redefinir sua senha." });
      }
    } catch (err) {
      const text = err instanceof Error ? err.message : "Algo deu errado.";
      setMsg({ kind: "err", text: text === "Invalid login credentials" ? "E-mail ou senha incorretos." : text });
    } finally {
      setBusy(false);
    }
  }

  async function social(provider: "google" | "lovable") {
    setMsg(null);
    const result = await lovable.auth.signInWithOAuth(provider, { redirect_uri: window.location.origin });
    if (result.error) {
      setMsg({ kind: "err", text: "Não foi possível entrar. Tente novamente." });
      return;
    }
    if (result.redirected) return;
    navigate({ to: "/app" });
  }

  const title = mode === "signin" ? "Entrar" : mode === "signup" ? "Criar conta" : "Recuperar senha";

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f6f8fc] px-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-6 text-center">
          <div className="text-lg font-bold tracking-wide text-slate-900">DECORE A LEI</div>
          <div className="text-xs text-slate-500">Seu progresso salvo na nuvem, em qualquer aparelho</div>
        </div>
        <h1 className="mb-4 text-xl font-semibold text-slate-900">{title}</h1>

        {mode !== "forgot" && (
          <div className="mb-4 space-y-2">
            <Button type="button" variant="outline" className="w-full border-[#747775] bg-white text-[#1F1F1F]" onClick={() => social("google")}>
              <GoogleLogo /> Continuar com Google
            </Button>
            <Button type="button" variant="outline" className="w-full" onClick={() => social("lovable")}>
              <LovableMark /> Continuar com Lovable
            </Button>
            <div className="py-2 text-center text-xs text-slate-400">ou com e-mail</div>
          </div>
        )}

        <form onSubmit={submit} className="space-y-3">
          <label className="block text-sm text-slate-700">
            E-mail
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-hidden focus:border-blue-600" />
          </label>
          {mode !== "forgot" && (
            <label className="block text-sm text-slate-700">
              Senha
              <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-hidden focus:border-blue-600" />
            </label>
          )}
          {msg && <p className={`text-sm ${msg.kind === "err" ? "text-red-600" : "text-emerald-700"}`}>{msg.text}</p>}
          <Button type="submit" disabled={busy} className="w-full bg-blue-700 hover:bg-blue-800">
            {busy ? "Aguarde…" : mode === "signin" ? "Entrar" : mode === "signup" ? "Criar conta" : "Enviar link"}
          </Button>
        </form>

        <div className="mt-4 flex justify-between text-xs">
          {mode === "signin" ? (
            <>
              <button className="text-blue-700 hover:underline" onClick={() => setMode("signup")}>Criar conta</button>
              <button className="text-slate-500 hover:underline" onClick={() => setMode("forgot")}>Esqueci a senha</button>
            </>
          ) : (
            <button className="text-blue-700 hover:underline" onClick={() => setMode("signin")}>Já tenho conta — entrar</button>
          )}
        </div>
      </div>
    </div>
  );
}
