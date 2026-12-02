import type {
  AnalyticsResult,
  AttemptRecord,
  DailyStat,
  DeviceClassification,
  Question,
  ReadingRecommendation,
  StatBucket,
  WrongItem,
} from "@/types/decore";

const MIN_SAMPLE_CONFIRMED = 3;

export function pct(hits: number, total: number): number | null {
  if (!total) return null;
  return Math.round((hits / total) * 100);
}

export function fmtPct(val: number | null | undefined): string {
  return val === null || val === undefined ? "—" : `${val}%`;
}

export function fmtDate(iso?: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function shuffleArray<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const ai = a[i];
    const aj = a[j];
    if (ai !== undefined && aj !== undefined) {
      a[i] = aj;
      a[j] = ai;
    }
  }
  return a;
}

export function classifyDevice(stat: {
  total: number;
  hits: number;
  errors: number;
  uniqueCount: number;
  recentErrors: number;
}): DeviceClassification {
  const { total, hits, uniqueCount, recentErrors } = stat;
  if (total === 0) {
    return { status: "SEM DADOS", css: "SEM-DADOS", confirmed: false, priorityScore: 0 };
  }
  const rate = (hits / total) * 100;
  const confirmed = total >= MIN_SAMPLE_CONFIRMED && uniqueCount >= 2;

  if (!confirmed) {
    if (rate < 70) {
      return {
        status: "ATENÇÃO",
        css: "ATENÇÃO",
        confirmed: false,
        note: `Possível dificuldade (amostra inicial: ${total} resp.)`,
        priorityScore: 45 + (100 - rate) * 0.4 + recentErrors * 5,
      };
    }
    return {
      status: "SEM DADOS",
      css: "SEM-DADOS",
      confirmed: false,
      note: `Amostra insuficiente (${total}/${MIN_SAMPLE_CONFIRMED} resp.)`,
      priorityScore: 10,
    };
  }

  const effectiveRate = rate - Math.min(recentErrors * 2, 8);

  if (effectiveRate >= 85 && recentErrors === 0) {
    return {
      status: "DOMINADO",
      css: "DOMINADO",
      confirmed: true,
      note: `Domínio confirmado (${total} resp., ${uniqueCount} questões únicas)`,
      priorityScore: 5,
    };
  }
  if (effectiveRate >= 80) {
    return {
      status: "BOM",
      css: "BOM",
      confirmed: true,
      note: `Bom aproveitamento (${total} resp.)`,
      priorityScore: 20,
    };
  }
  if (effectiveRate >= 70) {
    return {
      status: "ATENÇÃO",
      css: "ATENÇÃO",
      confirmed: true,
      note: `Dificuldade moderada confirmada (${total} resp.)`,
      priorityScore: 65 + (80 - rate) + recentErrors * 6,
    };
  }
  return {
    status: "CRÍTICO",
    css: "CRÍTICO",
    confirmed: true,
    note: `Dificuldade crítica confirmada (${total} resp., ${stat.errors} erros)`,
    priorityScore: 100 + (70 - rate) * 1.5 + stat.errors * 4 + recentErrors * 8,
  };
}

interface RawBucket {
  id?: string;
  key?: string;
  name?: string;
  diplomaId?: string;
  diploma?: string;
  materiaId?: string;
  materia?: string;
  artigo?: string;
  artigoLabel?: string;
  intervaloTematico?: string;
  subRef?: string;
  total: number;
  hits: number;
  errors: number;
  firstTotal: number;
  firstHits: number;
  uniqueQuestions: Set<string>;
  recentErrors: number;
  lastAttemptAt: string | null;
  lastErrorAt: string | null;
}

