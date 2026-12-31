import { readSetting, writeSetting, type CapturePrefs } from "../engine/settings";

const defaults: CapturePrefs = {
  photoWatermark: true,
  clipLimit: 5,
  clipRatio: "source",
  clipWatermark: true,
  clipAudio: true,
};

const limits = new Set([5, 10, 30, null]);
const ratios = new Set(["source", "wide", "tall"]);

function normalize(value: unknown): CapturePrefs {
  const saved = value && typeof value === "object" ? (value as Partial<CapturePrefs>) : {};
  return {
    photoWatermark:
      typeof saved.photoWatermark === "boolean" ? saved.photoWatermark : defaults.photoWatermark,
    clipLimit: limits.has(saved.clipLimit as number | null)
      ? (saved.clipLimit as number | null)
      : defaults.clipLimit,
    clipRatio: ratios.has(saved.clipRatio as string)
      ? (saved.clipRatio as CapturePrefs["clipRatio"])
      : defaults.clipRatio,
    clipWatermark:
      typeof saved.clipWatermark === "boolean" ? saved.clipWatermark : defaults.clipWatermark,
    clipAudio: typeof saved.clipAudio === "boolean" ? saved.clipAudio : defaults.clipAudio,
  };
}

let cached: CapturePrefs | undefined;
let loading: Promise<CapturePrefs> | undefined;

export function loadCapturePrefs(): Promise<CapturePrefs> {
  if (cached) return Promise.resolve(cached);
  loading ??= readSetting("capture")
    .then((value) => {
      if (!cached) cached = normalize(value);
      return cached;
    })
    .catch(() => {
      cached ??= { ...defaults };
      return cached;
    })
    .finally(() => {
      loading = undefined;
    });
  return loading;
}

export function capturePrefs(): CapturePrefs {
  return cached ?? defaults;
}

export function saveCapturePrefs(patch: Partial<CapturePrefs>) {
  return loadCapturePrefs().then(() => {
    const next = normalize({ ...capturePrefs(), ...patch });
    cached = next;
    return writeSetting("capture", next).catch(() => {});
  });
}

void loadCapturePrefs();
