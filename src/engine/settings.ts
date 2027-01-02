import { session } from "../bridge/save-session";
import type { Quality } from "../art/quality";
import type { Tone } from "../bridge/reader";
import type { Saved } from "../bridge/english";

const profile = new URLSearchParams(globalThis.location?.search).get("profile");
export const profileId = session
  ? "cloud." + session.owner + "." + session.id
  : profile && /^[a-z0-9-]{1,36}$/.test(profile)
    ? profile
    : "player";

// Independent of worlds, so the home page can load settings without opening a game.
// Each setting has its own key. Adding a preference doesn't require a DB upgrade.
export type CapturePrefs = {
  photoWatermark: boolean;
  clipLimit: number | null;
  clipRatio: "source" | "wide" | "tall";
  clipWatermark: boolean;
  clipAudio: boolean;
};
type Settings = {
  chinese: boolean;
  performanceMonitor: boolean;
  quality: Quality;
  keepVoice: boolean;
  keepDictation: boolean;
  tone: Tone;
  phrases: Saved[];
  capture: CapturePrefs;
  ai: { version: 1 | 2; key: CryptoKey; iv: Uint8Array<ArrayBuffer>; ciphertext: ArrayBuffer };
};

function migrate(store: IDBObjectStore) {
  // Leave old values intact for older builds. Only import them on first creation.
  try {
    const cn = localStorage.getItem("genesis-cn");
    const voice = localStorage.getItem("genesis-voice-" + profileId);
    const tone = localStorage.getItem("genesis-reader-" + profileId);
    if (cn !== null) store.put(cn === "1", "chinese");
    if (voice !== null) store.put(voice === "on", "keepVoice");
    if (tone) store.put(tone, "tone");
    const saved = localStorage.getItem("genesis-saved-" + profileId);
    if (saved) store.put(JSON.parse(saved), "phrases");
  } catch {
    // Unavailable localStorage or invalid legacy JSON must not block new settings.
  }
}

let opening: Promise<IDBDatabase> | undefined;
function database() {
  if (opening) return opening;
  opening = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("guji-settings-" + profileId, 1);
    request.onupgradeneeded = () => migrate(request.result.createObjectStore("settings"));
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = db.onversionchange = () => {
        db.close();
        opening = undefined;
      };
      resolve(db);
    };
  }).catch((error) => {
    opening = undefined;
    throw error;
  });
  return opening;
}

export async function readSetting<K extends keyof Settings>(key: K): Promise<Settings[K] | undefined> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const request = db.transaction("settings").objectStore("settings").get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function writeSetting<K extends keyof Settings>(key: K, value: Settings[K] | undefined) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction("settings", "readwrite");
    const store = tx.objectStore("settings");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    if (value === undefined) store.delete(key);
    else store.put(value, key);
    // Submit before navigation can interrupt the automatic commit on the next task.
    tx.commit?.();
  });
}

// Reject a stale list instead of overwriting another tab's additions or deletions.
export async function replaceAI(previous: string, next?: Settings["ai"]) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction("settings", "readwrite");
    const store = tx.objectStore("settings");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    const request = store.get("ai");
    request.onsuccess = () => {
      if (String(request.result?.iv) !== previous) return tx.abort();
      if (next) store.put(next, "ai");
      else store.delete("ai");
    };
  });
}
