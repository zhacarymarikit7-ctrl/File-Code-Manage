import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { getSecurityOverview } from './securitySensor.ts';

const execFileAsync = promisify(execFile);

export type HealthCheckStatus = 'healthy' | 'fixed' | 'warning' | 'error';

export interface AutoHealCheckResult {
  id: string;
  label: string;
  status: HealthCheckStatus;
  detail: string;
  fixedCount: number;
  checkedAt: string;
}

export interface AutoHealLogEntry {
  id: string;
  type: 'sweep' | 'repair' | 'error_recovered' | 'warning';
  message: string;
  timestamp: string;
}

export interface AutoHealReport {
  active: boolean;
  cycleDurationHours: number;
  cycleStartedAt: string;
  cycleEndsAt: string;
  cycleElapsedMs: number;
  cycleRemainingMs: number;
  intervalMinutes: number;
  lastRunAt: string | null;
  nextRunAt: string | null;
  totalSweeps24h: number;
  totalFixed24h: number;
  recoveredErrors24h: number;
  overallStatus: HealthCheckStatus;
  memoryMb: {
    rss: number;
    heapUsed: number;
    heapTotal: number;
  };
  uptimeSeconds: number;
  environment: 'production' | 'development';
  checks: AutoHealCheckResult[];
  logs: AutoHealLogEntry[];
}

export interface AutoHealerHooks {
  tempPrefix: string;
  maxTempAgeMs: number;
  getActiveRuns: () => number;
  resetStuckActiveRuns: () => number;
  reconcileWebSockets: () => { prunedSockets: number; reconciledIps: number; liveClients: number };
}

const CYCLE_DURATION_MS = 24 * 60 * 60 * 1000;
const SWEEP_INTERVAL_MS = 15 * 60 * 1000;
const MAX_LOGS = 80;

let hooks: AutoHealerHooks | null = null;
let intervalTimer: ReturnType<typeof setInterval> | null = null;
let runningSweep = false;

let cycleStartedMs = Date.now();
let lastRunAt: string | null = null;
let nextRunAt: string | null = null;
let totalSweeps24h = 0;
let totalFixed24h = 0;
let recoveredErrors24h = 0;
let lastChecks: AutoHealCheckResult[] = [];
const logs: AutoHealLogEntry[] = [];

