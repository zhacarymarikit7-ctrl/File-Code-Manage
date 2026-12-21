import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
  Wrench,
} from 'lucide-react';

interface AutoHealCheckResult {
  id: string;
  label: string;
  status: 'healthy' | 'fixed' | 'warning' | 'error';
  detail: string;
  fixedCount: number;
  checkedAt: string;
}

interface AutoHealLogEntry {
  id: string;
  type: 'sweep' | 'repair' | 'error_recovered' | 'warning';
  message: string;
  timestamp: string;
}

interface AutoHealReport {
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
  overallStatus: 'healthy' | 'fixed' | 'warning' | 'error';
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

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  return `${h}h ${m}m`;
}

function formatClock(iso: string | null): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  return new Date(ms).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

const STATUS_BADGE: Record<string, string> = {
  healthy:
    'border-emerald-700/35 bg-emerald-600/15 text-emerald-900 dark:border-emerald-400/35 dark:bg-emerald-500/20 dark:text-emerald-300',
  fixed:
    'border-[#236b5e]/40 bg-[#236b5e]/15 text-[#17483f] dark:border-[#eab347]/40 dark:bg-[#eab347]/15 dark:text-[#f4c96b]',
  warning:
    'border-amber-700/40 bg-amber-500/20 text-amber-900 dark:border-amber-400/40 dark:bg-amber-500/20 dark:text-amber-300',
  error:
    'border-red-700/40 bg-red-600/15 text-red-900 dark:border-red-400/40 dark:bg-red-500/20 dark:text-red-300',
};

export function SystemHealthPanel({ onToast }: { onToast: (msg: string) => void }) {
  const [report, setReport] = useState<AutoHealReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [healing, setHealing] = useState(false);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await fetch('/api/system/health-report', { cache: 'no-store' });
      if (resp.ok) {
        const data = (await resp.json()) as AutoHealReport;
        setReport(data);
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const handleRunHeal = async () => {
    setHealing(true);
    try {
      const resp = await fetch('/api/system/heal', { method: 'POST' });
      if (!resp.ok) {
        onToast('Could not run automatic repair right now.');
        return;
      }
      const data = (await resp.json()) as AutoHealReport;
      setReport(data);
      const fixedNow = data.checks.reduce((sum, c) => sum + (c.fixedCount || 0), 0);
      onToast(
        fixedNow > 0
          ? `Auto-heal fixed ${fixedNow} issue${fixedNow === 1 ? '' : 's'}.`
          : 'All system checks passed cleanly.'
      );
    } catch {
      onToast('Could not reach the auto-heal service.');
    } finally {
      setHealing(false);
    }
  };

  return (
    <div className="ios-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border-[1.5px] border-[#181715] bg-[#181715] text-[#f4c96b] dark:border-[#eab347] dark:bg-[#eab347] dark:text-[#141311]">
            <Wrench className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-lg font-bold text-[#181715] dark:text-[#f0ece2]">
                24-Hour Auto-Heal &amp; Maintenance
              </h3>
              {report && (
                <span
                  className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                    STATUS_BADGE[report.overallStatus] || STATUS_BADGE.healthy
                  }`}
                >
                  {report.overallStatus}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-[#575147] dark:text-[#a39d91]">
              Auto-checks every {report?.intervalMinutes ?? 15} min in a 24-hour cycle.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadReport()}
            disabled={loading || healing}
            className="retro-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void handleRunHeal()}
            disabled={healing}
            className="retro-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs disabled:opacity-60"
          >
            <Wrench className={`h-3.5 w-3.5 ${healing ? 'animate-pulse' : ''}`} />
            {healing ? 'Fixing...' : 'Run Auto-Fix Now'}
          </button>
        </div>
      </div>

      {report ? (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-[#23201b]/20 bg-[#fbf8f2] p-3 dark:border-[#31353e] dark:bg-[#131519]">
              <div className="text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                24h Cycle Left
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-[#181715] dark:text-[#f0ece2]">
                {formatDuration(report.cycleRemainingMs)}
              </div>
            </div>
            <div className="rounded-lg border border-[#23201b]/20 bg-[#fbf8f2] p-3 dark:border-[#31353e] dark:bg-[#131519]">
              <div className="text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                Checks Run (24h)
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-[#181715] dark:text-[#f0ece2]">
                {report.totalSweeps24h}
              </div>
            </div>
            <div className="rounded-lg border border-[#23201b]/20 bg-[#fbf8f2] p-3 dark:border-[#31353e] dark:bg-[#131519]">
              <div className="text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                Auto-Fixed (24h)
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-[#181715] dark:text-[#f0ece2]">
                {report.totalFixed24h}
              </div>
            </div>
            <div className="rounded-lg border border-[#23201b]/20 bg-[#fbf8f2] p-3 dark:border-[#31353e] dark:bg-[#131519]">
              <div className="text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                Memory (Heap)
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-[#181715] dark:text-[#f0ece2]">
                {report.memoryMb.heapUsed} MB
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 font-mono text-[11px] text-[#575147] dark:text-[#a39d91]">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" />
              Last check: {formatClock(report.lastRunAt)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Activity className="h-3 w-3" />
              Next check: {formatClock(report.nextRunAt)}
            </span>
            <span>Mode: {report.environment}</span>
            <span>Recovered errors: {report.recoveredErrors24h}</span>
          </div>

          <div className="mt-4 divide-y divide-[#23201b]/15 rounded-lg border border-[#23201b]/15 bg-[#fbf8f2] dark:divide-[#2c3038] dark:border-[#31353e] dark:bg-[#131519]">
            {report.checks.map((check) => (
              <div key={check.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                <div className="flex min-w-0 items-center gap-2">
                  {check.status === 'healthy' || check.status === 'fixed' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold text-[#181715] dark:text-[#f0ece2]">
                      {check.label}
                    </div>
                    <div className="text-[11px] text-[#575147] dark:text-[#a39d91]">
                      {check.detail}
                    </div>
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                    STATUS_BADGE[check.status] || STATUS_BADGE.healthy
                  }`}
                >
                  {check.status}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-4">
            <div className="text-xs font-semibold text-[#181715] dark:text-[#f0ece2]">
              Recent Maintenance Log
            </div>
            {report.logs.length === 0 ? (
              <div className="mt-2 text-xs text-[#575147] dark:text-[#a39d91]">
                No errors detected in the last 24 hours.
              </div>
            ) : (
              <div className="mt-2 max-h-44 space-y-1.5 overflow-y-auto pr-1 text-[11px]">
                {report.logs.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-start justify-between gap-2 rounded border border-[#23201b]/10 bg-[#efe7d5]/45 px-2.5 py-1.5 dark:border-[#2c3038] dark:bg-[#191d24]"
                  >
                    <span className="text-[#181715] dark:text-[#e7e2d7]">{entry.message}</span>
                    <time className="shrink-0 font-mono text-[10px] text-[#575147] dark:text-[#a39d91]">
                      {formatClock(entry.timestamp)}
                    </time>
                  </div>
                ))}
              </div>
            )}
          </div>

          <p className="mt-3 font-mono text-[11px] text-[#575147] dark:text-[#a39d91]">
            CLI: npm run heal · npm run heal:24h
          </p>
        </>
      ) : (
        <div className="mt-4 text-xs text-[#575147] dark:text-[#a39d91]">
          {loading ? 'Loading 24-hour health report...' : 'Health report unavailable right now.'}
        </div>
      )}
    </div>
  );
}
