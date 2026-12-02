import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { DEFAULT_PREFS, DecoreDB } from "@/lib/decore-db";
import type { AttemptRecord, FavoriteRow, Question, SavedSession, UserPrefs } from "@/types/decore";

const OWNER_KEY = "decore_a_lei_cloud_owner_v1";
const PAGE_SIZE = 1000;
const BATCH_SIZE = 200;

export interface StudySnapshot {
  attempts: AttemptRecord[];
  sessions: SavedSession[];
  favorites: FavoriteRow[];
  customQuestions: Question[];
  prefs: UserPrefs;
}

export function stripSensitivePrefs(prefs: UserPrefs): UserPrefs {
  return { ...prefs, aiApiKey: "" };
}

export function attemptKey(a: Pick<AttemptRecord, "questionId" | "timestamp">): string {
  return `${a.questionId}|${a.timestamp}`;
}

export function mergeStudySnapshots(local: StudySnapshot, cloud: StudySnapshot): {
  merged: StudySnapshot;
  localOnlyAttempts: AttemptRecord[];
  stateNeedsPush: boolean;
} {
  const attemptMap = new Map<string, AttemptRecord>();
  const cloudKeys = new Set<string>();

  for (const a of cloud.attempts) {
    const key = attemptKey(a);
    cloudKeys.add(key);
    attemptMap.set(key, a);
  }
  const localOnlyAttempts: AttemptRecord[] = [];
  for (const a of local.attempts) {
    const key = attemptKey(a);
    if (!cloudKeys.has(key)) {
      localOnlyAttempts.push(a);
    }
    if (!attemptMap.has(key)) {
      attemptMap.set(key, a);
    }
  }
  const attempts = Array.from(attemptMap.values()).sort((a, b) =>
    a.timestamp.localeCompare(b.timestamp)
  );

  const sessionMap = new Map<string, SavedSession>();
  for (const s of cloud.sessions) sessionMap.set(s.id, s);
  let stateNeedsPush = false;
  for (const s of local.sessions) {
    const existing = sessionMap.get(s.id);
    if (!existing || (s.updatedAt || "") > (existing.updatedAt || "")) {
      sessionMap.set(s.id, s);
      stateNeedsPush = true;
    }
  }

  const favMap = new Map<string, FavoriteRow>();
  for (const f of cloud.favorites) favMap.set(f.questionId, f);
  for (const f of local.favorites) {
    if (!favMap.has(f.questionId)) {
      favMap.set(f.questionId, f);
      stateNeedsPush = true;
    }
  }

  const customMap = new Map<string, Question>();
  for (const q of cloud.customQuestions) customMap.set(q.id, q);
  for (const q of local.customQuestions) {
    const existing = customMap.get(q.id);
    if (!existing || (existing.situacaoValidacao !== "aprovada" && q.situacaoValidacao === "aprovada")) {
      customMap.set(q.id, q);
      stateNeedsPush = true;
    }
  }

  const mergedPrefs: UserPrefs = {
    ...DEFAULT_PREFS,
    ...stripSensitivePrefs(local.prefs),
    ...stripSensitivePrefs(cloud.prefs),
    aiApiKey: local.prefs.aiApiKey,
  };
  if (!cloud.prefs.lastSessionConfig && local.prefs.lastSessionConfig) {
    mergedPrefs.lastSessionConfig = local.prefs.lastSessionConfig;
    stateNeedsPush = true;
  }

  return {
    merged: {
      attempts,
      sessions: Array.from(sessionMap.values()),
      favorites: Array.from(favMap.values()),
      customQuestions: Array.from(customMap.values()),
      prefs: mergedPrefs,
    },
    localOnlyAttempts,
    stateNeedsPush,
  };
}

