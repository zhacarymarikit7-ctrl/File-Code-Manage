import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 2000;
const ALBUM_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const MAX_ALBUM_CACHE = 200;

export const SPOTIFY_AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
export const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';
export const SPOTIFY_API_BASE = 'https://api.spotify.com/v1';
export const SPOTIFY_SCOPES = [
  'user-read-private',
  'user-read-email',
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-currently-playing',
  'user-library-read',
  'playlist-read-private',
  'streaming',
].join(' ');

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export interface SpotifyProfile {
  id: string;
  display_name: string;
  email?: string;
  product?: string;
  image?: string;
  url?: string;
}

export interface SpotifyAlbumItem {
  id: string;
  name: string;
  artistName: string;
  artistId: string;
  albumType: string;
  releaseDate: string;
  totalTracks: number;
  image: string;
  uri: string;
  externalUrl: string;
}

interface PendingStateEntry {
  nonceHash: string;
  expiresAt: number;
}

interface SpotifySessionEntry {
  accessToken: string;
  refreshToken?: string;
  tokenExpiresAt: number;
  sessionExpiresAt: number;
  profile?: SpotifyProfile;
}

interface AlbumCacheEntry {
  artistId: string;
  artistName: string;
  artistUrl: string;
  artistImage: string;
  followers: number;
  albums: SpotifyAlbumItem[];
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __spotifyPendingStates?: Map<string, PendingStateEntry>;
  __spotifySessions?: Map<string, SpotifySessionEntry>;
  __spotifyAlbumCache?: Map<string, AlbumCacheEntry>;
};

const pendingStates = (globalStore.__spotifyPendingStates ??= new Map());
const sessions = (globalStore.__spotifySessions ??= new Map());
const albumCache = (globalStore.__spotifyAlbumCache ??= new Map());

export function getSpotifyCredentials(): { clientId: string; clientSecret: string } {
  return {
    clientId: (process.env['SPOTIFY_CLIENT_ID'] || '').trim(),
    clientSecret: (process.env['SPOTIFY_CLIENT_SECRET'] || '').trim(),
  };
}

export function isSpotifyConfigured(): boolean {
  const { clientId, clientSecret } = getSpotifyCredentials();
  return Boolean(clientId && clientSecret);
}

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  try {
    return new URL(getAppUrl()).origin;
  } catch {
    return 'http://localhost:3000';
  }
}

export function isAllowedOAuthMutationOrigin(originHeader: string | undefined): boolean {
  return Boolean(originHeader && originHeader === getExpectedOrigin());
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState(): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): boolean {
  if (!incomingState || !cookieNonce) return false;
  const entry = pendingStates.get(incomingState);
  if (!entry) return false;
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return false;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  return (
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf)
  );
}

export function saveSpotifySession(
  sessionId: string,
  payload: {
    accessToken: string;
    refreshToken?: string;
    expiresInSec: number;
    profile?: SpotifyProfile;
  }
): void {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.sessionExpiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  const safeExpiresIn = Number.isFinite(payload.expiresInSec) && payload.expiresInSec > 60
    ? payload.expiresInSec
    : 3600;
  sessions.set(sessionId, {
    accessToken: payload.accessToken,
    refreshToken: payload.refreshToken,
    tokenExpiresAt: now + (safeExpiresIn - 60) * 1000,
    sessionExpiresAt: now + SESSION_TTL_MS,
    profile: payload.profile,
  });
}

export function getSpotifySession(sessionId: string | undefined): SpotifySessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.sessionExpiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function deleteSpotifySession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

function basicAuthHeader(): string {
  const { clientId, clientSecret } = getSpotifyCredentials();
  const encoded = Buffer.from(`${clientId}:${clientSecret}`, 'utf8').toString('base64');
  return `Basic ${encoded}`;
}

export async function exchangeSpotifyCode(code: string): Promise<{
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}> {
  const resp = await fetch(SPOTIFY_TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: basicAuthHeader(),
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: getRedirectUri('/auth/callback'),
    }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!resp.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'Spotify token exchange failed');
  }
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_in: data.expires_in || 3600,
  };
}

export async function getValidSpotifyAccessToken(sessionId: string | undefined): Promise<string | null> {
  const entry = getSpotifySession(sessionId);
  if (!entry) return null;
  if (Date.now() < entry.tokenExpiresAt) {
    return entry.accessToken;
  }
  if (!entry.refreshToken || !isSpotifyConfigured()) {
    sessions.delete(sessionId!);
    return null;
  }
  try {
    const resp = await fetch(SPOTIFY_TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: basicAuthHeader(),
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: entry.refreshToken,
      }),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (!resp.ok || !data.access_token) {
      sessions.delete(sessionId!);
      return null;
    }
    const safeExpiresIn =
      typeof data.expires_in === 'number' && data.expires_in > 60 ? data.expires_in : 3600;
    entry.accessToken = data.access_token;
    if (data.refresh_token) entry.refreshToken = data.refresh_token;
    entry.tokenExpiresAt = Date.now() + (safeExpiresIn - 60) * 1000;
    return entry.accessToken;
  } catch {
    return null;
  }
}

