import { describe, expect, it } from 'vitest';
import { matrixFromPose, poseFromMatrix, POSE_SIGNS } from '../src/face/pose';
import { deg } from './helpers';

describe('poseFromMatrix', () => {
  it('reads an identity transform as a level, frontal head', () => {
    const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -40, 1];
    const pose = poseFromMatrix(identity);
    expect(pose.roll).toBeCloseTo(0);
    expect(pose.yaw).toBeCloseTo(0);
    expect(pose.pitch).toBeCloseTo(0);
  });

  it('round-trips angles through a rotation matrix', () => {
    const cases = [
      { roll: deg(12), yaw: 0, pitch: 0 },
      { roll: 0, yaw: deg(-25), pitch: 0 },
      { roll: 0, yaw: 0, pitch: deg(15) },
      { roll: deg(-8), yaw: deg(20), pitch: deg(-10) },
    ];
    for (const pose of cases) {
      const back = poseFromMatrix(matrixFromPose(pose));
      expect(back.roll).toBeCloseTo(pose.roll, 6);
      expect(back.yaw).toBeCloseTo(pose.yaw, 6);
      expect(back.pitch).toBeCloseTo(pose.pitch, 6);
    }
  });

  it('ignores scale, so distance from the camera does not change the angles', () => {
    const pose = { roll: deg(10), yaw: deg(-15), pitch: deg(5) };
    const near = poseFromMatrix(matrixFromPose(pose, 2.5));
    expect(near.roll).toBeCloseTo(pose.roll, 6);
    expect(near.yaw).toBeCloseTo(pose.yaw, 6);
    expect(near.pitch).toBeCloseTo(pose.pitch, 6);
  });

  it('reads a counter-clockwise roll in the camera image as a tilt toward your right shoulder', () => {
    // Rotation about the camera's +Z (pointing at the viewer), +Y up: CCW in the image.
    const a = deg(10);
    const m = [Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0, 0, 0, -40, 1];
    expect(poseFromMatrix(m).roll).toBeGreaterThan(0);
    expect(POSE_SIGNS.roll).toBe(1);
  });

  it('reads the face turning toward the image right (the subject’s left) as a negative yaw', () => {
    // Rotation about +Y that swings the face normal (+Z) toward +X.
    const a = deg(20);
    const m = [Math.cos(a), 0, -Math.sin(a), 0, 0, 1, 0, 0, Math.sin(a), 0, Math.cos(a), 0, 0, 0, -40, 1];
    expect(poseFromMatrix(m).yaw).toBeCloseTo(-a, 6);
  });

  it('rejects anything that is not a 4x4 matrix', () => {
    expect(() => poseFromMatrix([1, 0, 0])).toThrow(RangeError);
  });
});