export async function fetchAllCloudAttempts(userId: string): Promise<AttemptRecord[]> {
  const all: AttemptRecord[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from("study_attempts")
      .select("data")
      .eq("user_id", userId)
      .order("attempted_at", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const rows = data ?? [];
    for (const row of rows) {
      all.push(row.data as unknown as AttemptRecord);
    }
    if (rows.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
  return all;
}

export async function pushAttemptsToCloud(userId: string, attempts: AttemptRecord[]): Promise<void> {
  if (attempts.length === 0) return;
  for (let i = 0; i < attempts.length; i += BATCH_SIZE) {
    const chunk = attempts.slice(i, i + BATCH_SIZE).map((a) => {
      const { attemptId: _omit, ...clean } = a;
      return {
        user_id: userId,
        question_id: clean.questionId,
        attempted_at: clean.timestamp,
        data: clean as unknown as NonNullable<Json>,
      };
    });
    const { error } = await supabase
      .from("study_attempts")
      .upsert(chunk, { onConflict: "user_id,question_id,attempted_at", ignoreDuplicates: true });
    if (error) throw error;
  }
}

export async function fetchCloudState(userId: string): Promise<{
  exists: boolean;
  sessions: SavedSession[];
  favorites: FavoriteRow[];
  customQuestions: Question[];
  prefs: Partial<UserPrefs>;
}> {
  const { data, error } = await supabase
    .from("study_state")
    .select("sessions, favorites, custom_questions, prefs")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    return { exists: false, sessions: [], favorites: [], customQuestions: [], prefs: {} };
  }
  return {
    exists: true,
    sessions: Array.isArray(data.sessions) ? (data.sessions as unknown as SavedSession[]) : [],
    favorites: Array.isArray(data.favorites) ? (data.favorites as unknown as FavoriteRow[]) : [],
    customQuestions: Array.isArray(data.custom_questions)
      ? (data.custom_questions as unknown as Question[])
      : [],
    prefs:
      data.prefs && typeof data.prefs === "object" && !Array.isArray(data.prefs)
        ? (data.prefs as unknown as Partial<UserPrefs>)
        : {},
  };
}

export async function pushStateToCloud(
  userId: string,
  state: {
    sessions: SavedSession[];
    favorites: FavoriteRow[];
    customQuestions: Question[];
    prefs: UserPrefs;
  }
): Promise<void> {
  const { error } = await supabase.from("study_state").upsert(
    {
      user_id: userId,
      sessions: state.sessions as unknown as NonNullable<Json>,
      favorites: state.favorites as unknown as NonNullable<Json>,
      custom_questions: state.customQuestions as unknown as NonNullable<Json>,
      prefs: stripSensitivePrefs(state.prefs) as unknown as NonNullable<Json>,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );
  if (error) throw error;
}

export function getStoredCloudOwner(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(OWNER_KEY);
  } catch {
    return null;
  }
}

export function setStoredCloudOwner(userId: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (userId) localStorage.setItem(OWNER_KEY, userId);
    else localStorage.removeItem(OWNER_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function getLocalSnapshot(): Promise<StudySnapshot> {
  const [attempts, sessions, favorites, customQuestions] = await Promise.all([
    DecoreDB.getAttempts(),
    DecoreDB.getSessions(),
    DecoreDB.getFavoriteRows(),
    DecoreDB.getCustomQuestions(),
  ]);
  return { attempts, sessions, favorites, customQuestions, prefs: DecoreDB.getPrefs() };
}

export async function syncWithCloud(userId: string): Promise<{
  uploadedAttempts: number;
  totalAttempts: number;
}> {
  const previousOwner = getStoredCloudOwner();
  const sameOrAnonymousLocal = !previousOwner || previousOwner === userId;

  const [cloudAttempts, cloudState, local] = await Promise.all([
    fetchAllCloudAttempts(userId),
    fetchCloudState(userId),
    getLocalSnapshot(),
  ]);

  const cloudSnapshot: StudySnapshot = {
    attempts: cloudAttempts,
    sessions: cloudState.sessions,
    favorites: cloudState.favorites,
    customQuestions: cloudState.customQuestions,
    prefs: { ...DEFAULT_PREFS, ...cloudState.prefs, aiApiKey: "" },
  };

  if (!sameOrAnonymousLocal) {
    await DecoreDB.replaceStudyData(cloudSnapshot);
    setStoredCloudOwner(userId);
    return { uploadedAttempts: 0, totalAttempts: cloudSnapshot.attempts.length };
  }

  const { merged, localOnlyAttempts, stateNeedsPush } = mergeStudySnapshots(local, cloudSnapshot);
  if (localOnlyAttempts.length > 0) {
    await pushAttemptsToCloud(userId, localOnlyAttempts);
  }
  if (!cloudState.exists || stateNeedsPush) {
    await pushStateToCloud(userId, merged);
  }
  await DecoreDB.replaceStudyData(merged);
  setStoredCloudOwner(userId);
  return { uploadedAttempts: localOnlyAttempts.length, totalAttempts: merged.attempts.length };
}