export type SecuritySeverity = 'low' | 'medium' | 'high' | 'critical';

export type SecuritySource = 'server' | 'client';

export type SecurityCategory =
  | 'probe'
  | 'traversal'
  | 'sqli'
  | 'xss'
  | 'cmd_inject'
  | 'scanner_agent'
  | 'origin_spoof'
  | 'rate_limit'
  | 'auth_fail'
  | 'ws_violation'
  | 'malformed_probe'
  | 'brute_force'
  | 'locked_file'
  | 'tamper';

export interface SecurityEvent {
  id: string;
  source: SecuritySource;
  severity: SecuritySeverity;
  category: SecurityCategory;
  title: string;
  detail: string;
  path: string;
  method: string;
  maskedIp: string;
  fingerprint: string;
  userAgent: string;
  riskScore: number;
  repeatCount: number;
  blocked: boolean;
  timestamp: string;
  cloudSynced?: boolean;
}

export interface SuspectProfile {
  fingerprint: string;
  maskedIp: string;
  userAgentSummary: string;
  hitCount: number;
  riskScore: number;
  firstSeen: string;
  lastSeen: string;
  categories: SecurityCategory[];
  blockedUntil: string | null;
  status: 'watching' | 'recognized_intruder' | 'blocked';
}

export interface SecurityOverview {
  shieldActive: boolean;
  sensorsEnabled: string[];
  totalEvents: number;
  highCriticalCount: number;
  recognizedIntruders: number;
  activeBlocks: number;
  lastEventAt: string | null;
}

const LOCAL_LOG_KEY = 'fcm_security_events_v1';
const LOCAL_FP_KEY = 'fcm_browser_fp_v1';
const MAX_LOCAL_EVENTS = 120;

let failedPasswordStreak = 0;
let sensitiveCooldownUntil = 0;

function randomHex(len: number): string {
  const bytes = new Uint8Array(Math.ceil(len / 2));
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, len);
}

export function getBrowserFingerprint(): string {
  try {
    const existing = localStorage.getItem(LOCAL_FP_KEY);
    if (existing && /^[a-f0-9]{16}$/.test(existing)) {
      return existing;
    }
    const seed = [
      typeof navigator !== 'undefined' ? navigator.userAgent : '',
      typeof navigator !== 'undefined' ? navigator.language : '',
      typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : '',
      randomHex(8),
    ].join('|');
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const fp = `${(hash >>> 0).toString(16).padStart(8, '0')}${randomHex(8)}`.slice(0, 16);
    localStorage.setItem(LOCAL_FP_KEY, fp);
    return fp;
  } catch {
    return randomHex(16);
  }
}

export function summarizeLocalBrowser(): string {
  if (typeof navigator === 'undefined') return 'Browser';
  const ua = (navigator.userAgent || '').toLowerCase();
  let browser = 'Browser';
  if (ua.includes('edg/')) browser = 'Edge';
  else if (ua.includes('opr/') || ua.includes('opera')) browser = 'Opera';
  else if (ua.includes('chrome/') && !ua.includes('edg/')) browser = 'Chrome';
  else if (ua.includes('firefox/')) browser = 'Firefox';
  else if (ua.includes('safari/') && !ua.includes('chrome/')) browser = 'Safari';

  let os = '';
  if (ua.includes('windows')) os = 'Windows';
  else if (ua.includes('android')) os = 'Android';
  else if (ua.includes('iphone') || ua.includes('ipad')) os = 'iOS';
  else if (ua.includes('mac os x') || ua.includes('macintosh')) os = 'macOS';
  else if (ua.includes('linux')) os = 'Linux';
  return os ? `${browser} on ${os}` : browser;
}

export function sanitizeLogId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `sec_${Date.now().toString(36)}`;
}

export function loadLocalSecurityEvents(): SecurityEvent[] {
  try {
    const raw = localStorage.getItem(LOCAL_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SecurityEvent =>
        Boolean(item && typeof item === 'object' && typeof item.id === 'string' && typeof item.title === 'string')
    ).slice(0, MAX_LOCAL_EVENTS);
  } catch {
    return [];
  }
}

