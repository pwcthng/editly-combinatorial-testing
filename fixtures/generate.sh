#!/usr/bin/env bash
# Generates deterministic media fixtures described in fixtures/manifest.json.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="${FIXTURES_DIR:-$ROOT/fixtures}"
FORCE="${1:-}"

mkdir -p "$OUT/videos" "$OUT/images" "$OUT/audio"

ff() { ffmpeg -hide_banner -loglevel error -y "$@"; }

need() {
  [[ "$FORCE" == "--force" || ! -s "$1" ]]
}

VENC=(-c:v libx264 -preset veryfast -pix_fmt yuv420p -g 25 -bf 0)
AENC=(-c:a aac -b:a 128k -ar 48000)

video_tone() { # name color size fps dur freq amp
  local f="$OUT/videos/$1"
  need "$f" || return 0
  ff -f lavfi -i "color=c=$2:s=$3:r=$4:d=$5" \
    -f lavfi -i "aevalsrc=$7*sin(2*PI*$6*t):s=48000:d=$5" \
    "${VENC[@]}" "${AENC[@]}" -t "$5" "$f"
}

video_silent_track() { # name color size fps dur
  local f="$OUT/videos/$1"
  need "$f" || return 0
  ff -f lavfi -i "color=c=$2:s=$3:r=$4:d=$5" \
    -f lavfi -i "anullsrc=r=48000:cl=stereo" \
    "${VENC[@]}" "${AENC[@]}" -t "$5" "$f"
}

video_noaudio() { # name color size fps dur
  local f="$OUT/videos/$1"
  need "$f" || return 0
  ff -f lavfi -i "color=c=$2:s=$3:r=$4:d=$5" "${VENC[@]}" -an -t "$5" "$f"
}

image() { # name color size
  local f="$OUT/images/$1"
  need "$f" || return 0
  ff -f lavfi -i "color=c=$2:s=$3:d=1" -frames:v 1 "$f"
}

tone() { # name freq amp dur
  local f="$OUT/audio/$1"
  need "$f" || return 0
  ff -f lavfi -i "aevalsrc=$3*sin(2*PI*$2*t):s=48000:d=$4" -c:a pcm_s16le "$f"
}

video_tone red_2s.mp4 "#FF0000" 320x240 25 2 440 0.5
video_silent_track blue_2s_30fps.mp4 "#0000FF" 640x360 30 2
video_noaudio magenta_wide_2s.mp4 "#FF00FF" 640x160 25 2

image red.png "#FF0000" 320x240
image blue.png "#0000FF" 320x240
image magenta_wide.png "#FF00FF" 640x160

tone tone_1000_2s.wav 1000 0.25 2

echo "fixtures ready in $OUT"
