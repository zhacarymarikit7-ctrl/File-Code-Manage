import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { NextFunction, Request, Response } from 'express';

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

const MAX_EVENTS = 200;
const MAX_SUSPECTS = 500;
const SUSPECT_TTL_MS = 24 * 60 * 60 * 1000;
const AUTO_BLOCK_SCORE = 60;
const RECOGNIZED_SCORE = 30;
const AUTO_BLOCK_DURATION_MS = 10 * 60 * 1000;

const SEVERITY_WEIGHT: Record<SecuritySeverity, number> = {
  low: 8,
  medium: 18,
  high: 30,
  critical: 45,
};

const eventBuffer: SecurityEvent[] = [];
const suspectMap = new Map<string, SuspectProfile>();
let alertListener: ((event: SecurityEvent) => void) | null = null;

const sensorPruneTimer = setInterval(() => {
  const cutoff = Date.now() - SUSPECT_TTL_MS;
  for (const [fp, profile] of suspectMap.entries()) {
    const lastMs = Date.parse(profile.lastSeen);
    const blockedMs = profile.blockedUntil ? Date.parse(profile.blockedUntil) : 0;
    if (blockedMs && blockedMs <= Date.now()) {
      profile.blockedUntil = null;
      profile.status = profile.riskScore >= RECOGNIZED_SCORE || profile.hitCount >= 2
        ? 'recognized_intruder'
        : 'watching';
    }
    if (!Number.isFinite(lastMs) || lastMs < cutoff) {
      suspectMap.delete(fp);
    }
  }
}, 5 * 60 * 1000);
sensorPruneTimer.unref();

export function setSecurityAlertListener(fn: ((event: SecurityEvent) => void) | null): void {
  alertListener = fn;
}

function cleanText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maxLen);
}

export function maskIpAddress(rawIp: string): string {
  const ip = (rawIp || 'unknown').trim().replace(/^::ffff:/, '');
  if (!ip || ip === 'unknown') return 'unknown';
  if (ip === '127.0.0.1' || ip === '::1') return 'localhost';
  const v4 = ip.split('.');
  if (v4.length === 4 && v4.every((part) => /^\d{1,3}$/.test(part))) {
    return `${v4[0]}.${v4[1]}.xxx.xxx`;
  }
  if (ip.includes(':')) {
    const parts = ip.split(':').filter(Boolean);
    return `${parts.slice(0, 2).join(':')}::xxxx`;
  }
  return 'masked';
}

export function summarizeUserAgent(rawUa: string): string {
  const ua = cleanText(rawUa, 220);
  if (!ua) return 'Unknown client';
  const lower = ua.toLowerCase();
  if (/sqlmap|nikto|nmap|masscan|gobuster|dirbuster|wpscan|nuclei|hydra|acunetix|zgrab/.test(lower)) {
    const match = lower.match(/sqlmap|nikto|nmap|masscan|gobuster|dirbuster|wpscan|nuclei|hydra|acunetix|zgrab/);
    return `Scanner (${match?.[0] || 'automated'})`;
  }
  if (lower.includes('curl/')) return 'CLI Tool (curl)';
  if (lower.includes('python-requests') || lower.includes('python-urllib')) return 'Script (Python)';
  if (lower.includes('postmanruntime')) return 'API Client (Postman)';

  let browser = 'Browser';
  if (lower.includes('edg/')) browser = 'Edge';
  else if (lower.includes('opr/') || lower.includes('opera')) browser = 'Opera';
  else if (lower.includes('chrome/') && !lower.includes('edg/')) browser = 'Chrome';
  else if (lower.includes('firefox/')) browser = 'Firefox';
  else if (lower.includes('safari/') && !lower.includes('chrome/')) browser = 'Safari';

  let os = '';
  if (lower.includes('windows')) os = 'Windows';
  else if (lower.includes('android')) os = 'Android';
  else if (lower.includes('iphone') || lower.includes('ipad')) os = 'iOS';
  else if (lower.includes('mac os x') || lower.includes('macintosh')) os = 'macOS';
  else if (lower.includes('linux')) os = 'Linux';

  return os ? `${browser} on ${os}` : browser;
}

