#!/usr/bin/env bash
# Make a fake-camera clip for the browser tests from any portrait photo:
#   4 s upright (for calibration), 2.5 s rotated 12° clockwise in the image,
#   2.5 s rotated 12° counter-clockwise, then upright again.
#
# Usage: scripts/fake-camera.sh portrait.jpg face.y4m
#        FACE_VIDEO=$PWD/face.y4m npm run test:e2e
#
# Needs ffmpeg. Use a photo you have the right to use (a selfie is ideal);
# the clip stays on your machine and is never committed.
set -euo pipefail
in="${1:?portrait photo}"
out="${2:?output .y4m}"
ffmpeg -loglevel error -y -loop 1 -i "$in" -filter_complex "\
[0]scale=640:480:force_original_aspect_ratio=increase,crop=640:480,setsar=1,split=4[a][b][c][d];\
[b]rotate=12*PI/180:fillcolor=black[b2];\
[c]rotate=-12*PI/180:fillcolor=black[c2];\
[a]trim=0:4,setpts=PTS-STARTPTS[a3];\
[b2]trim=0:2.5,setpts=PTS-STARTPTS[b3];\
[c2]trim=0:2.5,setpts=PTS-STARTPTS[c3];\
[d]trim=0:3,setpts=PTS-STARTPTS[d3];\
[a3][b3][c3][d3]concat=n=4:v=1,fps=30,format=yuv420p" -t 12 "$out"
echo "Wrote $out"
