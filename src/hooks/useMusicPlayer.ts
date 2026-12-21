import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AMBIENT_TRACKS,
  AmbientMusicEngine,
  type AmbientTrackPreset,
} from '../utils/ambientMusic';
import {
  FEATURED_ARTISTS,
  shuffleArray,
  type CatalogAlbumCard,
  type PlayableTrackCard,
  type SpotifyAlbumCard,
  type SpotifyPlaybackInfo,
  type SpotifyProfileInfo,
} from '../data/musicCatalog';
import { resolveApiUrl } from '../utils/workspaceRecovery';

const PREFS_KEY = 'fcm_music_prefs_v1';

interface YTPlayerInstance {
  playVideo?: () => void;
  pauseVideo?: () => void;
  stopVideo?: () => void;
  destroy?: () => void;
  loadVideoById?: (opts: { videoId: string; startSeconds?: number }) => void;
  seekTo?: (seconds: number, allowSeekAhead?: boolean) => void;
  mute?: () => void;
  unMute?: () => void;
  setVolume?: (volume: number) => void;
  getCurrentTime?: () => number;
  getDuration?: () => number;
  getIframe?: () => HTMLIFrameElement | null;
}

interface YTNamespace {
  Player: new (
    el: HTMLElement,
    options: {
      width?: string | number;
      height?: string | number;
      videoId: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
        onError?: (event: { data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTNamespace | null> | null = null;

function loadYouTubeIframeApi(): Promise<YTNamespace | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YTNamespace | null>((resolve) => {
    let settled = false;
    const finish = (yt: YTNamespace | null) => {
      if (settled) return;
      settled = true;
      resolve(yt);
    };

    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') prevReady();
      finish(window.YT || null);
    };

    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => finish(null);
      document.head.appendChild(script);
    }

    window.setTimeout(() => finish(window.YT?.Player ? window.YT : null), 10_000);
  });

  return ytApiPromise;
}

interface StoredMusicPrefs {
  autoPlay: boolean;
  volume: number;
  muted: boolean;
  rainEnabled: boolean;
  shuffle: boolean;
  trackIdx: number;
}

export interface SpotifyDeviceInfo {
  id: string;
  name: string;
  type: string;
  isActive: boolean;
}

export interface SpotifyEmbedTarget {
  kind: 'artist' | 'album' | 'track';
  id: string;
  title: string;
  subtitle: string;
}

export interface LoadedArtistAlbums {
  artistId: string;
  artistName: string;
  artistUrl: string;
  artistImage: string;
  followers: number;
  albums: SpotifyAlbumCard[];
}

function loadPrefs(): StoredMusicPrefs {
  const defaults: StoredMusicPrefs = {
    autoPlay: true,
    volume: 0.65,
    muted: false,
    rainEnabled: true,
    shuffle: true,
    trackIdx: Math.floor(Math.random() * AMBIENT_TRACKS.length),
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<StoredMusicPrefs>;
    return {
      autoPlay: typeof parsed.autoPlay === 'boolean' ? parsed.autoPlay : defaults.autoPlay,
      volume:
        typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
          ? Math.max(0, Math.min(1, parsed.volume))
          : defaults.volume,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : defaults.muted,
      rainEnabled:
        typeof parsed.rainEnabled === 'boolean' ? parsed.rainEnabled : defaults.rainEnabled,
      shuffle: typeof parsed.shuffle === 'boolean' ? parsed.shuffle : defaults.shuffle,
      trackIdx:
        typeof parsed.trackIdx === 'number' &&
        parsed.trackIdx >= 0 &&
        parsed.trackIdx < AMBIENT_TRACKS.length
          ? Math.floor(parsed.trackIdx)
          : defaults.trackIdx,
    };
  } catch {
    return defaults;
  }
}

function savePrefs(prefs: StoredMusicPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

function isTrustedOAuthOrigin(origin: string): boolean {
  return typeof window !== 'undefined' && origin === window.location.origin;
}

export function useMusicPlayer(onToast: (msg: string) => void) {
  const initialPrefs = useRef<StoredMusicPrefs>(loadPrefs()).current;
  const engineRef = useRef<AmbientMusicEngine | null>(null);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const userPausedRef = useRef(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [autoPlay, setAutoPlay] = useState(initialPrefs.autoPlay);
  const [waitingForGesture, setWaitingForGesture] = useState(initialPrefs.autoPlay);
  const [volume, setVolume] = useState(initialPrefs.volume);
  const [muted, setMuted] = useState(initialPrefs.muted);
  const [rainEnabled, setRainEnabled] = useState(initialPrefs.rainEnabled);
  const [shuffle, setShuffle] = useState(initialPrefs.shuffle);
  const [trackIdx, setTrackIdx] = useState(initialPrefs.trackIdx);

  // Spotify OAuth & API state
  const [spotifyConfigured, setSpotifyConfigured] = useState<boolean | null>(null);
  const [spotifyConnected, setSpotifyConnected] = useState(false);
  const [spotifyConnecting, setSpotifyConnecting] = useState(false);
  const [spotifyError, setSpotifyError] = useState<string | null>(null);
  const [spotifyProfile, setSpotifyProfile] = useState<SpotifyProfileInfo | null>(null);
  const [spotifyPlayback, setSpotifyPlayback] = useState<SpotifyPlaybackInfo | null>(null);
  const [spotifyDevices, setSpotifyDevices] = useState<SpotifyDeviceInfo[]>([]);
  const [artistAlbumsMap, setArtistAlbumsMap] = useState<Record<string, LoadedArtistAlbums>>({});
  const [loadingArtistKey, setLoadingArtistKey] = useState<string | null>(null);
  const [loadingAllAlbums, setLoadingAllAlbums] = useState(false);
  const [shuffledAlbumQueue, setShuffledAlbumQueue] = useState<SpotifyAlbumCard[]>([]);
  const [queueIndex, setQueueIndex] = useState(0);

  // Playable full-song player (YouTube IFrame + HTML5 fallback) + real catalog/tracklists + Spotify favorites & search
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const playReqSeqRef = useRef(0);
  const previewQueueRef = useRef<PlayableTrackCard[]>([]);
  const previewIdxRef = useRef(0);
  const shuffleRef = useRef(shuffle);
  shuffleRef.current = shuffle;

  const [currentPreviewTrack, setCurrentPreviewTrack] = useState<PlayableTrackCard | null>(null);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [playbackLoading, setPlaybackLoading] = useState(false);
  const [fullSongVideoId, setFullSongVideoId] = useState<string | null>(null);
  const [previewProgress, setPreviewProgress] = useState(0);
  const [previewDuration, setPreviewDuration] = useState(30);
  const [previewQueue, setPreviewQueue] = useState<PlayableTrackCard[]>([]);

  const currentPreviewTrackRef = useRef<PlayableTrackCard | null>(null);
  currentPreviewTrackRef.current = currentPreviewTrack;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;

  const [publicAlbumsMap, setPublicAlbumsMap] = useState<Record<string, CatalogAlbumCard[]>>({});
  const [loadingPublicArtistKey, setLoadingPublicArtistKey] = useState<string | null>(null);
  const [albumTracksMap, setAlbumTracksMap] = useState<Record<string, PlayableTrackCard[]>>({});
  const [loadingAlbumTracksId, setLoadingAlbumTracksId] = useState<string | null>(null);

  const [spotifySavedTracks, setSpotifySavedTracks] = useState<PlayableTrackCard[]>([]);
  const [spotifySavedTotal, setSpotifySavedTotal] = useState(0);
  const [loadingSavedTracks, setLoadingSavedTracks] = useState(false);
  const [savedTracksError, setSavedTracksError] = useState<string | null>(null);

  const [searchResults, setSearchResults] = useState<PlayableTrackCard[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Default embed target: verified artist (The Weeknd, Bruno Mars, Taylor Swift, Ariana Grande, The 1975, or Rex Orange County)
  const [embedTarget, setEmbedTarget] = useState<SpotifyEmbedTarget | null>(() => {
    const verified = FEATURED_ARTISTS.filter((a) => a.verifiedSpotifyArtistId);
    const pick = verified[Math.floor(Math.random() * verified.length)] || verified[0];
    if (!pick?.verifiedSpotifyArtistId) return null;
    return {
      kind: 'artist',
      id: pick.verifiedSpotifyArtistId,
      title: pick.name,
      subtitle: pick.genre,
    };
  });

  const currentTrack: AmbientTrackPreset =
    AMBIENT_TRACKS[trackIdx] || AMBIENT_TRACKS[0];

  // Create Web Audio engine once
  useEffect(() => {
    const engine = new AmbientMusicEngine();
    engine.setVolume(initialPrefs.volume);
    engine.setMuted(initialPrefs.muted);
    engine.setRainEnabled(initialPrefs.rainEnabled);
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Create shared HTML5 audio player for instant song playback
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const audio = new Audio() as HTMLAudioElement & { playsInline?: boolean };
    audio.playsInline = true;
    audio.setAttribute('playsinline', '');
    audio.setAttribute('webkit-playsinline', '');
    audio.preload = 'metadata';
    audio.muted = initialPrefs.muted;
    audio.volume = initialPrefs.muted ? 0 : Math.min(1, initialPrefs.volume);
    audioRef.current = audio;

    const onPlay = () => setPreviewPlaying(true);
    const onPause = () => setPreviewPlaying(false);
    const onError = () => {
      setPreviewPlaying(false);
      onToast('Could not play this audio stream on your device.');
    };
    const onTime = () => {
      setPreviewProgress(audio.currentTime || 0);
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setPreviewDuration(audio.duration);
      }
    };
    const onEnded = () => {
      const queue = previewQueueRef.current;
      if (queue.length === 0) {
        setPreviewPlaying(false);
        return;
      }
      const playable = queue.filter((t) => Boolean(t.previewUrl));
      if (playable.length === 0) {
        setPreviewPlaying(false);
        return;
      }
      const nextIdx = shuffleRef.current && playable.length > 1
        ? (() => {
            let pick = Math.floor(Math.random() * playable.length);
            if (pick === previewIdxRef.current) pick = (pick + 1) % playable.length;
            return pick;
          })()
        : (previewIdxRef.current + 1) % playable.length;
      const nextTrack = playable[nextIdx];
      previewIdxRef.current = nextIdx;
      setCurrentPreviewTrack(nextTrack);
      setPreviewProgress(0);
      audio.src = nextTrack.previewUrl;
      audio.load();
      void audio.play().catch(() => setPreviewPlaying(false));
    };

    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('error', onError);
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('ended', onEnded);

    return () => {
      audio.pause();
      audio.src = '';
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('error', onError);
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('ended', onEnded);
      audioRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep HTML5 audio and YouTube full-song player mute/volume synced with player settings
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = muted;
      audioRef.current.volume = muted ? 0 : Math.max(0, Math.min(1, volume));
    }
    const yt = ytPlayerRef.current;
    if (yt) {
      try {
        if (muted) yt.mute?.();
        else yt.unMute?.();
        yt.setVolume?.(Math.round(Math.max(0, Math.min(1, volume)) * 100));
      } catch {
        // Ignore unready YT player calls
      }
    }
  }, [muted, volume]);

  // Persist user preferences
  useEffect(() => {
    savePrefs({ autoPlay, volume, muted, rainEnabled, shuffle, trackIdx });
  }, [autoPlay, volume, muted, rainEnabled, shuffle, trackIdx]);

  // Keep engine synced with settings
  useEffect(() => {
    engineRef.current?.setVolume(volume);
  }, [volume]);

  useEffect(() => {
    engineRef.current?.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    engineRef.current?.setRainEnabled(rainEnabled);
  }, [rainEnabled]);

  useEffect(() => {
    engineRef.current?.setPreset(currentTrack);
  }, [currentTrack]);

  const trackIdxRef = useRef(trackIdx);
  trackIdxRef.current = trackIdx;

  // Auto-play relaxing background music on first valid mobile/desktop user gesture
  useEffect(() => {
    if (!autoPlay || isPlaying || userPausedRef.current) {
      if (!autoPlay || isPlaying) setWaitingForGesture(false);
      return;
    }

    let cancelled = false;

    const tryStart = async (fromGesture: boolean) => {
      if (cancelled || userPausedRef.current || !engineRef.current) return;
      if (fromGesture) {
        engineRef.current.unlockFromGesture();
      }
      const started = await engineRef.current.start(
        AMBIENT_TRACKS[trackIdxRef.current] || AMBIENT_TRACKS[0]
      );
      if (!cancelled && started) {
        setIsPlaying(true);
        setWaitingForGesture(false);
      }
    };

    void tryStart(false);

    const onFirstInteraction = () => {
      if (userPausedRef.current) return;
      void tryStart(true);
    };

    window.addEventListener('click', onFirstInteraction, { passive: true, capture: true });
    window.addEventListener('touchend', onFirstInteraction, { passive: true, capture: true });
    window.addEventListener('keydown', onFirstInteraction, { passive: true, capture: true });

    return () => {
      cancelled = true;
      window.removeEventListener('click', onFirstInteraction, { capture: true });
      window.removeEventListener('touchend', onFirstInteraction, { capture: true });
      window.removeEventListener('keydown', onFirstInteraction, { capture: true });
    };
  }, [autoPlay, isPlaying]);

  // Gently advance/shuffle ambient mood every 4 minutes when shuffle is enabled
  useEffect(() => {
    if (!isPlaying || !shuffle) return;
    const id = window.setInterval(() => {
      setTrackIdx((prev) => {
        if (AMBIENT_TRACKS.length > 1) {
          let next = Math.floor(Math.random() * AMBIENT_TRACKS.length);
          if (next === prev) next = (prev + 1) % AMBIENT_TRACKS.length;
          return next;
        }
        return prev;
      });
    }, 240_000);
    return () => window.clearInterval(id);
  }, [isPlaying, shuffle]);

  const ensureAudibleLevel = useCallback(() => {
    if (muted) {
      setMuted(false);
      engineRef.current?.setMuted(false);
      if (audioRef.current) audioRef.current.muted = false;
    }
    if (volume <= 0.02) {
      const nextVol = 0.65;
      setVolume(nextVol);
      engineRef.current?.setVolume(nextVol);
      if (audioRef.current) audioRef.current.volume = nextVol;
    }
  }, [muted, volume]);

  const togglePlay = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    if (isPlaying) {
      userPausedRef.current = true;
      engine.pause();
      setIsPlaying(false);
      setWaitingForGesture(false);
      return;
    }
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
    ensureAudibleLevel();
    engine.unlockFromGesture();
    userPausedRef.current = false;
    const ok = await engine.start(currentTrack);
    if (ok) {
      setIsPlaying(true);
      setWaitingForGesture(false);
    } else {
      onToast('Tap Play again to enable phone speaker audio.');
    }
  }, [currentTrack, ensureAudibleLevel, isPlaying, onToast]);

  const pauseAmbient = useCallback(() => {
    userPausedRef.current = true;
    engineRef.current?.pause();
    setIsPlaying(false);
    setWaitingForGesture(false);
  }, []);

  const selectTrack = useCallback(async (idx: number) => {
    const safeIdx = ((idx % AMBIENT_TRACKS.length) + AMBIENT_TRACKS.length) % AMBIENT_TRACKS.length;
    setTrackIdx(safeIdx);
    userPausedRef.current = false;
    const engine = engineRef.current;
    if (!engine) return;
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
    ensureAudibleLevel();
    engine.unlockFromGesture();
    const ok = await engine.start(AMBIENT_TRACKS[safeIdx]);
    if (ok) {
      setIsPlaying(true);
      setWaitingForGesture(false);
    }
  }, [ensureAudibleLevel]);

  const nextTrack = useCallback(() => {
    if (shuffle && AMBIENT_TRACKS.length > 1) {
      let next = Math.floor(Math.random() * AMBIENT_TRACKS.length);
      if (next === trackIdx) next = (trackIdx + 1) % AMBIENT_TRACKS.length;
      void selectTrack(next);
    } else {
      void selectTrack(trackIdx + 1);
    }
  }, [selectTrack, shuffle, trackIdx]);

  const prevTrack = useCallback(() => {
    void selectTrack(trackIdx - 1);
  }, [selectTrack, trackIdx]);

  // ---------------------------------------------------------------------------
  // Spotify OAuth & API helpers
  // ---------------------------------------------------------------------------
  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const refreshSpotifyStatus = useCallback(async () => {
    try {
      const resp = await fetch(resolveApiUrl('api/spotify/status'), {
        credentials: 'include',
      });
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      if (!resp.ok || !ct.includes('application/json')) {
        setSpotifyConfigured(false);
        setSpotifyConnected(false);
        return false;
      }
      const data = (await resp.json()) as {
        configured?: boolean;
        connected?: boolean;
        profile?: SpotifyProfileInfo | null;
      };
      setSpotifyConfigured(Boolean(data.configured));
      setSpotifyConnected(Boolean(data.connected));
      setSpotifyProfile(data.profile || null);
      return Boolean(data.connected);
    } catch {
      setSpotifyConfigured(false);
      setSpotifyConnected(false);
      return false;
    }
  }, []);

  const refreshSpotifyPlayer = useCallback(async () => {
    if (!spotifyConnected) return;
    try {
      const resp = await fetch(resolveApiUrl('api/spotify/player'), {
        credentials: 'include',
      });
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        playback?: SpotifyPlaybackInfo | null;
        devices?: SpotifyDeviceInfo[];
      };
      setSpotifyPlayback(data.playback || null);
      setSpotifyDevices(Array.isArray(data.devices) ? data.devices : []);
    } catch {
      // Ignore transient poll errors
    }
  }, [spotifyConnected]);

  useEffect(() => {
    void refreshSpotifyStatus();
  }, [refreshSpotifyStatus]);

  useEffect(() => {
    if (!spotifyConnected) {
      setSpotifyPlayback(null);
      setSpotifyDevices([]);
      return;
    }
    void refreshSpotifyPlayer();
    const id = window.setInterval(() => {
      void refreshSpotifyPlayer();
    }, 15_000);
    return () => window.clearInterval(id);
  }, [spotifyConnected, refreshSpotifyPlayer]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setSpotifyConnecting(false);
        setSpotifyError(null);
        void refreshSpotifyStatus().then((connected) => {
          if (connected) onToast('Spotify connected! Loading albums is ready.');
        });
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setSpotifyConnecting(false);
        setSpotifyError(event.data.error || 'Spotify sign-in failed.');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [onToast, refreshSpotifyStatus, stopPolling]);

  const connectSpotify = useCallback(async () => {
    setSpotifyError(null);
    setSpotifyConnecting(true);
    try {
      const resp = await fetch(resolveApiUrl('api/spotify/auth/url'), {
        credentials: 'include',
      });
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      if (!ct.includes('application/json')) {
        setSpotifyConnecting(false);
        setSpotifyError(
          'Spotify connection requires the live server backend. You can still use the built-in Spotify player & Relaxing Radio here!'
        );
        return;
      }
      const data = (await resp.json()) as { url?: string; error?: string; configured?: boolean };
      if (!resp.ok || !data.url) {
        if (data.configured === false) setSpotifyConfigured(false);
        setSpotifyConnecting(false);
        setSpotifyError(data.error || 'Could not start Spotify sign-in.');
        return;
      }

      const popup = window.open(data.url, 'spotify_oauth_popup', 'width=520,height=720');
      if (!popup) {
        setSpotifyConnecting(false);
        setSpotifyError('Please allow popups for this website to connect Spotify.');
        return;
      }
      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(() => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setSpotifyConnecting(false);
        void refreshSpotifyStatus();
      }, 500);
    } catch (err) {
      setSpotifyConnecting(false);
      setSpotifyError(err instanceof Error ? err.message : 'Spotify connection failed.');
    }
  }, [refreshSpotifyStatus, stopPolling]);