export function computeFingerprint(rawIp: string, rawUa: string): string {
  const normalizedIp = (rawIp || 'unknown').trim().replace(/^::ffff:/, '');
  const normalizedUa = cleanText(rawUa, 180).toLowerCase();
  return crypto
    .createHash('sha256')
    .update(`${normalizedIp}|${normalizedUa}`)
    .digest('hex')
    .slice(0, 16);
}

export function getIncomingIp(req: IncomingMessage | Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return ('ip' in req && typeof req.ip === 'string' && req.ip) || req.socket.remoteAddress || 'unknown';
}

function getHeaderUa(req: IncomingMessage | Request): string {
  const ua = req.headers['user-agent'];
  return typeof ua === 'string' ? ua : '';
}

function refreshBlockStatus(profile: SuspectProfile): boolean {
  if (!profile.blockedUntil) return false;
  if (Date.parse(profile.blockedUntil) <= Date.now()) {
    profile.blockedUntil = null;
    profile.status = profile.riskScore >= RECOGNIZED_SCORE || profile.hitCount >= 2
      ? 'recognized_intruder'
      : 'watching';
    return false;
  }
  profile.status = 'blocked';
  return true;
}

export function isFingerprintBlocked(fingerprint: string): boolean {
  const profile = suspectMap.get(fingerprint);
  if (!profile) return false;
  return refreshBlockStatus(profile);
}

