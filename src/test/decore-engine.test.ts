import { describe, expect, it } from "vitest";
import { analyzePerformance, classifyDevice } from "@/lib/decore-analytics";
import { mergeStudySnapshots, stripSensitivePrefs, type StudySnapshot } from "@/lib/cloud-sync";
import { DEFAULT_PREFS, DecoreDB, validateQuestionPayload } from "@/lib/decore-db";
import type { AttemptRecord, Question } from "@/types/decore";

const makeQuestion = (id: string, overrides: Partial<Question> = {}): Question => ({
  id,
  materia: "Direito Processual Penal",
  materiaId: "direito-processual-penal",
  diploma: "Código de Processo Penal",
  diplomaId: "cpp",
  numeroLei: "Decreto-Lei nº 3.689/1941",
  livro: "LIVRO I",
  titulo: "TÍTULO II",
  capitulo: "",
  secao: "",
  artigo: "4",
  artigoLabel: "Art. 4º",
  artigoNum: 4,
  paragrafo: "",
  inciso: "",
  alinea: "",
  intervaloTematico: "Do Inquérito Policial (Arts. 4º a 23)",
  fundamentoRef: "CPP, Art. 4º, caput",
  fundamentoTexto: "A polícia judiciária será exercida pelas autoridades policiais.",
  banca: "Padrão Cebraspe",
  carreira: "Delegado de Polícia",
  ano: 2026,
  origem: "Inédita",
  fonte: "Portal do Planalto",
  versaoLegislativa: "Compilação oficial Portal do Planalto (01/12/2026)",
  dataValidacao: "2026-12-01",
  situacaoValidacao: "aprovada",
  enunciado: "A polícia judiciária será exercida pelas autoridades policiais no território de suas respectivas circunscrições.",
  gabarito: "CERTO",
  pegadinha: "Literalidade estrita",
  dificuldade: "Fácil",
  explicacao: "Assertiva correta conforme o Art. 4º do CPP.",
  ...overrides,
});

describe("DECORE A LEI — Analytics & Classification", () => {
  it("classifies DOMINADO only with >= 85%, >= 3 attempts, >= 2 unique questions, and 0 recent errors", () => {
    const mastered = classifyDevice({ total: 4, hits: 4, errors: 0, uniqueCount: 2, recentErrors: 0 });
    expect(mastered.status).toBe("DOMINADO");
    expect(mastered.confirmed).toBe(true);

    const insufficientSample = classifyDevice({ total: 2, hits: 2, errors: 0, uniqueCount: 2, recentErrors: 0 });
    expect(insufficientSample.status).toBe("SEM DADOS");
    expect(insufficientSample.confirmed).toBe(false);

    const critical = classifyDevice({ total: 3, hits: 1, errors: 2, uniqueCount: 2, recentErrors: 1 });
    expect(critical.status).toBe("CRÍTICO");
    expect(critical.confirmed).toBe(true);
  });

  it("preserves permanent wrong-question history even after a later correct revision", () => {
    const q1 = makeQuestion("DL-0001");
    const now = new Date("2026-12-01T12:00:00.000Z").getTime();
    const attempts: AttemptRecord[] = [
      {
        questionId: "DL-0001",
        materiaId: q1.materiaId,
        materia: q1.materia,
        diplomaId: q1.diplomaId,
        diploma: q1.diploma,
        artigo: q1.artigo,
        artigoLabel: q1.artigoLabel,
        paragrafo: "",
        inciso: "",
        dificuldade: q1.dificuldade,
        intervaloTematico: q1.intervaloTematico,
        userAnswer: "ERRADO",
        gabarito: "CERTO",
        isCorrect: false,
        attemptNumber: 1,
        mode: "treino",
        responseTimeMs: 2500,
        timestamp: "2026-12-01T10:00:00.000Z",
      },
      {
        questionId: "DL-0001",
        materiaId: q1.materiaId,
        materia: q1.materia,
        diplomaId: q1.diplomaId,
        diploma: q1.diploma,
        artigo: q1.artigo,
        artigoLabel: q1.artigoLabel,
        paragrafo: "",
        inciso: "",
        dificuldade: q1.dificuldade,
        intervaloTematico: q1.intervaloTematico,
        userAnswer: "CERTO",
        gabarito: "CERTO",
        isCorrect: true,
        attemptNumber: 2,
        mode: "treino",
        responseTimeMs: 1800,
        timestamp: "2026-12-01T11:00:00.000Z",
      },
    ];

    const result = analyzePerformance(attempts, [q1], now);
    expect(result.overview.firstAttemptRate).toBe(0);
    expect(result.overview.revisionRate).toBe(100);
    expect(result.wrongSummary.totalWrongQuestions).toBe(1);
    expect(result.wrongSummary.stillWrongCount).toBe(0);
    expect(result.wrongSummary.items[0]?.lastWasCorrect).toBe(true);
    expect(result.wrongSummary.items[0]?.revisedAfterLastError).toBe(true);
  });
});

