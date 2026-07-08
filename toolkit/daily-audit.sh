#!/usr/bin/env bash
# Daily ASA audit runner (invoke from cron). Portable: resolves its own location,
# runs from the repo root, logs output, and posts a desktop notification (macOS)
# when there are action-flags. The dated report is always written regardless.
#
# Install (daily at 9am local):
#   crontab -e
#   0 9 * * * /absolute/path/to/toolkit/daily-audit.sh

# Ensure common node install locations are on PATH (cron has a minimal PATH).
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"   # .../toolkit
cd "$SCRIPT_DIR/.." || exit 1                                # repo root (holds .env, reports/)

mkdir -p reports
node --env-file=.env toolkit/daily-audit.js >> reports/cron.log 2>&1
echo "[$(date)] exit=$?" >> reports/cron.log

FLAGS_FILE="reports/latest-flags.txt"
if command -v osascript >/dev/null 2>&1; then
  if [[ -s "$FLAGS_FILE" ]]; then
    COUNT=$(grep -c . "$FLAGS_FILE")
    FIRST=$(head -1 "$FLAGS_FILE")
    osascript -e "display notification \"${COUNT} flag(s): ${FIRST}\" with title \"ASA Daily Audit\" sound name \"Glass\"" 2>/dev/null
  else
    osascript -e "display notification \"No action needed today.\" with title \"ASA Daily Audit\"" 2>/dev/null
  fi
fi
