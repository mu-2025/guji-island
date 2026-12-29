// Count completed scene renders, not animation callbacks skipped by Stage's frame limiter.
export class FrameRate {
  private start?: number;
  private frames = 0;
  private slow = 0;
  private warned = false;

  reset = () => {
    this.start = undefined;
    this.frames = this.slow = 0;
  };

  sample(now: number, notify: () => boolean) {
    if (this.warned) return;
    if (this.start === undefined) {
      this.start = now;
      return;
    }
    this.frames++;
    const elapsed = now - this.start;
    if (elapsed < 2000) return;
    this.slow = this.frames * 1000 < 24 * elapsed ? this.slow + 1 : 0;
    this.start = now;
    this.frames = 0;
    if (this.slow >= 3) this.warned = notify();
  }
}
