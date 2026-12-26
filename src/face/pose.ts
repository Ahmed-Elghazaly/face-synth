/**
 * Head pose from MediaPipe's facial transformation matrix.
 *
 * MediaPipe returns a 4x4 rigid transform (column-major, like WebGL) that
 * places its canonical face model in camera space. Its upper-left 3x3 block is
 * the head's rotation. We decompose that rotation into roll, yaw and pitch
 * (Z-Y-X Tait-Bryan angles), then flip signs so the angles match what the user
 * sees in the mirrored preview: see {@link HeadPose}.
 */

import type { HeadPose } from './types';

/**
 * Sign flips from MediaPipe's camera frame to the on-screen mirror frame.
 *
 * MediaPipe's metric space is right-handed with the camera at the origin
 * looking down -Z, +Y up and +X to the image's right; a frontal, upright face
 * has an identity rotation, so the model's +X points at the subject's left.
 * Then: rolling counter-clockwise in the image is a tilt toward the subject's
 * right shoulder (kept), turning +Y-wise points the face at the subject's
 * left (flipped), and pitching +X-wise tips the chin down (flipped).
 * The roll sign was also measured with rotated test footage
 * (docs/FACE-TRACKING.md, "Checking the axes").
 */
export const POSE_SIGNS = { roll: 1, yaw: -1, pitch: -1 } as const;

/** Read element (row, col) of a column-major 4x4 matrix. */
function at(m: ArrayLike<number>, row: number, col: number): number {
  return m[col * 4 + row] ?? 0;
}

/**
 * Decompose a column-major 4x4 transform into a head pose.
 * Any uniform or per-axis scale in the matrix is removed first, so a face
 * closer to or further from the camera reports the same angles.
 */
export function poseFromMatrix(m: ArrayLike<number>): HeadPose {
  if (m.length < 16) throw new RangeError(`Expected a 4x4 matrix (16 values), got ${m.length}`);
  // Column lengths are the scale along each model axis.
  const sx = Math.hypot(at(m, 0, 0), at(m, 1, 0), at(m, 2, 0)) || 1;
  const sy = Math.hypot(at(m, 0, 1), at(m, 1, 1), at(m, 2, 1)) || 1;
  const sz = Math.hypot(at(m, 0, 2), at(m, 1, 2), at(m, 2, 2)) || 1;
  const r00 = at(m, 0, 0) / sx;
  const r10 = at(m, 1, 0) / sx;
  const r20 = at(m, 2, 0) / sx;
  const r21 = at(m, 2, 1) / sy;
  const r22 = at(m, 2, 2) / sz;

  const roll = Math.atan2(r10, r00);
  const yaw = Math.atan2(-r20, Math.hypot(r21, r22));
  const pitch = Math.atan2(r21, r22);
  return { roll: POSE_SIGNS.roll * roll, yaw: POSE_SIGNS.yaw * yaw, pitch: POSE_SIGNS.pitch * pitch };
}

/**
 * Build a column-major rotation matrix from mirror-frame angles: the inverse of
 * {@link poseFromMatrix}. Used by tests and by the simulated faces.
 */
export function matrixFromPose(pose: HeadPose, scale = 1): number[] {
  const roll = pose.roll / POSE_SIGNS.roll;
  const yaw = pose.yaw / POSE_SIGNS.yaw;
  const pitch = pose.pitch / POSE_SIGNS.pitch;
  const [cz, sz] = [Math.cos(roll), Math.sin(roll)];
  const [cy, sy] = [Math.cos(yaw), Math.sin(yaw)];
  const [cx, sx] = [Math.cos(pitch), Math.sin(pitch)];
  // R = Rz(roll) · Ry(yaw) · Rx(pitch), written out row by row.
  const r = [
    [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx],
    [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx],
    [-sy, cy * sx, cy * cx],
  ];
  const out = new Array<number>(16).fill(0);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) out[col * 4 + row] = r[row]![col]! * scale;
  }
  out[15] = 1;
  return out;
}