export function analyzePerformance(
  attempts: AttemptRecord[],
  allQuestions: Question[],
  nowMs = Date.now()
): AnalyticsResult {
  const qMap = new Map<string, Question>();
  for (const q of allQuestions) qMap.set(q.id, q);

  const sorted = [...attempts].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );

  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
  const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

  const byQuestion = new Map<string, AttemptRecord[]>();
  let firstHits = 0;
  let firstTotal = 0;
  let revHits = 0;
  let revTotal = 0;
  let allHits = 0;
  let allTotal = 0;
  let recent7Hits = 0;
  let recent7Total = 0;
  let prev7Hits = 0;
  let prev7Total = 0;

  const bySubject = new Map<string, RawBucket>();
  const byLaw = new Map<string, RawBucket>();
  const byArticle = new Map<string, RawBucket>();
  const bySubdevice = new Map<string, RawBucket>();
  const byDifficulty = new Map<string, RawBucket>();
  const byDay = new Map<string, { day: string; total: number; hits: number; errors: number }>();

  function ensureBucket(
    map: Map<string, RawBucket>,
    key: string,
    meta: Partial<RawBucket>
  ): RawBucket {
    const existing = map.get(key);
    if (existing) return existing;
    const created: RawBucket = {
      ...meta,
      total: 0,
      hits: 0,
      errors: 0,
      firstTotal: 0,
      firstHits: 0,
      uniqueQuestions: new Set<string>(),
      recentErrors: 0,
      lastAttemptAt: null,
      lastErrorAt: null,
    };
    map.set(key, created);
    return created;
  }

  for (const att of sorted) {
    const q = qMap.get(att.questionId);
    const qHist = byQuestion.get(att.questionId) ?? [];
    const isFirst = qHist.length === 0;
    qHist.push(att);
    byQuestion.set(att.questionId, qHist);

    allTotal++;
    if (att.isCorrect) allHits++;

    if (isFirst) {
      firstTotal++;
      if (att.isCorrect) firstHits++;
    } else {
      revTotal++;
      if (att.isCorrect) revHits++;
    }

    const ts = new Date(att.timestamp).getTime();
    const age = nowMs - ts;
    const isRecent = age <= SEVEN_DAYS_MS;

    if (age <= SEVEN_DAYS_MS) {
      recent7Total++;
      if (att.isCorrect) recent7Hits++;
    } else if (age <= FOURTEEN_DAYS_MS) {
      prev7Total++;
      if (att.isCorrect) prev7Hits++;
    }

    const dayKey = (att.timestamp || "").slice(0, 10);
    if (dayKey) {
      const dBucket = byDay.get(dayKey) ?? { day: dayKey, total: 0, hits: 0, errors: 0 };
      dBucket.total++;
      if (att.isCorrect) dBucket.hits++;
      else dBucket.errors++;
      byDay.set(dayKey, dBucket);
    }

    const subjId = att.materiaId || q?.materiaId || "outra";
    const subjName = att.materia || q?.materia || "Outra";
    const dipId = att.diplomaId || q?.diplomaId || "outro";
    const dipName = att.diploma || q?.diploma || "Outro";
    const artKey = String(att.artigo || q?.artigo || "");
    const artLabel = att.artigoLabel || q?.artigoLabel || `Art. ${artKey}`;
    const diff = att.dificuldade || q?.dificuldade || "Intermediário";
    const par = att.paragrafo || q?.paragrafo || "";
    const inc = att.inciso || q?.inciso || "";
    const tema = att.intervaloTematico || q?.intervaloTematico || "";

    const buckets: RawBucket[] = [
      ensureBucket(bySubject, subjId, { id: subjId, name: subjName }),
      ensureBucket(byLaw, dipId, { id: dipId, name: dipName, materiaId: subjId, materia: subjName }),
      ensureBucket(byArticle, `${dipId}|${artKey}`, {
        key: `${dipId}|${artKey}`,
        diplomaId: dipId,
        diploma: dipName,
        materiaId: subjId,
        materia: subjName,
        artigo: artKey,
        artigoLabel: artLabel,
        intervaloTematico: tema,
      }),
      ensureBucket(byDifficulty, diff, { name: diff }),
    ];

    if (par || inc) {
      const subRef = [artLabel, par, inc ? `inciso ${inc}` : ""].filter(Boolean).join(", ");
      buckets.push(
        ensureBucket(bySubdevice, `${dipId}|${artKey}|${par}|${inc}`, {
          key: `${dipId}|${artKey}|${par}|${inc}`,
          diplomaId: dipId,
          diploma: dipName,
          materiaId: subjId,
          materia: subjName,
          artigo: artKey,
          artigoLabel: artLabel,
          subRef,
        })
      );
    }

    for (const b of buckets) {
      b.total++;
      if (att.isCorrect) b.hits++;
      else {
        b.errors++;
        b.lastErrorAt = att.timestamp;
        if (isRecent) b.recentErrors++;
      }
      if (isFirst) {
        b.firstTotal++;
        if (att.isCorrect) b.firstHits++;
      }
      b.uniqueQuestions.add(att.questionId);
      b.lastAttemptAt = att.timestamp;
    }
  }

  const wrongItems: WrongItem[] = [];
  let unreviewedWrongCount = 0;
  let stillWrongCount = 0;
  let lastTryHitsOnWrong = 0;

  for (const [qId, hist] of byQuestion.entries()) {
    const errorAttempts = hist.filter((h) => !h.isCorrect);
    if (errorAttempts.length === 0) continue;
    const q = qMap.get(qId);
    if (!q) continue;
    const lastAtt = hist[hist.length - 1];
    const lastError = errorAttempts[errorAttempts.length - 1];
    if (!lastAtt || !lastError) continue;

    const revisedAfterLastError =
      new Date(lastAtt.timestamp).getTime() > new Date(lastError.timestamp).getTime();
    const stillWrong = !lastAtt.isCorrect;

    if (!revisedAfterLastError) unreviewedWrongCount++;
    if (stillWrong) stillWrongCount++;
    if (lastAtt.isCorrect) lastTryHitsOnWrong++;

    wrongItems.push({
      question: q,
      totalAttempts: hist.length,
      errorCount: errorAttempts.length,
      hitCount: hist.length - errorAttempts.length,
      lastErrorAt: lastError.timestamp,
      lastAttemptAt: lastAtt.timestamp,
      lastWasCorrect: lastAtt.isCorrect,
      revisedAfterLastError,
      stillWrong,
      history: hist,
    });
  }

  wrongItems.sort(
    (a, b) => new Date(b.lastErrorAt).getTime() - new Date(a.lastErrorAt).getTime()
  );

  function finalizeList(map: Map<string, RawBucket>): StatBucket[] {
    return [...map.values()].map((b) => {
      const { uniqueQuestions, ...rest } = b;
      const uniqueCount = uniqueQuestions.size;
      const rate = pct(b.hits, b.total);
      const firstRate = pct(b.firstHits, b.firstTotal);
      const cls = classifyDevice({ ...b, uniqueCount });
      return {
        ...rest,
        uniqueCount,
        rate,
        firstRate,
        ...cls,
      };
    });
  }

  const subjects = finalizeList(bySubject).sort((a, b) => (a.rate ?? 101) - (b.rate ?? 101));
  const laws = finalizeList(byLaw).sort((a, b) => (a.rate ?? 101) - (b.rate ?? 101));
  const articles = finalizeList(byArticle).sort(
    (a, b) => b.priorityScore - a.priorityScore || (a.rate ?? 101) - (b.rate ?? 101)
  );
  const subdevices = finalizeList(bySubdevice).sort((a, b) => b.priorityScore - a.priorityScore);
  const difficulties = finalizeList(byDifficulty);

  const problemArticles = articles.filter((a) => a.status === "CRÍTICO" || a.status === "ATENÇÃO");
  const recGroupsMap = new Map<string, Omit<ReadingRecommendation, "summaryText">>();

  for (const art of problemArticles) {
    const dipId = art.diplomaId || "outro";
    const tema = art.intervaloTematico || "Disposições Gerais";
    const gKey = `${dipId}|${art.intervaloTematico || "Geral"}`;
    let rg = recGroupsMap.get(gKey);
    if (!rg) {
      rg = {
        diplomaId: dipId,
        diploma: art.diploma || "Outro",
        materiaId: art.materiaId || "outra",
        materia: art.materia || "Outra",
        intervaloTematico: tema,
        articles: [],
        maxPriority: 0,
        hasCritical: false,
      };
      recGroupsMap.set(gKey, rg);
    }
    rg.articles.push(art);
    rg.maxPriority = Math.max(rg.maxPriority, art.priorityScore);
    if (art.status === "CRÍTICO") rg.hasCritical = true;
  }

  const recommendations: ReadingRecommendation[] = [...recGroupsMap.values()]
    .sort((a, b) => b.maxPriority - a.maxPriority)
    .map((rg) => {
      rg.articles.sort((a, b) => (a.rate ?? 0) - (b.rate ?? 0));
      const artNames = rg.articles.map((x) => x.artigoLabel || `Art. ${x.artigo || ""}`);
      const lastArtName = artNames[artNames.length - 1] ?? "";
      const artListText =
        artNames.length === 1
          ? lastArtName
          : artNames.slice(0, -1).join(", ") + " e " + lastArtName;
      const confirmedAny = rg.articles.some((x) => x.confirmed);
      const summaryText = confirmedAny
        ? `Releia ${artListText} (${rg.diploma}). Você apresentou dificuldades recorrentes nesses dispositivos. Recomenda-se revisar a literalidade oficial e resolver novamente as questões correspondentes.`
        : `Atenção inicial a ${artListText} (${rg.diploma}). Ainda há poucas tentativas nesses dispositivos, mas já foram registrados erros — releia o texto legal e responda a mais questões para consolidar.`;
      return { ...rg, summaryText };
    });

  const answeredSubjects = subjects.filter((s) => s.total > 0);
  const worstSubject = answeredSubjects[0] ?? null;
  const bestSubject = answeredSubjects[answeredSubjects.length - 1] ?? null;

  const dailyEvolution: DailyStat[] = [...byDay.values()]
    .sort((a, b) => a.day.localeCompare(b.day))
    .slice(-14)
    .map((d) => ({ ...d, rate: pct(d.hits, d.total) }));

  return {
    overview: {
      totalAttempts: allTotal,
      totalHits: allHits,
      totalErrors: allTotal - allHits,
      overallRate: pct(allHits, allTotal),
      firstAttemptRate: pct(firstHits, firstTotal),
      firstAttemptTotal: firstTotal,
      revisionRate: pct(revHits, revTotal),
      revisionTotal: revTotal,
      uniqueAnswered: byQuestion.size,
      totalBank: allQuestions.length,
      unansweredCount: Math.max(0, allQuestions.length - byQuestion.size),
      articlesStudied: byArticle.size,
      bestSubject,
      worstSubject,
      recent7Rate: pct(recent7Hits, recent7Total),
      recent7Total,
      prev7Rate: pct(prev7Hits, prev7Total),
      prev7Total,
    },
    wrongSummary: {
      totalWrongQuestions: wrongItems.length,
      unreviewedWrongCount,
      stillWrongCount,
      devicesInvolved: new Set(wrongItems.map((w) => `${w.question.diplomaId}|${w.question.artigo}`)).size,
      lastTrySuccessRate: pct(lastTryHitsOnWrong, wrongItems.length),
      items: wrongItems,
    },
    subjects,
    laws,
    articles,
    subdevices,
    difficulties,
    problemArticles,
    recommendations,
    dailyEvolution,
    byQuestion,
  };
}