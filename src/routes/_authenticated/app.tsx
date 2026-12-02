import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import bodyHtml from "../../legacy/body.html?raw";
import { supabase } from "@/integrations/supabase/client";
import { pullFromCloud, pushToCloud, startAutoSync, type SyncStatus } from "@/lib/cloud-sync";

const SCRIPTS = [
  "laws.js", "data/laws/cp.js", "data/laws/cpp.js", "data/laws/cf88.js", "data/laws/adct.js",
  "data/laws/l8112.js", "data/laws/l8429.js", "data/laws/l9784.js", "data/laws/l14133.js",
  "data/laws/l12527.js", "data/laws/l13303.js", "data/laws/l8072.js", "data/laws/l7210.js",
  "data/laws/l9099.js", "data/laws/l9296.js", "data/laws/l9455.js", "data/laws/l9613.js",
  "data/laws/l10826.js", "data/laws/l11340.js", "data/laws/l11343.js", "data/laws/l12850.js",
  "data/laws/l13869.js", "data/laws/l14344.js", "questions.js", "data/questions/q_penal.js",
  "data/questions/q_processual_penal.js", "data/questions/q_constitucional.js",
  "data/questions/q_administrativo.js", "data/questions/q_penal_especial.js",
  "database.js", "analytics.js", "app.js",
];

export const Route = createFileRoute("/_authenticated/app")({
  head: () => ({
    meta: [
      { title: "DECORE A LEI — Plataforma de Questões de Lei Seca" },
      { name: "description", content: "Treine a lei. Domine os detalhes. Acerte na prova." },
    ],
    links: [{ rel: "stylesheet", href: "/decore/styles.css" }],
  }),
  component: AppPage,
});

const STATUS_LABEL: Record<SyncStatus, string> = {
  loading: "Carregando seus dados…",
  saving: "Salvando na nuvem…",
  saved: "Salvo na nuvem",
  error: "Falha ao salvar — tentaremos de novo",
};

function AppPage() {
  const { user } = Route.useRouteContext();
  const [status, setStatus] = useState<SyncStatus>("loading");
  const flushRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    const w = window as unknown as { __decoreBooted?: boolean };
    if (w.__decoreBooted) return;
    w.__decoreBooted = true;
    SCRIPTS.forEach((src, i) => {
      const s = document.createElement("script");
      s.src = `/decore/${src}`;
      s.async = false;
      if (i === SCRIPTS.length - 1) {
        s.onload = async () => {
          try {
            const firstTime = await pullFromCloud(user.id);
            if (firstTime) await pushToCloud(user.id);
            setStatus("saved");
          } catch (e) {
            console.error(e);
            setStatus("error");
          }
          flushRef.current = startAutoSync(user.id, setStatus);
          window.dispatchEvent(new Event("DOMContentLoaded"));
        };
      }
      document.body.appendChild(s);
    });
  }, [user.id]);

  async function signOut() {
    await flushRef.current();
    await supabase.auth.signOut();
    // Full reload tears down the legacy app's in-memory state.
    window.location.replace("/auth");
  }

  return (
    <>
      <div dangerouslySetInnerHTML={{ __html: bodyHtml }} />
      <div
        className="fixed bottom-3 right-3 z-[1000] flex items-center gap-3 rounded-full border bg-white/95 px-4 py-2 text-xs text-slate-600 shadow-md"
        data-testid="cloud-bar"
      >
        <span className={status === "error" ? "text-red-600" : status === "saved" ? "text-emerald-700" : ""}>
          ● {STATUS_LABEL[status]}
        </span>
        <span className="hidden max-w-[180px] truncate sm:inline">{user.email}</span>
        <button onClick={signOut} className="font-semibold text-blue-700 hover:underline">
          Sair
        </button>
      </div>
    </>
  );
}