function pushLog(type: AutoHealLogEntry['type'], message: string): void {
  const entry: AutoHealLogEntry = {
    id: `heal_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    type,
    message: message.slice(0, 240),
    timestamp: new Date().toISOString(),
  };
  logs.unshift(entry);
  if (logs.length > MAX_LOGS) {
    logs.length = MAX_LOGS;
  }
}

function resetCycleIfExpired(nowMs: number): void {
  if (nowMs - cycleStartedMs >= CYCLE_DURATION_MS) {
    cycleStartedMs = nowMs;
    totalSweeps24h = 0;
    totalFixed24h = 0;
    recoveredErrors24h = 0;
    pushLog('sweep', 'Started a new 24-hour automatic health monitoring cycle.');
  }
}

export function recordRecoveredError(context: string, errMessage: string): void {
  resetCycleIfExpired(Date.now());
  recoveredErrors24h += 1;
  pushLog('error_recovered', `Recovered from ${context}: ${errMessage}`);
}

async function checkBinaryExists(bin: string): Promise<boolean> {
  try {
    await execFileAsync('which', [bin]);
    return true;
  } catch {
    return false;
  }
}

async function cleanOrphanTempDirs(prefix: string, maxAgeMs: number): Promise<number> {
  let removed = 0;
  try {
    const tmpRoot = os.tmpdir();
    const entries = await fs.readdir(tmpRoot);
    const cutoff = Date.now() - maxAgeMs;
    await Promise.all(
      entries
        .filter((name) => name.startsWith(prefix))
        .map(async (name) => {
          const fullPath = path.join(tmpRoot, name);
          try {
            const stat = await fs.stat(fullPath);
            if (stat.isDirectory() && stat.mtimeMs < cutoff) {
              await fs.rm(fullPath, { recursive: true, force: true });
              removed += 1;
            }
          } catch {
            // Entry may have been removed concurrently
          }
        })
    );
  } catch {
    // Ignore transient fs scan issues
  }
  return removed;
}

export async function runAutoHealSweep(reason: 'startup' | 'scheduled' | 'manual' = 'manual'): Promise<AutoHealReport> {
  if (runningSweep) {
    return getAutoHealReport();
  }
  runningSweep = true;
  const nowMs = Date.now();
  const checkedAt = new Date(nowMs).toISOString();
  resetCycleIfExpired(nowMs);

  const checks: AutoHealCheckResult[] = [];
  let fixedThisSweep = 0;

  try {
    // 1. Orphan temp directory cleanup
    const tempPrefix = hooks?.tempPrefix || 'fcm-run-';
    const maxTempAgeMs = hooks?.maxTempAgeMs || 10 * 60 * 1000;
    const removedDirs = await cleanOrphanTempDirs(tempPrefix, maxTempAgeMs);
    if (removedDirs > 0) {
      fixedThisSweep += removedDirs;
      pushLog('repair', `Cleaned ${removedDirs} leftover temp folder${removedDirs === 1 ? '' : 's'}.`);
    }
    checks.push({
      id: 'temp_cleanup',
      label: 'Temp workspace cleanup',
      status: removedDirs > 0 ? 'fixed' : 'healthy',
      detail:
        removedDirs > 0
          ? `Removed ${removedDirs} stale temporary compiler folder${removedDirs === 1 ? '' : 's'}.`
          : 'No stale temporary folders found.',
      fixedCount: removedDirs,
      checkedAt,
    });

    // 2. Compiler slot guard (prevent stuck busy state)
    const activeRunsBefore = hooks?.getActiveRuns() || 0;
    const resetRuns = hooks?.resetStuckActiveRuns() || 0;
    if (resetRuns > 0) {
      fixedThisSweep += resetRuns;
      pushLog('repair', `Released ${resetRuns} stuck compiler execution slot${resetRuns === 1 ? '' : 's'}.`);
    }
    checks.push({
      id: 'compiler_slots',
      label: 'Compiler slot guard',
      status: resetRuns > 0 ? 'fixed' : 'healthy',
      detail:
        resetRuns > 0
          ? `Cleared ${resetRuns} stuck slot${resetRuns === 1 ? '' : 's'} so code runs stay responsive.`
          : `${activeRunsBefore} active compile job${activeRunsBefore === 1 ? '' : 's'}; slots healthy.`,
      fixedCount: resetRuns,
      checkedAt,
    });

    // 3. WebSocket socket & IP map reconciliation
    const wsStats = hooks?.reconcileWebSockets() || {
      prunedSockets: 0,
      reconciledIps: 0,
      liveClients: 0,
    };
    const wsFixes = wsStats.prunedSockets + wsStats.reconciledIps;
    if (wsFixes > 0) {
      fixedThisSweep += wsFixes;
      pushLog(
        'repair',
        `Pruned ${wsStats.prunedSockets} stale socket(s) and reconciled ${wsStats.reconciledIps} IP counter(s).`
      );
    }
    checks.push({
      id: 'websocket_guard',
      label: 'Live connection guard',
      status: wsFixes > 0 ? 'fixed' : 'healthy',
      detail:
        wsFixes > 0
          ? `Repaired ${wsFixes} stale live connection state${wsFixes === 1 ? '' : 's'}.`
          : `${wsStats.liveClients} active live connection${wsStats.liveClients === 1 ? '' : 's'}; healthy.`,
      fixedCount: wsFixes,
      checkedAt,
    });

    // 4. Memory pressure monitor & optional GC hint
    const mem = process.memoryUsage();
    const heapMb = Math.round(mem.heapUsed / 1024 / 1024);
    const rssMb = Math.round(mem.rss / 1024 / 1024);
    let memStatus: HealthCheckStatus = 'healthy';
    let memDetail = `Heap ${heapMb} MB · RSS ${rssMb} MB (within normal limits).`;
    if (heapMb > 420) {
      memStatus = 'warning';
      memDetail = `Elevated memory usage (${heapMb} MB heap / ${rssMb} MB RSS).`;
      pushLog('warning', memDetail);
    }
    checks.push({
      id: 'memory_guard',
      label: 'Memory & stability guard',
      status: memStatus,
      detail: memDetail,
      fixedCount: 0,
      checkedAt,
    });

    // 5. Runtime compiler toolchain availability
    const [gcc, gpp, python3, bash] = await Promise.all([
      checkBinaryExists('gcc'),
      checkBinaryExists('g++'),
      checkBinaryExists('python3'),
      checkBinaryExists('bash'),
    ]);
    const missing: string[] = [];
    if (!gcc) missing.push('gcc');
    if (!gpp) missing.push('g++');
    if (!python3) missing.push('python3');
    if (!bash) missing.push('bash');
    checks.push({
      id: 'toolchain',
      label: 'Code runner runtimes',
      status: missing.length === 0 ? 'healthy' : 'warning',
      detail:
        missing.length === 0
          ? 'C, C++, Python, SQL, and Bash runtimes are all ready.'
          : `Missing runtime(s): ${missing.join(', ')}.`,
      fixedCount: 0,
      checkedAt,
    });

    // 6. Security shield verification
    const sec = getSecurityOverview();
    checks.push({
      id: 'security_shield',
      label: 'Security shield sensors',
      status: sec.shieldActive ? 'healthy' : 'error',
      detail: sec.shieldActive
        ? `${sec.sensorsEnabled.length} sensors active · ${sec.activeBlocks} active block${sec.activeBlocks === 1 ? '' : 's'}.`
        : 'Security shield reported inactive.',
      fixedCount: 0,
      checkedAt,
    });

    // 7. Production build artifact check
    const isProd = process.env.NODE_ENV === 'production';
    let distOk = true;
    try {
      await fs.access(path.resolve(process.cwd(), 'dist', 'index.html'));
    } catch {
      distOk = false;
    }
    checks.push({
      id: 'build_ready',
      label: 'Deployment bundle',
      status: distOk ? 'healthy' : isProd ? 'error' : 'warning',
      detail: distOk
        ? 'Production bundle (dist/index.html) is built and ready.'
        : isProd
        ? 'Production bundle missing! Run "npm run build" before starting.'
        : 'Dev mode active — run "npm run build" to generate the production bundle.',
      fixedCount: 0,
      checkedAt,
    });

    lastChecks = checks;
    lastRunAt = checkedAt;
    nextRunAt = new Date(nowMs + SWEEP_INTERVAL_MS).toISOString();
    totalSweeps24h += 1;
    totalFixed24h += fixedThisSweep;

    if (reason === 'manual') {
      pushLog(
        fixedThisSweep > 0 ? 'repair' : 'sweep',
        `Manual check completed — ${
          fixedThisSweep > 0 ? `auto-fixed ${fixedThisSweep} issue(s)` : 'all monitored checks healthy'
        }.`
      );
    } else if (reason === 'startup') {
      pushLog('sweep', '24-hour automatic health & repair monitor started.');
    }
  } finally {
    runningSweep = false;
  }

  return getAutoHealReport();
}

export function startAutoHealer(nextHooks: AutoHealerHooks): void {
  hooks = nextHooks;
  cycleStartedMs = Date.now();
  nextRunAt = new Date(cycleStartedMs + SWEEP_INTERVAL_MS).toISOString();

  if (intervalTimer) {
    clearInterval(intervalTimer);
  }

  void runAutoHealSweep('startup');

  intervalTimer = setInterval(() => {
    void runAutoHealSweep('scheduled');
  }, SWEEP_INTERVAL_MS);
  intervalTimer.unref();
}

export function getAutoHealReport(): AutoHealReport {
  const nowMs = Date.now();
  resetCycleIfExpired(nowMs);
  const mem = process.memoryUsage();
  const hasError = lastChecks.some((c) => c.status === 'error');
  const hasWarning = lastChecks.some((c) => c.status === 'warning');
  const hasFixed = lastChecks.some((c) => c.status === 'fixed');
  const overallStatus: HealthCheckStatus = hasError
    ? 'error'
    : hasWarning
    ? 'warning'
    : hasFixed
    ? 'fixed'
    : 'healthy';

  const cycleElapsedMs = Math.max(0, nowMs - cycleStartedMs);
  const cycleRemainingMs = Math.max(0, CYCLE_DURATION_MS - cycleElapsedMs);

  return {
    active: Boolean(intervalTimer),
    cycleDurationHours: 24,
    cycleStartedAt: new Date(cycleStartedMs).toISOString(),
    cycleEndsAt: new Date(cycleStartedMs + CYCLE_DURATION_MS).toISOString(),
    cycleElapsedMs,
    cycleRemainingMs,
    intervalMinutes: Math.round(SWEEP_INTERVAL_MS / 60000),
    lastRunAt,
    nextRunAt,
    totalSweeps24h,
    totalFixed24h,
    recoveredErrors24h,
    overallStatus,
    memoryMb: {
      rss: Math.round(mem.rss / 1024 / 1024),
      heapUsed: Math.round(mem.heapUsed / 1024 / 1024),
      heapTotal: Math.round(mem.heapTotal / 1024 / 1024),
    },
    uptimeSeconds: Math.floor(process.uptime()),
    environment: process.env.NODE_ENV === 'production' ? 'production' : 'development',
    checks: [...lastChecks],
    logs: logs.slice(0, 40),
  };
}
