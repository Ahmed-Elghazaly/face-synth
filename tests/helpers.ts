import { neutralFeatures, type FaceFeatures } from '../src/face/types';

/** A neutral face with some features overridden. */
export function face(overrides: Partial<FaceFeatures> = {}): FaceFeatures {
  return { ...neutralFeatures(), ...overrides };
}

export const deg = (d: number) => (d * Math.PI) / 180;
