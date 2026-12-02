import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import bodyHtml from "../legacy/body.html?raw";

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

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "DECORE A LEI — Plataforma de Questões de Lei Seca" },
      { name: "description", content: "Treine a lei. Domine os detalhes. Acerte na prova. Questões de CERTO ou ERRADO vinculadas à lei seca." },
      { property: "og:title", content: "DECORE A LEI — Plataforma de Questões de Lei Seca" },
      { property: "og:description", content: "Treine a lei. Domine os detalhes. Acerte na prova." },
    ],
    links: [{ rel: "stylesheet", href: "/decore/styles.css" }],
  }),
  component: Index,
});

function Index() {
  useEffect(() => {
    const w = window as unknown as { __decoreBooted?: boolean };
    if (w.__decoreBooted) return;
    w.__decoreBooted = true;
    // Ordered, non-async injection keeps the original <script> execution order.
    SCRIPTS.forEach((src, i) => {
      const s = document.createElement("script");
      s.src = `/decore/${src}`;
      s.async = false;
      if (i === SCRIPTS.length - 1) {
        s.onload = () => window.dispatchEvent(new Event("DOMContentLoaded"));
      }
      document.body.appendChild(s);
    });
  }, []);

  return <div dangerouslySetInnerHTML={{ __html: bodyHtml }} />;
}