export function recordSecurityEvent(input: {
  source: SecuritySource;
  severity: SecuritySeverity;
  category: SecurityCategory;
  title: string;
  detail: string;
  path: string;
  method: string;
  rawIp: string;
  rawUserAgent: string;
  fingerprintOverride?: string;
  forceBlock?: boolean;
  riskBoost?: number;
}): SecurityEvent {
  const now = new Date().toISOString();
  const fp =
    input.fingerprintOverride && /^[a-f0-9]{12,24}$/.test(input.fingerprintOverride)
      ? input.fingerprintOverride
      : computeFingerprint(input.rawIp, input.rawUserAgent);
  const maskedIp = maskIpAddress(input.rawIp);
  const userAgent = summarizeUserAgent(input.rawUserAgent);

  let profile = suspectMap.get(fp);
  if (!profile) {
    if (suspectMap.size >= MAX_SUSPECTS) {
      const oldestKey = suspectMap.keys().next().value;
      if (oldestKey !== undefined) suspectMap.delete(oldestKey);
    }
    profile = {
      fingerprint: fp,
      maskedIp,
      userAgentSummary: userAgent,
      hitCount: 0,
      riskScore: 0,
      firstSeen: now,
      lastSeen: now,
      categories: [],
      blockedUntil: null,
      status: 'watching',
    };
    suspectMap.set(fp, profile);
  }

  profile.hitCount += 1;
  profile.lastSeen = now;
  profile.maskedIp = maskedIp;
  profile.userAgentSummary = userAgent;
  if (!profile.categories.includes(input.category)) {
    profile.categories = [...profile.categories, input.category].slice(-8);
  }

  const boost = input.riskBoost ?? SEVERITY_WEIGHT[input.severity];
  profile.riskScore = Math.min(100, profile.riskScore + boost);

  let blocked = refreshBlockStatus(profile);
  if (input.forceBlock || (input.source === 'server' && profile.riskScore >= AUTO_BLOCK_SCORE)) {
    // Only auto-block repeat or severe attackers (avoid blocking a single benign client misclick)
    if (input.forceBlock || profile.hitCount >= 2 || input.severity === 'critical') {
      profile.blockedUntil = new Date(Date.now() + AUTO_BLOCK_DURATION_MS).toISOString();
      profile.status = 'blocked';
      blocked = true;
    }
  } else if (profile.riskScore >= RECOGNIZED_SCORE || profile.hitCount >= 2) {
    profile.status = 'recognized_intruder';
  }

  const event: SecurityEvent = {
    id: `sec_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
    source: input.source,
    severity: blocked && input.severity === 'medium' ? 'high' : input.severity,
    category: input.category,
    title: cleanText(input.title, 100),
    detail: cleanText(input.detail, 240),
    path: cleanText(input.path, 140),
    method: cleanText(input.method, 12).toUpperCase() || 'GET',
    maskedIp,
    fingerprint: fp,
    userAgent,
    riskScore: profile.riskScore,
    repeatCount: profile.hitCount,
    blocked,
    timestamp: now,
  };

  eventBuffer.unshift(event);
  if (eventBuffer.length > MAX_EVENTS) {
    eventBuffer.length = MAX_EVENTS;
  }

  if (alertListener && (event.severity === 'medium' || event.severity === 'high' || event.severity === 'critical')) {
    try {
      alertListener(event);
    } catch {
      // Never crash request handling from alert listener
    }
  }

  return event;
}

const SENSITIVE_PROBE_RE =
  /\/(?:\.env(?:\.[a-z0-9_-]+)?|\.git(?:\/|$)|\.htaccess|\.htpasswd|wp-admin|wp-login\.php|wp-config\.php|xmlrpc\.php|phpmyadmin|admin\.php|server\.ts|server\.js|package\.json|firestore\.rules|actuator|cgi-bin|etc\/passwd|proc\/self|id_rsa|config\.php)/i;

const TRAVERSAL_RE = /(?:\.\.[\\/]|%2e%2e|%252e%252e|%00|\0)/i;

const SQLI_RE =
  /(?:\bunion\b[\s+%20]+\b(?:all[\s+%20]+)?select\b|(?:'|")?\s*\bor\b\s+(?:'?\d+'?\s*=\s*'?\d+'?|true)|;\s*(?:drop|truncate|delete|alter|insert)\s+(?:table|database|from)|\binformation_schema\b|\b(?:sleep|benchmark)\s*\(\s*\d|\bwaitfor\s+delay\b)/i;

const XSS_RE =
  /(?:<\s*script\b|javascript\s*:|on(?:error|load|mouseover|focus|click)\s*=|<\s*iframe\b|<\s*svg\b[^>]*on\w+\s*=)/i;

const CMD_INJECT_RE =
  /(?:[;|&]\s*(?:cat\s+\/etc|whoami|uname\s+-a|id\b|wget\s+http|curl\s+http|nc\s+-|rm\s+-rf)|\$\([^)]*(?:cat|whoami|id|curl|wget)[^)]*\))/i;

const SCANNER_UA_RE =
  /\b(?:sqlmap|nikto|nmap|masscan|gobuster|dirbuster|wpscan|nuclei|hydra|acunetix|zgrab|nessus|openvas)\b/i;

function safeDecode(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function inspectTextForAttack(
  text: string
): { category: SecurityCategory; severity: SecuritySeverity; title: string } | null {
  if (!text) return null;
  const decoded = safeDecode(safeDecode(text));
  if (TRAVERSAL_RE.test(text) || TRAVERSAL_RE.test(decoded)) {
    return {
      category: 'traversal',
      severity: 'high',
      title: 'Path traversal attempt blocked',
    };
  }
  if (SQLI_RE.test(decoded)) {
    return {
      category: 'sqli',
      severity: 'critical',
      title: 'SQL injection payload blocked',
    };
  }
  if (XSS_RE.test(decoded)) {
    return {
      category: 'xss',
      severity: 'high',
      title: 'Cross-site scripting payload blocked',
    };
  }
  if (CMD_INJECT_RE.test(decoded)) {
    return {
      category: 'cmd_inject',
      severity: 'critical',
      title: 'Command injection pattern blocked',
    };
  }
  return null;
}

const EXEMPT_BLOCK_PATHS = new Set([
  '/api/health',
  '/api/security/status',
  '/api/security/events',
  '/api/security/unblock',
  '/api/system/health-report',
  '/api/system/heal',
]);

function isFrontendAssetPath(pathname: string): boolean {
  if (pathname === '/' || pathname === '/index.html') return true;
  if (
    pathname.startsWith('/src/') ||
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/@vite/') ||
    pathname.startsWith('/@react-refresh') ||
    pathname.startsWith('/@vite-plugin-pwa/') ||
    pathname.startsWith('/@fs/') ||
    pathname.startsWith('/@id/') ||
    pathname.startsWith('/node_modules/')
  ) {
    return true;
  }
  return (
    pathname === '/firebase-applet-config.json' ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/dev-sw.js' ||
    pathname === '/sw.js' ||
    pathname === '/registerSW.js' ||
    pathname.startsWith('/workbox-') ||
    pathname === '/favicon.ico' ||
    pathname === '/icon.svg' ||
    pathname === '/apple-touch-icon.png' ||
    /^\/pwa-[^/]+\.png$/.test(pathname)
  );
}

export function securitySensorMiddleware(req: Request, res: Response, next: NextFunction): void {
  const rawUrl = req.originalUrl || req.url || '/';
  const pathname = req.path || rawUrl.split('?')[0] || '/';
  const rawIp = getIncomingIp(req);
  const rawUa = getHeaderUa(req);
  const fp = computeFingerprint(rawIp, rawUa);

  const isLocalAdminPath = EXEMPT_BLOCK_PATHS.has(pathname) && (rawIp === '127.0.0.1' || rawIp === '::1' || rawIp === '::ffff:127.0.0.1');
  const isUiAsset = isFrontendAssetPath(pathname);

  // 1. Check if this fingerprint is currently blocked as a recognized intruder (never white-screen frontend UI assets)
  if (!isLocalAdminPath && !isUiAsset && pathname !== '/api/health' && isFingerprintBlocked(fp)) {
    recordSecurityEvent({
      source: 'server',
      severity: 'high',
      category: 'probe',
      title: 'Recognized intruder blocked',
      detail: `Blocked request from repeat fingerprint ${fp} while cooldown is active.`,
      path: pathname,
      method: req.method,
      rawIp,
      rawUserAgent: rawUa,
      riskBoost: 2,
    });
    res.status(403).json({
      error: 'Access temporarily blocked by security shield.',
      code: 'INTRUDER_BLOCKED',
      fingerprint: fp,
    });
    return;
  }

  // 2. Check scanner user-agents
  if (pathname !== '/api/health' && SCANNER_UA_RE.test(rawUa)) {
    const ev = recordSecurityEvent({
      source: 'server',
      severity: 'high',
      category: 'scanner_agent',
      title: 'Automated attack scanner detected',
      detail: `Suspicious automated scanner signature matched (${summarizeUserAgent(rawUa)}).`,
      path: pathname,
      method: req.method,
      rawIp,
      rawUserAgent: rawUa,
      riskBoost: 35,
    });
    res.status(403).json({
      error: 'Automated scanning tools are blocked by security shield.',
      code: 'SCANNER_BLOCKED',
      eventId: ev.id,
    });
    return;
  }

  // 3. Check sensitive file/admin probes
  const decodedPath = safeDecode(pathname);
  if (SENSITIVE_PROBE_RE.test(pathname) || SENSITIVE_PROBE_RE.test(decodedPath)) {
    const ev = recordSecurityEvent({
      source: 'server',
      severity: 'high',
      category: 'probe',
      title: 'Sensitive system file probe blocked',
      detail: `Attempted to access protected path ${cleanText(decodedPath, 80)}.`,
      path: decodedPath,
      method: req.method,
      rawIp,
      rawUserAgent: rawUa,
    });
    res.status(403).json({
      error: 'Forbidden resource.',
      code: 'PROBE_BLOCKED',
      eventId: ev.id,
    });
    return;
  }

  // 4. Inspect URL + query string for SQLi/XSS/traversal/command injection
  const urlFinding = inspectTextForAttack(rawUrl);
  if (urlFinding) {
    const ev = recordSecurityEvent({
      source: 'server',
      severity: urlFinding.severity,
      category: urlFinding.category,
      title: urlFinding.title,
      detail: `Suspicious request signature detected in ${req.method} ${cleanText(pathname, 80)}.`,
      path: pathname,
      method: req.method,
      rawIp,
      rawUserAgent: rawUa,
    });
    res.status(403).json({
      error: 'Request blocked by security shield.',
      code: 'THREAT_BLOCKED',
      eventId: ev.id,
    });
    return;
  }

  // 5. Inspect JSON body on non-code-runner API routes (so students can compile SQL/HTML/JS freely!)
  if (
    pathname.startsWith('/api/') &&
    pathname !== '/api/compile-run' &&
    pathname !== '/api/security/report' &&
    req.body &&
    typeof req.body === 'object'
  ) {
    let serialized = '';
    try {
      serialized = JSON.stringify(req.body).slice(0, 8000);
    } catch {
      serialized = '';
    }
    const bodyFinding = inspectTextForAttack(serialized);
    if (bodyFinding) {
      const ev = recordSecurityEvent({
        source: 'server',
        severity: bodyFinding.severity,
        category: bodyFinding.category,
        title: bodyFinding.title,
        detail: `Suspicious payload detected inside JSON body for ${cleanText(pathname, 80)}.`,
        path: pathname,
        method: req.method,
        rawIp,
        rawUserAgent: rawUa,
      });
      res.status(403).json({
        error: 'Request payload blocked by security shield.',
        code: 'PAYLOAD_BLOCKED',
        eventId: ev.id,
      });
      return;
    }
  }

  next();
}

export function getSecurityOverview(): SecurityOverview {
  let highCriticalCount = 0;
  for (const ev of eventBuffer) {
    if (ev.severity === 'high' || ev.severity === 'critical') {
      highCriticalCount += 1;
    }
  }
  let recognizedIntruders = 0;
  let activeBlocks = 0;
  for (const profile of suspectMap.values()) {
    const blocked = refreshBlockStatus(profile);
    if (blocked) activeBlocks += 1;
    if (blocked || profile.status === 'recognized_intruder') {
      recognizedIntruders += 1;
    }
  }
  return {
    shieldActive: true,
    sensorsEnabled: [
      'Path & sensitive-file probe sensor',
      'SQLi / XSS / command-injection firewall',
      'Repeat intruder fingerprint recognizer',
      'Origin & OAuth CSRF guard',
      'Rate-limit & WebSocket flood detector',
      'Browser tamper & brute-force sensor',
    ],
    totalEvents: eventBuffer.length,
    highCriticalCount,
    recognizedIntruders,
    activeBlocks,
    lastEventAt: eventBuffer[0]?.timestamp || null,
  };
}

export function getSecuritySnapshot(): {
  overview: SecurityOverview;
  events: SecurityEvent[];
  suspects: SuspectProfile[];
} {
  const suspects = Array.from(suspectMap.values())
    .map((p) => {
      refreshBlockStatus(p);
      return { ...p, categories: [...p.categories] };
    })
    .sort((a, b) => Date.parse(b.lastSeen) - Date.parse(a.lastSeen))
    .slice(0, 50);

  return {
    overview: getSecurityOverview(),
    events: eventBuffer.slice(0, 120),
    suspects,
  };
}

export function unblockFingerprint(fp: string): boolean {
  const profile = suspectMap.get(fp);
  if (!profile) return false;
  profile.blockedUntil = null;
  profile.riskScore = Math.min(profile.riskScore, 20);
  profile.status = 'watching';
  return true;
}

export function clearSecurityEvents(): void {
  eventBuffer.length = 0;
}
