/**
 * Stand-in for @mediapipe/tasks-vision in the artifact preview build, which
 * ships without the face tracker (see vite.config.ts). The camera button is
 * disabled there, so this only runs if something calls it anyway.
 */
export const FaceLandmarker = {
  createFromOptions(): never {
    throw new Error('This preview build has no face tracker. Run the full app to play with your camera.');
  },
};
