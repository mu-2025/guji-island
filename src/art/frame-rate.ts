// The first draw releases the lite entry gate. An initially covered
// canvas must still finish loading and report its first usable frame.
export function canSuspendScene(covered: boolean, needsFirstScene: boolean, ready: boolean) {
  return covered && (!needsFirstScene || ready);
}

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

  sample(now: number, notify: () => boolean, report?: (fps: number) => void) {
    if (this.start === undefined) {
      this.start = now;
      return;
    }
    this.frames++;
    const elapsed = now - this.start;
    if (elapsed < 2000) return;
    const fps = (this.frames * 1000) / elapsed;
    this.slow = fps < 24 ? this.slow + 1 : 0;
    this.start = now;
    this.frames = 0;
    report?.(fps);
    if (!this.warned && this.slow >= 3) this.warned = notify();
  }
}
