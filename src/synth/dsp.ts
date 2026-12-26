/**
 * Pure signal helpers for building the audio graph: a deterministic reverb
 * impulse response and the drive stage's soft-clipping curve.
 */

/** Small deterministic PRNG (mulberry32), so the reverb sounds the same on every load. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A stereo reverb impulse: exponentially decaying noise whose high end dies
 * faster than its low end (as in a real room, where air and soft surfaces eat
 * treble first), with a short pre-delay.
 */
export function reverbImpulse(
  sampleRate: number,
  seconds: number,
  seed = 7,
  preDelay = 0.012,
): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const length = Math.max(1, Math.round(sampleRate * seconds));
  const channels: [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] = [
    new Float32Array(length),
    new Float32Array(length),
  ];
  const start = Math.round(sampleRate * preDelay);
  channels.forEach((data, ch) => {
    const rand = mulberry32(seed + ch * 101);
    let lowpassed = 0;
    for (let i = start; i < length; i++) {
      const t = (i - start) / sampleRate;
      const progress = t / seconds;
      const envelope = Math.exp(-6.9 * progress); // -60 dB at the end
      // One-pole low-pass whose cutoff falls over time: the tail darkens.
      const k = 0.9 - 0.75 * progress;
      lowpassed += k * (rand() * 2 - 1 - lowpassed);
      data[i] = lowpassed * envelope;
    }
    // Normalise so loudness doesn't depend on length.
    let energy = 0;
    for (let i = 0; i < length; i++) energy += data[i]! ** 2;
    const scale = energy > 0 ? 1 / Math.sqrt(energy) : 0;
    for (let i = 0; i < length; i++) data[i]! *= scale * 0.9;
  });
  return channels;
}

/**
 * A soft-clipping transfer curve for a WaveShaperNode. `amount` 0 is (almost)
 * clean; 1 is heavily saturated. Uses a normalised tanh, so the output always
 * spans -1..1 and the curve is odd-symmetric (no DC offset).
 */
export function driveCurve(amount: number, size = 1024): Float32Array<ArrayBuffer> {
  const k = 1 + Math.min(1, Math.max(0, amount)) * 24;
  const curve = new Float32Array(size);
  const norm = Math.tanh(k);
  for (let i = 0; i < size; i++) {
    const x = (i / (size - 1)) * 2 - 1;
    curve[i] = Math.tanh(k * x) / norm;
  }
  return curve;
}
