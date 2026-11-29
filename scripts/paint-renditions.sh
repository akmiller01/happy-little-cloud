#!/usr/bin/env bash
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PAINT_DIR="$REPO/renditions"
OUT_DIR="$REPO/painted"
SD_SH="$REPO/../stable-diffusion.cpp/qwen-edit.sh"
PROMPTS="$REPO/scripts/prompts"

shopt -s nullglob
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
  friendly="$time"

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

  prompt="This is a ${region} scene at ${friendly}. ${region_prompt} ${base_prompt}"
  if [ -n "$cabin_flag" ]; then
    prompt="${prompt} $(cat "$PROMPTS/cabin.txt")"
  fi

  out_dir="$OUT_DIR/$region"
  mkdir -p "$out_dir"
  out="$out_dir/${stem}-painted.png"
  if [ -f "$out" ]; then echo "skip $rel (already done)"; continue; fi
  echo "=== $rel"
  "$SD_SH" -d 1 -s 15 --fast "$img" "$prompt" "$out"
done