  const disconnectSpotify = useCallback(async () => {
    try {
      await fetch(resolveApiUrl('api/spotify/logout'), {
        method: 'POST',
        credentials: 'include',
      });
      setSpotifyConnected(false);
      setSpotifyProfile(null);
      setSpotifyPlayback(null);
      setSpotifyDevices([]);
      onToast('Spotify disconnected');
    } catch {
      onToast('Could not disconnect Spotify right now.');
    }
  }, [onToast]);

  const loadArtistAlbums = useCallback(
    async (artistQuery: string): Promise<LoadedArtistAlbums | null> => {
      const key = artistQuery.trim().toLowerCase();
      if (artistAlbumsMap[key]) return artistAlbumsMap[key];
      if (!spotifyConnected) return null;

      setLoadingArtistKey(key);
      try {
        const resp = await fetch(
          resolveApiUrl(`api/spotify/artist-albums?artist=${encodeURIComponent(artistQuery)}`),
          { credentials: 'include' }
        );
        if (!resp.ok) {
          const errData = (await resp.json().catch(() => ({}))) as { error?: string };
          onToast(errData.error || `Could not load albums for ${artistQuery}`);
          return null;
        }
        const data = (await resp.json()) as LoadedArtistAlbums;
        setArtistAlbumsMap((prev) => ({ ...prev, [key]: data }));
        return data;
      } catch {
        onToast(`Could not load albums for ${artistQuery}`);
        return null;
      } finally {
        setLoadingArtistKey((prev) => (prev === key ? null : prev));
      }
    },
    [artistAlbumsMap, onToast, spotifyConnected]
  );