export async function fetchSpotifyProfile(accessToken: string): Promise<SpotifyProfile | undefined> {
  try {
    const resp = await fetch(`${SPOTIFY_API_BASE}/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!resp.ok) return undefined;
    const raw = (await resp.json()) as {
      id?: string;
      display_name?: string;
      email?: string;
      product?: string;
      images?: Array<{ url?: string }>;
      external_urls?: { spotify?: string };
    };
    if (!raw.id) return undefined;
    return {
      id: raw.id,
      display_name: raw.display_name || raw.id,
      email: raw.email,
      product: raw.product,
      image: raw.images?.[0]?.url,
      url: raw.external_urls?.spotify,
    };
  } catch {
    return undefined;
  }
}

export async function fetchArtistAlbumsFromSpotify(
  accessToken: string,
  artistQuery: string
): Promise<AlbumCacheEntry | null> {
  const key = artistQuery.trim().toLowerCase();
  if (!key) return null;

  const now = Date.now();
  const cached = albumCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached;
  }

  const searchUrl = new URL(`${SPOTIFY_API_BASE}/search`);
  searchUrl.searchParams.set('q', artistQuery);
  searchUrl.searchParams.set('type', 'artist');
  searchUrl.searchParams.set('limit', '5');

  const searchResp = await fetch(searchUrl.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!searchResp.ok) {
    throw new Error(`Spotify search error (${searchResp.status})`);
  }
  const searchData = (await searchResp.json()) as {
    artists?: {
      items?: Array<{
        id?: string;
        name?: string;
        images?: Array<{ url?: string }>;
        followers?: { total?: number };
        external_urls?: { spotify?: string };
      }>;
    };
  };
  const candidates = searchData.artists?.items || [];
  if (!candidates.length) return null;

  const exact =
    candidates.find((c) => (c.name || '').toLowerCase() === key) || candidates[0];
  if (!exact.id) return null;

  const albumsUrl = new URL(`${SPOTIFY_API_BASE}/artists/${encodeURIComponent(exact.id)}/albums`);
  albumsUrl.searchParams.set('include_groups', 'album,single,compilation');
  albumsUrl.searchParams.set('limit', '50');
  albumsUrl.searchParams.set('market', 'PH');

  const albumsResp = await fetch(albumsUrl.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!albumsResp.ok) {
    throw new Error(`Spotify albums error (${albumsResp.status})`);
  }

  const albumsData = (await albumsResp.json()) as {
    items?: Array<{
      id?: string;
      name?: string;
      album_type?: string;
      release_date?: string;
      total_tracks?: number;
      uri?: string;
      images?: Array<{ url?: string }>;
      external_urls?: { spotify?: string };
    }>;
  };

  const seenNames = new Set<string>();
  const albums: SpotifyAlbumItem[] = [];
  for (const item of albumsData.items || []) {
    if (!item.id || !item.name || !item.uri) continue;
    const dedupeKey = `${item.name.toLowerCase()}::${item.album_type || ''}`;
    if (seenNames.has(dedupeKey)) continue;
    seenNames.add(dedupeKey);
    albums.push({
      id: item.id,
      name: item.name,
      artistName: exact.name || artistQuery,
      artistId: exact.id,
      albumType: item.album_type || 'album',
      releaseDate: item.release_date || '',
      totalTracks: typeof item.total_tracks === 'number' ? item.total_tracks : 0,
      image: item.images?.[0]?.url || '',
      uri: item.uri,
      externalUrl: item.external_urls?.spotify || `https://open.spotify.com/album/${item.id}`,
    });
  }

  // Sort albums before singles, newest release first
  albums.sort((a, b) => {
    const rank = (t: string) => (t === 'album' ? 0 : t === 'compilation' ? 1 : 2);
    const diff = rank(a.albumType) - rank(b.albumType);
    if (diff !== 0) return diff;
    return b.releaseDate.localeCompare(a.releaseDate);
  });

  const entry: AlbumCacheEntry = {
    artistId: exact.id,
    artistName: exact.name || artistQuery,
    artistUrl: exact.external_urls?.spotify || `https://open.spotify.com/artist/${exact.id}`,
    artistImage: exact.images?.[0]?.url || '',
    followers: exact.followers?.total || 0,
    albums,
    expiresAt: now + ALBUM_CACHE_TTL_MS,
  };

  if (albumCache.size >= MAX_ALBUM_CACHE) {
    const oldest = albumCache.keys().next().value;
    if (oldest) albumCache.delete(oldest);
  }
  albumCache.set(key, entry);
  return entry;
}

export interface SpotifyTrackItem {
  id: string;
  trackNumber: number;
  name: string;
  artistName: string;
  albumName: string;
  albumId: string;
  durationMs: number;
  image: string;
  previewUrl: string;
  uri: string;
  externalUrl: string;
  source: 'spotify';
}