export function saveLocalSecurityEvents(events: SecurityEvent[]): void {
  try {
    localStorage.setItem(LOCAL_LOG_KEY, JSON.stringify(events.slice(0, MAX_LOCAL_EVENTS)));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearLocalSecurityEvents(): void {
  try {
    localStorage.removeItem(LOCAL_LOG_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function mergeSecurityEvents(...lists: SecurityEvent[][]): SecurityEvent[] {
  const byId = new Map<string, SecurityEvent>();
  for (const list of lists) {
    for (const ev of list) {
      if (!ev || !ev.id) continue;
      const prev = byId.get(ev.id);
      if (!prev) {
        byId.set(ev.id, ev);
      } else {
        byId.set(ev.id, {
          ...prev,
          ...ev,
          cloudSynced: Boolean(prev.cloudSynced || ev.cloudSynced),
        });
      }
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
    .slice(0, MAX_LOCAL_EVENTS);
}

export function getSensitiveCooldownRemainingSec(): number {
  const remMs = sensitiveCooldownUntil - Date.now();
  return remMs > 0 ? Math.ceil(remMs / 1000) : 0;
}

export function recordPasswordFailure(): {
  streak: number;
  cooldownSec: number;
  escalated: boolean;
} {
  failedPasswordStreak += 1;
  let cooldownSec = 0;
  let escalated = false;
  if (failedPasswordStreak >= 3) {
    cooldownSec = Math.min(120, 30 * (failedPasswordStreak - 2));
    sensitiveCooldownUntil = Date.now() + cooldownSec * 1000;
    escalated = true;
  }
  return { streak: failedPasswordStreak, cooldownSec, escalated };
}

export function resetPasswordFailures(): void {
  failedPasswordStreak = 0;
  sensitiveCooldownUntil = 0;
}

export async function reportClientSecurityEvent(input: {
  category: 'brute_force' | 'locked_file' | 'tamper' | 'auth_fail';
  severity: SecuritySeverity;
  title: string;
  detail: string;
  path?: string;
}): Promise<SecurityEvent> {
  const fingerprint = getBrowserFingerprint();
  const path = input.path || (typeof window !== 'undefined' ? window.location.pathname : '/workspace');

  const fallbackEvent: SecurityEvent = {
    id: `sec_${Date.now().toString(36)}_${randomHex(8)}`,
    source: 'client',
    severity: input.severity,
    category: input.category,
    title: input.title.slice(0, 100),
    detail: input.detail.slice(0, 240),
    path: path.slice(0, 140),
    method: 'EVENT',
    maskedIp: 'this-browser',
    fingerprint,
    userAgent: summarizeLocalBrowser(),
    riskScore: input.severity === 'critical' ? 85 : input.severity === 'high' ? 60 : input.severity === 'medium' ? 30 : 12,
    repeatCount: 1,
    blocked: input.category === 'brute_force' || input.category === 'locked_file',
    timestamp: new Date().toISOString(),
    cloudSynced: false,
  };

  try {
    const resp = await fetch('/api/security/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: input.category,
        severity: input.severity,
        title: input.title,
        detail: input.detail,
        path,
        fingerprint,
      }),
    });
    if (resp.ok) {
      const data = (await resp.json()) as { event?: SecurityEvent };
      if (data.event && data.event.id) {
        return { ...data.event, cloudSynced: false };
      }
    }
  } catch {
    // Fall back to local-only event if offline
  }
  return fallbackEvent;
}

export async function fetchServerSecuritySnapshot(): Promise<{
  overview: SecurityOverview;
  events: SecurityEvent[];
  suspects: SuspectProfile[];
} | null> {
  try {
    const resp = await fetch('/api/security/events', { cache: 'no-store' });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      overview?: SecurityOverview;
      events?: SecurityEvent[];
      suspects?: SuspectProfile[];
    };
    if (!data.overview) return null;
    return {
      overview: data.overview,
      events: Array.isArray(data.events) ? data.events : [],
      suspects: Array.isArray(data.suspects) ? data.suspects : [],
    };
  } catch {
    return null;
  }
}

export async function requestUnblockFingerprint(fingerprint: string): Promise<boolean> {
  try {
    const resp = await fetch('/api/security/unblock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fingerprint }),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

export async function requestClearServerSecurityEvents(): Promise<boolean> {
  try {
    const resp = await fetch('/api/security/events', { method: 'DELETE' });
    return resp.ok;
  } catch {
    return false;
  }
}
