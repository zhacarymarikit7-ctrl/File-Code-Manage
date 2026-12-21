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

const g = globalThis as typeof globalThis & {
  __publicMusicAlbumsCache?: Map<string, CacheEntry<PublicAlbumItem[]>>;
  __publicMusicTracksCache?: Map<string, CacheEntry<PublicTrackItem[]>>;
};

const albumsCache = (g.__publicMusicAlbumsCache ??= new Map());
const tracksCache = (g.__publicMusicTracksCache ??= new Map());

function setBounded<T>(map: Map<string, CacheEntry<T>>, key: string, value: T): void {
  const now = Date.now();
  for (const [k, v] of map.entries()) {
    if (v.expiresAt <= now) map.delete(k);
  }
  while (map.size >= MAX_CACHE_ENTRIES) {
    const oldest = map.keys().next().value;
    if (!oldest) break;
    map.delete(oldest);
  }
  map.set(key, { value, expiresAt: now + CACHE_TTL_MS });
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
