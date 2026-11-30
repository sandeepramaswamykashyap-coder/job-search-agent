/**
 * WATCHDOG — Self-Healing Process Monitor
 * Checks every 60s that all engines are alive.
 * Auto-restarts any crashed process immediately.
 */

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const DIR = __dirname;
const PID_FILE = path.join(DIR, 'watchdog.pid');
const LOG_FILE = path.join(DIR, 'watchdog.log');
const LOG = (msg) => console.log(`[Watchdog ${new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })}] ${msg}`);

// Support self-detaching daemon mode (`node watchdog.js --daemon`) so Watchdog
// runs in its own session (setsid) and survives caller shell/subagent exit.
if (process.argv.includes('--daemon')) {
  const out = fs.openSync(LOG_FILE, 'a');
  const child = spawn(process.execPath, [__filename], {
    detached: true,
    stdio: ['ignore', out, out],
    cwd: DIR,
    env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: path.join(DIR, '.playwright-browsers') },
  });
  child.unref();
  fs.writeFileSync(PID_FILE, String(child.pid), 'utf8');
  console.log(child.pid);
  process.exit(0);
}

process.on('SIGHUP', () => {});
try { fs.writeFileSync(PID_FILE, String(process.pid), 'utf8'); } catch (_) {}

const ENGINES = [
  {
    name: 'VisiblePortals',
    script: 'run_visible_portals.js',
    log: 'visible_portals.log',
  },
  {
    name: 'QuadGrinder',
    script: 'live_continuous_submission_engine.js',
    log: 'continuous_grinder.log',
  },
  {
    name: 'Scheduler',
    script: 'scheduler.js',
    log: 'scheduler.log',
  },
  {
    name: 'InboxCleaner',
    script: 'inbox_auto_cleaner.js',
    log: 'inbox_cleaner.log',
  },
];

// Track child processes by script name — no pgrep needed
const processes = {};

function isPidAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (_) {
    return false;
  }
}

function isRunning(script) {
  const child = processes[script];
  if (!child) return false;
  return child.exitCode === null && !child.killed && isPidAlive(child.pid);
}

function startEngine(engine) {
  LOG(`🚀 Starting ${engine.name} (${engine.script})...`);
  const logStream = fs.openSync(path.join(DIR, engine.log), 'a');
  const child = spawn(process.execPath, [path.join(DIR, engine.script)], {
    detached: true,
    stdio: ['ignore', logStream, logStream],
    cwd: DIR,
    env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: path.join(DIR, '.playwright-browsers') },
  });
  child.unref();
  // Keep reference alive so isRunning() can track exit status
  processes[engine.script] = child;
  child.on('exit', (code) => {
    LOG(`⚠️  ${engine.name} exited (code ${code}). Will restart on next health check.`);
  });
  LOG(`✅ ${engine.name} started (PID: ${child.pid})`);
}

function checkAndHeal() {
  LOG('🔍 Health check...');
  let allOk = true;
  for (const engine of ENGINES) {
    if (!isRunning(engine.script)) {
      LOG(`❌ ${engine.name} is DOWN — restarting...`);
      startEngine(engine);
      allOk = false;
    } else {
      LOG(`🟢 ${engine.name} OK`);
    }
  }
  if (allOk) LOG('✅ All engines healthy.');
}

// Initial start of all engines
LOG('🐕 Watchdog online — starting all engines...');
checkAndHeal();

// Check every 60 seconds
setInterval(checkAndHeal, 60 * 1000);

LOG('⚡ Watchdog monitoring active. Engines auto-restart on crash.');

