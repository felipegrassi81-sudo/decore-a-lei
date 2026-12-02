import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/decore/AppShell";
import { DecoreProvider } from "@/context/decore-context";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "DECORE A LEI — Plataforma de Questões de Lei Seca" },
      {
        name: "description",
        content:
          "Treine a lei seca com 5.250 questões validadas de CERTO ou ERRADO, 22 diplomas oficiais do Planalto, simulados, revisão de erros e diagnóstico por artigo.",
      },
      { property: "og:title", content: "DECORE A LEI — Plataforma de Questões de Lei Seca" },
      {
        property: "og:description",
        content:
          "Treine a lei seca com 5.250 questões validadas de CERTO ou ERRADO, 22 diplomas oficiais do Planalto, simulados, revisão de erros e diagnóstico por artigo.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <DecoreProvider>
      <AppShell />
    </DecoreProvider>
  );
}
