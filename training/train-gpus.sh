#!/usr/bin/env bash
# PainterNet training on your local GPUs.
#
# Use BOTH GPUs (default, 2x AMD Radeon AI PRO R9700):
#   training/train-gpus.sh
#
# Use one GPU (e.g. while vLLM is still running on the GPU-0 card):
#   HIP_VISIBLE_DEVICES=1 training/train-gpus.sh 1
#
# This records everything to training/out/train-gpus.log (and stdout).
# Checkpoints land in training/out/best.pt and training/out/latest.pt
# (written by rank 0 only).
#
# IMPORTANT: GPU 0 hosts your vLLM process — pause/stop vLLM before the
# both-GPU default, or restrict to the free card with
#   HIP_VISIBLE_DEVICES=1 training/train-gpus.sh 1
# (Note: ROCm honors HIP_VISIBLE_DEVICES over CUDA_VISIBLE_DEVICES;
# ~/.bashrc sets HIP_VISIBLE_DEVICES=0,1 for the two GPUs.)
# The script refuses to start if any target device is more than 50% full.
# Override with FORCE=1.
#
# Usage:
#   training/train-gpus.sh [NPROC] [EXTRA_ARGS...]
#     NPROC       number of GPUs to use (default 2, max 2)
#     EXTRA_ARGS  extra flags forwarded to train.py (e.g. --epochs 10 --limit 3)
set -euo pipefail
set -o pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VENV="$REPO/training/.venv"
OUT_DIR="$REPO/training/out"
LOG="${TRAIN_LOG:-$OUT_DIR/train-gpus.log}"

NPROC="${1:-2}"
if [ "$#" -ge 1 ]; then shift; fi
EXTRA=("$@")

if ! [[ "$NPROC" =~ ^[1-9][0-9]*$ ]]; then
    echo "NPROC must be a positive integer (got '$NPROC')" >&2; exit 2
fi

mkdir -p "$OUT_DIR"
mkdir -p "$(dirname "$LOG")"

# Guard: target devices must be (mostly) free.
"$VENV/bin/python" - "$NPROC" <<'PY'
import os
import sys

import torch

n = int(sys.argv[1])
if torch.cuda.device_count() < n:
    print(f"ERROR: requested {n} GPUs, but only {torch.cuda.device_count()} are visible "
          f"(HIP_VISIBLE_DEVICES={os.environ.get('HIP_VISIBLE_DEVICES', '<unset>')})",
          file=sys.stderr)
    sys.exit(1)
for i in range(n):
    free, total = torch.cuda.mem_get_info(i)
    pct = 100.0 * (total - free) / total
    print(f"  GPU {i}: {total / 2**30:.1f}GB total, {free / 2**30:.1f}GB free ({pct:.0f}% used)")
    if pct > 50 and not os.environ.get('FORCE'):
        print(f"ERROR: GPU {i} is {pct:.0f}% full — is vLLM still running? "
              "Pause it, or restrict with HIP_VISIBLE_DEVICES=1, or force with FORCE=1",
              file=sys.stderr)
        sys.exit(1)
PY

echo "========================================"
echo "===== $(date) — launch"
echo "===== nproc=$NPROC  log=$LOG"
echo "===== extras: ${EXTRA[*]}"
echo "========================================"
echo "$(date) ===== launch: nproc=$NPROC extras=[${EXTRA[*]}]" >> "$LOG"

# No expandable_segments: it triggered flaky memory-mapping failures on the
# 0.5-grid VGG + batch-4 probe config. PyTorch default allocator is stable.
"$VENV/bin/python" -m torch.distributed.run \
    --standalone \
    --nproc_per_node="$NPROC" \
    "$REPO/training/train.py" \
    --data-dir "$REPO" \
    --epochs 40 \
    --batch-size 4 \
    --num-workers 2 \
    --context-channels 0 \
    "${EXTRA[@]}" 2>&1 | tee -a "$LOG"

status=${PIPESTATUS[0]}
echo "$(date) ===== exited (code $status) =====" >> "$LOG"
exit "$status"