interface RawSpotifyTrack {
  id?: string;
  track_number?: number;
  name?: string;
  duration_ms?: number;
  preview_url?: string | null;
  uri?: string;
  artists?: Array<{ name?: string }>;
  album?: {
    id?: string;
    name?: string;
    images?: Array<{ url?: string }>;
  };
  external_urls?: { spotify?: string };
}

function mapSpotifyTrack(
  raw: RawSpotifyTrack,
  fallbackAlbum?: { id: string; name: string; image: string },
  fallbackIndex = 0
): SpotifyTrackItem | null {
  if (!raw.id || !raw.name || !raw.uri) return null;
  return {
    id: raw.id,
    trackNumber: typeof raw.track_number === 'number' ? raw.track_number : fallbackIndex + 1,
    name: raw.name,
    artistName: (raw.artists || []).map((a) => a.name).filter(Boolean).join(', '),
    albumName: raw.album?.name || fallbackAlbum?.name || '',
    albumId: raw.album?.id || fallbackAlbum?.id || '',
    durationMs: typeof raw.duration_ms === 'number' ? raw.duration_ms : 0,
    image: raw.album?.images?.[0]?.url || fallbackAlbum?.image || '',
    previewUrl: raw.preview_url || '',
    uri: raw.uri,
    externalUrl: raw.external_urls?.spotify || `https://open.spotify.com/track/${raw.id}`,
    source: 'spotify',
  };
}

export async function fetchSpotifyAlbumTracks(
  accessToken: string,
  albumId: string
): Promise<SpotifyTrackItem[]> {
  if (!/^[A-Za-z0-9]{10,40}$/.test(albumId)) {
    throw new Error('Invalid Spotify album ID');
  }
  const resp = await fetch(
    `${SPOTIFY_API_BASE}/albums/${encodeURIComponent(albumId)}?market=PH`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!resp.ok) {
    throw new Error(`Spotify album tracks error (${resp.status})`);
  }
  const data = (await resp.json()) as {
    id?: string;
    name?: string;
    images?: Array<{ url?: string }>;
    tracks?: { items?: RawSpotifyTrack[] };
  };
  const fallbackAlbum = {
    id: data.id || albumId,
    name: data.name || '',
    image: data.images?.[0]?.url || '',
  };
  return (data.tracks?.items || [])
    .map((t, idx) => mapSpotifyTrack(t, fallbackAlbum, idx))
    .filter((t): t is SpotifyTrackItem => Boolean(t));
}

export async function fetchSpotifySavedTracks(
  accessToken: string,
  limit = 50,
  offset = 0
): Promise<{ total: number; tracks: SpotifyTrackItem[] }> {
  const safeLimit = Math.min(Math.max(limit, 1), 50);
  const safeOffset = Math.max(offset, 0);
  const url = new URL(`${SPOTIFY_API_BASE}/me/tracks`);
  url.searchParams.set('limit', String(safeLimit));
  url.searchParams.set('offset', String(safeOffset));
  url.searchParams.set('market', 'PH');

  const resp = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!resp.ok) {
    throw new Error(`Spotify saved tracks error (${resp.status})`);
  }
  const data = (await resp.json()) as {
    total?: number;
    items?: Array<{ track?: RawSpotifyTrack }>;
  };
  const tracks = (data.items || [])
    .map((entry, idx) => (entry.track ? mapSpotifyTrack(entry.track, undefined, idx) : null))
    .filter((t): t is SpotifyTrackItem => Boolean(t));
  return { total: typeof data.total === 'number' ? data.total : tracks.length, tracks };
}

export async function searchSpotifyTracks(
  accessToken: string,
  query: string,
  limit = 30
): Promise<SpotifyTrackItem[]> {
  const clean = query.trim();
  if (!clean) return [];
  const safeLimit = Math.min(Math.max(limit, 1), 50);
  const url = new URL(`${SPOTIFY_API_BASE}/search`);
  url.searchParams.set('q', clean);
  url.searchParams.set('type', 'track');
  url.searchParams.set('limit', String(safeLimit));
  url.searchParams.set('market', 'PH');

  const resp = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!resp.ok) {
    throw new Error(`Spotify track search error (${resp.status})`);
  }
  const data = (await resp.json()) as {
    tracks?: { items?: RawSpotifyTrack[] };
  };
  return (data.tracks?.items || [])
    .map((t, idx) => mapSpotifyTrack(t, undefined, idx))
    .filter((t): t is SpotifyTrackItem => Boolean(t));
}

export function renderOAuthCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Spotify connected. This window will close automatically.'
    : 'Could not connect Spotify. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>Spotify OAuth Callback</title></head>
  <body style="font-family:system-ui,sans-serif;background:#111317;color:#f0ece2;display:grid;place-items:center;min-height:90vh;margin:0;text-align:center;padding:24px;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
