import type { Quality } from "../engine/settings";

export type QualityLevel = "high" | "low";

// Renderer budget for each level. "auto" starts high and steps down when frames stay slow.
export const QUALITY_PRESETS: Record<QualityLevel, { pixelRatio: number; shadowMap: number }> = {
  high: { pixelRatio: 1.8, shadowMap: 1536 },
  low: { pixelRatio: 1, shadowMap: 768 },
};

export function isQuality(value: unknown): value is Quality {
  return value === "auto" || value === "high" || value === "low";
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

  constructor(private level: QualityLevel = "high") {}

  reset(level: QualityLevel = "high") {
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
    if (this.level === "high") {
      if (this.slow < 2) return;
      this.level = "low";
      this.slow = this.fast = 0;
      return this.level;
    }
    if (this.retried || this.fast < 4) return;
    this.level = "high";
    this.slow = this.fast = 0;
    this.retried = true;
    return this.level;
  }
}
