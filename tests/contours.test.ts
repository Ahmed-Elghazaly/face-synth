import { FaceLandmarker } from '@mediapipe/tasks-vision';
import { describe, expect, it } from 'vitest';
import { contoursFromLandmarks, drawnFace, IRIS_CENTRES, MESH_LOOPS } from '../src/face/contours';
import type { Point } from '../src/face/types';
import { face } from './helpers';

const edgeSet = (connections: { start: number; end: number }[]) => {
  const set = new Set<string>();
  for (const { start, end } of connections) {
    set.add(`${start}-${end}`);
    set.add(`${end}-${start}`);
  }
  return set;
};

const height = (pts: readonly Point[]) => Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y));
const width = (pts: readonly Point[]) => Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x));
const mean = (pts: readonly Point[]) => ({
  x: pts.reduce((a, p) => a + p.x, 0) / pts.length,
  y: pts.reduce((a, p) => a + p.y, 0) / pts.length,
});

describe('MESH_LOOPS', () => {
  // Every step of every loop must be an edge in MediaPipe's own topology, so
  // the outlines can never cut across the face.
  const topology = {
    oval: FaceLandmarker.FACE_LANDMARKS_FACE_OVAL,
    leftBrow: FaceLandmarker.FACE_LANDMARKS_LEFT_EYEBROW,
    rightBrow: FaceLandmarker.FACE_LANDMARKS_RIGHT_EYEBROW,
    leftEye: FaceLandmarker.FACE_LANDMARKS_LEFT_EYE,
    rightEye: FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE,
    lipsOuter: FaceLandmarker.FACE_LANDMARKS_LIPS,
    lipsInner: FaceLandmarker.FACE_LANDMARKS_LIPS,
  } as const;

  for (const [name, loop] of Object.entries(MESH_LOOPS) as [keyof typeof MESH_LOOPS, readonly number[]][]) {
    it(`${name} follows MediaPipe's mesh`, () => {
      const edges = edgeSet(topology[name]);
      // MediaPipe draws each brow as two open strips (lower and upper edge);
      // the loop walks one and back along the other, so the two joins are ours.
      const brow = name === 'leftBrow' || name === 'rightBrow';
      for (let i = 0; i < loop.length; i++) {
        if (brow && (i === loop.length / 2 - 1 || i === loop.length - 1)) continue;
        const key = `${loop[i]}-${loop[(i + 1) % loop.length]}`;
        expect(edges.has(key), key).toBe(true);
      }
      expect(new Set(loop).size).toBe(loop.length);
    });
  }
});

describe('contoursFromLandmarks', () => {
  it('mirrors x for the selfie view and finds the irises', () => {
    const landmarks = Array.from({ length: 478 }, (_, i) => ({ x: (i % 10) / 10, y: 0.5 }));
    const c = contoursFromLandmarks(landmarks);
    expect(c.oval[0]!.x).toBeCloseTo(1 - landmarks[MESH_LOOPS.oval[0]]!.x);
    expect(c.irises).toHaveLength(2);
    expect(c.irises[0]!.x).toBeCloseTo(1 - landmarks[IRIS_CENTRES[0]]!.x);
    expect(c.mesh.length).toBe(Math.ceil(468 / 3));
  });

  it('copes with the 468-point model that has no irises', () => {
    const c = contoursFromLandmarks(Array.from({ length: 468 }, () => ({ x: 0.5, y: 0.5 })));
    expect(c.irises).toEqual([]);
  });
});

describe('drawnFace', () => {
  it('opens the mouth, raises the brows and closes the eyes as the features say', () => {
    const rest = drawnFace(face());
    expect(height(drawnFace(face({ mouthOpen: 1 })).lipsInner)).toBeGreaterThan(height(rest.lipsInner) * 3);
    expect(mean(drawnFace(face({ browRaise: 1 })).leftBrow).y).toBeLessThan(mean(rest.leftBrow).y);
    expect(height(drawnFace(face({ blinkLeft: 1 })).leftEye)).toBeLessThan(height(rest.leftEye) * 0.2);
    expect(drawnFace(face({ blinkLeft: 1 })).irises).toHaveLength(1);
    expect(width(drawnFace(face({ smile: 1 })).lipsOuter)).toBeGreaterThan(width(rest.lipsOuter));
    expect(width(drawnFace(face({ pucker: 1 })).lipsOuter)).toBeLessThan(width(rest.lipsOuter));
  });

  it('tilts clockwise on screen for a tilt toward your right shoulder', () => {
    const tilted = drawnFace(face({ headTilt: 1 }));
    // The top of the oval (first point is at 3 o'clock; a quarter turn later is 6, so take the minimum y point).
    const top = tilted.oval.reduce((a, p) => (p.y < a.y ? p : a));
    expect(top.x).toBeGreaterThan(0.5);
  });

  it('draws the subject’s left side on the viewer’s right, like a mirror', () => {
    const c = drawnFace(face());
    expect(mean(c.leftEye).x).toBeGreaterThan(mean(c.rightEye).x);
  });
});
