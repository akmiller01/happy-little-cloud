#!/usr/bin/env bash
# Watch for the probe run to finish (probe processes exiting), then print the
# final log lines.
#
# Usage: training/watch-probe.sh [LOG] [PID_FILTER]
#   LOG        log file to print (default: training/out/probe-v1/train.log)
#   PID_FILTER regex to match probe processes (default: train script + train.py)
#
# Exits 0 when no matching probe processes remain (success, error, or manual stop).
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG="${1:-$ROOT/training/out/probe-v1/train.log}"
PATTERN="${2:-training/train-gpus.sh|/training/train.py}"

probe_alive() {
    local pid cmd
    for pid in $(pgrep -f "$PATTERN" 2>/dev/null); do
        cmd=$(tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null) || continue
        # Ignore our own watcher and any ancestor shell carrying the pattern as an argument
        case "$cmd" in
            *watch-probe.sh*) continue ;;
        esac
        return 0
    done
    return 1
}

while probe_alive; do
    sleep 15
done

echo "=== probe process finished - final log lines ==="
tail -40 "$LOG" 2>/dev/null || echo "(log not found: $LOG)"