  const loadAllFeaturedAlbums = useCallback(async (): Promise<SpotifyAlbumCard[]> => {
    if (!spotifyConnected) return [];
    setLoadingAllAlbums(true);
    try {
      const results = await Promise.all(
        FEATURED_ARTISTS.map((a) => loadArtistAlbums(a.query))
      );
      const combined = results.flatMap((r) => r?.albums || []);
      const shuffled = shuffleArray(combined);
      setShuffledAlbumQueue(shuffled);
      setQueueIndex(0);
      if (shuffled.length > 0) {
        onToast(`Loaded ${shuffled.length} albums & releases — shuffled!`);
      }
      return shuffled;
    } finally {
      setLoadingAllAlbums(false);
    }
  }, [loadArtistAlbums, onToast, spotifyConnected]);

  const playSpotifyContext = useCallback(
    async (contextUri: string, label?: string, forceShuffle = true) => {
      if (!spotifyConnected) return false;
      try {
        const resp = await fetch(resolveApiUrl('api/spotify/player/play'), {
          method: 'PUT',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contextUri, shuffle: forceShuffle }),
        });
        const data = (await resp.json().catch(() => ({}))) as { error?: string };
        if (!resp.ok) {
          onToast(data.error || 'Could not start Spotify playback on your device.');
          return false;
        }
        if (label) onToast(`Playing ${label} (Shuffle ON) on Spotify`);
        window.setTimeout(() => void refreshSpotifyPlayer(), 800);
        return true;
      } catch {
        onToast('Could not reach Spotify playback controls.');
        return false;
      }
    },
    [onToast, refreshSpotifyPlayer, spotifyConnected]
  );

  const controlSpotify = useCallback(
    async (action: 'play' | 'pause' | 'next' | 'previous') => {
      if (!spotifyConnected) return;
      const endpoint = `api/spotify/player/${action}`;
      const method = action === 'play' || action === 'pause' ? 'PUT' : 'POST';
      try {
        const resp = await fetch(resolveApiUrl(endpoint), {
          method,
          credentials: 'include',
          headers: action === 'play' ? { 'Content-Type': 'application/json' } : undefined,
          body: action === 'play' ? JSON.stringify({}) : undefined,
        });
        if (!resp.ok) {
          const data = (await resp.json().catch(() => ({}))) as { error?: string };
          onToast(data.error || 'Spotify playback control unavailable.');
          return;
        }
        window.setTimeout(() => void refreshSpotifyPlayer(), 600);
      } catch {
        onToast('Could not reach Spotify playback controls.');
      }
    },
    [onToast, refreshSpotifyPlayer, spotifyConnected]
  );

  const toggleSpotifyShuffle = useCallback(
    async (nextState: boolean) => {
      if (!spotifyConnected) return;
      try {
        const resp = await fetch(resolveApiUrl('api/spotify/player/shuffle'), {
          method: 'PUT',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state: nextState }),
        });
        if (resp.ok) {
          onToast(nextState ? 'Spotify Shuffle enabled' : 'Spotify Shuffle disabled');
          void refreshSpotifyPlayer();
        }
      } catch {
        // Ignore
      }
    },
    [onToast, refreshSpotifyPlayer, spotifyConnected]
  );

  const shufflePick = useCallback(async () => {
    if (spotifyConnected && shuffledAlbumQueue.length > 0) {
      const nextIdx = (queueIndex + 1) % shuffledAlbumQueue.length;
      setQueueIndex(nextIdx);
      const album = shuffledAlbumQueue[nextIdx];
      setEmbedTarget({
        kind: 'album',
        id: album.id,
        title: album.name,
        subtitle: `${album.artistName}${album.releaseDate ? ` · ${album.releaseDate.slice(0, 4)}` : ''}`,
      });
      if (spotifyDevices.some((d) => d.isActive)) {
        await playSpotifyContext(album.uri, `${album.artistName} — ${album.name}`, true);
      } else {
        onToast(`Shuffled to ${album.artistName} — ${album.name}`);
      }
      return;
    }

    const verified = FEATURED_ARTISTS.filter((a) => a.verifiedSpotifyArtistId);
    if (verified.length > 0) {
      const currentId = embedTarget?.id;
      const pool = verified.filter((a) => a.verifiedSpotifyArtistId !== currentId);
      const pick = pool[Math.floor(Math.random() * pool.length)] || verified[0];
      setEmbedTarget({
        kind: 'artist',
        id: pick.verifiedSpotifyArtistId!,
        title: pick.name,
        subtitle: pick.genre,
      });
      onToast(`Shuffled Spotify preview to ${pick.name}`);
    }
  }, [
    embedTarget?.id,
    onToast,
    playSpotifyContext,
    queueIndex,
    shuffledAlbumQueue,
    spotifyConnected,
    spotifyDevices,
  ]);

  const playHtmlFallback = useCallback(
    async (track: PlayableTrackCard, reqSeq?: number) => {
      if (reqSeq !== undefined && reqSeq !== playReqSeqRef.current) return;
      let resolvedPreviewUrl = track.previewUrl;
      if (!resolvedPreviewUrl) {
        try {
          const fallbackResp = await fetch(
            resolveApiUrl(
              `api/music/search?q=${encodeURIComponent(`${track.name} ${track.artistName}`)}`
            )
          );
          if (reqSeq !== undefined && reqSeq !== playReqSeqRef.current) return;
          if (fallbackResp.ok) {
            const fallbackData = (await fallbackResp.json()) as { tracks?: PlayableTrackCard[] };
            const match = (fallbackData.tracks || []).find((t) => Boolean(t.previewUrl));
            if (match?.previewUrl) {
              resolvedPreviewUrl = match.previewUrl;
            }
          }
        } catch {
          // Ignore fallback search failure
        }
      }

      if (reqSeq !== undefined && reqSeq !== playReqSeqRef.current) return;
      setPlaybackLoading(false);

      if (resolvedPreviewUrl && audioRef.current) {
        ensureAudibleLevel();
        const playableTrack =
          resolvedPreviewUrl === track.previewUrl
            ? track
            : { ...track, previewUrl: resolvedPreviewUrl };
        setCurrentPreviewTrack(playableTrack);
        setPreviewProgress(0);
        setPreviewDuration(30);
        audioRef.current.muted = false;
        audioRef.current.volume = Math.max(volumeRef.current > 0.02 ? volumeRef.current : 0.65, 0.05);
        audioRef.current.src = resolvedPreviewUrl;
        audioRef.current.load();
        try {
          await audioRef.current.play();
          onToast(`Playing "${track.name}" — ${track.artistName}`);
        } catch {
          setPreviewPlaying(false);
          onToast('Tap Play again to start audio on your speaker.');
        }
      } else if (track.source === 'spotify') {
        audioRef.current?.pause();
        setCurrentPreviewTrack(track);
        setPreviewPlaying(false);
        onToast(`Opened "${track.name}" in the Spotify Player below`);
      } else {
        onToast(`Could not load audio for "${track.name}"`);
      }
    },
    [ensureAudibleLevel, onToast]
  );

  const playHtmlFallbackRef = useRef(playHtmlFallback);
  playHtmlFallbackRef.current = playHtmlFallback;

  const playTrackPreview = useCallback(
    async (track: PlayableTrackCard, queue?: PlayableTrackCard[]) => {
      const reqSeq = ++playReqSeqRef.current;

      // Pause ambient synth and synchronously unlock mobile audio before any await
      engineRef.current?.pause();
      engineRef.current?.unlockFromGesture();
      userPausedRef.current = true;
      setIsPlaying(false);
      setWaitingForGesture(false);

      if (audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
      }
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.pauseVideo?.();
        } catch {
          // Ignore
        }
      }

      if (!track.previewUrl && audioRef.current) {
        try {
          audioRef.current.muted = false;
          audioRef.current.src =
            'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
          void audioRef.current.play().then(() => audioRef.current?.pause()).catch(() => undefined);
        } catch {
          // Ignore synchronous prime errors
        }
      }

      if (queue && queue.length > 0) {
        previewQueueRef.current = queue;
        setPreviewQueue(queue);
        const foundIdx = queue.findIndex((t) => t.id === track.id);
        previewIdxRef.current = foundIdx >= 0 ? foundIdx : 0;
      } else {
        previewQueueRef.current = [track];
        setPreviewQueue([track]);
        previewIdxRef.current = 0;
      }

      if (track.source === 'spotify') {
        setEmbedTarget({
          kind: 'track',
          id: track.id,
          title: track.name,
          subtitle: `${track.artistName}${track.albumName ? ` · ${track.albumName}` : ''}`,
        });
        if (spotifyConnected && spotifyDevices.some((d) => d.isActive) && track.uri) {
          try {
            const resp = await fetch(resolveApiUrl('api/spotify/player/play'), {
              method: 'PUT',
              credentials: 'include',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ trackUri: track.uri }),
            });
            if (reqSeq !== playReqSeqRef.current) return;
            if (resp.ok) {
              setFullSongVideoId(null);
              setPlaybackLoading(false);
              setCurrentPreviewTrack(track);
              onToast(`Playing "${track.name}" on Spotify`);
              window.setTimeout(() => void refreshSpotifyPlayer(), 700);
              return;
            }
          } catch {
            // Fall through to full-song YouTube / HTML5 preview
          }
        }
      }

      ensureAudibleLevel();
      const expectedSec = track.durationMs > 0 ? Math.round(track.durationMs / 1000) : 210;
      setCurrentPreviewTrack(track);
      setPreviewProgress(0);
      setPreviewDuration(expectedSec);
      setPreviewPlaying(false);
      setPlaybackLoading(true);
      void loadYouTubeIframeApi();

      try {
        const resp = await fetch(
          resolveApiUrl(
            `api/music/full-track?title=${encodeURIComponent(track.name)}&artist=${encodeURIComponent(
              track.artistName
            )}&durationMs=${encodeURIComponent(String(track.durationMs || 0))}`
          )
        );
        if (reqSeq !== playReqSeqRef.current) return;
        if (resp.ok) {
          const data = (await resp.json()) as {
            match?: { videoId?: string; durationSec?: number } | null;
          };
          const videoId = data.match?.videoId;
          if (videoId) {
            if (data.match?.durationSec && data.match.durationSec > 0) {
              setPreviewDuration(data.match.durationSec);
            }
            setFullSongVideoId(videoId);
            onToast(`Playing full song: "${track.name}" — ${track.artistName}`);
            return;
          }
        }
      } catch {
        // Fall through to HTML5 audio preview
      }

      if (reqSeq !== playReqSeqRef.current) return;
      setFullSongVideoId(null);
      await playHtmlFallback(track, reqSeq);
    },
    [ensureAudibleLevel, onToast, playHtmlFallback, refreshSpotifyPlayer, spotifyConnected, spotifyDevices]
  );

  const advanceQueueOnEndRef = useRef<() => void>(() => {});
  advanceQueueOnEndRef.current = () => {
    const queue = previewQueueRef.current;
    if (queue.length === 0) {
      setPreviewPlaying(false);
      return;
    }
    const nextIdx =
      shuffleRef.current && queue.length > 1
        ? (() => {
            let pick = Math.floor(Math.random() * queue.length);
            if (pick === previewIdxRef.current) pick = (pick + 1) % queue.length;
            return pick;
          })()
        : (previewIdxRef.current + 1) % queue.length;
    const nextTrack = queue[nextIdx];
    if (nextTrack) {
      void playTrackPreview(nextTrack, queue);
    }
  };

  // Mount & drive persistent YouTube IFrame Player whenever fullSongVideoId is active
  useEffect(() => {
    if (!fullSongVideoId) return;
    let cancelled = false;

    const mountAndPlay = async () => {
      const YT = await loadYouTubeIframeApi();
      if (cancelled) return;
      const host = ytHostRef.current;
      if (!YT?.Player || !host) {
        if (currentPreviewTrackRef.current) {
          setFullSongVideoId(null);
          void playHtmlFallbackRef.current(currentPreviewTrackRef.current);
        }
        return;
      }

      const existing = ytPlayerRef.current;
      const existingIframe = existing?.getIframe?.();
      if (existing && existingIframe && host.contains(existingIframe)) {
        try {
          if (mutedRef.current) existing.mute?.();
          else existing.unMute?.();
          existing.setVolume?.(Math.round(Math.max(0, Math.min(1, volumeRef.current)) * 100));
          existing.loadVideoById?.({ videoId: fullSongVideoId, startSeconds: 0 });
          existing.playVideo?.();
          return;
        } catch {
          // Recreate cleanly below
        }
      }

      if (existing) {
        try {
          existing.destroy?.();
        } catch {
          // Ignore
        }
        ytPlayerRef.current = null;
      }

      host.innerHTML = '';
      const targetEl = document.createElement('div');
      host.appendChild(targetEl);

      ytPlayerRef.current = new YT.Player(targetEl, {
        width: '100%',
        height: '100%',
        videoId: fullSongVideoId,
        playerVars: {
          autoplay: 1,
          playsinline: 1,
          controls: 1,
          enablejsapi: 1,
          rel: 0,
          modestbranding: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (ev) => {
            if (cancelled) return;
            try {
              if (mutedRef.current) ev.target.mute?.();
              else ev.target.unMute?.();
              ev.target.setVolume?.(Math.round(Math.max(0, Math.min(1, volumeRef.current)) * 100));
              const dur = ev.target.getDuration?.() || 0;
              if (dur > 0) setPreviewDuration(dur);
              ev.target.playVideo?.();
            } catch {
              // Ignore
            }
          },
          onStateChange: (ev) => {
            if (cancelled) return;
            if (ev.data === 1) {
              setPreviewPlaying(true);
              setPlaybackLoading(false);
              const dur = ev.target.getDuration?.() || 0;
              if (dur > 0) setPreviewDuration(dur);
            } else if (ev.data === 2) {
              setPreviewPlaying(false);
              setPlaybackLoading(false);
            } else if (ev.data === 3) {
              setPlaybackLoading(true);
            } else if (ev.data === 0) {
              setPreviewPlaying(false);
              setPlaybackLoading(false);
              advanceQueueOnEndRef.current();
            }
          },
          onError: () => {
            if (cancelled) return;
            setFullSongVideoId(null);
            setPlaybackLoading(false);
            if (currentPreviewTrackRef.current) {
              void playHtmlFallbackRef.current(currentPreviewTrackRef.current);
            }
          },
        },
      });
    };

    void mountAndPlay();

    return () => {
      cancelled = true;
    };
  }, [fullSongVideoId]);

  // Poll full-song progress while YouTube player is active until full track end
  useEffect(() => {
    if (!fullSongVideoId || !previewPlaying) return;
    const id = window.setInterval(() => {
      const yt = ytPlayerRef.current;
      if (!yt) return;
      try {
        const cur = yt.getCurrentTime?.();
        const dur = yt.getDuration?.();
        if (typeof cur === 'number' && Number.isFinite(cur) && cur >= 0) {
          setPreviewProgress(cur);
        }
        if (typeof dur === 'number' && Number.isFinite(dur) && dur > 0) {
          setPreviewDuration(dur);
        }
      } catch {
        // Ignore transient player polling error
      }
    }, 450);
    return () => window.clearInterval(id);
  }, [fullSongVideoId, previewPlaying]);

  // Clean up YouTube player on hook unmount
  useEffect(() => {
    return () => {
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy?.();
        } catch {
          // Ignore
        }
        ytPlayerRef.current = null;
      }
    };
  }, []);

  const togglePreviewPlay = useCallback(async () => {
    if (fullSongVideoId && ytPlayerRef.current) {
      if (previewPlaying) {
        ytPlayerRef.current.pauseVideo?.();
      } else {
        engineRef.current?.pause();
        userPausedRef.current = true;
        setIsPlaying(false);
        ensureAudibleLevel();
        ytPlayerRef.current.unMute?.();
        ytPlayerRef.current.setVolume?.(
          Math.round(Math.max(volume > 0.02 ? volume : 0.65, 0.05) * 100)
        );
        ytPlayerRef.current.playVideo?.();
      }
      return;
    }

    const audio = audioRef.current;
    if (!audio || !currentPreviewTrack?.previewUrl) return;
    if (audio.paused) {
      engineRef.current?.pause();
      userPausedRef.current = true;
      setIsPlaying(false);
      ensureAudibleLevel();
      audio.muted = false;
      audio.volume = Math.max(volume > 0.02 ? volume : 0.65, 0.05);
      await audio.play().catch(() => {
        onToast('Tap Play again to start audio on your speaker.');
      });
    } else {
      audio.pause();
    }
  }, [currentPreviewTrack, ensureAudibleLevel, fullSongVideoId, onToast, previewPlaying, volume]);

  const seekPreview = useCallback(
    (seconds: number) => {
      const clamped = Math.max(0, Math.min(previewDuration || 0, seconds));
      setPreviewProgress(clamped);
      if (fullSongVideoId && ytPlayerRef.current) {
        try {
          ytPlayerRef.current.seekTo?.(clamped, true);
        } catch {
          // Ignore
        }
        return;
      }
      if (audioRef.current) {
        audioRef.current.currentTime = clamped;
      }
    },
    [fullSongVideoId, previewDuration]
  );

  const stopPreview = useCallback(() => {
    playReqSeqRef.current += 1;
    if (ytPlayerRef.current) {
      try {
        ytPlayerRef.current.stopVideo?.();
        ytPlayerRef.current.destroy?.();
      } catch {
        // Ignore
      }
      ytPlayerRef.current = null;
    }
    if (ytHostRef.current) {
      ytHostRef.current.innerHTML = '';
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setFullSongVideoId(null);
    setPlaybackLoading(false);
    setPreviewPlaying(false);
    setPreviewProgress(0);
    setCurrentPreviewTrack(null);
  }, []);

  const skipPreview = useCallback(
    (dir: 1 | -1) => {
      const queue = previewQueueRef.current;
      if (queue.length === 0) return;
      const currentIdx = queue.findIndex((t) => t.id === currentPreviewTrack?.id);
      const nextIdx =
        shuffle && queue.length > 1 && dir === 1
          ? (() => {
              let pick = Math.floor(Math.random() * queue.length);
              if (pick === currentIdx) pick = (pick + 1) % queue.length;
              return pick;
            })()
          : (Math.max(currentIdx, 0) + dir + queue.length) % queue.length;
      const next = queue[nextIdx];
      if (next) void playTrackPreview(next, queue);
    },
    [currentPreviewTrack?.id, playTrackPreview, shuffle]
  );

  const loadPublicArtistAlbums = useCallback(
    async (artistQuery: string): Promise<CatalogAlbumCard[]> => {
      const key = artistQuery.trim().toLowerCase();
      if (publicAlbumsMap[key]) return publicAlbumsMap[key];
      setLoadingPublicArtistKey(key);
      try {
        const resp = await fetch(
          resolveApiUrl(`api/music/catalog?artist=${encodeURIComponent(artistQuery)}`)
        );
        if (!resp.ok) return [];
        const data = (await resp.json()) as { albums?: CatalogAlbumCard[] };
        const albums = Array.isArray(data.albums) ? data.albums : [];
        setPublicAlbumsMap((prev) => ({ ...prev, [key]: albums }));
        return albums;
      } catch {
        return [];
      } finally {
        setLoadingPublicArtistKey((prev) => (prev === key ? null : prev));
      }
    },
    [publicAlbumsMap]
  );

  const loadAlbumTracks = useCallback(
    async (albumId: string, source: 'spotify' | 'catalog'): Promise<PlayableTrackCard[]> => {
      const cacheKey = `${source}:${albumId}`;
      if (albumTracksMap[cacheKey]) return albumTracksMap[cacheKey];
      setLoadingAlbumTracksId(cacheKey);
      try {
        const url =
          source === 'spotify'
            ? resolveApiUrl(`api/spotify/albums/${encodeURIComponent(albumId)}/tracks`)
            : resolveApiUrl(`api/music/album-tracks?id=${encodeURIComponent(albumId)}`);
        const resp = await fetch(url, {
          credentials: source === 'spotify' ? 'include' : 'same-origin',
        });
        if (!resp.ok) {
          onToast('Could not load songs for this album right now.');
          return [];
        }
        const data = (await resp.json()) as { tracks?: PlayableTrackCard[] };
        const tracks = Array.isArray(data.tracks) ? data.tracks : [];
        setAlbumTracksMap((prev) => ({ ...prev, [cacheKey]: tracks }));
        return tracks;
      } catch {
        onToast('Could not load songs for this album right now.');
        return [];
      } finally {
        setLoadingAlbumTracksId((prev) => (prev === cacheKey ? null : prev));
      }
    },
    [albumTracksMap, onToast]
  );

  const loadSpotifySavedTracks = useCallback(async () => {
    if (!spotifyConnected) return;
    setLoadingSavedTracks(true);
    setSavedTracksError(null);
    try {
      const resp = await fetch(resolveApiUrl('api/spotify/saved-tracks?limit=50&offset=0'), {
        credentials: 'include',
      });
      const data = (await resp.json().catch(() => ({}))) as {
        tracks?: PlayableTrackCard[];
        total?: number;
        error?: string;
      };
      if (!resp.ok) {
        setSavedTracksError(data.error || 'Could not load your favorite songs from Spotify.');
        return;
      }
      setSpotifySavedTracks(Array.isArray(data.tracks) ? data.tracks : []);
      setSpotifySavedTotal(typeof data.total === 'number' ? data.total : 0);
    } catch {
      setSavedTracksError('Could not load your favorite songs from Spotify.');
    } finally {
      setLoadingSavedTracks(false);
    }
  }, [spotifyConnected]);

  const searchSongs = useCallback(
    async (query: string) => {
      const clean = query.trim();
      if (!clean) {
        setSearchResults([]);
        setSearchError(null);
        return;
      }
      setSearchLoading(true);
      setSearchError(null);
      try {
        const endpoint = spotifyConnected
          ? `api/spotify/search?q=${encodeURIComponent(clean)}`
          : `api/music/search?q=${encodeURIComponent(clean)}`;
        const resp = await fetch(resolveApiUrl(endpoint), {
          credentials: spotifyConnected ? 'include' : 'same-origin',
        });
        const data = (await resp.json().catch(() => ({}))) as {
          tracks?: PlayableTrackCard[];
          error?: string;
        };
        if (!resp.ok) {
          setSearchError(data.error || 'Song search failed.');
          setSearchResults([]);
          return;
        }
        setSearchResults(Array.isArray(data.tracks) ? data.tracks : []);
      } catch {
        setSearchError('Could not search songs right now.');
        setSearchResults([]);
      } finally {
        setSearchLoading(false);
      }
    },
    [spotifyConnected]
  );

  // Automatically fetch Spotify Favorites once connected
  useEffect(() => {
    if (spotifyConnected) {
      void loadSpotifySavedTracks();
    } else {
      setSpotifySavedTracks([]);
      setSpotifySavedTotal(0);
      setSavedTracksError(null);
    }
  }, [spotifyConnected, loadSpotifySavedTracks]);

  return {
    // Relaxing ambient radio
    ambientTracks: AMBIENT_TRACKS,
    currentTrack,
    trackIdx,
    isPlaying,
    autoPlay,
    waitingForGesture,
    volume,
    muted,
    rainEnabled,
    shuffle,
    setAutoPlay,
    setVolume,
    setMuted,
    setRainEnabled,
    setShuffle,
    togglePlay,
    pauseAmbient,
    selectTrack,
    nextTrack,
    prevTrack,

    // Full-song playback player + HTML5 fallback + catalog/tracklists
    ytHostRef,
    fullSongVideoId,
    playbackLoading,
    currentPreviewTrack,
    previewPlaying,
    previewProgress,
    previewDuration,
    previewQueue,
    playTrackPreview,
    togglePreviewPlay,
    seekPreview,
    stopPreview,
    skipPreview,
    publicAlbumsMap,
    loadingPublicArtistKey,
    albumTracksMap,
    loadingAlbumTracksId,
    loadPublicArtistAlbums,
    loadAlbumTracks,

    // Spotify OAuth, favorites, search & catalog
    spotifyConfigured,
    spotifyConnected,
    spotifyConnecting,
    spotifyError,
    spotifyProfile,
    spotifyPlayback,
    spotifyDevices,
    artistAlbumsMap,
    loadingArtistKey,
    loadingAllAlbums,
    shuffledAlbumQueue,
    queueIndex,
    spotifySavedTracks,
    spotifySavedTotal,
    loadingSavedTracks,
    savedTracksError,
    loadSpotifySavedTracks,
    searchResults,
    searchLoading,
    searchError,
    searchSongs,
    embedTarget,
    setEmbedTarget,
    connectSpotify,
    disconnectSpotify,
    loadArtistAlbums,
    loadAllFeaturedAlbums,
    playSpotifyContext,
    controlSpotify,
    toggleSpotifyShuffle,
    shufflePick,
  };
}

export type MusicPlayerController = ReturnType<typeof useMusicPlayer>;
