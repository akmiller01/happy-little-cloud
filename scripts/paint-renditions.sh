#!/usr/bin/env bash
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MOBILE="${MOBILE:-}"
if [ -n "$MOBILE" ]; then
  PAINT_DIR="$REPO/renditions-mobile"
  OUT_DIR="$REPO/painted-mobile"
else
  PAINT_DIR="$REPO/renditions"
  OUT_DIR="$REPO/painted"
fi
SD_SH="$REPO/../stable-diffusion.cpp/qwen-edit.sh"
PROMPTS="$REPO/scripts/prompts"

night_moon_line() {
  local phase="$1"
  local ill side
  ill=$(awk -v p="$phase" 'BEGIN { printf "%.4f", (1 - cos(6.283185307179586 * p)) / 2 }')
  side=$(awk -v p="$phase" 'BEGIN { print (p < 0.5) ? "waxing" : "waning" }')
  local shape
  shape=$(awk -v ill="$ill" -v side="$side" '
    BEGIN {
      lit = (side == "waxing") ? "right" : "left"
      dark = (side == "waxing") ? "left" : "right"
      if (ill >= 0.85)       { print "the moon is a complete, fully-lit disc — the whole silhouette is lit, never cut in half, never made thin or dim" }
      else if (ill >= 0.6)   { print "the moon is mostly lit — a large lit disc with only a thin dark crescent at its "dark" edge (never a half, never a thin crescent)" }
      else if (ill >= 0.4)   { print "the moon is exactly half-lit — the "dark" half is dark, the "lit" half is bright, with a straight vertical terminator (never a full disc, never a thin crescent, never crooked)" }
      else if (ill >= 0.1)   { print "the moon is a thin crescent — a thin bright sliver on the "lit" side, the rest is dark (never a disc, never faint or fragmentary)" }
      else                   { print "the moon is a very thin sliver — a hairline crescent sliver on the "lit" side (never a disc of any width)" }
    }')
  echo "The scene is night: $shape. Preserve it exactly as drawn — same disc or crescent, same lit side, same size and position; never flip the lit side, never replace it with stars or a generic glow."
}

shopt -s nullglob
DRY_RUN=0
if [ "${1:-}" = "--dry" ]; then
  DRY_RUN=1
fi

for img in "$PAINT_DIR"/*/*.png; do
  rel="${img#$PAINT_DIR/}"
  region="${rel%%/*}"
  base="$(basename "$img" .png)"
  cabin="${base##*-}"
  if [ "$cabin" != "cabin" ] && [ "$cabin" != "nocabin" ]; then
    echo "skip $rel (unexpected filename)"; continue
  fi
  if [ "$cabin" = "cabin" ]; then cabin_flag="cabin"; else cabin_flag=""; fi
  stem="${base%-$cabin}"
  time="${stem%%-*}"
  rest="${stem#"$time-"}"
  cond="${rest%%-*}"
  rest2="${rest#"$cond-"}"
  temp="${rest2%%-*}"
  rest3="${rest2#"$temp-"}"
  cover="${rest3%%-*}"
  seed="${rest3#*-seed}"

  case "$time" in
    night) friendly="night" ;;
    golden) friendly="sunset" ;;
    day) friendly="midday" ;;
    *) friendly="$time" ;;
  esac

  moon_phase=""
  if [ "$time" = "night" ]; then
    moon_phase="0.5"
  fi

  template="$PROMPTS/${region}.txt"
  if [[ ! -f "$template" ]]; then echo "skip $rel — no prompt for $region"; continue; fi
  region_prompt="$(cat "$template")"
  base_prompt="$(cat "$PROMPTS/base.txt")"
  if [ "$region" = "desert" ]; then
    stream_line="a dry, cracked, sandy riverbed painted into the foreground instead of an active stream or waterfall, "
  elif [ "$region" = "coastal" ]; then
    stream_line=""
  else
    stream_line="a meandering stream with a tiny waterfall painted within the hill, "
  fi
  base_prompt="${base_prompt//STREAM_LINE/$stream_line}"

  cond_line=""
  if [ "$cond" = "rain" ]; then
    cond_line="It is raining: the fine slanting rain streaks must stay visible across the sky and the foreground, painted as the same thin diagonal strokes — never smeared, cleared or wiped away."
  elif [ "$cond" = "snow" ]; then
    cond_line="Snow is falling: soft, uneven individual flakes must stay visible across the whole scene, painted as light dabs of thick paint — never wiped clear, never painted as a uniform white wash."
  fi

  prompt="This is a ${region} scene at ${friendly}. ${region_prompt} ${base_prompt}"
  if [ -n "$cond_line" ]; then
    prompt="${prompt} ${cond_line}"
  fi
  if [ -n "$moon_phase" ]; then
    prompt="${prompt} $(night_moon_line "$moon_phase")"
  fi
  if [ -n "$cabin_flag" ]; then
    prompt="${prompt} $(cat "$PROMPTS/cabin.txt")"
  fi

  out_dir="$OUT_DIR/$region"
  mkdir -p "$out_dir"
  out="$out_dir/${stem}-painted.png"
  if [ -f "$out" ]; then echo "skip $rel (already done)"; continue; fi
  echo "=== $rel"
  if [ "$DRY_RUN" = "1" ]; then echo "$prompt"; continue; fi
  "$SD_SH" -d 1 -s 15 --fast "$img" "$prompt" "$out"
done
