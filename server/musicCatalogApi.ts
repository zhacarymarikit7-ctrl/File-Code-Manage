const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_ENTRIES = 250;

export interface PublicAlbumItem {
  id: string;
  name: string;
  artistName: string;
  albumType: 'album' | 'single';
  releaseDate: string;
  totalTracks: number;
  image: string;
  externalUrl: string;
  source: 'catalog';
}

export interface PublicTrackItem {
  id: string;
  trackNumber: number;
  name: string;
  artistName: string;
  albumName: string;
  albumId: string;
  durationMs: number;
  image: string;
  previewUrl: string;
  externalUrl: string;
  source: 'catalog';
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export interface FullTrackMatch {
  videoId: string;
  title: string;
  channel: string;
  durationSec: number;
}

const g = globalThis as typeof globalThis & {
  __publicMusicAlbumsCache?: Map<string, CacheEntry<PublicAlbumItem[]>>;
  __publicMusicTracksCache?: Map<string, CacheEntry<PublicTrackItem[]>>;
  __publicFullTrackCandidatesCache?: Map<string, CacheEntry<FullTrackMatch[]>>;
};

const albumsCache = (g.__publicMusicAlbumsCache ??= new Map());
const tracksCache = (g.__publicMusicTracksCache ??= new Map());
const fullTrackCache = (g.__publicFullTrackCandidatesCache ??= new Map());

function setBounded<T>(map: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs = CACHE_TTL_MS): void {
  const now = Date.now();
  for (const [k, v] of map.entries()) {
    if (v.expiresAt <= now) map.delete(k);
  }
  while (map.size >= MAX_CACHE_ENTRIES) {
    const oldest = map.keys().next().value;
    if (!oldest) break;
    map.delete(oldest);
  }
  map.set(key, { value, expiresAt: now + ttlMs });
}

function upscaleArt(url?: string): string {
  if (!url) return '';
  return url.replace(/\/100x100bb\./, '/300x300bb.').replace(/^http:/, 'https:');
}

function matchesArtist(candidate: string, query: string): boolean {
  const a = candidate.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const b = query.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

export async function fetchPublicArtistAlbums(artistQuery: string): Promise<PublicAlbumItem[]> {
  const key = artistQuery.trim().toLowerCase();
  if (!key) return [];
  const cached = albumsCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const url = new URL('https://itunes.apple.com/search');
  url.searchParams.set('term', artistQuery);
  url.searchParams.set('entity', 'album');
  url.searchParams.set('attribute', 'artistTerm');
  url.searchParams.set('country', 'PH');
  url.searchParams.set('limit', '50');

  const resp = await fetch(url.toString(), { signal: AbortSignal.timeout(8000) });
  if (!resp.ok) {
    throw new Error(`Catalog lookup error (${resp.status})`);
  }
  const data = (await resp.json()) as {
    results?: Array<{
      collectionId?: number;
      collectionName?: string;
      artistName?: string;
      releaseDate?: string;
      trackCount?: number;
      artworkUrl100?: string;
      collectionViewUrl?: string;
    }>;
  };

  const seen = new Set<string>();
  const items: PublicAlbumItem[] = [];

  for (const row of data.results || []) {
    if (!row.collectionId || !row.collectionName || !row.artistName) continue;
    if (!matchesArtist(row.artistName, artistQuery)) continue;
    const dedupe = `${row.collectionName.toLowerCase()}::${row.trackCount || 0}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    const totalTracks = typeof row.trackCount === 'number' ? row.trackCount : 0;
    items.push({
      id: String(row.collectionId),
      name: row.collectionName,
      artistName: row.artistName,
      albumType: totalTracks >= 5 ? 'album' : 'single',
      releaseDate: row.releaseDate ? row.releaseDate.slice(0, 10) : '',
      totalTracks,
      image: upscaleArt(row.artworkUrl100),
      externalUrl: row.collectionViewUrl || '',
      source: 'catalog',
    });
  }

  // Sort full albums first, newest release first
  items.sort((a, b) => {
    const rank = a.albumType === b.albumType ? 0 : a.albumType === 'album' ? -1 : 1;
    if (rank !== 0) return rank;
    return b.releaseDate.localeCompare(a.releaseDate);
  });

  setBounded(albumsCache, key, items);
  return items;
}

export async function fetchPublicAlbumTracks(collectionId: string): Promise<PublicTrackItem[]> {
  if (!/^\d{3,20}$/.test(collectionId)) {
    throw new Error('Invalid album ID');
  }
  const cached = tracksCache.get(collectionId);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const url = new URL('https://itunes.apple.com/lookup');
  url.searchParams.set('id', collectionId);
  url.searchParams.set('entity', 'song');
  url.searchParams.set('country', 'PH');

  const resp = await fetch(url.toString(), { signal: AbortSignal.timeout(8000) });
  if (!resp.ok) {
    throw new Error(`Album tracks error (${resp.status})`);
  }
  const data = (await resp.json()) as {
    results?: Array<{
      wrapperType?: string;
      kind?: string;
      trackId?: number;
      trackNumber?: number;
      trackName?: string;
      artistName?: string;
      collectionName?: string;
      collectionId?: number;
      trackTimeMillis?: number;
      artworkUrl100?: string;
      previewUrl?: string;
      trackViewUrl?: string;
    }>;
  };

  const tracks: PublicTrackItem[] = [];
  for (const row of data.results || []) {
    if (row.wrapperType !== 'track' || row.kind !== 'song' || !row.trackId || !row.trackName) {
      continue;
    }
    tracks.push({
      id: String(row.trackId),
      trackNumber: typeof row.trackNumber === 'number' ? row.trackNumber : tracks.length + 1,
      name: row.trackName,
      artistName: row.artistName || '',
      albumName: row.collectionName || '',
      albumId: String(row.collectionId || collectionId),
      durationMs: typeof row.trackTimeMillis === 'number' ? row.trackTimeMillis : 0,
      image: upscaleArt(row.artworkUrl100),
      previewUrl: row.previewUrl || '',
      externalUrl: row.trackViewUrl || '',
      source: 'catalog',
    });
  }
  tracks.sort((a, b) => a.trackNumber - b.trackNumber);
  setBounded(tracksCache, collectionId, tracks);
  return tracks;
}

export async function searchPublicSongs(query: string, limit = 25): Promise<PublicTrackItem[]> {
  const clean = query.trim();
  if (!clean) return [];
  const safeLimit = Math.min(Math.max(limit, 1), 40);

  const url = new URL('https://itunes.apple.com/search');
  url.searchParams.set('term', clean);
  url.searchParams.set('entity', 'song');
  url.searchParams.set('country', 'PH');
  url.searchParams.set('limit', String(safeLimit));

  const resp = await fetch(url.toString(), { signal: AbortSignal.timeout(8000) });
  if (!resp.ok) {
    throw new Error(`Song search error (${resp.status})`);
  }
  const data = (await resp.json()) as {
    results?: Array<{
      trackId?: number;
      trackNumber?: number;
      trackName?: string;
      artistName?: string;
      collectionName?: string;
      collectionId?: number;
      trackTimeMillis?: number;
      artworkUrl100?: string;
      previewUrl?: string;
      trackViewUrl?: string;
    }>;
  };

  return (data.results || [])
    .filter((row) => row.trackId && row.trackName)
    .map((row, idx) => ({
      id: String(row.trackId),
      trackNumber: typeof row.trackNumber === 'number' ? row.trackNumber : idx + 1,
      name: row.trackName!,
      artistName: row.artistName || '',
      albumName: row.collectionName || '',
      albumId: String(row.collectionId || ''),
      durationMs: typeof row.trackTimeMillis === 'number' ? row.trackTimeMillis : 0,
      image: upscaleArt(row.artworkUrl100),
      previewUrl: row.previewUrl || '',
      externalUrl: row.trackViewUrl || '',
      source: 'catalog' as const,
    }));
}

function parseLengthTextToSeconds(raw: string): number {
  const parts = raw
    .trim()
    .split(':')
    .map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

const FULL_TRACK_TTL_MS = 6 * 60 * 60 * 1000;
const EMPTY_TRACK_TTL_MS = 2 * 60 * 1000;
const MAX_FULL_CANDIDATES = 6;
const YT_VIDEO_ID_RE = /^[A-Za-z0-9_-]{8,16}$/;

const UNWANTED_TERMS = [
  'karaoke',
  'instrumental',
  'cover',
  'slowed',
  'reverb',
  'nightcore',
  '8d audio',
  '1 hour',
  '10 hours',
  'reaction',
  'tutorial',
  'guitar lesson',
  'piano lesson',
  'teaser',
  'trailer',
  'parody',
  'chipmunk',
];

interface ScoredYtCandidate extends FullTrackMatch {
  score: number;
}

interface YtInitialDataPayload {
  contents?: {
    twoColumnSearchResultsRenderer?: {
      primaryContents?: {
        sectionListRenderer?: {
          contents?: Array<{
            itemSectionRenderer?: {
              contents?: Array<{
                videoRenderer?: {
                  videoId?: string;
                  title?: { runs?: Array<{ text?: string }> };
                  ownerText?: { runs?: Array<{ text?: string }> };
                  lengthText?: { simpleText?: string };
                };
              }>;
            };
          }>;
        };
      };
    };
  };
}

async function searchYouTubeScoredCandidates(
  query: string,
  cleanTitle: string,
  cleanArtist: string,
  expectedSec: number
): Promise<ScoredYtCandidate[]> {
  const searchResp = await fetch(
    `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
    {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(8000),
    }
  );
  if (!searchResp.ok) {
    throw new Error(`Full track lookup error (${searchResp.status})`);
  }

  const html = await searchResp.text();
  const match = html.match(/var ytInitialData = (\{.*?\});<\/script>/);
  if (!match) return [];

  let parsed: YtInitialDataPayload;
  try {
    parsed = JSON.parse(match[1]) as YtInitialDataPayload;
  } catch {
    return [];
  }

  const lowerTitleQuery = cleanTitle.toLowerCase();
  const lowerArtistQuery = cleanArtist.toLowerCase();
  const out: ScoredYtCandidate[] = [];

  const sections =
    parsed.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
      ?.contents || [];

  for (const sec of sections) {
    for (const item of sec.itemSectionRenderer?.contents || []) {
      const v = item.videoRenderer;
      if (!v?.videoId || !v.lengthText?.simpleText) continue;
      if (!YT_VIDEO_ID_RE.test(v.videoId)) continue;

      const candTitle = (v.title?.runs || []).map((r) => r.text || '').join('').trim();
      const channel = (v.ownerText?.runs || []).map((r) => r.text || '').join('').trim();
      const durationSec = parseLengthTextToSeconds(v.lengthText.simpleText);
      if (!candTitle || durationSec < 45 || durationSec > 1200) continue;

      const lowerCand = candTitle.toLowerCase();
      const lowerChan = channel.toLowerCase();
      let score = 0;

      if (lowerCand.includes('official audio') || lowerCand.includes('provided to youtube')) {
        score += 36;
      } else if (lowerCand.includes('official lyric')) {
        score += 28;
      } else if (lowerCand.includes('lyric')) {
        score += 22;
      } else if (lowerCand.includes('audio')) {
        score += 18;
      } else if (lowerCand.includes('official')) {
        score += 14;
      }

      if (lowerChan.includes('topic') || lowerChan.includes('vevo')) score += 16;
      if (lowerArtistQuery && (lowerChan.includes(lowerArtistQuery) || lowerCand.includes(lowerArtistQuery))) {
        score += 20;
      }
      if (lowerCand.includes(lowerTitleQuery)) score += 22;

      for (const term of UNWANTED_TERMS) {
        if (lowerCand.includes(term) && !lowerTitleQuery.includes(term)) {
          score -= 40;
        }
      }

      // Slightly discourage "live" performances when searching studio songs unless title asks for live
      if (lowerCand.includes('live') && !lowerTitleQuery.includes('live')) {
        score -= 12;
      }

      if (expectedSec > 0) {
        const diff = Math.abs(durationSec - expectedSec);
        if (diff <= 8) score += 48;
        else if (diff <= 20) score += 30;
        else if (diff <= 40) score += 14;
        else if (diff > 90) score -= 28;
      }

      out.push({
        videoId: v.videoId,
        title: candTitle,
        channel,
        durationSec,
        score,
      });
    }
  }

  return out;
}

async function verifyOembed(videoId: string): Promise<boolean> {
  try {
    const resp = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(
        `https://www.youtube.com/watch?v=${videoId}`
      )}&format=json`,
      { signal: AbortSignal.timeout(4000) }
    );
    return resp.ok;
  } catch {
    return false;
  }
}

export async function resolveFullTrackCandidates(
  title: string,
  artist: string,
  expectedDurationMs = 0,
  excludeIds: string[] = []
): Promise<FullTrackMatch[]> {
  const cleanTitle = title.trim();
  const cleanArtist = artist.trim();
  if (!cleanTitle) return [];

  const excludeSet = new Set(excludeIds.filter((id) => YT_VIDEO_ID_RE.test(id)));
  const cacheKey = `${cleanArtist.toLowerCase()}::${cleanTitle.toLowerCase()}`;
  const cached = fullTrackCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    const filtered = cached.value.filter((item: FullTrackMatch) => !excludeSet.has(item.videoId));
    if (filtered.length > 0 || cached.value.length === 0) {
      return filtered;
    }
  }

  const expectedSec = expectedDurationMs > 0 ? Math.round(expectedDurationMs / 1000) : 0;
  const byId = new Map<string, ScoredYtCandidate>();
  const addResults = (list: ScoredYtCandidate[]) => {
    for (const item of list) {
      const prev = byId.get(item.videoId);
      if (!prev || item.score > prev.score) {
        byId.set(item.videoId, item);
      }
    }
  };

  let hadNetworkError = false;
  const primaryQuery = `${cleanArtist} ${cleanTitle} official audio`.trim();
  try {
    addResults(await searchYouTubeScoredCandidates(primaryQuery, cleanTitle, cleanArtist, expectedSec));
  } catch {
    hadNetworkError = true;
  }

  const strongCount = Array.from(byId.values()).filter((c) => c.score >= 35).length;
  if (strongCount < 3 || byId.size < 4) {
    const secondaryQuery = `${cleanArtist} ${cleanTitle} lyrics`.trim();
    try {
      addResults(await searchYouTubeScoredCandidates(secondaryQuery, cleanTitle, cleanArtist, expectedSec));
      hadNetworkError = false;
    } catch {
      if (byId.size === 0) hadNetworkError = true;
    }
  }

  if (byId.size === 0) {
    if (!hadNetworkError) {
      setBounded(fullTrackCache, cacheKey, [], EMPTY_TRACK_TTL_MS);
    }
    return [];
  }

  const ranked = Array.from(byId.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);

  const checks = await Promise.all(
    ranked.map(async (cand) => ({
      cand,
      ok: await verifyOembed(cand.videoId),
    }))
  );

  const verifiedAll: FullTrackMatch[] = checks
    .filter((entry) => entry.ok)
    .slice(0, MAX_FULL_CANDIDATES)
    .map(({ cand }) => ({
      videoId: cand.videoId,
      title: cand.title,
      channel: cand.channel,
      durationSec: cand.durationSec,
    }));

  if (verifiedAll.length > 0) {
    setBounded(fullTrackCache, cacheKey, verifiedAll, FULL_TRACK_TTL_MS);
  } else {
    setBounded(fullTrackCache, cacheKey, [], EMPTY_TRACK_TTL_MS);
  }

  return verifiedAll.filter((item) => !excludeSet.has(item.videoId));
}

export async function resolveFullTrackStream(
  title: string,
  artist: string,
  expectedDurationMs = 0
): Promise<FullTrackMatch | null> {
  const candidates = await resolveFullTrackCandidates(title, artist, expectedDurationMs);
  return candidates[0] || null;
}
