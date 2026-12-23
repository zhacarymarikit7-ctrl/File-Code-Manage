import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import http, { type IncomingMessage } from 'node:http';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { transform as esbuildTransform } from 'esbuild';
import cookieParser from 'cookie-parser';
import { WebSocketServer, WebSocket } from 'ws';
import {
  SESSION_COOKIE_NAME,
  SPOTIFY_API_BASE,
  SPOTIFY_AUTHORIZE_URL,
  SPOTIFY_SCOPES,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteSpotifySession,
  exchangeSpotifyCode,
  fetchArtistAlbumsFromSpotify,
  fetchSpotifyAlbumTracks,
  fetchSpotifyProfile,
  fetchSpotifySavedTracks,
  getRedirectUri,
  getSpotifyCredentials,
  getSpotifySession,
  getValidSpotifyAccessToken,
  isAllowedOAuthMutationOrigin,
  isSpotifyConfigured,
  renderOAuthCallbackHtml,
  saveSpotifySession,
  searchSpotifyTracks,
} from './server/spotifyOAuth.ts';
import {
  fetchPublicAlbumTracks,
  fetchPublicArtistAlbums,
  resolveFullTrackCandidates,
  searchPublicSongs,
} from './server/musicCatalogApi.ts';
import {
  clearSecurityEvents,
  getIncomingIp,
  getSecurityOverview,
  getSecuritySnapshot,
  recordSecurityEvent,
  securitySensorMiddleware,
  setSecurityAlertListener,
  unblockFingerprint,
  type SecurityCategory,
  type SecurityEvent,
  type SecuritySeverity,
} from './server/securitySensor.ts';
import {
  getAutoHealReport,
  recordRecoveredError,
  runAutoHealSweep,
  startAutoHealer,
} from './server/autoHealer.ts';

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const TEMP_PREFIX = 'fcm-run-';
const MAX_TEMP_AGE_MS = 10 * 60 * 1000;
const MAX_CONCURRENT_RUNS = 4;
const MAX_WS_CLIENTS = 100;
const MAX_WS_PER_IP = 10;
const WS_MSG_LIMIT = 30;
const WS_MSG_WINDOW_MS = 10_000;
const WS_HEARTBEAT_MS = 30_000;

process.on('unhandledRejection', (reason) => {
  const msg = reason instanceof Error ? reason.message : String(reason);
  recordRecoveredError('unhandledRejection', msg);
  console.error('Recovered from unhandled promise rejection:', msg);
});

process.on('uncaughtException', (err) => {
  recordRecoveredError('uncaughtException', err.message);
  console.error('Recovered from uncaught exception:', err.message);
});

type SupportedLang = 'c' | 'cpp' | 'python' | 'javascript' | 'typescript' | 'sql' | 'shell';

interface ExecResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  timedOut?: boolean;
}

interface WsPresenceClient {
  id: string;
  name: string;
  section: string;
  lastSeen: string;
}

interface WsBroadcastEvent {
  type: 'presence:state' | 'activity:broadcast' | 'workspace:ping' | 'security:alert';
  clientId?: string;
  onlineCount?: number;
  peers?: WsPresenceClient[];
  activity?: {
    action_type: string;
    file_name: string;
    details: string;
    timestamp: string;
    actor: string;
  };
  securityEvent?: SecurityEvent;
  timestamp: string;
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maxLen);
}

function getRequestIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function getUpgradeIp(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function isAllowedOrigin(headers: IncomingMessage['headers']): boolean {
  const origin = headers.origin;
  if (origin === undefined) return true;
  if (typeof origin !== 'string' || origin === 'null') return false;
  let originHost = '';
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }
  const forwardedHost = headers['x-forwarded-host'];
  const primaryForwarded =
    typeof forwardedHost === 'string'
      ? forwardedHost.split(',')[0].trim().toLowerCase()
      : '';
  const directHost = typeof headers.host === 'string' ? headers.host.trim().toLowerCase() : '';
  return Boolean(
    (primaryForwarded && originHost === primaryForwarded) ||
      (directHost && originHost === directHost)
  );
}

function createRateLimiter(windowMs: number, max: number) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of buckets.entries()) {
      if (entry.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }, windowMs);
  cleanupTimer.unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = getRequestIp(req);
    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      if (buckets.size >= 5000) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey !== undefined) buckets.delete(oldestKey);
      }
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (existing.count >= max) {
      const retrySec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      recordSecurityEvent({
        source: 'server',
        severity: 'medium',
        category: 'rate_limit',
        title: 'Request flood rate-limited',
        detail: `Exceeded ${max} requests per ${Math.round(windowMs / 1000)}s window on ${req.path}.`,
        path: req.path,
        method: req.method,
        rawIp: key,
        rawUserAgent: String(req.headers['user-agent'] || ''),
      });
      res.setHeader('Retry-After', String(retrySec));
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    existing.count += 1;
    next();
  };
}

async function cleanupOrphanTempDirs(): Promise<void> {
  try {
    const tmpRoot = os.tmpdir();
    const entries = await fs.readdir(tmpRoot);
    const cutoff = Date.now() - MAX_TEMP_AGE_MS;
    await Promise.all(
      entries
        .filter((name) => name.startsWith(TEMP_PREFIX))
        .map(async (name) => {
          const fullPath = path.join(tmpRoot, name);
          try {
            const stat = await fs.stat(fullPath);
            if (stat.isDirectory() && stat.mtimeMs < cutoff) {
              await fs.rm(fullPath, { recursive: true, force: true });
            }
          } catch {
            // Entry may have been cleaned up concurrently.
          }
        })
    );
  } catch {
    // Ignore transient temp directory scan errors.
  }
}

