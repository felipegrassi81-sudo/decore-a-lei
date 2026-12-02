// Syncs the legacy app's local data (IndexedDB via window.DecoreDB) with Lovable Cloud.
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

type Backup = { app: string; [k: string]: unknown };
type DecoreDB = {
  init(): Promise<boolean>;
  exportBackup(): Promise<Backup>;
  importBackup(p: Backup, merge?: boolean): Promise<unknown>;
  [k: string]: unknown;
};

const OWNER_KEY = "decore_owner_v1";
const PREFS_KEY = "decore_a_lei_prefs_v1";
const WRITE_METHODS = [
  "recordAttempt", "saveSession", "deleteSession", "toggleFavorite",
  "saveCustomQuestion", "deleteCustomQuestion", "importBackup", "savePrefs",
];
const EMPTY: Backup = { app: "DECORE A LEI", attempts: [], sessions: [], favorites: [], customQuestions: [] };

export type SyncStatus = "loading" | "saved" | "saving" | "error";

function getDB(): DecoreDB {
  return (window as unknown as { DecoreDB: DecoreDB }).DecoreDB;
}

/** Loads this user's cloud copy into the browser before the app starts. */
export async function pullFromCloud(userId: string) {
  const db = getDB();
  await db.init();
  const { data, error } = await supabase
    .from("user_backups").select("data").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  const owner = localStorage.getItem(OWNER_KEY);
  const cloud = data?.data as Backup | null;
  const otherOwner = !!owner && owner !== userId;
  if (otherOwner) localStorage.removeItem(PREFS_KEY);
  if (cloud && cloud.app === "DECORE A LEI") {
    await db.importBackup(cloud, false);
  } else if (otherOwner) {
    await db.importBackup(EMPTY, false);
  }
  // else: first sign-in on this browser keeps existing local progress and uploads it.
  localStorage.setItem(OWNER_KEY, userId);
  return !cloud;
}

export async function pushToCloud(userId: string) {
  const backup = await getDB().exportBackup();
  const { error } = await supabase.from("user_backups").upsert({
    user_id: userId,
    data: backup as unknown as NonNullable<Json>,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}

/** Wraps every write so changes upload automatically (debounced). Returns a flush function. */
export function startAutoSync(userId: string, onStatus: (s: SyncStatus) => void) {
  const db = getDB();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = async () => {
    timer = undefined;
    onStatus("saving");
    try {
      await pushToCloud(userId);
      onStatus("saved");
    } catch (e) {
      console.error("Cloud sync failed", e);
      onStatus("error");
    }
  };
  const schedule = () => {
    onStatus("saving");
    if (timer) clearTimeout(timer);
    timer = setTimeout(run, 1500);
  };
  for (const name of WRITE_METHODS) {
    const orig = db[name] as ((...a: unknown[]) => unknown) | undefined;
    if (typeof orig !== "function") continue;
    db[name] = function (this: unknown, ...args: unknown[]) {
      const r = orig.apply(this, args);
      Promise.resolve(r).then(schedule, () => {});
      return r;
    };
  }
  const flush = async () => {
    if (timer) {
      clearTimeout(timer);
      await run();
    }
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void flush();
  });
  return flush;
}
