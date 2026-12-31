// These strings are stored in browser settings. Auto chooses a concrete render level.
export enum Quality {
  Auto = "auto",
  High = "high",
  Low = "low",
}

export const QUALITY_MODES: readonly Quality[] = Object.values(Quality);
export type QualityLevel = Exclude<Quality, Quality.Auto>;

// Renderer budget for each level. "auto" starts high and steps down when frames stay slow.
export const QUALITY_PRESETS: Record<QualityLevel, { pixelRatio: number; shadowMap: number }> = {
  [Quality.High]: { pixelRatio: 1.8, shadowMap: 1536 },
  [Quality.Low]: { pixelRatio: 1, shadowMap: 768 },
};

export function isQuality(value: unknown): value is Quality {
  return QUALITY_MODES.some((mode) => mode === value);
}

export function pixelRatioFor(level: QualityLevel, devicePixelRatio: number) {
  return Math.min(devicePixelRatio || 1, QUALITY_PRESETS[level].pixelRatio);
}

// Auto quality reads the same two-second windows as FrameRate. Two slow windows lower the
// budget; four fast ones try restoring it once. If that restore stalls again, stay low.
export class AdaptiveQuality {
  private slow = 0;
  private fast = 0;
  private retried = false;

  constructor(private level: QualityLevel = Quality.High) {}

  reset(level: QualityLevel = Quality.High) {
    this.level = level;
    this.retried = false;
    this.clear();
  }

  // Drop partial windows when the scene pauses, switches worlds or returns from background.
  clear() {
    this.slow = this.fast = 0;
  }

  sample(fps: number): QualityLevel | undefined {
    if (fps < 24) {
      this.slow++;
      this.fast = 0;
    } else if (fps >= 50) {
      this.fast++;
      this.slow = 0;
    } else {
      this.slow = this.fast = 0;
    }
    if (this.level === Quality.High) {
      if (this.slow < 2) return;
      this.level = Quality.Low;
      this.slow = this.fast = 0;
      return this.level;
    }
    if (this.retried || this.fast < 4) return;
    this.level = Quality.High;
    this.slow = this.fast = 0;
    this.retried = true;
    return this.level;
  }
}
