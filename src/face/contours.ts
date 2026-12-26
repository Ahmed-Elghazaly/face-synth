/**
 * Face outlines for drawing, from two places:
 *
 * - {@link contoursFromLandmarks}: the camera path. Picks the outline loops out
 *   of MediaPipe's 478-point face mesh and mirrors them for the selfie view.
 * - {@link drawnFace}: the demo and puppet path. Builds the same outlines from
 *   the feature values alone, so the simulated face moves exactly as the
 *   controls say and both paths share one renderer.
 */

import type { FaceContours, FaceFeatures, Point } from './types';

/**
 * Ordered loops through MediaPipe's canonical face mesh. "Left" and "right"
 * are the subject's own. Each consecutive pair is an edge of MediaPipe's own
 * contour topology (checked in tests/contours.test.ts).
 */
export const MESH_LOOPS = {
  oval: [
    10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150,
    136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
  ],
  leftBrow: [276, 283, 282, 295, 285, 336, 296, 334, 293, 300],
  rightBrow: [46, 53, 52, 65, 55, 107, 66, 105, 63, 70],
  leftEye: [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466],
  rightEye: [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246],
  lipsOuter: [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185],
  lipsInner: [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191],
} as const;

/** Iris centre landmarks (present in the 478-point model). */
export const IRIS_CENTRES = [468, 473] as const;

export interface Landmark {
  readonly x: number;
  readonly y: number;
}

/** Outlines from a MediaPipe landmark list (unmirrored image coordinates). */
export function contoursFromLandmarks(landmarks: readonly Landmark[], meshStride = 3): FaceContours {
  const mirror = (l: Landmark | undefined): Point => ({ x: 1 - (l?.x ?? 0), y: l?.y ?? 0 });
  const loop = (indices: readonly number[]) => indices.map((i) => mirror(landmarks[i]));
  const mesh: Point[] = [];
  for (let i = 0; i < Math.min(landmarks.length, 468); i += meshStride) mesh.push(mirror(landmarks[i]));
  return {
    oval: loop(MESH_LOOPS.oval),
    leftBrow: loop(MESH_LOOPS.leftBrow),
    rightBrow: loop(MESH_LOOPS.rightBrow),
    leftEye: loop(MESH_LOOPS.leftEye),
    rightEye: loop(MESH_LOOPS.rightEye),
    lipsOuter: loop(MESH_LOOPS.lipsOuter),
    lipsInner: loop(MESH_LOOPS.lipsInner),
    irises: landmarks.length > IRIS_CENTRES[1] ? IRIS_CENTRES.map((i) => mirror(landmarks[i])) : [],
    mesh,
  };
}

/** Where to put a drawn face, in normalized frame coordinates (the frame is square). */
export interface FacePlacement {
  readonly cx: number;
  readonly cy: number;
  /** Half the face width. */
  readonly size: number;
}

export const DEFAULT_PLACEMENT: FacePlacement = { cx: 0.5, cy: 0.5, size: 0.22 };

/** Largest on-screen rotation of the drawn face, in radians, at headTilt ±1. */
export const DRAWN_MAX_TILT = (22 * Math.PI) / 180;

/**
 * A stylised face whose parts follow the features: brows lift, eyes close,
 * the jaw drops, lips stretch, purse and curl, and the whole head tilts,
 * turns and nods. Coordinates are mirrored like the camera view.
 */
export function drawnFace(f: FaceFeatures, place: FacePlacement = DEFAULT_PLACEMENT): FaceContours {
  const roll = f.headTilt * DRAWN_MAX_TILT;
  const [c, s] = [Math.cos(roll), Math.sin(roll)];
  // Turning and nodding slide the features across the face, a cheap stand-in for 3D.
  const shiftX = f.headTurn * 0.22;
  const shiftY = -f.headNod * 0.16;
  const toFrame = (x: number, y: number, parallax = 1): Point => {
    const px = x + shiftX * parallax;
    const py = y + shiftY * parallax;
    return { x: place.cx + (px * c - py * s) * place.size, y: place.cy + (px * s + py * c) * place.size };
  };

  const jaw = f.mouthOpen * 0.16;
  const puff = f.cheekPuff * 0.12;
  const oval = ring(40, (t) => {
    const a = t * Math.PI * 2;
    const lower = Math.max(0, Math.sin(a));
    const x = Math.cos(a) * (1 + puff * lower) * (1 - Math.abs(f.headTurn) * 0.06);
    const y = Math.sin(a) * 1.3 + lower * jaw;
    return toFrame(x, y, 0.15);
  });

  const brow = (side: -1 | 1): Point[] => {
    const lift = f.browRaise * 0.16 - f.browFurrow * 0.05;
    // Furrowing pulls the inner ends down and together.
    const innerDrop = f.browFurrow * 0.1;
    const xs = [0.14, 0.27, 0.42, 0.58, 0.66];
    const arch = [0.02, -0.04, -0.07, -0.05, 0.01];
    const top = xs.map((x, i) => {
      const inner = 1 - i / (xs.length - 1);
      return toFrame(side * (x + innerDrop * inner * 0.3), -0.5 - lift + arch[i]! + innerDrop * inner);
    });
    const bottom = [...top].reverse().map((p) => ({ x: p.x - s * 0.06 * place.size, y: p.y + c * 0.06 * place.size }));
    return [...top, ...bottom];
  };

  const eye = (side: -1 | 1, blink: number): Point[] => {
    const openness = Math.max(0.04, 1 - blink) * (1 - f.smile * 0.25);
    return ring(16, (t) => {
      const a = t * Math.PI * 2;
      return toFrame(side * 0.38 + Math.cos(a) * 0.17, -0.2 + Math.sin(a) * 0.075 * openness);
    });
  };

  const mouthWidth = 0.32 + f.smile * 0.12 - f.pucker * 0.15;
  const mouthOpen = 0.015 + f.mouthOpen * 0.3 * (1 - f.pucker * 0.35) + f.pucker * 0.03;
  const curl = f.smile * 0.08 - f.browFurrow * 0.02;
  const mouthY = 0.58 + jaw * 0.6;
  const lips = (inset: number): Point[] =>
    ring(24, (t) => {
      const a = t * Math.PI * 2;
      const x = Math.cos(a) * (mouthWidth - inset * 0.5);
      // Upper lip (sin < 0) moves little; the lower lip follows the jaw.
      const sin = Math.sin(a);
      const open = sin < 0 ? mouthOpen * 0.35 : mouthOpen;
      const thickness = sin < 0 ? 0.05 : 0.065;
      const y = mouthY + sin * Math.max(0.005, open + thickness - inset) - curl * Math.cos(a) ** 2;
      return toFrame(x, y);
    });

  const eyeOpenEnough = (blink: number) => blink < 0.6;
  const irises: Point[] = [];
  if (eyeOpenEnough(f.blinkRight)) irises.push(toFrame(-0.38, -0.2));
  if (eyeOpenEnough(f.blinkLeft)) irises.push(toFrame(0.38, -0.2));

  return {
    oval,
    // Mirrored view: the subject's left side appears on the viewer's right.
    leftBrow: brow(1),
    rightBrow: brow(-1),
    leftEye: eye(1, f.blinkLeft),
    rightEye: eye(-1, f.blinkRight),
    lipsOuter: lips(0),
    lipsInner: lips(0.05),
    irises,
    mesh: [],
  };
}

function ring(n: number, at: (t: number) => Point): Point[] {
  return Array.from({ length: n }, (_, i) => at(i / n));
}
