/** Fitting a frame into the canvas, and colour helpers shared by the renderers. */

export interface Fit {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Place a frame of the given aspect into a box, either covering it (cropping
 * the overflow, like a selfie camera) or contained in it (letterboxed).
 */
export function fitFrame(boxW: number, boxH: number, aspect: number, mode: 'cover' | 'contain'): Fit {
  const boxAspect = boxW / boxH;
  const wide = mode === 'cover' ? aspect > boxAspect : aspect < boxAspect;
  const width = wide ? boxH * aspect : boxW;
  const height = wide ? boxH : boxW / aspect;
  return { x: (boxW - width) / 2, y: (boxH - height) / 2, width, height };
}

/** Hue (degrees) for a pitch: the colour wheel goes once round per octave. */
export function hueForMidi(midi: number): number {
  return (((midi % 12) / 12) * 360 + 200) % 360;
}

/** Index of the first rising zero crossing within `limit` samples (0 if none). */
export function risingZeroCrossing(data: ArrayLike<number>, limit: number): number {
  for (let i = 1; i < Math.min(limit, data.length); i++) {
    if ((data[i - 1] ?? 0) < 0 && (data[i] ?? 0) >= 0) return i;
  }
  return 0;
}
