import type { LawCatalogItem, LawData, Question, QuestionManifest } from "@/types/decore";

const lawCache = new Map<string, LawData>();
const pendingLawLoads = new Map<string, Promise<LawData | null>>();

export async function loadLawCatalog(): Promise<LawCatalogItem[]> {
  const resp = await fetch("/data/law-catalog.json");
  if (!resp.ok) throw new Error(`Falha ao carregar catálogo legislativo (${resp.status})`);
  return (await resp.json()) as LawCatalogItem[];
}

export async function loadAllBaseQuestions(): Promise<{
  manifest: QuestionManifest;
  questions: Question[];
}> {
  const manifestResp = await fetch("/data/question-manifest.json");
  if (!manifestResp.ok) throw new Error(`Falha ao carregar manifesto de questões (${manifestResp.status})`);
  const manifest = (await manifestResp.json()) as QuestionManifest;

  const chunks = await Promise.all(
    manifest.files.map(async (file) => {
      const r = await fetch(`/data/questions/${file}`);
      if (!r.ok) throw new Error(`Falha ao carregar lote ${file} (${r.status})`);
      return (await r.json()) as Question[];
    })
  );

  const questions: Question[] = [];
  for (const chunk of chunks) {
    for (const q of chunk) questions.push(q);
  }
  return { manifest, questions };
}

export async function loadLawById(lawId: string): Promise<LawData | null> {
  const cached = lawCache.get(lawId);
  if (cached) return cached;

  const existingPromise = pendingLawLoads.get(lawId);
  if (existingPromise) return existingPromise;

  const promise = fetch(`/data/laws/${lawId}.json`)
    .then(async (resp) => {
      if (!resp.ok) return null;
      const data = (await resp.json()) as LawData;
      lawCache.set(lawId, data);
      return data;
    })
    .catch(() => null)
    .finally(() => {
      pendingLawLoads.delete(lawId);
    });

  pendingLawLoads.set(lawId, promise);
  return promise;
}