describe("DECORE A LEI — Question Validation & Safe Backup", () => {
  it("blocks exact duplicates and invalid payloads while accepting valid unique questions", () => {
    const existing = [makeQuestion("DL-0001")];
    const duplicate = validateQuestionPayload(makeQuestion("DL-NEW"), existing);
    expect(duplicate.valid).toBe(false);

    const unique = validateQuestionPayload(
      makeQuestion("DL-NEW-2", {
        artigo: "5",
        enunciado: "Nos crimes de ação pública o inquérito policial será iniciado de ofício ou mediante requisição da autoridade judiciária.",
      }),
      existing
    );
    expect(unique.valid).toBe(true);
  });

  it("strips aiApiKey from exported backups", async () => {
    DecoreDB.savePrefs({ aiApiKey: "sk-test-secret-key", aiModel: "gpt-4o-mini" });
    const backup = await DecoreDB.exportBackup();
    expect(backup.app).toBe("DECORE A LEI");
    expect(backup.prefs.aiApiKey).toBe("");
    expect(backup.prefs.aiModel).toBe("gpt-4o-mini");
  });
});

describe("DECORE A LEI — Cloud Sync Merge", () => {
  const baseAttempt = (questionId: string, timestamp: string): AttemptRecord => ({
    questionId,
    materiaId: "direito-processual-penal",
    materia: "Direito Processual Penal",
    diplomaId: "cpp",
    diploma: "Código de Processo Penal",
    artigo: "4",
    artigoLabel: "Art. 4º",
    paragrafo: "",
    inciso: "",
    dificuldade: "Fácil",
    intervaloTematico: "Do Inquérito Policial",
    userAnswer: "CERTO",
    gabarito: "CERTO",
    isCorrect: true,
    attemptNumber: 1,
    mode: "treino",
    responseTimeMs: 1200,
    timestamp,
  });

  it("merges local and cloud attempts without duplicates and keeps local aiApiKey private", () => {
    const shared = baseAttempt("DL-0001", "2026-12-01T10:00:00.000Z");
    const localOnly = baseAttempt("DL-0002", "2026-12-01T11:00:00.000Z");
    const cloudOnly = baseAttempt("DL-0003", "2026-12-01T09:00:00.000Z");

    const local: StudySnapshot = {
      attempts: [shared, localOnly],
      sessions: [
        {
          id: "sess-1",
          name: "CPP Atualizado",
          createdAt: "2026-12-01T08:00:00.000Z",
          updatedAt: "2026-12-01T12:00:00.000Z",
        },
      ],
      favorites: [{ questionId: "DL-0002", savedAt: "2026-12-01T11:00:00.000Z" }],
      customQuestions: [],
      prefs: { ...DEFAULT_PREFS, aiApiKey: "sk-local-only", aiModel: "gpt-4o-mini" },
    };
    const cloud: StudySnapshot = {
      attempts: [shared, cloudOnly],
      sessions: [
        {
          id: "sess-1",
          name: "CPP Antigo",
          createdAt: "2026-12-01T08:00:00.000Z",
          updatedAt: "2026-12-01T09:00:00.000Z",
        },
      ],
      favorites: [{ questionId: "DL-0003", savedAt: "2026-12-01T09:00:00.000Z" }],
      customQuestions: [],
      prefs: { ...DEFAULT_PREFS, aiApiKey: "", shuffleDefault: false },
    };

    const res = mergeStudySnapshots(local, cloud);
    expect(res.merged.attempts.map((a) => a.questionId)).toEqual(["DL-0003", "DL-0001", "DL-0002"]);
    expect(res.localOnlyAttempts.map((a) => a.questionId)).toEqual(["DL-0002"]);
    expect(res.merged.sessions[0]?.name).toBe("CPP Atualizado");
    expect(res.merged.favorites.map((f) => f.questionId).sort()).toEqual(["DL-0002", "DL-0003"]);
    expect(res.merged.prefs.aiApiKey).toBe("sk-local-only");
    expect(res.merged.prefs.shuffleDefault).toBe(false);
    expect(stripSensitivePrefs(local.prefs).aiApiKey).toBe("");
  });
});