function runProcess(
  command: string,
  args: string[],
  options: { cwd: string; stdin?: string; timeoutMs?: number }
): Promise<ExecResult> {
  return new Promise((resolve) => {
    const child = execFile(
      command,
      args,
      {
        cwd: options.cwd,
        timeout: options.timeoutMs ?? 5000,
        killSignal: 'SIGKILL',
        maxBuffer: 256 * 1024,
        env: {
          PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
          HOME: options.cwd,
          TMPDIR: options.cwd,
          LANG: 'C.UTF-8',
        },
      },
      (error, stdout, stderr) => {
        if (!error) {
          resolve({
            stdout: stdout || '',
            stderr: stderr || '',
            exitCode: 0,
          });
          return;
        }
        const errObj = error as NodeJS.ErrnoException & {
          killed?: boolean;
          code?: number | string;
        };
        resolve({
          stdout: stdout || '',
          stderr: stderr || errObj.message || 'Execution error',
          exitCode: typeof errObj.code === 'number' ? errObj.code : 1,
          timedOut: Boolean(errObj.killed),
        });
      }
    );

    if (child.stdin) {
      child.stdin.on('error', () => undefined);
      if (options.stdin) {
        const payload = options.stdin.endsWith('\n') ? options.stdin : `${options.stdin}\n`;
        child.stdin.write(payload);
      }
      child.stdin.end();
    }
  });
}

async function checkBinary(bin: string): Promise<boolean> {
  try {
    await execFileAsync('which', [bin]);
    return true;
  } catch {
    return false;
  }
}

