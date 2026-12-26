/**
 * The vocabulary shared by every face source (camera, demo performer, puppet):
 * a set of named facial features, each a plain number, plus the outline of
 * the face for drawing. Everything downstream (mapping, synth, rendering)
 * only ever sees these types, never MediaPipe's.
 */

/** Expressions, each 0 (relaxed) to 1 (as far as you go). */
export const EXPRESSION_FEATURES = [
  'mouthOpen',
  'browRaise',
  'browFurrow',
  'smile',
  'pucker',
  'cheekPuff',
  'blinkLeft',
  'blinkRight',
] as const;

/** Head angles, each -1 to 1 around your calibrated neutral pose. */
export const POSE_FEATURES = ['headTilt', 'headTurn', 'headNod'] as const;

export const FEATURES = [...EXPRESSION_FEATURES, ...POSE_FEATURES] as const;

export type ExpressionFeature = (typeof EXPRESSION_FEATURES)[number];
export type PoseFeature = (typeof POSE_FEATURES)[number];
export type FeatureName = (typeof FEATURES)[number];

/** One value per feature. Expressions are 0..1, pose features are -1..1. */
export type FaceFeatures = Record<FeatureName, number>;

export function isPoseFeature(name: FeatureName): name is PoseFeature {
  return (POSE_FEATURES as readonly string[]).includes(name);
}

/** A face with every feature at rest. */
export function neutralFeatures(): FaceFeatures {
  return Object.fromEntries(FEATURES.map((name) => [name, 0])) as FaceFeatures;
}

/** Head orientation in radians, in the mirror convention used on screen. */
export interface HeadPose {
  /** Tilt toward your own right shoulder is positive (the image leans right in the mirror view). */
  readonly roll: number;
  /** Turning to look at your own right is positive. */
  readonly yaw: number;
  /** Tipping the chin up is positive. */
  readonly pitch: number;
}

/** A 2D point in normalized view coordinates: 0..1 across, 0..1 down, already mirrored. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Closed outlines of the face parts, ready to draw. */
export interface FaceContours {
  readonly oval: readonly Point[];
  readonly leftBrow: readonly Point[];
  readonly rightBrow: readonly Point[];
  readonly leftEye: readonly Point[];
  readonly rightEye: readonly Point[];
  readonly lipsOuter: readonly Point[];
  readonly lipsInner: readonly Point[];
  /** Iris centres, when known. */
  readonly irises: readonly Point[];
  /** Faint mesh points for texture (camera only). */
  readonly mesh: readonly Point[];
}

/** What a face source reports for one animation frame. */
export interface FaceSample {
  /** False while the camera sees no face; features then hold their last values. */
  readonly present: boolean;
  readonly features: FaceFeatures;
  readonly contours: FaceContours | null;
  /** Width / height of the frame the contours are measured in. */
  readonly frameAspect: number;
}

/** Anything that can drive the synth with a face. */
export interface FaceSource {
  readonly kind: 'camera' | 'demo' | 'puppet';
  /** Called once per animation frame. */
  read(nowMs: number): FaceSample;
  dispose(): void;
}
