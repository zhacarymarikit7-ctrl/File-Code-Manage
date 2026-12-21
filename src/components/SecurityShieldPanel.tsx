import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Cloud,
  CloudOff,
  Fingerprint,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import type {
  SecurityEvent,
  SecurityOverview,
  SuspectProfile,
} from '../utils/securitySensor';

type LogFilter = 'all' | 'serious' | 'cloud' | 'server' | 'client';

interface SecurityShieldPanelProps {
  overview: SecurityOverview;
  events: SecurityEvent[];
  suspects: SuspectProfile[];
  cloudUserEmail?: string | null;
  loading: boolean;
  onRefresh: () => void | Promise<void>;
  onUnblock: (fingerprint: string) => void | Promise<void>;
  onClearLogs: () => void | Promise<void>;
  onConnectGoogleCloud: () => void | Promise<void>;
}

const SEVERITY_BADGE: Record<string, string> = {
  critical:
    'border-red-700/40 bg-red-600/15 text-red-800 dark:border-red-400/40 dark:bg-red-500/20 dark:text-red-300',
  high:
    'border-amber-700/40 bg-amber-500/20 text-amber-900 dark:border-amber-400/40 dark:bg-amber-500/20 dark:text-amber-300',
  medium:
    'border-[#8f5b06]/35 bg-[#f4c96b]/25 text-[#5a3b04] dark:border-[#eab347]/35 dark:bg-[#eab347]/15 dark:text-[#f4c96b]',
  low:
    'border-[#23201b]/20 bg-[#efe7d5] text-[#575147] dark:border-[#3b414c] dark:bg-[#1f232a] dark:text-[#b4aea2]',
};

const CATEGORY_LABEL: Record<string, string> = {
  probe: 'File Probe',
  traversal: 'Path Traversal',
  sqli: 'SQL Injection',
  xss: 'XSS Payload',
  cmd_inject: 'Command Inject',
  scanner_agent: 'Attack Scanner',
  origin_spoof: 'Origin Spoof',
  rate_limit: 'Rate Flood',
  auth_fail: 'Auth Failure',
  ws_violation: 'WS Violation',
  malformed_probe: 'Bad Input Probe',
  brute_force: 'Brute Force',
  locked_file: 'Locked File Tamper',
  tamper: 'Storage Tamper',
};

function formatTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function SecurityShieldPanel({
  overview,
  events,
  suspects,
  cloudUserEmail,
  loading,
  onRefresh,
  onUnblock,
  onClearLogs,
  onConnectGoogleCloud,
}: SecurityShieldPanelProps) {
  const [filter, setFilter] = useState<LogFilter>('all');
  const [confirmClear, setConfirmClear] = useState(false);

  const filteredEvents = useMemo(() => {
    switch (filter) {
      case 'serious':
        return events.filter((e) => e.severity === 'high' || e.severity === 'critical');
      case 'cloud':
        return events.filter((e) => e.cloudSynced);
      case 'server':
        return events.filter((e) => e.source === 'server');
      case 'client':
        return events.filter((e) => e.source === 'client');
      default:
        return events;
    }
  }, [events, filter]);

  const highCount = useMemo(
    () => events.filter((e) => e.severity === 'high' || e.severity === 'critical').length,
    [events]
  );
  const cloudCount = useMemo(() => events.filter((e) => e.cloudSynced).length, [events]);

  return (
    <div className="space-y-5">
      {/* Shield Overview */}
      <div className="ios-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border-[1.5px] border-[#181715] bg-[#181715] text-[#f4c96b] dark:border-[#eab347] dark:bg-[#eab347] dark:text-[#141311]">
              {highCount > 0 ? (
                <ShieldAlert className="h-5 w-5" />
              ) : (
                <ShieldCheck className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
                Security Shield
              </h2>
              <p className="mt-1 text-xs text-[#575147] dark:text-[#a39d91]">
                Intrusion detection, auto-blocking, and Cloud logs.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={loading}
              className="retro-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                disabled={events.length === 0}
                className="retro-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear log
              </button>
            ) : (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-red-600/40 bg-red-600/10 px-2.5 py-1 text-xs">
                <span className="font-medium text-red-800 dark:text-red-300">Clear all?</span>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmClear(false);
                    void onClearLogs();
                  }}
                  className="rounded bg-red-700 px-2 py-0.5 font-semibold text-white hover:bg-red-800"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-1.5 py-0.5 text-[#575147] hover:text-[#181715] dark:text-[#b4aea2] dark:hover:text-white"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Metrics */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-[#23201b]/20 bg-[#fbf8f2] p-3 dark:border-[#31353e] dark:bg-[#131519]">
            <div className="text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
              Active Sensors
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
              {overview.sensorsEnabled.length || 6}
            </div>
          </div>
          <div className="rounded-lg border border-[#23201b]/20 bg-[#fbf8f2] p-3 dark:border-[#31353e] dark:bg-[#131519]">
            <div className="text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
              High / Critical
            </div>
            <div
              className={`mt-1 font-mono text-xl font-bold ${
                highCount > 0
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-[#181715] dark:text-[#f0ece2]'
              }`}
            >
              {highCount}
            </div>
          </div>
          <div className="rounded-lg border border-[#23201b]/20 bg-[#fbf8f2] p-3 dark:border-[#31353e] dark:bg-[#131519]">
            <div className="text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
              Recognized Intruders
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
              {suspects.filter((s) => s.status !== 'watching').length}
            </div>
          </div>
          <div className="rounded-lg border border-[#23201b]/20 bg-[#fbf8f2] p-3 dark:border-[#31353e] dark:bg-[#131519]">
            <div className="text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
              Google Cloud Logged
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
              {cloudUserEmail ? cloudCount : 'Off'}
            </div>
          </div>
        </div>

        {/* Google Cloud Sync Notice */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#23201b]/15 bg-[#efe7d5]/60 px-3.5 py-2.5 text-xs dark:border-[#31353e] dark:bg-[#1b1f26]">
          <div className="flex items-center gap-2 text-[#181715] dark:text-[#f0ece2]">
            {cloudUserEmail ? (
              <>
                <Cloud className="h-4 w-4 text-[#236b5e] dark:text-[#eab347]" />
                <span>
                  Logging security events to Google Cloud for <b>{cloudUserEmail}</b>
                </span>
              </>
            ) : (
              <>
                <CloudOff className="h-4 w-4 text-[#8f5b06] dark:text-[#eab347]" />
                <span>
                  Sign in to save security logs in Google Cloud.
                </span>
              </>
            )}
          </div>
          {!cloudUserEmail && (
            <button
              type="button"
              onClick={() => void onConnectGoogleCloud()}
              className="retro-btn-primary px-3 py-1.5 text-xs"
            >
              Connect Google Cloud
            </button>
          )}
        </div>
      </div>

      {/* Active Sensors List */}
      <div className="ios-card p-6">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-[#8f5b06] dark:text-[#eab347]" />
          <h3 className="font-display text-lg font-bold text-[#181715] dark:text-[#f0ece2]">
            Active Protection Sensors
          </h3>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {(overview.sensorsEnabled.length > 0
            ? overview.sensorsEnabled
            : [
                'Path & sensitive-file probe sensor',
                'SQLi / XSS / command-injection firewall',
                'Repeat intruder fingerprint recognizer',
                'Origin & OAuth CSRF guard',
                'Rate-limit & WebSocket flood detector',
                'Browser tamper & brute-force sensor',
              ]
          ).map((sensor) => (
            <div
              key={sensor}
              className="flex items-center gap-2 rounded-md border border-[#23201b]/15 bg-[#fbf8f2] px-3 py-2 text-xs text-[#181715] dark:border-[#31353e] dark:bg-[#131519] dark:text-[#f0ece2]"
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400" />
              <span>{sensor}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Recognized Intruder Fingerprints */}
      <div className="ios-card p-6">
        <div className="flex items-center gap-2">
          <Fingerprint className="h-4 w-4 text-[#8f5b06] dark:text-[#eab347]" />
          <h3 className="font-display text-lg font-bold text-[#181715] dark:text-[#f0ece2]">
            Recognized Intruder Fingerprints
          </h3>
        </div>
        <p className="mt-1 text-xs text-[#575147] dark:text-[#a39d91]">
          Repeat suspicious clients are fingerprinted and temporarily blocked.
        </p>

        {suspects.length === 0 ? (
          <div className="mt-4 rounded-lg border border-dashed border-[#23201b]/20 py-7 text-center text-xs text-[#575147] dark:border-[#31353e] dark:text-[#a39d91]">
            No suspicious fingerprints recognized yet.
          </div>
        ) : (
          <div className="mt-4 divide-y divide-[#23201b]/15 dark:divide-[#2c3038]">
            {suspects.map((s) => (
              <div key={s.fingerprint} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-[#181715] dark:text-[#f0ece2]">
                      #{s.fingerprint}
                    </span>
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                        s.status === 'blocked'
                          ? 'border-red-700/40 bg-red-600/15 text-red-800 dark:border-red-400/40 dark:bg-red-500/20 dark:text-red-300'
                          : s.status === 'recognized_intruder'
                          ? 'border-amber-700/40 bg-amber-500/20 text-amber-900 dark:border-amber-400/40 dark:bg-amber-500/20 dark:text-amber-300'
                          : 'border-[#23201b]/20 bg-[#efe7d5] text-[#575147] dark:border-[#3b414c] dark:bg-[#1f232a] dark:text-[#b4aea2]'
                      }`}
                    >
                      {s.status.replace('_', ' ')}
                    </span>
                    <span className="font-mono text-[11px] text-[#575147] dark:text-[#a39d91]">
                      Risk {s.riskScore}/100 · {s.hitCount} {s.hitCount === 1 ? 'hit' : 'hits'}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#575147] dark:text-[#a39d91]">
                    {s.userAgentSummary} · IP {s.maskedIp} · Last seen {formatTime(s.lastSeen)}
                  </div>
                </div>
                {s.status === 'blocked' && (
                  <button
                    type="button"
                    onClick={() => void onUnblock(s.fingerprint)}
                    className="retro-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1 text-xs"
                  >
                    <Unlock className="h-3.5 w-3.5" />
                    Unblock
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Event Log */}
      <div className="ios-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[#8f5b06] dark:text-[#eab347]" />
            <h3 className="font-display text-lg font-bold text-[#181715] dark:text-[#f0ece2]">
              Security &amp; Google Cloud Event Log
            </h3>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', `All (${events.length})`],
                ['serious', `High+ (${highCount})`],
                ['cloud', `Cloud (${cloudCount})`],
                ['server', 'Server'],
                ['client', 'Browser'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                  filter === key
                    ? 'border-[#181715] bg-[#181715] text-[#f4c96b] dark:border-[#eab347] dark:bg-[#eab347] dark:text-[#141311]'
                    : 'border-[#23201b]/20 bg-[#fbf8f2] text-[#575147] hover:border-[#8f5b06] dark:border-[#31353e] dark:bg-[#131519] dark:text-[#a39d91]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredEvents.length === 0 ? (
          <div className="mt-4 rounded-lg border border-dashed border-[#23201b]/20 py-10 text-center text-xs text-[#575147] dark:border-[#31353e] dark:text-[#a39d91]">
            All clear — no intrusion events detected for this filter.
          </div>
        ) : (
          <div className="mt-4 divide-y divide-[#23201b]/15 dark:divide-[#2c3038]">
            {filteredEvents.map((ev) => (
              <div key={ev.id} className="py-3 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                        SEVERITY_BADGE[ev.severity] || SEVERITY_BADGE.medium
                      }`}
                    >
                      {ev.severity}
                    </span>
                    <span className="font-semibold text-[#181715] dark:text-[#f0ece2]">
                      {ev.title}
                    </span>
                    <span className="rounded border border-[#23201b]/15 bg-[#efe7d5]/70 px-1.5 py-0.5 font-mono text-[10px] text-[#575147] dark:border-[#31353e] dark:bg-[#1f232a] dark:text-[#b4aea2]">
                      {CATEGORY_LABEL[ev.category] || ev.category}
                    </span>
                    {ev.blocked && (
                      <span className="rounded border border-red-700/35 bg-red-600/10 px-1.5 py-0.5 text-[10px] font-semibold text-red-800 dark:border-red-400/35 dark:text-red-300">
                        Blocked
                      </span>
                    )}
                    {ev.cloudSynced && (
                      <span className="inline-flex items-center gap-1 rounded border border-[#236b5e]/35 bg-[#236b5e]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#236b5e] dark:border-[#eab347]/40 dark:bg-[#eab347]/10 dark:text-[#f4c96b]">
                        <Cloud className="h-2.5 w-2.5" />
                        Cloud
                      </span>
                    )}
                  </div>
                  <time className="font-mono text-[11px] text-[#575147] dark:text-[#a39d91]">
                    {formatTime(ev.timestamp)}
                  </time>
                </div>
                <p className="mt-1.5 leading-5 text-[#433e36] dark:text-[#c7c1b5]">{ev.detail}</p>
                <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-[#575147] dark:text-[#a39d91]">
                  <span>{ev.method} {ev.path}</span>
                  <span>IP: {ev.maskedIp}</span>
                  <span>ID: #{ev.fingerprint}</span>
                  <span>{ev.userAgent}</span>
                  <span>Risk: {ev.riskScore}/100</span>
                  <span>Seen: {ev.repeatCount}x</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
