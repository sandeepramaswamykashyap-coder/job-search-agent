#!/bin/bash
# ==============================================================================
# 🚀 RESUME JOB SEARCH & APPLICATION AGENT — WATCHDOG MODE
# ==============================================================================
# Usage:
#   bash resume_agent.sh           # Launches watchdog (auto-heals all engines)
#   bash resume_agent.sh --silent  # Same, fully silent
# ==============================================================================

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR" || exit 1

echo "======================================================================"
echo "⚡ RESUMING AUTONOMOUS JOB APPLICATION AGENT — WATCHDOG MODE"
echo "Timestamp: $(date)"
echo "Directory: $PROJECT_DIR"
echo "======================================================================"

# 1. Kill ALL stale processes (SIGTERM then SIGKILL so none survive)
echo "🧹 [1/4] Killing all stale engines & locks..."
if [ -f "$PROJECT_DIR/watchdog.pid" ]; then
  OLD_WD_PID=$(cat "$PROJECT_DIR/watchdog.pid" 2>/dev/null)
  [ -n "$OLD_WD_PID" ] && kill -9 "$OLD_WD_PID" 2>/dev/null
fi
for PATTERN in \
  "caffeinate -s -i -d" \
  "live_continuous_submission_engine.js" \
  "run_visible_portals.js" \
  "visible_tier1_desktop_runner.js" \
  "inbox_auto_cleaner.js" \
  "inbox_auto_cleaner.py" \
  "undelivered_email_cleaner.py" \
  "scheduler.js" \
  "watchdog.js" \
  "job-search-agent/.playwright-browsers" \
  "job-search-agent/.browser_session"
do
  pkill -f "$PATTERN" 2>/dev/null
done
sleep 1
for PATTERN in \
  "caffeinate -s -i -d" \
  "live_continuous_submission_engine.js" \
  "run_visible_portals.js" \
  "visible_tier1_desktop_runner.js" \
  "inbox_auto_cleaner.js" \
  "inbox_auto_cleaner.py" \
  "undelivered_email_cleaner.py" \
  "scheduler.js" \
  "watchdog.js" \
  "job-search-agent/.playwright-browsers" \
  "job-search-agent/.browser_session"
do
  pkill -9 -f "$PATTERN" 2>/dev/null
done
find . -name "SingletonLock" -delete 2>/dev/null
sleep 1

# 2. Prevent macOS sleep
echo "☕ [2/4] Activating macOS caffeinate..."
nohup caffeinate -s -i -d < /dev/null > /dev/null 2>&1 &

# 3. Set Playwright path
echo "🎭 [3/4] Configuring Playwright browser environment..."
export PLAYWRIGHT_BROWSERS_PATH="$PROJECT_DIR/.playwright-browsers"

# 4. Launch Watchdog in detached daemon mode (survives subshell exit)
echo "🐕 [4/4] Launching Self-Healing Watchdog (manages all engines)..."
WATCHDOG_PID=$(node "$PROJECT_DIR/watchdog.js" --daemon)

sleep 4

echo ""
echo "======================================================================"
echo "✅ WATCHDOG ACTIVE — ALL ENGINES MANAGED & AUTO-HEALING!"
echo "======================================================================"
node -e "
const fs = require('fs');
try {
  const apps = JSON.parse(fs.readFileSync('applications_history.json', 'utf8'));
  console.log('📊 Total verified submissions:', apps.length);
  const today = apps.filter(a => (a.time || a.appliedAt || '').startsWith(new Date().toISOString().slice(0, 10)));
  console.log('📈 Submissions today:', today.length);
} catch (_) {}
"
echo ""
echo "🐕 Watchdog PID: $WATCHDOG_PID (auto-restarts any crashed engine every 60s)"
echo "📋 Monitor: tail -f watchdog.log"
echo "📋 Portals: tail -f visible_portals.log"
echo "📋 Grinder: tail -f continuous_grinder.log"
echo "⏰ Next report: 8:00 PM IST"
echo "======================================================================"
