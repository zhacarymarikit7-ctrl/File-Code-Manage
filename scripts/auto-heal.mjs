#!/usr/bin/env node
/**
 * Studyspace 24-Hour Auto-Heal & Maintenance Watchdog
 *
 * Usage:
 *   npm run heal       -> Run one immediate diagnostic & safe auto-fix pass
 *   npm run heal:24h   -> Run continuously every 15 minutes for 24 hours
 *
 * Safely performs:
 *   1. Removes stale temporary compiler folders (fcm-run-* older than 10 min)
 *   2. Checks the live web server (/api/health) and triggers /api/system/heal
 *   3. Checks TypeScript compilation health (npm run lint)
 *   4. Verifies Firestore security rules with ESLint (if configured)
 *   5. Verifies production build bundle exists (dist/index.html)
 *   6. Logs every finding and repair to logs/auto-heal.log
 */

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const RUN_ONCE = process.argv.includes('--once');
const DURATION_MS = 24 * 60 * 60 * 1000;
const INTERVAL_MS = 15 * 60 * 1000;
const TEMP_PREFIX = 'fcm-run-';
const MAX_TEMP_AGE_MS = 10 * 60 * 1000;
const BASE_URL = process.env.APP_HEALTH_URL || 'http://127.0.0.1:3000';
const LOG_DIR = path.resolve(process.cwd(), 'logs');
const LOG_FILE = path.join(LOG_DIR, 'auto-heal.log');

async function appendLog(level, message) {
  const line = `[${new Date().toISOString()}] [${level}] ${message}\n`;
  process.stdout.write(line);
  try {
    await fs.mkdir(LOG_DIR, { recursive: true });
    await fs.appendFile(LOG_FILE, line, 'utf8');
  } catch {
    // Ignore log directory write issues in read-only containers
  }
}

async function cleanStaleTempDirs() {
  let removed = 0;
  try {
    const tmpRoot = os.tmpdir();
    const entries = await fs.readdir(tmpRoot);
    const cutoff = Date.now() - MAX_TEMP_AGE_MS;
    for (const name of entries) {
      if (!name.startsWith(TEMP_PREFIX)) continue;
      const fullPath = path.join(tmpRoot, name);
      try {
        const stat = await fs.stat(fullPath);
        if (stat.isDirectory() && stat.mtimeMs < cutoff) {
          await fs.rm(fullPath, { recursive: true, force: true });
          removed += 1;
        }
      } catch {
        // Ignore concurrent cleanup
      }
    }
  } catch (err) {
    await appendLog('WARN', `Temp cleanup scan skipped: ${err.message}`);
  }
  if (removed > 0) {
    await appendLog('FIXED', `Removed ${removed} stale temporary compiler folder(s).`);
  } else {
    await appendLog('OK', 'Temp workspace clean (0 stale folders).');
  }
  return removed;
}

async function checkAndHealServer() {
  try {
    const healthResp = await fetch(`${BASE_URL}/api/health`, { signal: AbortSignal.timeout(5000) });
    if (!healthResp.ok) {
      await appendLog('WARN', `Server health endpoint returned HTTP ${healthResp.status}.`);
      return false;
    }
    const healResp = await fetch(`${BASE_URL}/api/system/heal`, {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
    });
    if (healResp.ok) {
      const report = await healResp.json();
      await appendLog(
        'OK',
        `Server auto-heal completed: status=${report.overallStatus}, sweeps24h=${report.totalSweeps24h}, fixed24h=${report.totalFixed24h}, heap=${report.memoryMb?.heapUsed}MB.`
      );
      return true;
    }
    await appendLog('WARN', `Server auto-heal endpoint returned HTTP ${healResp.status}.`);
    return false;
  } catch (err) {
    await appendLog('WARN', `Server not reachable at ${BASE_URL} (${err.message}).`);
    return false;
  }
}

async function checkTypeScriptAndRules() {
  try {
    await execFileAsync('npm', ['run', 'lint'], { timeout: 60000 });
    await appendLog('OK', 'TypeScript check passed (0 errors).');
  } catch (err) {
    await appendLog('ERROR', `TypeScript check reported errors: ${(err.stdout || err.message).trim().slice(0, 240)}`);
  }

  try {
    await fs.access(path.resolve(process.cwd(), 'firestore.rules'));
    await execFileAsync('npx', ['eslint', 'firestore.rules'], { timeout: 30000 });
    await appendLog('OK', 'Firestore security rules ESLint check passed.');
  } catch (err) {
    if (err.code !== 'ENOENT') {
      await appendLog('WARN', `Firestore rules check issue: ${(err.stdout || err.message).trim().slice(0, 200)}`);
    }
  }
}

async function checkBuildBundle() {
  const distIndex = path.resolve(process.cwd(), 'dist', 'index.html');
  try {
    await fs.access(distIndex);
    await appendLog('OK', 'Production bundle dist/index.html is present.');
  } catch {
    await appendLog('WARN', 'dist/index.html is missing — run "npm run build" to generate the production bundle.');
  }
}

async function runPass(passNumber) {
  await appendLog('INFO', `--- Auto-heal pass #${passNumber} started ---`);
  await cleanStaleTempDirs();
  await checkAndHealServer();
  await checkTypeScriptAndRules();
  await checkBuildBundle();
  await appendLog('INFO', `--- Auto-heal pass #${passNumber} finished ---`);
}

async function main() {
  const startMs = Date.now();
  const endsAt = new Date(startMs + DURATION_MS).toISOString();
  await appendLog(
    'INFO',
    RUN_ONCE
      ? 'Running single auto-heal & verification pass.'
      : `Starting 24-hour auto-heal watchdog (runs every 15 min until ${endsAt}).`
  );

  let pass = 1;
  await runPass(pass);

  if (RUN_ONCE) {
    return;
  }

  const timer = setInterval(async () => {
    if (Date.now() - startMs >= DURATION_MS) {
      clearInterval(timer);
      await appendLog('INFO', '24-hour auto-heal cycle completed cleanly.');
      process.exit(0);
    }
    pass += 1;
    await runPass(pass);
  }, INTERVAL_MS);

  const shutdown = async () => {
    clearInterval(timer);
    await appendLog('INFO', 'Auto-heal watchdog stopped gracefully.');
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Auto-heal watchdog error:', err);
  process.exit(1);
});
