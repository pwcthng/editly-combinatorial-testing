#!/usr/bin/env bash
# Full combinatorial-testing experiment, executed through the qc Docker service.
# Usage: ./experiment.sh [phase...]
#   phases: generate test report  (default: all, in that order)
# Environment:
#   SUITES="t1 t2 t2-s8 t3 random-n33-s1"   suites to execute (default: every suite in runs/ct)
#   MUTANTS="mut-01 ... mut-07"       Editly refs besides main (default: all mutants)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

PHASES=("$@")
[[ ${#PHASES[@]} -gt 0 ]] || PHASES=(generate test report)
MUTANTS=(${MUTANTS:-mut-01 mut-02 mut-03 mut-04 mut-05 mut-06 mut-07})

qc() { docker compose run --rm -T qc "$@"; }
step() { printf '\n==> [%s] %s\n' "$(date '+%H:%M:%S')" "$*"; }

suites() {
  if [[ -n "${SUITES:-}" ]]; then
    echo "$SUITES"
  else
    find runs/ct -maxdepth 1 -name '*.json' -exec basename {} .json \; | sort
  fi
}

for phase in "${PHASES[@]}"; do
  case "$phase" in
    generate)
      step "generate suites"
      qc generate --t 1 --quiet
      qc generate --t 2 --quiet
      qc generate --t 2 --seed 8 --quiet
      qc generate --t 3 --quiet
      qc generate --strategy random --seed 1 --quiet
      qc coverage
      qc triggers
      ;;
    test)
      if ! git -C editly rev-parse --verify -q refs/heads/mut-07-gif-fps >/dev/null; then
        step "create mutation branches"
        bash mutants/create.sh
      fi
      trap 'qc bash mutants/switch.sh main >/dev/null' EXIT
      for ref in main "${MUTANTS[@]}"; do
        step "switch editly -> $ref"
        qc bash mutants/switch.sh "$ref"
        for suite in $(suites); do
          step "test $suite @ $ref"
          qc test --suite "$suite" --editly-ref "$ref" || true
        done
      done
      trap - EXIT
      step "switch editly -> main"
      qc bash mutants/switch.sh main
      ;;
    report)
      step "metrics, localization and report"
      qc metrics
      qc localize
      qc report
      ;;
    *)
      echo "unknown phase: $phase" >&2
      exit 1
      ;;
  esac
done
