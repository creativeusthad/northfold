#!/bin/bash
# Cuts a scene's frames from a video clip, as used for the Pexels footage (5 Dec 2026).
#   tools/cut-frames.sh <scene> <clip.mp4> <start s> <duration s> <count> <portrait centre 0..1> <tier d|v|s|sv>
# d: 1920x1080, v: 1080x1920 (a 9:16 crop centred at <portrait centre> of the width).
# s / sv: the small films (640x360 / 360x640) with the same frame count, drawn while big frames
# decode during fast scrolling. Cut all four tiers with the same start, duration and count.
# Example: tools/cut-frames.sh brand ../9583764-uhd_3840_2160_25fps.mp4 0 11.1 72 0.42 d
# Then update public/rooms/manifest.json (counts and sizes). Needs ffmpeg with libwebp.
set -e
S=$1; SRC=$2; ST=$3; DU=$4; N=$5; PX=$6; T=$7
OUT="$(dirname "$0")/../public/rooms/$S/$T"; rm -rf "$OUT"; mkdir -p "$OUT"
if [ "$T" = d ]; then VF="scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080"; Q=62
elif [ "$T" = v ]; then VF="crop=ih*9/16:ih:(iw-ih*9/16)*$PX:0,scale=1080:1920"; Q=60
elif [ "$T" = sv ]; then VF="crop=ih*9/16:ih:(iw-ih*9/16)*$PX:0,scale=360:640"; Q=56
else VF="scale=640:360:force_original_aspect_ratio=increase,crop=640:360"; Q=56; fi
ffmpeg -v error -y -ss "$ST" -t "$DU" -i "$SRC" -vf "fps=$N/$DU,$VF" -frames:v "$N" \
  -c:v libwebp -quality $Q -compression_level 4 -start_number 0 "$OUT/%03d.webp"
echo "$S $T: $(ls "$OUT" | wc -l) frames"
