/* ==========================================================================
   DECORE A LEI — Motor Analítico de Desempenho e Recomendações
   Calcula indicadores 100% reais a partir do histórico de respostas do usuário.
   ========================================================================== */

(function () {
  const MIN_SAMPLE_CONFIRMED = 3; // Amostra mínima para classificação confirmada (DOMINADO/CRÍTICO)

  function pct(hits, total) {
    if (!total) return null;
    return Math.round((hits / total) * 100);
  }

  /**
   * Classifica dispositivo respeitando tamanho da amostra, questões únicas e recência.
   * Regras iniciais do projeto:
   * - >= 85%: DOMINADO (apenas com amostra >= 3 e >= 2 questões únicas)
   * - 80% a 84%: BOM
   * - 70% a 79%: ATENÇÃO
   * - < 70%: CRÍTICO (se amostra >= 3: dificuldade confirmada; se < 3: possível dificuldade)
   */
  function classifyDevice(stat) {
    const { total, hits, uniqueCount, recentErrors } = stat;
    if (total === 0) {
      return { status: "SEM DADOS", css: "SEM-DADOS", confirmed: false, priorityScore: 0 };
    }
    const rate = (hits / total) * 100;
    const confirmed = total >= MIN_SAMPLE_CONFIRMED && uniqueCount >= 2;

    if (!confirmed) {
      // Amostra insuficiente para afirmar domínio ou dificuldade definitiva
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

    // Penalização leve por erros muito recentes (últimos 7 dias)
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

  function analyze(attempts, allQuestions) {
    const qMap = new Map();
    for (const q of allQuestions) qMap.set(q.id, q);

    // Ordena tentativas cronologicamente
    const sorted = [...attempts].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

    const now = Date.now();
    const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
    const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

    // Agrupamento por questão para separar 1ª tentativa vs revisões e histórico de erros
    const byQuestion = new Map();
    let firstHits = 0, firstTotal = 0;
    let revHits = 0, revTotal = 0;
    let allHits = 0, allTotal = 0;

    // Comparação período atual (últimos 7 dias) vs anterior (7 a 14 dias)
    let recent7Hits = 0, recent7Total = 0;
    let prev7Hits = 0, prev7Total = 0;

    // Mapas de agregação
    const bySubject = new Map();
    const byLaw = new Map();
    const byArticle = new Map(); // key: diplomaId|artigo
    const bySubdevice = new Map(); // key: diplomaId|artigo|paragrafo|inciso
    const byDifficulty = new Map();
    const byDay = new Map();

    function ensureBucket(map, key, meta) {
      if (!map.has(key)) {
        map.set(key, {
          ...meta,
          total: 0,
          hits: 0,
          errors: 0,
          firstTotal: 0,
          firstHits: 0,
          uniqueQuestions: new Set(),
          recentErrors: 0,
          lastAttemptAt: null,
          lastErrorAt: null,
        });
      }
      return map.get(key);
    }

    for (const att of sorted) {
      const q = qMap.get(att.questionId);
      const qHist = byQuestion.get(att.questionId) || [];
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
      const age = now - ts;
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
        const dBucket = byDay.get(dayKey) || { day: dayKey, total: 0, hits: 0, errors: 0 };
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

      const buckets = [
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

    // Questões erradas (histórico completo — nunca apaga erro anterior!)
    const wrongItems = [];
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
      const revisedAfterLastError = new Date(lastAtt.timestamp) > new Date(lastError.timestamp);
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

    // Ordenar erradas da mais recente para a mais antiga
    wrongItems.sort((a, b) => new Date(b.lastErrorAt) - new Date(a.lastErrorAt));

    // Finalizar listas com métricas e classificações
    function finalizeList(map) {
      return [...map.values()].map((b) => {
        const uniqueCount = b.uniqueQuestions.size;
        const rate = pct(b.hits, b.total);
        const firstRate = pct(b.firstHits, b.firstTotal);
        const cls = classifyDevice({ ...b, uniqueCount });
        return {
          ...b,
          uniqueCount,
          rate,
          firstRate,
          ...cls,
        };
      });
    }

    const subjects = finalizeList(bySubject).sort((a, b) => (a.rate ?? 101) - (b.rate ?? 101));
    const laws = finalizeList(byLaw).sort((a, b) => (a.rate ?? 101) - (b.rate ?? 101));
    const articles = finalizeList(byArticle).sort((a, b) => b.priorityScore - a.priorityScore || (a.rate ?? 101) - (b.rate ?? 101));
    const subdevices = finalizeList(bySubdevice).sort((a, b) => b.priorityScore - a.priorityScore);
    const difficulties = finalizeList(byDifficulty);

    // Agregação por Proposição Jurídica (pontoJuridico)
    const byProposition = new Map();
    for (const att of sorted) {
      const q = qMap.get(att.questionId);
      const pj = q?.pontoJuridico || att.intervaloTematico || "";
      if (!pj) continue;
      const b = ensureBucket(byProposition, `${att.diplomaId}|${pj}`, {
        diplomaId: att.diplomaId,
        diploma: att.diploma,
        artigo: String(att.artigo),
        artigoLabel: att.artigoLabel,
        pontoJuridico: pj,
      });
      b.total++;
      if (att.isCorrect) b.hits++;
      else b.errors++;
      b.uniqueQuestions.add(att.questionId);
    }
    const propositions = finalizeList(byProposition).sort((a, b) => b.priorityScore - a.priorityScore);

    // Recomendações de leitura agrupadas por Diploma + Grupo Temático
    const problemArticles = articles.filter((a) => a.status === "CRÍTICO" || a.status === "ATENÇÃO");
    const recGroupsMap = new Map();
    for (const art of problemArticles) {
      const gKey = `${art.diplomaId}|${art.intervaloTematico || "Geral"}`;
      if (!recGroupsMap.has(gKey)) {
        recGroupsMap.set(gKey, {
          diplomaId: art.diplomaId,
          diploma: art.diploma,
          materiaId: art.materiaId,
          materia: art.materia,
          intervaloTematico: art.intervaloTematico || "Disposições Gerais",
          articles: [],
          maxPriority: 0,
          hasCritical: false,
        });
      }
      const rg = recGroupsMap.get(gKey);
      rg.articles.push(art);
      rg.maxPriority = Math.max(rg.maxPriority, art.priorityScore);
      if (art.status === "CRÍTICO") rg.hasCritical = true;
    }

    const recommendations = [...recGroupsMap.values()]
      .sort((a, b) => b.maxPriority - a.maxPriority)
      .map((rg) => {
        rg.articles.sort((a, b) => (a.rate ?? 0) - (b.rate ?? 0));
        const artNames = rg.articles.map((x) => x.artigoLabel);
        const artListText = artNames.length === 1
          ? artNames[0]
          : artNames.slice(0, -1).join(", ") + " e " + artNames[artNames.length - 1];
        const confirmedAny = rg.articles.some((x) => x.confirmed);
        rg.summaryText = confirmedAny
          ? `Releia ${artListText} (${rg.diploma}). Você apresentou dificuldades recorrentes nesses dispositivos. Recomenda-se revisar a literalidade oficial e resolver novamente as questões correspondentes.`
          : `Atenção inicial a ${artListText} (${rg.diploma}). Ainda há poucas tentativas nesses dispositivos, mas já foram registrados erros — releia o texto legal e responda a mais questões para consolidar.`;
        return rg;
      });

    // Melhor e pior matéria (apenas entre as respondidas)
    const answeredSubjects = subjects.filter((s) => s.total > 0);
    const worstSubject = answeredSubjects.length ? answeredSubjects[0] : null;
    const bestSubject = answeredSubjects.length ? answeredSubjects[answeredSubjects.length - 1] : null;

    // Evolução dos últimos 14 dias
    const dailyEvolution = [...byDay.values()]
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
      propositions,
      difficulties,
      problemArticles,
      recommendations,
      dailyEvolution,
      byQuestion,
    };
  }

  window.DecoreAnalytics = { analyze, classifyDevice, pct };
})();
