# Sound

How the numbers from your face become music.

## The patch bay

`src/mapping/routes.ts`. A **route** is one virtual patch cable: a face feature in, a synth control out, an output range and a response curve in between.

```ts
{ source: 'browRaise', target: 'cutoff', min: 0.42, max: 1, curve: 'linear' }
```

Like a hardware modular synth, each control accepts **one** cable, while one feature can feed several controls (in the Talk box, mouth openness drives both volume and the vowel). Controls with no cable sit at the preset's fixed value. Head angles (-1..1) are rescaled so their centre is 0.5; setting `min` above `max` inverts a cable.

There is one derived source, **lip shape**: `0.5 + (smile - pucker) / 2`. It lets a single cable sweep from "oo" (puckered) through relaxed to "ee" (smiling).

Curves: `linear`, `smooth` (smoothstep, gentle at both ends so twitches near rest do little), `square` and `sqrt`.

Every control is routed as 0..1. `src/mapping/params.ts` is the one place that knows what that means in real units, for example cutoff `90 Hz × (14000/90)^v` (exponential, so each step sounds equally big) and volume `v² × 0.8` (closer to how loudness is heard).

## Pitch: lanes, hysteresis and snap

`src/music/quantize.ts`. The control range is divided into **equal-width lanes, one per scale note**, rather than mapping head angle to frequency directly. Every note is then equally easy to reach, even in scales with uneven steps such as Hijaz.

The held note only changes once you are clearly into the next lane: half a lane plus a hysteresis margin of 0.18 lanes. Without it, a head resting near a boundary would flicker between two notes.

**Snap** blends two instruments: at 0 the pitch slides continuously between notes like a theremin; at 1 it locks to the scale like a keyboard; in between it leans into each note the way a singer does. Each preset sets its own; the Tuning tab changes it.

Scales are stored as **cents** from the root, not semitones, so maqam Rast keeps its true quarter tones (E half-flat is 350 cents, not 300 or 400). The roll and the note display show those as, for example, `E♭4 +50¢`.

Winks shift the result by whole octaves.

## The synth voice

`src/synth/SynthEngine.ts` is one monophonic voice that runs continuously. The face never presses a key; it opens and closes the volume, so the oscillators keep running and only parameters move.

```
osc A ─┐
osc B ─┼─▶ drive ─▶ low-pass ─┬─▶ dry ─────────┐
sub   ─┤   (waveshaper)       └─▶ 3 formants ──┼─▶ VCA ─▶ pan ─┬─▶ bus ────┐
breath ┘                          (talk box)                   ├─▶ delay ──┼─▶ compressor ─▶ out
                                                               └─▶ reverb ─┘        └─▶ analyser, recorder
vibrato LFO ─▶ detune of osc A, osc B, sub          drone, drums ─▶ bus
```

- **Two oscillators** of the preset's waveform, detuned in opposite directions by the `detune` control, plus a sine sub-octave and band-passed breath noise that follows the pitch.
- **Drive**: a normalised tanh soft clipper. The curve is quantised to 16 steps and cached, because replacing a WaveShaper curve is costly and doing it 60 times a second would click.
- **Low-pass filter** with resonance: brows and smiles live here in most presets.
- **Talk box**: three band-pass filters at the formant frequencies of a vowel, in parallel with a dry path. The preset's `talk` amount sets the mix.
- **VCA, pan, echo and reverb.** The delay has a low-passed feedback loop so repeats darken. The reverb is a convolver with a generated impulse: two seconds of decaying stereo noise whose high end fades faster than its low end, like a real room. It's generated from a seeded PRNG so it sounds the same on every load.
- **Drone**: two soft triangles on the root and a fifth (or octave, in Hijaz) give the melody a harmonic floor.
- **Drums**: a pitched-down sine kick and a noise-plus-body snare, synthesised per hit.
- **Compressor** on the output stops a resonant acid squelch from clipping.

Every parameter change uses `setTargetAtTime` with a short time constant (25 ms for most controls, the preset's glide for pitch). Face tracking updates at 30 to 60 Hz; without that smoothing each update would be a step, and steps click.

## Vowels

`src/synth/vowels.ts`. A vowel is largely defined by its first three formants, resonances that the shape of the mouth puts on the buzz of the vocal folds. F1 rises as the jaw opens; F2 rises as the tongue moves forward.

The five vowels sit on a 2D chart (open × front), much like the phonetician's vowel trapezoid:

| Vowel | As in   | Open | Front | F1     | F2      | F3      |
| ----- | ------- | ---- | ----- | ------ | ------- | ------- |
| a     | father  | 1    | 0.5   | 760 Hz | 1220 Hz | 2600 Hz |
| e     | bed     | 0.55 | 0.85  | 530 Hz | 1850 Hz | 2500 Hz |
| i     | see     | 0.1  | 1     | 290 Hz | 2250 Hz | 2900 Hz |
| o     | thought | 0.55 | 0.15  | 500 Hz | 850 Hz  | 2400 Hz |
| u     | blue    | 0.1  | 0     | 320 Hz | 800 Hz  | 2300 Hz |

The face supplies a point (mouth openness, lip shape) and `blendVowel` mixes the vowels by inverse-distance weighting with a fourth-power falloff, blending frequencies on a log scale because the ear hears intervals, not hertz. Sliding from a smile to a pucker therefore morphs smoothly from "ee" through "eh" and "ah" to "oo".

## Presets

| Preset           | Character                                    | Scale                         | Notable cables                                                                    |
| ---------------- | -------------------------------------------- | ----------------------------- | --------------------------------------------------------------------------------- |
| **Talk box**     | Sawtooth through vowel formants              | C major pentatonic, 2 octaves | mouth → volume and vowel, lip shape → vowel, brows → brightness, pucker → vibrato |
| **Theremin**     | Pure sine, slow glide, almost no snapping    | Chromatic from G3             | pucker → vibrato, brows → reverb                                                  |
| **Acid squelch** | Square bass, resonant filter, drums on nods  | E minor pentatonic            | brows → cutoff, smile → resonance, frown → drive, cheeks → echo                   |
| **Maqam Hijaz**  | Breathy triangle over a drone, leaning pitch | Hijaz on D                    | pucker → vibrato, lip shape → vowel                                               |
| **Choir**        | Wide detuned saws, full talk box, big hall   | C major                       | mouth → vowel, lip shape → vowel, brows → reverb                                  |

The tests check that every preset passes `validateRoutes` and routes both pitch and volume.

## The demo performer

`src/face/DemoPerformer.ts` and `src/face/demoScore.ts`. The demo is an original tune written for the Talk box preset. The performer doesn't send notes: it moves a face, as a function of time.

- Head tilt moves to the centre of each note's lane 50 ms ahead of the beat and eases over 100 ms, the way a singer prepares.
- The mouth opens on each note (50 ms attack, a slight decay) and closes at rests, repeated notes and detached notes.
- Each note has a vowel, which becomes smile and pucker values; "bright" notes raise the brows; "vibrato" notes purse the lips toward the end.
- The head sways slowly to pan, nods on every beat in the groove sections (which the gesture detector turns into drums), blinks naturally, and winks up and back down an octave.

Because it's a pure function of time, `tests/demo.test.ts` can run it through the real `Instrument` at 60 fps and check that every note in the score comes out on the right lane with the mouth open, that rests are silent, that every nod produced exactly one drum hit, and that the octave went 0 → 1 → 0.
