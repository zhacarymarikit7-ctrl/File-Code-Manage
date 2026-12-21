export interface FeaturedArtistEntry {
  id: string;
  name: string;
  query: string;
  genre: string;
  note?: string;
  /** Verified Spotify artist ID when confirmed from official links; loaded live via API otherwise. */
  verifiedSpotifyArtistId?: string;
}

export interface SpotifyAlbumCard {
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

export interface SpotifyProfileInfo {
  id: string;
  display_name: string;
  email?: string;
  product?: string;
  image?: string;
  url?: string;
}

export interface SpotifyPlaybackInfo {
  isPlaying: boolean;
  shuffleState: boolean;
  deviceName: string;
  deviceId: string;
  volumePercent: number | null;
  track: {
    id: string;
    name: string;
    artist: string;
    album: string;
    image: string;
    url: string;
  } | null;
}

/**
 * Curated list of all 10 artists requested by the user.
 * When Spotify is connected, every studio album, EP, and single is loaded
 * live from Spotify's Web API and shuffled across the full queue.
 */
export const FEATURED_ARTISTS: FeaturedArtistEntry[] = [
  {
    id: 'tothapi',
    name: 'Tothapi',
    query: 'Tothapi',
    genre: 'OPM Indie / Alternative',
  },
  {
    id: 'earl-agustin',
    name: 'Earl Agustin',
    query: 'Earl Agustin',
    genre: 'OPM Pop / Ballad',
  },
  {
    id: 'the-weeknd',
    name: 'The Weeknd',
    query: 'The Weeknd',
    genre: 'R&B / Pop',
    verifiedSpotifyArtistId: '1Xyo4u8uXC1ZmMpatF05PJ',
  },
  {
    id: 'bruno-mars',
    name: 'Bruno Mars',
    query: 'Bruno Mars',
    genre: 'Pop / Funk / R&B',
    verifiedSpotifyArtistId: '0du5cEVh5yTK9QJze8zA0C',
  },
  {
    id: 'ariana-grande',
    name: 'Ariana Grande',
    query: 'Ariana Grande',
    genre: 'Pop / R&B',
    verifiedSpotifyArtistId: '66CXWjxzNUsdJxJ2JdwvnR',
  },
  {
    id: 'taylor-swift',
    name: 'Taylor Swift',
    query: 'Taylor Swift',
    genre: 'Pop / Synth-Pop / Folk',
    verifiedSpotifyArtistId: '06HL4z0CvFAxyc27GXpf02',
  },
  {
    id: 'december-avenue',
    name: 'December Avenue',
    query: 'December Avenue',
    genre: 'OPM Alt-Rock',
  },
  {
    id: 'bandang-lapis',
    name: 'Bandang Lapis',
    query: 'Bandang Lapis',
    genre: 'OPM Pop-Rock',
  },
  {
    id: 'the-1975',
    name: 'The 1975',
    query: 'The 1975',
    genre: 'Indie Pop / Alt-Rock',
    note: 'Matched from "1945"',
    verifiedSpotifyArtistId: '3mIj9lX2MWuHmhNCA7LSCW',
  },
  {
    id: 'rex-orange-county',
    name: 'Rex Orange County',
    query: 'Rex Orange County',
    genre: 'Bedroom Pop / Indie',
    verifiedSpotifyArtistId: '7pbDxGE6nQSZVfiFdq9lOL',
  },
];

export interface PlayableTrackCard {
  id: string;
  trackNumber: number;
  name: string;
  artistName: string;
  albumName: string;
  albumId: string;
  durationMs: number;
  image: string;
  previewUrl: string;
  uri?: string;
  externalUrl: string;
  source: 'spotify' | 'catalog';
}

export interface CatalogAlbumCard {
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

export function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const VERIFIED_SPOTIFY_ALBUMS: Array<{
  id: string;
  name: string;
  artistName: string;
  year: string;
}> = [
  { id: '4yP0hdKOZPNshxUOjY0cZj', name: 'After Hours', artistName: 'The Weeknd', year: '2020' },
  { id: '2nLOHgzXzwFEpl62zAgCEC', name: 'Dawn FM', artistName: 'The Weeknd', year: '2022' },
  { id: '151w1FgRZfnKZA9FEcg9Z3', name: 'Midnights', artistName: 'Taylor Swift', year: '2022' },
  { id: '1pzvBxYgT6OVwJLtHkrdQK', name: 'folklore (deluxe version)', artistName: 'Taylor Swift', year: '2020' },
  { id: '1NAmidJlEaVgA3MpcPFYGq', name: 'Lover', artistName: 'Taylor Swift', year: '2019' },
];

export function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function spotifyArtistSearchUrl(name: string): string {
  return `https://open.spotify.com/search/${encodeURIComponent(name)}`;
}

export function spotifyEmbedUrl(kind: 'artist' | 'album' | 'track', id: string): string {
  return `https://open.spotify.com/embed/${kind}/${encodeURIComponent(id)}?utm_source=generator&theme=0`;
}