async function startServer() {
  void cleanupOrphanTempDirs();
  const tempSweepTimer = setInterval(() => {
    void cleanupOrphanTempDirs();
  }, MAX_TEMP_AGE_MS);
  tempSweepTimer.unref();

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));
  app.use(cookieParser());

  // Security headers (compatible with iframe preview and Google sign-in popups)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ ok: true });
  });

  // Real-time intrusion sensor & repeat offender firewall
  app.use(securitySensorMiddleware);

  const apiLimiter = createRateLimiter(60_000, 240);
  const compileLimiter = createRateLimiter(60_000, 20);
  const reportLimiter = createRateLimiter(60_000, 25);
  let activeRuns = 0;
  let lastRunStartedAt = 0;

  app.use('/api', apiLimiter, (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
      if (!isAllowedOrigin(req.headers)) {
        recordSecurityEvent({
          source: 'server',
          severity: 'high',
          category: 'origin_spoof',
          title: 'Cross-origin write attempt blocked',
          detail: `Blocked ${req.method} ${req.path} from unauthorized Origin header.`,
          path: req.path,
          method: req.method,
          rawIp: getIncomingIp(req),
          rawUserAgent: String(req.headers['user-agent'] || ''),
        });
        res.status(403).json({ error: 'Cross-origin request blocked.' });
        return;
      }
    }
    next();
  });

  // ---------------------------------------------------------------------------
  // Security Shield, Intrusion Sensor & Cloud Log Bridge Routes
  // ---------------------------------------------------------------------------
  app.get('/api/security/status', (_req, res) => {
    res.json(getSecurityOverview());
  });

  app.get('/api/security/events', (_req, res) => {
    res.json(getSecuritySnapshot());
  });

  app.post('/api/security/report', reportLimiter, (req, res) => {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      res.status(400).json({ error: 'Invalid security report payload.' });
      return;
    }
    const body = req.body as {
      category?: unknown;
      severity?: unknown;
      title?: unknown;
      detail?: unknown;
      path?: unknown;
      fingerprint?: unknown;
    };
    const allowedCategories: SecurityCategory[] = [
      'brute_force',
      'locked_file',
      'tamper',
      'auth_fail',
    ];
    const allowedSeverities: SecuritySeverity[] = ['low', 'medium', 'high', 'critical'];
    const category =
      typeof body.category === 'string' && allowedCategories.includes(body.category as SecurityCategory)
        ? (body.category as SecurityCategory)
        : 'tamper';
    const severity =
      typeof body.severity === 'string' && allowedSeverities.includes(body.severity as SecuritySeverity)
        ? (body.severity as SecuritySeverity)
        : 'medium';
    const title = sanitizeText(body.title, 100) || 'Browser security alert';
    const detail = sanitizeText(body.detail, 240) || 'Client-side security sensor reported an event.';
    const reportedPath = sanitizeText(body.path, 120) || '/workspace';
    const fingerprintOverride =
      typeof body.fingerprint === 'string' && /^[a-f0-9]{12,24}$/.test(body.fingerprint)
        ? body.fingerprint
        : undefined;

    const event = recordSecurityEvent({
      source: 'client',
      severity,
      category,
      title,
      detail,
      path: reportedPath,
      method: 'EVENT',
      rawIp: getIncomingIp(req),
      rawUserAgent: String(req.headers['user-agent'] || ''),
      fingerprintOverride,
    });
    res.status(201).json({ ok: true, event });
  });

  app.post('/api/security/unblock', (req, res) => {
    const fp = sanitizeText((req.body as { fingerprint?: unknown } | null)?.fingerprint, 24);
    if (!/^[a-f0-9]{12,24}$/.test(fp)) {
      res.status(400).json({ error: 'Valid fingerprint ID required.' });
      return;
    }
    const removed = unblockFingerprint(fp);
    if (!removed) {
      res.status(404).json({ error: 'Fingerprint not found.' });
      return;
    }
    res.json({ ok: true, fingerprint: fp });
  });

  app.delete('/api/security/events', (_req, res) => {
    clearSecurityEvents();
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // 24-Hour Automatic System Health & Self-Repair Endpoints
  // ---------------------------------------------------------------------------
  app.get('/api/system/health-report', (_req, res) => {
    res.json(getAutoHealReport());
  });

  app.post('/api/system/heal', reportLimiter, async (_req, res) => {
    const report = await runAutoHealSweep('manual');
    res.json(report);
  });

  // ---------------------------------------------------------------------------
  // Spotify OAuth 2.0 Popup Flow & Web API Proxy Routes
  // ---------------------------------------------------------------------------
  const OAUTH_BASE_COOKIE = {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/',
  };
  const OAUTH_STATE_COOKIE = {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/auth/callback',
  };

  app.get('/api/spotify/auth/url', (_req, res) => {
    const { clientId } = getSpotifyCredentials();
    if (!isSpotifyConfigured() || !clientId) {
      res.status(503).json({
        error: 'Spotify is not configured yet. Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in Settings > Secrets.',
        configured: false,
      });
      return;
    }

    const { state, nonce } = createOAuthState();
    res.cookie(STATE_COOKIE_NAME, nonce, {
      ...OAUTH_STATE_COOKIE,
      maxAge: 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      redirect_uri: getRedirectUri('/auth/callback'),
      scope: SPOTIFY_SCOPES,
      state,
      show_dialog: 'true',
    });
    res.json({ url: `${SPOTIFY_AUTHORIZE_URL}?${params.toString()}` });
  });

  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(STATE_COOKIE_NAME, OAUTH_STATE_COOKIE);

    if (error || !code || !consumeOAuthState(state, stateNonce)) {
      recordSecurityEvent({
        source: 'server',
        severity: 'medium',
        category: 'auth_fail',
        title: 'Invalid or expired OAuth state',
        detail: `Rejected Spotify OAuth callback (${sanitizeText(error || 'state mismatch', 60)}).`,
        path: req.path,
        method: req.method,
        rawIp: getIncomingIp(req),
        rawUserAgent: String(req.headers['user-agent'] || ''),
      });
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, error || 'Invalid or expired OAuth state'));
      return;
    }

    try {
      const tokens = await exchangeSpotifyCode(code);
      const profile = await fetchSpotifyProfile(tokens.access_token);
      const sessionId = crypto.randomBytes(32).toString('hex');
      saveSpotifySession(sessionId, {
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiresInSec: tokens.expires_in,
        profile,
      });
      res.cookie(SESSION_COOKIE_NAME, sessionId, {
        ...OAUTH_BASE_COOKIE,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
      res.type('html').send(renderOAuthCallbackHtml(true));
    } catch (err) {
      console.error('Spotify OAuth callback error:', err instanceof Error ? err.message : err);
      // Avoid 502/503/504 so Nginx proxy does not intercept callback HTML
      res.status(500).type('html').send(renderOAuthCallbackHtml(false, 'Spotify token exchange failed'));
    }
  });

  app.get('/api/spotify/status', async (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const configured = isSpotifyConfigured();
    const session = getSpotifySession(sid);
    if (!session) {
      res.json({ configured, connected: false, profile: null });
      return;
    }
    const token = await getValidSpotifyAccessToken(sid);
    if (!token) {
      res.clearCookie(SESSION_COOKIE_NAME, OAUTH_BASE_COOKIE);
      res.json({ configured, connected: false, profile: null });
      return;
    }
    res.json({ configured, connected: true, profile: session.profile || null });
  });

  app.post('/api/spotify/logout', (req, res) => {
    if (!isAllowedOAuthMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    deleteSpotifySession(sid);
    res.clearCookie(SESSION_COOKIE_NAME, OAUTH_BASE_COOKIE);
    res.json({ ok: true });
  });

  app.get('/api/spotify/artist-albums', async (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Connect Spotify first to load live albums.' });
      return;
    }
    const artist = sanitizeText(req.query['artist'], 80);
    if (!artist) {
      res.status(400).json({ error: 'Artist name is required.' });
      return;
    }
    try {
      const result = await fetchArtistAlbumsFromSpotify(token, artist);
      if (!result) {
        res.status(404).json({ error: `Artist "${artist}" not found on Spotify.` });
        return;
      }
      res.json({
        artistId: result.artistId,
        artistName: result.artistName,
        artistUrl: result.artistUrl,
        artistImage: result.artistImage,
        followers: result.followers,
        albums: result.albums,
      });
    } catch (err) {
      console.error('Spotify artist-albums error:', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'Could not load albums from Spotify right now.' });
    }
  });

  app.get('/api/spotify/albums/:albumId/tracks', async (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Connect Spotify first to load album tracks.' });
      return;
    }
    const albumId = sanitizeText(req.params['albumId'], 40);
    if (!/^[A-Za-z0-9]{10,40}$/.test(albumId)) {
      recordSecurityEvent({
        source: 'server',
        severity: 'low',
        category: 'malformed_probe',
        title: 'Malformed Spotify album ID rejected',
        detail: 'Blocked unexpected album ID parameter format.',
        path: req.path,
        method: req.method,
        rawIp: getIncomingIp(req),
        rawUserAgent: String(req.headers['user-agent'] || ''),
      });
      res.status(400).json({ error: 'Invalid Spotify album ID.' });
      return;
    }
    try {
      const tracks = await fetchSpotifyAlbumTracks(token, albumId);
      res.json({ tracks });
    } catch (err) {
      console.error('Spotify album-tracks error:', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'Could not load tracks from Spotify right now.' });
    }
  });

  app.get('/api/spotify/saved-tracks', async (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Connect Spotify first to view your favorite songs.' });
      return;
    }
    const limit = Math.min(Math.max(Number(req.query['limit']) || 50, 1), 50);
    const offset = Math.max(Number(req.query['offset']) || 0, 0);
    try {
      const result = await fetchSpotifySavedTracks(token, limit, offset);
      res.json(result);
    } catch (err) {
      console.error('Spotify saved-tracks error:', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'Could not load your Spotify favorites right now.' });
    }
  });

  app.get('/api/spotify/search', async (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Connect Spotify first to search Spotify songs.' });
      return;
    }
    const q = sanitizeText(req.query['q'], 120);
    if (!q) {
      res.json({ tracks: [] });
      return;
    }
    try {
      const tracks = await searchSpotifyTracks(token, q, 30);
      res.json({ tracks });
    } catch (err) {
      console.error('Spotify search error:', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'Could not search Spotify right now.' });
    }
  });

  app.get('/api/music/catalog', async (req, res) => {
    const artist = sanitizeText(req.query['artist'], 80);
    if (!artist) {
      res.status(400).json({ error: 'Artist name is required.' });
      return;
    }
    try {
      const albums = await fetchPublicArtistAlbums(artist);
      res.json({ artist, albums });
    } catch (err) {
      console.error('Music catalog error:', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'Could not load artist catalog right now.' });
    }
  });

  app.get('/api/music/album-tracks', async (req, res) => {
    const id = sanitizeText(req.query['id'], 24);
    if (!/^\d{3,20}$/.test(id)) {
      recordSecurityEvent({
        source: 'server',
        severity: 'low',
        category: 'malformed_probe',
        title: 'Malformed catalog album ID rejected',
        detail: 'Blocked non-numeric album ID probe on music catalog endpoint.',
        path: req.path,
        method: req.method,
        rawIp: getIncomingIp(req),
        rawUserAgent: String(req.headers['user-agent'] || ''),
      });
      res.status(400).json({ error: 'Valid album ID is required.' });
      return;
    }
    try {
      const tracks = await fetchPublicAlbumTracks(id);
      res.json({ id, tracks });
    } catch (err) {
      console.error('Music album-tracks error:', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'Could not load album songs right now.' });
    }
  });

  app.get('/api/music/search', async (req, res) => {
    const q = sanitizeText(req.query['q'], 120);
    if (!q) {
      res.json({ tracks: [] });
      return;
    }
    try {
      const tracks = await searchPublicSongs(q, 25);
      res.json({ tracks });
    } catch (err) {
      console.error('Music search error:', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'Could not search songs right now.' });
    }
  });

  app.get('/api/music/full-track', async (req, res) => {
    const title = sanitizeText(req.query['title'], 140);
    const artist = sanitizeText(req.query['artist'], 120);
    const durationMs = Math.max(0, Number(req.query['durationMs']) || 0);
    const rawExclude = sanitizeText(req.query['exclude'], 240);
    const excludeIds = rawExclude
      ? rawExclude
          .split(',')
          .map((id) => id.trim())
          .filter((id) => /^[A-Za-z0-9_-]{8,16}$/.test(id))
          .slice(0, 12)
      : [];
    if (!title) {
      res.status(400).json({ error: 'Song title is required.' });
      return;
    }
    try {
      const candidates = await resolveFullTrackCandidates(title, artist, durationMs, excludeIds);
      res.json({ match: candidates[0] || null, candidates });
    } catch (err) {
      console.error('Full track resolve error:', err instanceof Error ? err.message : err);
      res.json({ match: null, candidates: [] });
    }
  });

  app.get('/api/spotify/player', async (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Not connected to Spotify.' });
      return;
    }
    try {
      const [playerResp, devicesResp] = await Promise.all([
        fetch(`${SPOTIFY_API_BASE}/me/player`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${SPOTIFY_API_BASE}/me/player/devices`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      let playback: unknown = null;
      if (playerResp.status === 200) {
        const raw = (await playerResp.json()) as {
          is_playing?: boolean;
          shuffle_state?: boolean;
          device?: { id?: string; name?: string; type?: string; volume_percent?: number };
          item?: {
            id?: string;
            name?: string;
            uri?: string;
            artists?: Array<{ name?: string }>;
            album?: { name?: string; images?: Array<{ url?: string }> };
            external_urls?: { spotify?: string };
          };
        };
        playback = {
          isPlaying: Boolean(raw.is_playing),
          shuffleState: Boolean(raw.shuffle_state),
          deviceName: raw.device?.name || '',
          deviceId: raw.device?.id || '',
          volumePercent: raw.device?.volume_percent ?? null,
          track: raw.item
            ? {
                id: raw.item.id || '',
                name: raw.item.name || '',
                artist: (raw.item.artists || []).map((a) => a.name).filter(Boolean).join(', '),
                album: raw.item.album?.name || '',
                image: raw.item.album?.images?.[0]?.url || '',
                url: raw.item.external_urls?.spotify || '',
              }
            : null,
        };
      }
      let devices: Array<{ id: string; name: string; type: string; isActive: boolean }> = [];
      if (devicesResp.ok) {
        const rawDevices = (await devicesResp.json()) as {
          devices?: Array<{ id?: string; name?: string; type?: string; is_active?: boolean }>;
        };
        devices = (rawDevices.devices || [])
          .filter((d) => d.id && d.name)
          .map((d) => ({
            id: d.id!,
            name: d.name!,
            type: d.type || 'Device',
            isActive: Boolean(d.is_active),
          }));
      }
      res.json({ playback, devices });
    } catch {
      res.status(500).json({ error: 'Could not read Spotify playback status.' });
    }
  });

  app.put('/api/spotify/player/play', async (req, res) => {
    if (!isAllowedOAuthMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Not connected to Spotify.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      contextUri?: unknown;
      trackUri?: unknown;
      deviceId?: unknown;
      shuffle?: unknown;
    };
    const contextUri =
      typeof body.contextUri === 'string' && /^spotify:(album|artist|playlist):[A-Za-z0-9]+$/.test(body.contextUri)
        ? body.contextUri
        : undefined;
    const trackUri =
      typeof body.trackUri === 'string' && /^spotify:track:[A-Za-z0-9]+$/.test(body.trackUri)
        ? body.trackUri
        : undefined;
    const deviceId =
      typeof body.deviceId === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(body.deviceId)
        ? body.deviceId
        : undefined;
    try {
      if (typeof body.shuffle === 'boolean') {
        const shuffleUrl = new URL(`${SPOTIFY_API_BASE}/me/player/shuffle`);
        shuffleUrl.searchParams.set('state', String(body.shuffle));
        if (deviceId) shuffleUrl.searchParams.set('device_id', deviceId);
        await fetch(shuffleUrl.toString(), {
          method: 'PUT',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => undefined);
      }
      const playUrl = new URL(`${SPOTIFY_API_BASE}/me/player/play`);
      if (deviceId) playUrl.searchParams.set('device_id', deviceId);
      const payload = trackUri
        ? { uris: [trackUri] }
        : contextUri
        ? { context_uri: contextUri }
        : undefined;
      const resp = await fetch(playUrl.toString(), {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: payload ? JSON.stringify(payload) : undefined,
      });
      if (resp.status === 404) {
        res.status(404).json({ error: 'Open Spotify on your phone or computer first so an active device is ready.' });
        return;
      }
      if (resp.status === 403) {
        res.status(403).json({ error: 'Remote playback control requires Spotify Premium. Use the built-in Spotify player embed below!' });
        return;
      }
      if (!resp.ok && resp.status !== 204) {
        res.status(resp.status).json({ error: 'Spotify could not start playback on that device.' });
        return;
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Could not reach Spotify playback API.' });
    }
  });

  app.put('/api/spotify/player/pause', async (req, res) => {
    if (!isAllowedOAuthMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Not connected to Spotify.' });
      return;
    }
    try {
      const resp = await fetch(`${SPOTIFY_API_BASE}/me/player/pause`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
      });
      res.status(resp.ok || resp.status === 204 ? 200 : resp.status).json({ ok: resp.ok || resp.status === 204 });
    } catch {
      res.status(500).json({ error: 'Could not pause Spotify playback.' });
    }
  });

  app.post('/api/spotify/player/next', async (req, res) => {
    if (!isAllowedOAuthMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Not connected to Spotify.' });
      return;
    }
    try {
      const resp = await fetch(`${SPOTIFY_API_BASE}/me/player/next`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      res.status(resp.ok || resp.status === 204 ? 200 : resp.status).json({ ok: resp.ok || resp.status === 204 });
    } catch {
      res.status(500).json({ error: 'Could not skip track on Spotify.' });
    }
  });

  app.post('/api/spotify/player/previous', async (req, res) => {
    if (!isAllowedOAuthMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Not connected to Spotify.' });
      return;
    }
    try {
      const resp = await fetch(`${SPOTIFY_API_BASE}/me/player/previous`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      res.status(resp.ok || resp.status === 204 ? 200 : resp.status).json({ ok: resp.ok || resp.status === 204 });
    } catch {
      res.status(500).json({ error: 'Could not go to previous track on Spotify.' });
    }
  });

  app.put('/api/spotify/player/shuffle', async (req, res) => {
    if (!isAllowedOAuthMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Not connected to Spotify.' });
      return;
    }
    const state = Boolean((req.body as { state?: unknown } | null)?.state);
    try {
      const resp = await fetch(`${SPOTIFY_API_BASE}/me/player/shuffle?state=${state}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
      });
      res.status(resp.ok || resp.status === 204 ? 200 : resp.status).json({ ok: resp.ok || resp.status === 204, state });
    } catch {
      res.status(500).json({ error: 'Could not toggle Spotify shuffle.' });
    }
  });

  app.get('/api/capabilities', async (_req, res, next) => {
    try {
      const [gcc, gpp, python3, bash] = await Promise.all([
        checkBinary('gcc'),
        checkBinary('g++'),
        checkBinary('python3'),
        checkBinary('bash'),
      ]);
      res.json({
        gcc,
        gpp,
        python3,
        bash,
        sql: python3,
        typescript: true,
        node: true,
        websocket: true,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/compile-run', compileLimiter, async (req, res, next) => {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      res.status(400).json({ error: 'Invalid request body.' });
      return;
    }
    const { language, code, stdin = '' } = req.body as {
      language?: unknown;
      code?: unknown;
      stdin?: unknown;
    };

    if (typeof code !== 'string' || code.length > 100_000) {
      res.status(400).json({ error: 'Invalid or oversized source code (max 100 KB).' });
      return;
    }

    const allowed: SupportedLang[] = ['c', 'cpp', 'python', 'javascript', 'typescript', 'sql', 'shell'];
    if (typeof language !== 'string' || !allowed.includes(language as SupportedLang)) {
      res.status(400).json({ error: 'Unsupported server execution language.' });
      return;
    }

    if (activeRuns >= MAX_CONCURRENT_RUNS) {
      res.status(429).json({ error: 'Compiler is busy. Please try again in a few seconds.' });
      return;
    }

    const safeStdin = typeof stdin === 'string' ? stdin.slice(0, 16_000) : '';
    const startTime = Date.now();
    lastRunStartedAt = startTime;
    let tmpDir = '';
    activeRuns += 1;

    try {
      tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), TEMP_PREFIX));
      if (language === 'c' || language === 'cpp') {
        const compiler = language === 'c' ? 'gcc' : 'g++';
        const srcName = language === 'c' ? 'main.c' : 'main.cpp';
        const srcPath = path.join(tmpDir, srcName);
        const binPath = path.join(tmpDir, 'program');
        await fs.writeFile(srcPath, code, 'utf8');

        const compileArgs =
          language === 'c'
            ? ['-Wall', '-Wextra', srcPath, '-o', binPath, '-lm']
            : ['-Wall', '-Wextra', srcPath, '-o', binPath];
        const compileRes = await runProcess(compiler, compileArgs, {
          cwd: tmpDir,
          timeoutMs: 8000,
        });

        const compilerOutput = [compileRes.stdout, compileRes.stderr]
          .filter(Boolean)
          .join('\n')
          .trim();

        if (compileRes.exitCode !== 0) {
          res.json({
            compiled: false,
            compiler,
            compilerOutput: compilerOutput || 'Compilation failed.',
            stdout: '',
            stderr: '',
            exitCode: compileRes.exitCode,
            durationMs: Date.now() - startTime,
          });
          return;
        }

        const runRes = await runProcess(binPath, [], {
          cwd: tmpDir,
          stdin: safeStdin,
          timeoutMs: 5000,
        });

        res.json({
          compiled: true,
          compiler,
          compilerOutput,
          stdout: runRes.stdout,
          stderr: runRes.stderr,
          exitCode: runRes.exitCode,
          timedOut: Boolean(runRes.timedOut),
          durationMs: Date.now() - startTime,
        });
        return;
      }

      if (language === 'python') {
        const srcPath = path.join(tmpDir, 'main.py');
        await fs.writeFile(srcPath, code, 'utf8');
        const runRes = await runProcess('python3', [srcPath], {
          cwd: tmpDir,
          stdin: safeStdin,
          timeoutMs: 5000,
        });

        res.json({
          compiled: true,
          compiler: 'python3',
          compilerOutput: '',
          stdout: runRes.stdout,
          stderr: runRes.stderr,
          exitCode: runRes.exitCode,
          timedOut: Boolean(runRes.timedOut),
          durationMs: Date.now() - startTime,
        });
        return;
      }

      if (language === 'sql') {
        const sqlPath = path.join(tmpDir, 'query.sql');
        const runnerPath = path.join(tmpDir, 'run_sql.py');
        await fs.writeFile(sqlPath, code, 'utf8');
        const pyRunner = `import sqlite3, sys
with open("query.sql", "r", encoding="utf-8") as f:
    raw = f.read()
conn = sqlite3.connect(":memory:")
def _auth(action, arg1, arg2, dbname, source):
    if action in (sqlite3.SQLITE_ATTACH, sqlite3.SQLITE_DETACH):
        return sqlite3.SQLITE_DENY
    return sqlite3.SQLITE_OK
conn.set_authorizer(_auth)
cur = conn.cursor()

def split_sql_statements(text):
    stmts = []
    buf = []
    in_sq = False
    in_dq = False
    in_line_cmt = False
    in_block_cmt = False
    i = 0
    n = len(text)
    while i < n:
        ch = text[i]
        nxt = text[i + 1] if i + 1 < n else ""
        if in_line_cmt:
            buf.append(ch)
            if ch == "\\n":
                in_line_cmt = False
            i += 1
            continue
        if in_block_cmt:
            buf.append(ch)
            if ch == "*" and nxt == "/":
                buf.append("/")
                in_block_cmt = False
                i += 2
                continue
            i += 1
            continue
        if in_sq:
            buf.append(ch)
            if ch == "'" and nxt == "'":
                buf.append("'")
                i += 2
                continue
            if ch == "'":
                in_sq = False
            i += 1
            continue
        if in_dq:
            buf.append(ch)
            if ch == '"' and nxt == '"':
                buf.append('"')
                i += 2
                continue
            if ch == '"':
                in_dq = False
            i += 1
            continue
        if ch == "-" and nxt == "-":
            buf.extend(["-", "-"])
            in_line_cmt = True
            i += 2
            continue
        if ch == "/" and nxt == "*":
            buf.extend(["/", "*"])
            in_block_cmt = True
            i += 2
            continue
        if ch == "'":
            in_sq = True
            buf.append(ch)
            i += 1
            continue
        if ch == '"':
            in_dq = True
            buf.append(ch)
            i += 1
            continue
        buf.append(ch)
        if ch == ";":
            candidate = "".join(buf).strip()
            if candidate and sqlite3.complete_statement(candidate):
                stmts.append(candidate)
                buf = []
        i += 1
    rem = "".join(buf).strip()
    if rem:
        stmts.append(rem)
    return stmts

for stmt in split_sql_statements(raw):
    try:
        cur.execute(stmt)
        if cur.description:
            cols = [d[0] for d in cur.description]
            rows = cur.fetchall()
            print(" | ".join(cols))
            print("-" * max(len(" | ".join(cols)), 12))
            for r in rows:
                print(" | ".join("NULL" if v is None else str(v) for v in r))
            print(f"({len(rows)} row(s))\\n")
        else:
            conn.commit()
            if cur.rowcount >= 0:
                print(f"OK ({cur.rowcount} row(s) affected)")
    except Exception as exc:
        print(f"SQL Error: {exc}", file=sys.stderr)
        sys.exit(1)
conn.close()
`;
        await fs.writeFile(runnerPath, pyRunner, 'utf8');
        const runRes = await runProcess('python3', [runnerPath], {
          cwd: tmpDir,
          stdin: safeStdin,
          timeoutMs: 5000,
        });
        res.json({
          compiled: true,
          compiler: 'sqlite3',
          compilerOutput: '',
          stdout: runRes.stdout,
          stderr: runRes.stderr,
          exitCode: runRes.exitCode,
          timedOut: Boolean(runRes.timedOut),
          durationMs: Date.now() - startTime,
        });
        return;
      }

      if (language === 'shell') {
        const shPath = path.join(tmpDir, 'main.sh');
        await fs.writeFile(shPath, code, 'utf8');
        const runRes = await runProcess('bash', [shPath], {
          cwd: tmpDir,
          stdin: safeStdin,
          timeoutMs: 5000,
        });
        res.json({
          compiled: true,
          compiler: 'bash',
          compilerOutput: '',
          stdout: runRes.stdout,
          stderr: runRes.stderr,
          exitCode: runRes.exitCode,
          timedOut: Boolean(runRes.timedOut),
          durationMs: Date.now() - startTime,
        });
        return;
      }

      if (language === 'typescript') {
        let jsCode = '';
        try {
          const transformed = await esbuildTransform(code, {
            loader: 'ts',
            format: 'esm',
            target: 'es2022',
          });
          jsCode = transformed.code;
        } catch (err) {
          res.json({
            compiled: false,
            compiler: 'typescript',
            compilerOutput: err instanceof Error ? err.message : 'TypeScript transpile failed.',
            stdout: '',
            stderr: '',
            exitCode: 1,
            durationMs: Date.now() - startTime,
          });
          return;
        }
        const srcPath = path.join(tmpDir, 'main.mjs');
        await fs.writeFile(srcPath, jsCode, 'utf8');
        const runRes = await runProcess(process.execPath, [srcPath], {
          cwd: tmpDir,
          stdin: safeStdin,
          timeoutMs: 5000,
        });
        res.json({
          compiled: true,
          compiler: 'node + ts',
          compilerOutput: '',
          stdout: runRes.stdout,
          stderr: runRes.stderr,
          exitCode: runRes.exitCode,
          timedOut: Boolean(runRes.timedOut),
          durationMs: Date.now() - startTime,
        });
        return;
      }

      // javascript via node
      const srcPath = path.join(tmpDir, 'main.mjs');
      await fs.writeFile(srcPath, code, 'utf8');
      const runRes = await runProcess(process.execPath, [srcPath], {
        cwd: tmpDir,
        stdin: safeStdin,
        timeoutMs: 5000,
      });
      res.json({
        compiled: true,
        compiler: 'node',
        compilerOutput: '',
        stdout: runRes.stdout,
        stderr: runRes.stderr,
        exitCode: runRes.exitCode,
        timedOut: Boolean(runRes.timedOut),
        durationMs: Date.now() - startTime,
      });
    } catch (err) {
      next(err);
    } finally {
      activeRuns = Math.max(0, activeRuns - 1);
      if (tmpDir) {
        await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
      }
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (!IS_PROD) {
    if (process.env.DISABLE_HMR !== 'false') {
      process.env.DISABLE_HMR = 'true';
    }
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });

    // Vite 8 injects /@vite/client with a WebSocket to port 24678 even when server.hmr and
    // server.ws are false in middlewareMode. Behind a single-port reverse proxy that throws
    // "WebSocket closed without opened.", while skipping transport.connect() causes
    // SendBeforeConnectError from plugins like vite-plugin-pwa (registerDevSW). Replace only
    // wsTransport with an instant no-op transport so connect() marks isConnected=true cleanly.
    if (process.env.DISABLE_HMR === 'true') {
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const transformed = await vite.transformRequest('/@vite/client');
          if (!transformed?.code) {
            next();
            return;
          }
          const patched = transformed.code.replace(
            /(?:let\s+)?wsTransport\s*=\s*createWebSocketModuleRunnerTransport\(\{[\s\S]*?\}\);/g,
            (match) =>
              match.startsWith('let ')
                ? 'let wsTransport = { async connect() {}, async disconnect() {}, async send() {} }; /* HMR WS disabled */'
                : 'wsTransport = { async connect() {}, async disconnect() {}, async send() {} };'
          );
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.send(patched);
        } catch (err) {
          next(err);
        }
      });
    }

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/assets/') || req.path.startsWith('/api/')) {
        res.status(404).end();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'), (err) => {
        if (err) next(err);
      });
    });
  }

  // Central error handler (prevents raw stack traces or HTML error dumps)
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const errObj = err as { status?: number; type?: string; message?: string } | null;
    if (err instanceof SyntaxError && errObj?.status === 400) {
      recordSecurityEvent({
        source: 'server',
        severity: 'low',
        category: 'malformed_probe',
        title: 'Malformed JSON body rejected',
        detail: `Rejected syntactically invalid JSON sent to ${req.path}.`,
        path: req.path,
        method: req.method,
        rawIp: getIncomingIp(req),
        rawUserAgent: String(req.headers['user-agent'] || ''),
      });
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    if (errObj?.type === 'entity.too.large' || errObj?.status === 413) {
      res.status(413).json({ error: 'Request payload is too large.' });
      return;
    }
    const errMsg = err instanceof Error ? err.message : 'Unknown error';
    recordRecoveredError(`HTTP ${req.method} ${req.path}`, errMsg);
    console.error('Server error on', req.path, errMsg);
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  // Create HTTP server & attach real-time WebSocket server on /ws
  const server = http.createServer(app);
  const wsCountByIp = new Map<string, number>();

  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 64 * 1024,
    verifyClient: (info, done) => {
      if (!isAllowedOrigin(info.req.headers)) {
        recordSecurityEvent({
          source: 'server',
          severity: 'high',
          category: 'ws_violation',
          title: 'Unauthorized WebSocket origin blocked',
          detail: 'Blocked cross-origin WebSocket upgrade attempt on /ws.',
          path: '/ws',
          method: 'WS',
          rawIp: getUpgradeIp(info.req),
          rawUserAgent: String(info.req.headers['user-agent'] || ''),
        });
        done(false, 403, 'Forbidden');
        return;
      }
      if (wss.clients.size >= MAX_WS_CLIENTS) {
        done(false, 503, 'Server busy');
        return;
      }
      const ip = getUpgradeIp(info.req);
      if ((wsCountByIp.get(ip) || 0) >= MAX_WS_PER_IP) {
        recordSecurityEvent({
          source: 'server',
          severity: 'medium',
          category: 'ws_violation',
          title: 'WebSocket connection flood blocked',
          detail: `Exceeded max ${MAX_WS_PER_IP} concurrent connections per IP.`,
          path: '/ws',
          method: 'WS',
          rawIp: ip,
          rawUserAgent: String(info.req.headers['user-agent'] || ''),
        });
        done(false, 429, 'Too many connections');
        return;
      }
      done(true);
    },
  });

  interface SocketMeta {
    client: WsPresenceClient;
    ip: string;
    alive: boolean;
    msgCount: number;
    msgResetAt: number;
  }

  const connectedClients = new Map<WebSocket, SocketMeta>();

  const safeSend = (socket: WebSocket, payload: string) => {
    if (socket.readyState !== WebSocket.OPEN) return;
    try {
      socket.send(payload);
    } catch {
      // Ignore broken socket write; heartbeat/close handler will prune it.
    }
  };

  const broadcastPresence = () => {
    const peers = Array.from(connectedClients.values())
      .map((m) => m.client)
      .slice(0, 30);
    const payload: WsBroadcastEvent = {
      type: 'presence:state',
      onlineCount: connectedClients.size,
      peers,
      timestamp: new Date().toISOString(),
    };
    const raw = JSON.stringify(payload);
    for (const client of wss.clients) {
      safeSend(client, raw);
    }
  };

  setSecurityAlertListener((securityEvent) => {
    const payload: WsBroadcastEvent = {
      type: 'security:alert',
      securityEvent,
      timestamp: securityEvent.timestamp,
    };
    const serialized = JSON.stringify(payload);
    for (const client of wss.clients) {
      safeSend(client, serialized);
    }
  });

  const heartbeatTimer = setInterval(() => {
    for (const [socket, meta] of connectedClients.entries()) {
      if (!meta.alive) {
        socket.terminate();
        continue;
      }
      meta.alive = false;
      try {
        socket.ping();
      } catch {
        socket.terminate();
      }
    }
  }, WS_HEARTBEAT_MS);
  heartbeatTimer.unref();

  wss.on('close', () => {
    clearInterval(heartbeatTimer);
  });

  wss.on('connection', (socket, req) => {
    const ip = getUpgradeIp(req);
    wsCountByIp.set(ip, (wsCountByIp.get(ip) || 0) + 1);
    const clientId = `stu-${crypto.randomBytes(6).toString('hex')}`;
    const meta: SocketMeta = {
      client: {
        id: clientId,
        name: 'Student',
        section: 'Dashboard',
        lastSeen: new Date().toISOString(),
      },
      ip,
      alive: true,
      msgCount: 0,
      msgResetAt: Date.now() + WS_MSG_WINDOW_MS,
    };
    connectedClients.set(socket, meta);
    broadcastPresence();

    socket.on('pong', () => {
      meta.alive = true;
    });

    socket.on('message', (data) => {
      const now = Date.now();
      if (now > meta.msgResetAt) {
        meta.msgCount = 0;
        meta.msgResetAt = now + WS_MSG_WINDOW_MS;
      }
      meta.msgCount += 1;
      if (meta.msgCount > WS_MSG_LIMIT) {
        if (meta.msgCount === WS_MSG_LIMIT + 1) {
          recordSecurityEvent({
            source: 'server',
            severity: 'medium',
            category: 'ws_violation',
            title: 'WebSocket message flood throttled',
            detail: `Client ${clientId} exceeded ${WS_MSG_LIMIT} messages in 10s.`,
            path: '/ws',
            method: 'WS',
            rawIp: meta.ip,
            rawUserAgent: String(req.headers['user-agent'] || ''),
          });
        }
        return;
      }

      try {
        const parsed = JSON.parse(data.toString('utf8')) as {
          type?: string;
          name?: unknown;
          section?: unknown;
          activity?: {
            action_type?: unknown;
            file_name?: unknown;
            details?: unknown;
          };
        };
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;

        if (parsed.type === 'presence:hello') {
          meta.client.name = sanitizeText(parsed.name, 48) || 'Student';
          meta.client.section = sanitizeText(parsed.section, 32) || 'Dashboard';
          meta.client.lastSeen = new Date().toISOString();
          broadcastPresence();
          return;
        }

        if (
          parsed.type === 'activity:publish' &&
          parsed.activity &&
          typeof parsed.activity === 'object' &&
          !Array.isArray(parsed.activity)
        ) {
          const actor = meta.client.name || 'Student';
          const broadcastMsg: WsBroadcastEvent = {
            type: 'activity:broadcast',
            clientId,
            activity: {
              action_type: sanitizeText(parsed.activity.action_type, 24) || 'updated',
              file_name: sanitizeText(parsed.activity.file_name, 120) || 'file',
              details: sanitizeText(parsed.activity.details, 140),
              timestamp: new Date().toISOString(),
              actor,
            },
            timestamp: new Date().toISOString(),
          };
          const serialized = JSON.stringify(broadcastMsg);
          for (const client of wss.clients) {
            if (client !== socket) {
              safeSend(client, serialized);
            }
          }
          return;
        }

        if (parsed.type === 'ping') {
          meta.alive = true;
          safeSend(
            socket,
            JSON.stringify({
              type: 'workspace:ping',
              timestamp: new Date().toISOString(),
            } satisfies WsBroadcastEvent)
          );
        }
      } catch {
        // Ignore malformed client messages safely
      }
    });

    let cleanedUp = false;
    const cleanup = (shouldBroadcast: boolean) => {
      if (cleanedUp) return;
      cleanedUp = true;
      connectedClients.delete(socket);
      const nextCount = (wsCountByIp.get(ip) || 1) - 1;
      if (nextCount <= 0) {
        wsCountByIp.delete(ip);
      } else {
        wsCountByIp.set(ip, nextCount);
      }
      if (shouldBroadcast) broadcastPresence();
    };

    socket.on('close', () => cleanup(true));
    socket.on('error', () => cleanup(false));
  });

  startAutoHealer({
    tempPrefix: TEMP_PREFIX,
    maxTempAgeMs: MAX_TEMP_AGE_MS,
    getActiveRuns: () => activeRuns,
    resetStuckActiveRuns: () => {
      // Only clear if activeRuns > 0 and no compile job started in the last 2 minutes
      if (activeRuns > 0 && Date.now() - lastRunStartedAt > 2 * 60 * 1000) {
        const cleared = activeRuns;
        activeRuns = 0;
        return cleared;
      }
      return 0;
    },
    reconcileWebSockets: () => {
      let prunedSockets = 0;
      for (const [socket, meta] of connectedClients.entries()) {
        if (
          socket.readyState === WebSocket.CLOSED ||
          socket.readyState === WebSocket.CLOSING
        ) {
          connectedClients.delete(socket);
          prunedSockets += 1;
        } else if (!meta.alive) {
          try {
            socket.terminate();
          } catch {
            // Ignore terminate errors
          }
          connectedClients.delete(socket);
          prunedSockets += 1;
        }
      }
      const actualCounts = new Map<string, number>();
      for (const meta of connectedClients.values()) {
        actualCounts.set(meta.ip, (actualCounts.get(meta.ip) || 0) + 1);
      }
      let reconciledIps = 0;
      for (const [ip, count] of wsCountByIp.entries()) {
        const real = actualCounts.get(ip) || 0;
        if (real !== count) {
          if (real === 0) {
            wsCountByIp.delete(ip);
          } else {
            wsCountByIp.set(ip, real);
          }
          reconciledIps += 1;
        }
      }
      return { prunedSockets, reconciledIps, liveClients: connectedClients.size };
    },
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Studyspace HTTP + WebSocket server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
