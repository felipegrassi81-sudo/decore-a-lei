import { supabase } from "@/integrations/supabase/client";
import { DEFAULT_PREFS, DecoreDB } from "@/lib/decore-db";
import type { AttemptRecord, FavoriteRow, Question, SavedSession, UserPrefs } from "@/types/decore";

const OWNER_KEY = "decore_a_lei_cloud_owner_v1";

export interface StudySnapshot {
  attempts: AttemptRecord[];
  sessions: SavedSession[];
  favorites: FavoriteRow[];
  customQuestions: Question[];
  prefs: UserPrefs;
}

interface UserBackupRow {
  user_id: string;
  data: Partial<StudySnapshot> | null;
  updated_at?: string;
}

// `user_backups` is the table provisioned in Supabase (`drizzle/migrations/0000_create_user_backups.sql`).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const userBackupsTable = () => (supabase as any).from("user_backups");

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

async function fetchBackupRow(userId: string): Promise<{ exists: boolean; snapshot: StudySnapshot }> {
  const { data, error } = (await userBackupsTable()
    .select("data")
    .eq("user_id", userId)
    .maybeSingle()) as { data: UserBackupRow | null; error: Error | null };

  if (error) throw error;

  const raw = data?.data;
  if (!raw || typeof raw !== "object") {
    return {
      exists: Boolean(data),
      snapshot: {
        attempts: [],
        sessions: [],
        favorites: [],
        customQuestions: [],
        prefs: { ...DEFAULT_PREFS, aiApiKey: "" },
      },
    };
  }

  return {
    exists: true,
    snapshot: {
      attempts: Array.isArray(raw.attempts) ? raw.attempts : [],
      sessions: Array.isArray(raw.sessions) ? raw.sessions : [],
      favorites: Array.isArray(raw.favorites) ? raw.favorites : [],
      customQuestions: Array.isArray(raw.customQuestions) ? raw.customQuestions : [],
      prefs:
        raw.prefs && typeof raw.prefs === "object" && !Array.isArray(raw.prefs)
          ? { ...DEFAULT_PREFS, ...raw.prefs, aiApiKey: "" }
          : { ...DEFAULT_PREFS, aiApiKey: "" },
    },
  };
}

async function saveBackupSnapshot(userId: string, snapshot: StudySnapshot): Promise<void> {
  const cleanAttempts = snapshot.attempts.map(({ attemptId: _omit, ...rest }) => rest);
  const payload: StudySnapshot = {
    attempts: cleanAttempts,
    sessions: snapshot.sessions,
    favorites: snapshot.favorites,
    customQuestions: snapshot.customQuestions,
    prefs: stripSensitivePrefs(snapshot.prefs),
  };

  const { error } = (await userBackupsTable().upsert(
    {
      user_id: userId,
      data: payload,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  )) as { error: Error | null };

  if (error) throw error;
}

export async function fetchAllCloudAttempts(userId: string): Promise<AttemptRecord[]> {
  const { snapshot } = await fetchBackupRow(userId);
  return snapshot.attempts;
}

export async function pushAttemptsToCloud(userId: string, attempts: AttemptRecord[]): Promise<void> {
  if (attempts.length === 0) return;
  const { snapshot } = await fetchBackupRow(userId);
  const existingMap = new Map<string, AttemptRecord>();
  for (const a of snapshot.attempts) existingMap.set(attemptKey(a), a);
  for (const a of attempts) existingMap.set(attemptKey(a), a);
  const mergedAttempts = Array.from(existingMap.values()).sort((a, b) =>
    a.timestamp.localeCompare(b.timestamp)
  );
  await saveBackupSnapshot(userId, { ...snapshot, attempts: mergedAttempts });
}

export async function fetchCloudState(userId: string): Promise<{
  exists: boolean;
  sessions: SavedSession[];
  favorites: FavoriteRow[];
  customQuestions: Question[];
  prefs: Partial<UserPrefs>;
}> {
  const { exists, snapshot } = await fetchBackupRow(userId);
  return {
    exists,
    sessions: snapshot.sessions,
    favorites: snapshot.favorites,
    customQuestions: snapshot.customQuestions,
    prefs: snapshot.prefs,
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
  const { snapshot } = await fetchBackupRow(userId);
  await saveBackupSnapshot(userId, {
    attempts: snapshot.attempts,
    sessions: state.sessions,
    favorites: state.favorites,
    customQuestions: state.customQuestions,
    prefs: state.prefs,
  });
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

  const [{ exists: cloudExists, snapshot: cloudSnapshot }, local] = await Promise.all([
    fetchBackupRow(userId),
    getLocalSnapshot(),
  ]);

  if (!sameOrAnonymousLocal) {
    await DecoreDB.replaceStudyData(cloudSnapshot);
    setStoredCloudOwner(userId);
    return { uploadedAttempts: 0, totalAttempts: cloudSnapshot.attempts.length };
  }

  const { merged, localOnlyAttempts, stateNeedsPush } = mergeStudySnapshots(local, cloudSnapshot);
  if (!cloudExists || localOnlyAttempts.length > 0 || stateNeedsPush) {
    await saveBackupSnapshot(userId, merged);
  }
  await DecoreDB.replaceStudyData(merged);
  setStoredCloudOwner(userId);
  return { uploadedAttempts: localOnlyAttempts.length, totalAttempts: merged.attempts.length };
}
