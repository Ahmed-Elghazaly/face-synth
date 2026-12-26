/**
 * The 1€ filter (Casiez, Roussel & Vogel, CHI 2012): a low-pass filter whose
 * cutoff rises with speed. Slow movements are smoothed hard, which removes
 * the tracker's jitter when you hold still; fast movements pass through with
 * little lag, so a quick eyebrow flick still feels instant.
 *
 * https://gery.casiez.net/1euro/
 */

export interface OneEuroOptions {
  /** Cutoff in Hz when still. Lower = smoother but laggier at rest. */
  readonly minCutoff: number;
  /** How fast the cutoff rises with speed. Higher = less lag on fast moves. */
  readonly beta: number;
  /** Cutoff in Hz for the speed estimate itself. */
  readonly derivativeCutoff: number;
}

export const DEFAULT_ONE_EURO: OneEuroOptions = { minCutoff: 1.2, beta: 0.6, derivativeCutoff: 1 };

/** Smoothing factor of a first-order low-pass at `cutoff` Hz for a step of `dt` seconds. */
export function smoothingFactor(dt: number, cutoff: number): number {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
}

export class OneEuroFilter {
  private x: number | null = null;
  private dx = 0;
  private lastTime = 0;

  constructor(private readonly options: OneEuroOptions = DEFAULT_ONE_EURO) {}

  /** Feed a sample taken at `timeSec` seconds; returns the filtered value. */
  filter(value: number, timeSec: number): number {
    if (this.x === null) {
      this.x = value;
      this.lastTime = timeSec;
      return value;
    }
    const dt = timeSec - this.lastTime;
    // Repeated or out-of-order timestamps: nothing new to learn.
    if (dt <= 0) return this.x;
    this.lastTime = timeSec;

    const rawDx = (value - this.x) / dt;
    this.dx += smoothingFactor(dt, this.options.derivativeCutoff) * (rawDx - this.dx);
    const cutoff = this.options.minCutoff + this.options.beta * Math.abs(this.dx);
    this.x += smoothingFactor(dt, cutoff) * (value - this.x);
    return this.x;
  }

  /** The current speed estimate, in units per second. */
  get velocity(): number {
    return this.dx;
  }

  reset(): void {
    this.x = null;
    this.dx = 0;
  }
}
