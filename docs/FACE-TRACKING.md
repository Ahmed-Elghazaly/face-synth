# Face tracking

How a camera frame becomes eleven numbers you can play.

## 1. MediaPipe Face Landmarker

`src/face/MediaPipeTracker.ts` runs Google's Face Landmarker in `VIDEO` mode on every new camera frame (`CameraSource` skips frames the camera hasn't updated). Per face it returns:

- **478 landmarks**: a dense mesh, including iris centres, in normalised image coordinates.
- **52 blendshapes**: ARKit-style scores such as `jawOpen`, `browInnerUp`, `mouthSmileLeft`, each 0..1.
- **A 4×4 transform**: the rigid pose of MediaPipe's canonical face model in camera space.

Left and right in the blendshapes are the _subject's_ own, as long as the image isn't mirrored. Facetone always feeds the raw camera image and mirrors only when drawing, so "wink your left eye" means your left eye.

## 2. From blendshapes to expressions

`src/face/blendshapes.ts` averages a few blendshapes into each feature:

| Feature      | Blendshapes                                          |
| ------------ | ---------------------------------------------------- |
| `mouthOpen`  | `jawOpen`                                            |
| `browRaise`  | `browInnerUp`, `browOuterUpLeft`, `browOuterUpRight` |
| `browFurrow` | `browDownLeft`, `browDownRight`                      |
| `smile`      | `mouthSmileLeft`, `mouthSmileRight`                  |
| `pucker`     | `mouthPucker`                                        |
| `cheekPuff`  | `cheekPuff`                                          |
| `blinkLeft`  | `eyeBlinkLeft`                                       |
| `blinkRight` | `eyeBlinkRight`                                      |

Averaging both sides makes smiles and frowns symmetric to play, while the blinks stay separate for winks.

## 3. Head pose from the matrix

`src/face/pose.ts` takes the rotation block of the transform, divides out any scale (so leaning toward the camera doesn't change the angles), and decomposes it as Z-Y-X Tait-Bryan angles:

```
roll  = atan2(r10, r00)
yaw   = atan2(-r20, hypot(r21, r22))
pitch = atan2(r21, r22)
```

### Checking the axes

Getting the signs right matters: tilting right has to raise the pitch, not lower it. MediaPipe's metric space is right-handed, with the camera at the origin looking down -Z, +Y up and +X toward the image's right, and a frontal, upright face has an identity rotation. From that:

- **Roll** counter-clockwise in the camera image is a tilt toward the subject's right shoulder. Kept as is.
- **Yaw** positive swings the face normal toward +X, which is the subject's left. Flipped, so turning to look right is positive.
- **Pitch** positive swings the top of the head toward the camera, tipping the chin down. Flipped, so chin up is positive.

The roll sign is also **measured**: `scripts/fake-camera.sh` turns any portrait photo into a fake-camera clip that holds still for calibration and then rotates 12° each way, and the Playwright test "with a real face on the fake camera, tilting the head changes the note" checks the reported tilt goes negative and then positive. (A first draft had the roll sign backwards; that test caught it.) Yaw and pitch can't be produced by rotating a flat photo, so their signs rest on the frame conventions above; they are covered by unit tests against synthetic matrices.

## 4. Calibration

`src/face/calibration.ts`. Faces differ a lot at rest: a resting mouth can read as 0.15 smile, brows can sit slightly raised, and nobody holds their head perfectly level. Without a baseline those offsets would hold notes open or bend the pitch.

So the app asks for two seconds of a relaxed face and stores the **median** of each feature over that window. The median ignores a blink in the middle, which a mean wouldn't. From then on:

- **Expressions** are reported as distance past neutral divided by a **span**. Each span starts at a sensible default and grows to the biggest movement seen (capped at what's physically possible), so someone whose widest jaw drop is 0.6 and someone whose is 0.95 both get the full 0..1 range.
- **A dead zone** of 8% of the range is snapped to zero and the rest stretched back to 0..1, so a still face is silent.
- **Head angles** are measured from the neutral pose, divided by a comfortable maximum (22° tilt, 30° turn, 20° nod), clamped to -1..1, with a 3% dead zone.

Press **Recalibrate** (or `C`) any time, for example after moving the laptop.

## 5. The 1€ filter

`src/face/oneEuro.ts`. Raw tracking jitters by a few percent even on a still face. A plain low-pass filter removes jitter but adds lag, which musicians feel immediately. The [1€ filter](https://gery.casiez.net/1euro/) adapts its cutoff to speed: when you hold still it smooths hard; when you move quickly the cutoff rises and the lag nearly disappears.

Expressions use a higher base cutoff (they should feel instant); head pose uses a lower one, because it drives pitch and benefits from a steadier hand. The parameters are in `FILTER_OPTIONS` in `src/face/pipeline.ts`.

## 6. Gestures

`src/face/gestures.ts`: two small state machines.

- **Wink**: one eye at least 55% shut while the other stays under 30%, for 120 ms to 1 s, then reopening. Both eyes closing turns it into a blink and spoils it. A 350 ms cooldown follows. Left wink = octave down, right wink = octave up (range ±2).
- **Nod**: the head-nod value reaching -0.3 while moving down faster than 2.2 units per second. Slowly looking down doesn't count. The head has to come back up before the next nod counts. Nods play alternating kick and snare in presets with drums.

## 7. Outlines

`src/face/contours.ts` picks ordered loops (oval, brows, eyes, outer and inner lips) out of the 478-point mesh and mirrors them for the selfie view. `tests/contours.test.ts` checks every step of every loop is an edge in the connection lists MediaPipe itself exports, so an outline can never cut across the face.

For the demo and puppet, `drawnFace` builds the same outlines from the feature values, so both paths share one renderer.

## When the face is lost

`FacePipeline.release` decays the expressions toward zero with a 120 ms time constant and holds the head pose. A note fades out naturally instead of sticking, and when you come back the pitch hasn't jumped.
