import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  CloudRain,
  Disc3,
  ExternalLink,
  Headphones,
  Heart,
  Loader2,
  LogOut,
  Music2,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  FEATURED_ARTISTS,
  formatDurationMs,
  shuffleArray,
  spotifyArtistSearchUrl,
  spotifyEmbedUrl,
  VERIFIED_SPOTIFY_ALBUMS,
  type CatalogAlbumCard,
  type FeaturedArtistEntry,
  type PlayableTrackCard,
  type SpotifyAlbumCard,
} from '../data/musicCatalog';
import type { MusicPlayerController } from '../hooks/useMusicPlayer';

export type MusicStudioTab = 'radio' | 'spotify' | 'favorites' | 'search';

type UnifiedAlbum = (SpotifyAlbumCard & { source: 'spotify' }) | CatalogAlbumCard;

interface MiniMusicBarProps {
  player: MusicPlayerController;
  selectionMode: boolean;
  onOpenStudio: (tab?: 'radio' | 'spotify') => void;
}

function formatPlaybackSec(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

export function MiniMusicBar({ player, selectionMode, onOpenStudio }: MiniMusicBarProps) {
  const bottomClass = selectionMode ? 'bottom-28 sm:bottom-24' : 'bottom-4';
  const spotifyTrack = player.spotifyPlayback?.isPlaying ? player.spotifyPlayback.track : null;
  const previewTrack = player.currentPreviewTrack;
  const hasSeekableTrack = Boolean(
    previewTrack && (player.fullSongVideoId || previewTrack.previewUrl)
  );
  const progressMax = Math.max(1, Math.round(player.previewDuration || 1));
  const progressVal = Math.min(Math.round(player.previewProgress || 0), progressMax);
  const progressPct = hasSeekableTrack ? Math.min(100, Math.max(0, (progressVal / progressMax) * 100)) : 0;

  const isAnyPlaying = Boolean(spotifyTrack || player.previewPlaying || player.isPlaying);
  const displayTitle = spotifyTrack
    ? spotifyTrack.name
    : previewTrack
    ? previewTrack.name
    : player.currentTrack.title;
  const timeText =
    previewTrack && player.previewDuration > 0
      ? `${formatPlaybackSec(player.previewProgress)} / ${formatPlaybackSec(
          player.previewDuration
        )}`
      : '';
  const displaySub = spotifyTrack
    ? spotifyTrack.artist
    : previewTrack
    ? player.playbackLoading
      ? `${previewTrack.artistName} · Loading full song…`
      : player.needsUserTap && !player.previewPlaying
      ? `${previewTrack.artistName} · Tap Play to start`
      : `${previewTrack.artistName}${timeText ? ` · ${timeText}` : ''}${
          player.fullSongVideoId
            ? ' · Full'
            : player.playbackMode === 'preview'
            ? ' · 30s'
            : player.previewPlaying
            ? ''
            : ' · Paused'
        }`
    : player.waitingForGesture && player.autoPlay
    ? 'Tap anywhere to auto-play'
    : player.isPlaying
    ? `${player.currentTrack.vibe} · Shuffle`
    : 'Paused · Relaxing Studio';

  const barBottomStyle = selectionMode
    ? undefined
    : { bottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' };

  const videoBottomStyle = selectionMode
    ? undefined
    : { bottom: 'calc(5rem + env(safe-area-inset-bottom, 0px))' };

  return (
    <>
      {/* Persistent valid-dimension (>= 200x112px) YouTube full-song host so Android/Huawei/macOS/Windows never auto-pause audio */}
      <div
        style={player.fullSongVideoId ? videoBottomStyle : undefined}
        className={
          player.fullSongVideoId
            ? player.videoExpanded
              ? `fixed left-2.5 z-30 w-[224px] overflow-hidden rounded-lg border-[1.5px] border-[#23201b] bg-[#121317] shadow-[3px_3px_0_rgba(24,23,21,0.3)] dark:border-[#eab347]/70 dark:shadow-[0_4px_0_#060709] sm:left-4 ${
                  selectionMode ? 'bottom-44 sm:bottom-40' : ''
                }`
              : 'pointer-events-none fixed left-2 bottom-20 z-0 h-[112px] w-[200px] opacity-0'
            : 'hidden'
        }
        aria-hidden={!player.videoExpanded}
      >
        {player.fullSongVideoId && player.videoExpanded && (
          <div className="flex items-center justify-between gap-2 border-b border-[#2c303a] bg-[#1a1d23] px-2 py-1 text-[10px] font-mono text-[#e6e1d6]">
            <span className="truncate font-semibold text-[#eab347]">
              Full Song{timeText ? ` · ${timeText}` : ''}
            </span>
            <button
              type="button"
              onClick={() => player.setVideoExpanded(false)}
              aria-label="Hide mini video and keep audio playing"
              title="Audio-only mode"
              className="rounded-sm p-0.5 text-[#b5afa2] transition hover:bg-[#2a2f3a] hover:text-white"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        <div
          ref={player.ytHostRef}
          className={
            player.fullSongVideoId
              ? player.videoExpanded
                ? 'h-[126px] w-[224px] bg-black'
                : 'h-[112px] w-[200px]'
              : 'hidden'
          }
        />
      </div>

      <div
        style={barBottomStyle}
        className={`fixed left-2.5 right-2.5 z-30 overflow-hidden rounded-lg border-[1.5px] border-[#23201b] bg-[#f7f3ea]/95 shadow-[3px_3px_0_rgba(24,23,21,0.28)] backdrop-blur-xs transition-all dark:border-[#eab347]/65 dark:bg-[#17191e]/95 dark:shadow-[0_3px_0_#060709] sm:left-4 sm:right-auto sm:w-auto sm:min-w-[330px] sm:max-w-[calc(100vw-2rem)] ${
          selectionMode ? bottomClass : ''
        }`}
        role="region"
        aria-label="Background music player"
      >
        {/* Interactive full-song progress scrubber along the top edge */}
        {hasSeekableTrack && (
          <div className="relative h-1.5 w-full bg-[#dfd7c5] dark:bg-[#262a33]">
            <div
              className="pointer-events-none h-full bg-[#8f5b06] transition-[width] duration-300 dark:bg-[#eab347]"
              style={{ width: `${progressPct}%` }}
            />
            <input
              type="range"
              min={0}
              max={progressMax}
              value={progressVal}
              onChange={(e) => player.seekPreview(Number(e.target.value))}
              aria-label="Seek full song position"
              className="absolute inset-0 h-3 w-full -translate-y-[3px] cursor-pointer opacity-0"
            />
          </div>
        )}

        <div className="flex items-center gap-1 px-2 py-1.5 sm:gap-1.5 sm:px-2.5">
          {previewTrack && player.previewQueue.length > 1 && (
            <button
              type="button"
              onClick={() => player.skipPreview(-1)}
              aria-label="Previous song"
              title="Previous song"
              className="hidden h-7 w-7 shrink-0 place-items-center rounded-md text-[#454038] transition hover:bg-[#e5ddcc] hover:text-[#181715] dark:text-[#b5afa2] dark:hover:bg-[#262a33] dark:hover:text-[#eab347] min-[380px]:grid"
            >
              <SkipBack className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (spotifyTrack) {
                void player.controlSpotify('pause');
              } else if (previewTrack && (player.fullSongVideoId || previewTrack.previewUrl)) {
                void player.togglePreviewPlay();
              } else {
                void player.togglePlay();
              }
            }}
            aria-label={isAnyPlaying ? 'Pause music' : 'Play music'}
            className={`grid h-8 w-8 shrink-0 place-items-center rounded-md border border-[#181715] bg-[#181715] text-[#f4c96b] transition hover:bg-[#2a2722] dark:border-[#eab347] dark:bg-[#eab347] dark:text-[#141311] ${
              player.needsUserTap && !player.previewPlaying ? 'ring-2 ring-[#eab347]' : ''
            }`}
          >
            {player.playbackLoading && previewTrack ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : isAnyPlaying ? (
              <Pause className="h-3.5 w-3.5" />
            ) : (
              <Play className="h-3.5 w-3.5 translate-x-[0.5px]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onOpenStudio(spotifyTrack || previewTrack ? 'spotify' : 'radio')}
            className="min-w-0 flex-1 text-left sm:flex-initial sm:max-w-[220px]"
            title="Open Music & Spotify Studio"
          >
            <div className="truncate font-display text-xs font-bold leading-tight text-[#181715] dark:text-[#f0ece2]">
              {displayTitle}
            </div>
            <div className="truncate font-mono text-[10px] text-[#575147] dark:text-[#a39d91]">
              {displaySub}
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              if (spotifyTrack) {
                void player.controlSpotify('next');
              } else if (previewTrack && player.previewQueue.length > 1) {
                player.skipPreview(1);
              } else {
                player.nextTrack();
              }
            }}
            aria-label={previewTrack ? 'Next song' : 'Shuffle next track'}
            title={previewTrack ? 'Next song' : 'Next / Shuffle'}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-[#454038] transition hover:bg-[#e5ddcc] hover:text-[#181715] dark:text-[#b5afa2] dark:hover:bg-[#262a33] dark:hover:text-[#eab347]"
          >
            {previewTrack && player.previewQueue.length > 1 ? (
              <SkipForward className="h-3.5 w-3.5" />
            ) : (
              <Shuffle className="h-3.5 w-3.5" />
            )}
          </button>

          {player.fullSongVideoId && (
            <button
              type="button"
              onClick={() => player.setVideoExpanded((v) => !v)}
              aria-label={player.videoExpanded ? 'Hide mini video' : 'Show mini video'}
              title={player.videoExpanded ? 'Hide video (keep audio)' : 'Show mini video'}
              className={`grid h-7 w-7 shrink-0 place-items-center rounded-md transition ${
                player.videoExpanded
                  ? 'bg-[#f2e4c2] text-[#5a3700] dark:bg-[#2b2415] dark:text-[#eab347]'
                  : 'text-[#454038] hover:bg-[#e5ddcc] dark:text-[#b5afa2] dark:hover:bg-[#262a33]'
              }`}
            >
              <Video className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => player.setMuted(!player.muted)}
            aria-label={player.muted ? 'Unmute music' : 'Mute music'}
            title={player.muted ? 'Unmute' : 'Mute'}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-[#454038] transition hover:bg-[#e5ddcc] hover:text-[#181715] dark:text-[#b5afa2] dark:hover:bg-[#262a33] dark:hover:text-[#eab347]"
          >
            {player.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => onOpenStudio('spotify')}
            className="shrink-0 rounded-md border border-[#8f5b06]/40 bg-[#f2e4c2] px-2 py-1 font-mono text-[10px] font-semibold text-[#5a3700] transition hover:border-[#8f5b06] dark:border-[#eab347]/45 dark:bg-[#272011] dark:text-[#f4c96b]"
            title="Open Spotify artists, favorites & search"
          >
            {player.spotifyConnected ? 'Spotify' : 'Songs'}
          </button>
        </div>
      </div>
    </>
  );
}

interface MusicStudioModalProps {
  open: boolean;
  initialTab: 'radio' | 'spotify';
  player: MusicPlayerController;
  onClose: () => void;
}

function SongListRows({
  tracks,
  player,
  emptyLabel,
}: {
  tracks: PlayableTrackCard[];
  player: MusicPlayerController;
  emptyLabel: string;
}) {
  if (tracks.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-[#23201b]/25 py-8 text-center text-xs text-[#575147] dark:border-[#31353e] dark:text-[#a39d91]">
        {emptyLabel}
      </div>
    );
  }

  return (
    <div className="divide-y divide-[#23201b]/12 overflow-hidden rounded-lg border border-[#23201b]/20 bg-[#fbf8f2] dark:divide-[#2c3038] dark:border-[#2f333c] dark:bg-[#131519]">
      {tracks.map((track, idx) => {
        const isCurrent = player.currentPreviewTrack?.id === track.id;
        const isPlayingThis = isCurrent && player.previewPlaying;
        return (
          <div
            key={`${track.source}-${track.id}-${idx}`}
            className={`flex items-center gap-3 px-3 py-2.5 transition ${
              isCurrent
                ? 'bg-[#efe7d5] dark:bg-[#242015]'
                : 'hover:bg-[#f2ece0] dark:hover:bg-[#1b1f26]'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                if (isPlayingThis) {
                  void player.togglePreviewPlay();
                } else {
                  void player.playTrackPreview(track, tracks);
                }
              }}
              aria-label={isPlayingThis ? `Pause ${track.name}` : `Play ${track.name}`}
              className={`grid h-8 w-8 shrink-0 place-items-center rounded-md border transition ${
                isCurrent
                  ? 'border-[#181715] bg-[#eab347] text-[#141311]'
                  : 'border-[#23201b]/25 bg-[#f4efe3] text-[#181715] hover:border-[#8f5b06] hover:bg-[#f4c96b] dark:border-[#3a3f4a] dark:bg-[#20232a] dark:text-[#f0ece2]'
              }`}
            >
              {isPlayingThis ? (
                <Pause className="h-3.5 w-3.5" />
              ) : (
                <Play className="ml-0.5 h-3.5 w-3.5" />
              )}
            </button>

            {track.image ? (
              <img
                src={track.image}
                alt={track.albumName || track.name}
                loading="lazy"
                referrerPolicy="no-referrer"
                className="h-9 w-9 shrink-0 rounded-sm object-cover"
              />
            ) : (
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-sm bg-[#24272f] text-[#eab347]">
                <Music2 className="h-4 w-4" />
              </span>
            )}

            <button
              type="button"
              onClick={() => {
                if (isPlayingThis) {
                  void player.togglePreviewPlay();
                } else {
                  void player.playTrackPreview(track, tracks);
                }
              }}
              className="min-w-0 flex-1 text-left"
            >
              <div className="truncate text-xs font-bold text-[#181715] dark:text-[#f0ece2]">
                {track.name}
              </div>
              <div className="truncate text-[11px] text-[#575147] dark:text-[#a39d91]">
                {track.artistName}
                {track.albumName ? ` · ${track.albumName}` : ''}
              </div>
            </button>

            <span className="shrink-0 font-mono text-[10px] text-[#6d665b] dark:text-[#8f897d]">
              {formatDurationMs(track.durationMs)}
            </span>

            {track.externalUrl && (
              <a
                href={track.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={track.source === 'spotify' ? 'Open on Spotify' : 'Open song link'}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-[#575147] hover:bg-[#e5ddcc] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#262a33] dark:hover:text-[#eab347]"
              >
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function MusicStudioModal({
  open,
  initialTab,
  player,
  onClose,
}: MusicStudioModalProps) {
  const [tab, setTab] = useState<MusicStudioTab>(initialTab);
  const [selectedArtistKey, setSelectedArtistKey] = useState<string>('december-avenue');
  const [albumTypeFilter, setAlbumTypeFilter] = useState<'all' | 'album' | 'single'>('all');
  const [activeAlbum, setActiveAlbum] = useState<UnifiedAlbum | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [showSpotifyEmbed, setShowSpotifyEmbed] = useState(true);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Pre-load the selected artist's real albums & first full album's songs so playable songs appear immediately!
  useEffect(() => {
    if (!open || tab !== 'spotify') return;
    const artist = FEATURED_ARTISTS.find((a) => a.id === selectedArtistKey);
    if (!artist) return;

    const key = artist.query.toLowerCase();
    const existingSpotify = player.artistAlbumsMap[key];
    const existingPublic = player.publicAlbumsMap[key];

    if (player.spotifyConnected) {
      if (!existingSpotify) {
        void player.loadArtistAlbums(artist.query).then((loaded) => {
          const first = loaded?.albums?.[0];
          if (first) {
            setActiveAlbum({ ...first, source: 'spotify' });
            void player.loadAlbumTracks(first.id, 'spotify');
          }
        });
      }
      return;
    }

    if (!existingPublic) {
      void player.loadPublicArtistAlbums(artist.query).then((albums) => {
        const first = albums[0];
        if (first) {
          setActiveAlbum(first);
          void player.loadAlbumTracks(first.id, 'catalog');
        }
      });
    } else if (existingPublic.length > 0 && !activeAlbum) {
      const first = existingPublic[0];
      setActiveAlbum(first);
      void player.loadAlbumTracks(first.id, 'catalog');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tab, selectedArtistKey, player.spotifyConnected]);

  const handleSelectArtist = async (artist: FeaturedArtistEntry) => {
    setSelectedArtistKey(artist.id);
    if (player.spotifyConnected) {
      const loaded = await player.loadArtistAlbums(artist.query);
      if (loaded?.artistId) {
        player.setEmbedTarget({
          kind: 'artist',
          id: loaded.artistId,
          title: loaded.artistName,
          subtitle: artist.genre,
        });
      }
      const first = loaded?.albums?.[0];
      if (first) {
        setActiveAlbum({ ...first, source: 'spotify' });
        await player.loadAlbumTracks(first.id, 'spotify');
      }
      return;
    }

    if (artist.verifiedSpotifyArtistId) {
      player.setEmbedTarget({
        kind: 'artist',
        id: artist.verifiedSpotifyArtistId,
        title: artist.name,
        subtitle: artist.genre,
      });
    }

    const albums = await player.loadPublicArtistAlbums(artist.query);
    const first = albums[0];
    if (first) {
      setActiveAlbum(first);
      await player.loadAlbumTracks(first.id, 'catalog');
    } else {
      setActiveAlbum(null);
    }
  };

  const handleOpenAlbum = async (album: UnifiedAlbum) => {
    setActiveAlbum(album);
    if (album.source === 'spotify') {
      player.setEmbedTarget({
        kind: 'album',
        id: album.id,
        title: album.name,
        subtitle: `${album.artistName}${album.releaseDate ? ` · ${album.releaseDate.slice(0, 4)}` : ''}`,
      });
      await player.loadAlbumTracks(album.id, 'spotify');
    } else {
      await player.loadAlbumTracks(album.id, 'catalog');
    }
  };

  const handlePlayAllInAlbum = async (album: UnifiedAlbum, shuffleFirst = false) => {
    const cacheKey = `${album.source}:${album.id}`;
    const tracks =
      player.albumTracksMap[cacheKey] ||
      (await player.loadAlbumTracks(album.id, album.source));

    if (album.source === 'spotify' && player.spotifyConnected && player.spotifyDevices.some((d) => d.isActive)) {
      await player.playSpotifyContext(album.uri, `${album.artistName} — ${album.name}`, shuffleFirst);
      return;
    }

    if (tracks.length === 0) {
      if (album.source === 'spotify') {
        player.setEmbedTarget({
          kind: 'album',
          id: album.id,
          title: album.name,
          subtitle: album.artistName,
        });
      }
      return;
    }
    const queue = shuffleFirst ? shuffleArray(tracks) : tracks;
    await player.playTrackPreview(queue[0], queue);
  };

  const handleShuffleAllArtists = async () => {
    if (player.spotifyConnected) {
      const queue =
        player.shuffledAlbumQueue.length > 0
          ? player.shuffledAlbumQueue
          : await player.loadAllFeaturedAlbums();
      if (queue.length > 0) {
        const pick = queue[Math.floor(Math.random() * queue.length)];
        await handleOpenAlbum({ ...pick, source: 'spotify' });
        await handlePlayAllInAlbum({ ...pick, source: 'spotify' }, true);
        return;
      }
    }

    const randomArtist = FEATURED_ARTISTS[Math.floor(Math.random() * FEATURED_ARTISTS.length)];
    setSelectedArtistKey(randomArtist.id);
    const albums = await player.loadPublicArtistAlbums(randomArtist.query);
    if (albums.length > 0) {
      const pick = albums[Math.floor(Math.random() * albums.length)];
      await handleOpenAlbum(pick);
      await handlePlayAllInAlbum(pick, true);
    } else {
      await player.shufflePick();
    }
  };

  const visibleAlbums: UnifiedAlbum[] = useMemo(() => {
    let base: UnifiedAlbum[] = [];
    if (selectedArtistKey === 'all') {
      const spotifyAll = Object.values(player.artistAlbumsMap)
        .flatMap((entry) => entry.albums)
        .map((a) => ({ ...a, source: 'spotify' as const }));
      const publicAll = Object.values(player.publicAlbumsMap).flat();
      base = player.spotifyConnected && spotifyAll.length > 0 ? spotifyAll : publicAll;
    } else {
      const artist = FEATURED_ARTISTS.find((a) => a.id === selectedArtistKey);
      const key = artist?.query.toLowerCase() || '';
      const spotifyLoaded = player.artistAlbumsMap[key]?.albums;
      if (player.spotifyConnected && spotifyLoaded) {
        base = spotifyLoaded.map((a) => ({ ...a, source: 'spotify' as const }));
      } else {
        base = player.publicAlbumsMap[key] || [];
      }
    }
    if (albumTypeFilter === 'all') return base;
    if (albumTypeFilter === 'album') return base.filter((a) => a.albumType === 'album');
    return base.filter((a) => a.albumType === 'single');
  }, [
    albumTypeFilter,
    player.artistAlbumsMap,
    player.publicAlbumsMap,
    player.spotifyConnected,
    selectedArtistKey,
  ]);

  if (!open) return null;

  const activeAlbumTracksKey = activeAlbum ? `${activeAlbum.source}:${activeAlbum.id}` : '';
  const activeAlbumTracks = activeAlbumTracksKey
    ? player.albumTracksMap[activeAlbumTracksKey] || []
    : [];
  const isLoadingActiveAlbumTracks = Boolean(
    activeAlbumTracksKey && player.loadingAlbumTracksId === activeAlbumTracksKey
  );

  const selectedArtistEntry = FEATURED_ARTISTS.find((a) => a.id === selectedArtistKey);
  const isLoadingSelectedArtist = Boolean(
    selectedArtistEntry &&
      (player.loadingArtistKey === selectedArtistEntry.query.toLowerCase() ||
        player.loadingPublicArtistKey === selectedArtistEntry.query.toLowerCase())
  );

  const callbackUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '';

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-2 backdrop-blur-xs sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Background Music and Spotify Studio"
        className="ios-card flex max-h-[92vh] max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden"
      >
        {/* Window Chrome Header */}
        <div className="retro-chrome-bar shrink-0 flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <span className="retro-pip-accent" />
            <span className="retro-pip" />
            <span className="retro-pip" />
            <span className="ml-1 font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
              Studyspace · Music, Albums, Favorites &amp; Spotify
            </span>
          </div>
          <button
            type="button"
            aria-label="Close Music Studio"
            onClick={onClose}
            className="rounded-md p-1 text-[#575147] transition hover:bg-[#d8cfc0] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#262a33] dark:hover:text-[#f0ece2]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Title & Tabs */}
        <div className="ios-line shrink-0 flex flex-wrap items-center justify-between gap-3 border-b bg-[#f4efe3] px-5 py-3.5 dark:bg-[#16181d]">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md border-[1.5px] border-[#181715] bg-[#181715] text-[#f4c96b] dark:border-[#eab347] dark:bg-[#eab347] dark:text-[#141311]">
              <Headphones className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight text-[#181715] dark:text-[#f0ece2]">
                Study Music Lounge
              </h2>
              <p className="text-xs text-[#575147] dark:text-[#a39d91]">
                Tap any album to load its songs and play immediately, or connect Spotify for Favorites &amp; full search.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['radio', 'Radio', Disc3],
                ['spotify', 'Albums (10)', Music2],
                ['favorites', 'Favorites', Heart],
                ['search', 'Search', Search],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  tab === key
                    ? 'border-[1.5px] border-[#181715] bg-[#181715] text-[#f4c96b] dark:border-[#eab347] dark:bg-[#eab347] dark:text-[#141311]'
                    : 'border border-[#23201b]/20 bg-[#fbf8f2] text-[#3f3a32] hover:bg-[#ebe4d4] dark:border-[#323640] dark:bg-[#202329] dark:text-[#cfc8bb]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
                {key === 'favorites' && player.spotifySavedTracks.length > 0 && (
                  <span className="font-mono text-[10px] opacity-80">
                    ({player.spotifySavedTracks.length})
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Sticky Now-Playing Bar when a song is loaded */}
        {player.currentPreviewTrack && (
          <div className="shrink-0 border-b border-[#2c303a] bg-[#15171c] px-5 py-2.5 text-[#f0ece2]">
            <div className="flex flex-wrap items-center gap-3">
              {player.currentPreviewTrack.image ? (
                <img
                  src={player.currentPreviewTrack.image}
                  alt={player.currentPreviewTrack.name}
                  referrerPolicy="no-referrer"
                  className="h-10 w-10 shrink-0 rounded-sm object-cover"
                />
              ) : (
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-sm bg-[#232730] text-[#eab347]">
                  <Music2 className="h-4 w-4" />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate font-display text-sm font-bold">
                  {player.currentPreviewTrack.name}
                </div>
                <div className="truncate font-mono text-[10px] text-[#b5afa2]">
                  {player.currentPreviewTrack.artistName}
                  {player.currentPreviewTrack.albumName
                    ? ` · ${player.currentPreviewTrack.albumName}`
                    : ''}
                  {player.playbackLoading
                    ? ' · Loading full song…'
                    : player.needsUserTap && !player.previewPlaying
                    ? ' · Tap Play to start audio'
                    : player.fullSongVideoId
                    ? ` · Full song (${formatPlaybackSec(player.previewDuration)})`
                    : player.currentPreviewTrack.previewUrl
                    ? ' · 30s Preview fallback'
                    : ' · Spotify player'}
                </div>
                {(player.fullSongVideoId || player.currentPreviewTrack.previewUrl) && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="w-9 font-mono text-[10px] text-[#b5afa2]">
                      {formatPlaybackSec(player.previewProgress)}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, Math.round(player.previewDuration))}
                      value={Math.min(
                        Math.round(player.previewProgress),
                        Math.max(1, Math.round(player.previewDuration))
                      )}
                      onChange={(e) => player.seekPreview(Number(e.target.value))}
                      aria-label="Seek song position"
                      className="h-1 flex-1 cursor-pointer accent-[#eab347]"
                    />
                    <span className="w-9 text-right font-mono text-[10px] text-[#b5afa2]">
                      {formatPlaybackSec(player.previewDuration)}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {!player.fullSongVideoId && player.playbackMode === 'preview' && (
                  <button
                    type="button"
                    onClick={() => void player.retryFullSong()}
                    className="rounded-md border border-[#eab347]/50 bg-[#272011] px-2 py-1 font-mono text-[10px] font-semibold text-[#f4c96b] hover:bg-[#332a17]"
                  >
                    Retry Full
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => player.setShuffle(!player.shuffle)}
                  aria-label={player.shuffle ? 'Disable shuffle' : 'Enable shuffle'}
                  title={player.shuffle ? 'Shuffle ON' : 'Shuffle OFF'}
                  className={`grid h-8 w-8 place-items-center rounded-md border transition ${
                    player.shuffle
                      ? 'border-[#eab347] bg-[#2a2212] text-[#f4c96b]'
                      : 'border-[#3a3f4a] bg-[#20232a] text-[#b5afa2] hover:border-[#eab347]'
                  }`}
                >
                  <Shuffle className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={player.cycleRepeatMode}
                  aria-label={`Repeat mode: ${player.repeatMode}`}
                  title={
                    player.repeatMode === 'one'
                      ? 'Repeat this full song'
                      : player.repeatMode === 'all'
                      ? 'Repeat queue'
                      : 'Repeat OFF'
                  }
                  className={`grid h-8 w-8 place-items-center rounded-md border transition ${
                    player.repeatMode !== 'off'
                      ? 'border-[#eab347] bg-[#2a2212] text-[#f4c96b]'
                      : 'border-[#3a3f4a] bg-[#20232a] text-[#b5afa2] hover:border-[#eab347]'
                  }`}
                >
                  {player.repeatMode === 'one' ? (
                    <Repeat1 className="h-3.5 w-3.5" />
                  ) : (
                    <Repeat className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => player.skipPreview(-1)}
                  aria-label="Previous song"
                  className="grid h-8 w-8 place-items-center rounded-md border border-[#3a3f4a] bg-[#20232a] hover:border-[#eab347]"
                >
                  <SkipBack className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void player.togglePreviewPlay()}
                  disabled={!player.fullSongVideoId && !player.currentPreviewTrack.previewUrl}
                  aria-label={player.previewPlaying ? 'Pause song' : 'Play song'}
                  className={`grid h-9 w-9 place-items-center rounded-md bg-[#eab347] text-[#141311] disabled:opacity-45 ${
                    player.needsUserTap && !player.previewPlaying ? 'ring-2 ring-[#f4c96b]' : ''
                  }`}
                >
                  {player.playbackLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : player.previewPlaying ? (
                    <Pause className="h-4 w-4" />
                  ) : (
                    <Play className="ml-0.5 h-4 w-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => player.skipPreview(1)}
                  aria-label="Next song"
                  className="grid h-8 w-8 place-items-center rounded-md border border-[#3a3f4a] bg-[#20232a] hover:border-[#eab347]"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => player.stopPreview()}
                  aria-label="Stop song"
                  className="rounded-md px-2 py-1 font-mono text-[10px] text-[#b5afa2] hover:bg-[#232730]"
                >
                  Stop
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'radio' && (
            <div className="space-y-5">
              <div className="retro-card-dark p-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] font-medium text-[#eab347]">
                      {player.isPlaying
                        ? 'Now playing · Offline Web Audio Synth'
                        : player.waitingForGesture && player.autoPlay
                        ? 'Auto-play armed · Click Play or anywhere'
                        : 'Paused · Ready to relax'}
                    </div>
                    <h3 className="mt-1 font-display text-2xl font-bold text-[#f4f0e6]">
                      {player.currentTrack.title}
                    </h3>
                    <p className="mt-1 text-xs text-[#b5afa2]">
                      {player.currentTrack.subtitle}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={player.prevTrack}
                      aria-label="Previous soundscape"
                      className="grid h-10 w-10 place-items-center rounded-md border border-[#3a3f4a] bg-[#20232a] text-[#f0ece2] transition hover:border-[#eab347]"
                    >
                      <SkipBack className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void player.togglePlay()}
                      aria-label={player.isPlaying ? 'Pause' : 'Play'}
                      className="grid h-12 w-12 place-items-center rounded-md border border-[#f4c96b]/60 bg-[#eab347] text-[#141311] shadow-[0_2px_0_#6d4c0e] transition hover:brightness-105"
                    >
                      {player.isPlaying ? (
                        <Pause className="h-5 w-5" />
                      ) : (
                        <Play className="h-5 w-5 translate-x-[1px]" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={player.nextTrack}
                      aria-label="Next soundscape"
                      className="grid h-10 w-10 place-items-center rounded-md border border-[#3a3f4a] bg-[#20232a] text-[#f0ece2] transition hover:border-[#eab347]"
                    >
                      <SkipForward className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-[#2c303a] pt-4 text-xs text-[#d7d2c7]">
                  <label className="flex min-w-[160px] flex-1 items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => player.setMuted(!player.muted)}
                      aria-label={player.muted ? 'Unmute' : 'Mute'}
                      className="text-[#eab347]"
                    >
                      {player.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round((player.muted ? 0 : player.volume) * 100)}
                      onChange={(e) => {
                        const v = Number(e.target.value) / 100;
                        player.setMuted(v === 0);
                        player.setVolume(v);
                      }}
                      aria-label="Music volume"
                      className="h-1.5 flex-1 cursor-pointer accent-[#eab347]"
                    />
                    <span className="w-9 text-right font-mono text-[11px] text-[#b5afa2]">
                      {Math.round((player.muted ? 0 : player.volume) * 100)}%
                    </span>
                  </label>

                  <button
                    type="button"
                    onClick={() => player.setShuffle(!player.shuffle)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-mono text-[11px] font-semibold transition ${
                      player.shuffle
                        ? 'border-[#eab347] bg-[#2a2212] text-[#f4c96b]'
                        : 'border-[#3a3f4a] bg-[#20232a] text-[#b5afa2]'
                    }`}
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                    <span>Shuffle {player.shuffle ? 'ON' : 'OFF'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => player.setRainEnabled(!player.rainEnabled)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-mono text-[11px] font-semibold transition ${
                      player.rainEnabled
                        ? 'border-[#eab347] bg-[#2a2212] text-[#f4c96b]'
                        : 'border-[#3a3f4a] bg-[#20232a] text-[#b5afa2]'
                    }`}
                  >
                    <CloudRain className="h-3.5 w-3.5" />
                    <span>Rain {player.rainEnabled ? 'ON' : 'OFF'}</span>
                  </button>
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[#23201b]/20 bg-[#efe9dc] px-4 py-3 text-xs dark:border-[#2f333c] dark:bg-[#131519]">
                <div>
                  <div className="font-semibold text-[#181715] dark:text-[#f0ece2]">
                    Auto-play relaxing background music
                  </div>
                  <div className="mt-0.5 text-[#575147] dark:text-[#a39d91]">
                    Automatically starts soft instrumental audio when you begin coding or browsing (browsers wait for your first click or key press).
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={player.autoPlay}
                  onChange={(e) => player.setAutoPlay(e.target.checked)}
                  className="h-4 w-4 shrink-0 accent-[#8f5b06] dark:accent-[#eab347]"
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                {player.ambientTracks.map((track, idx) => {
                  const active = idx === player.trackIdx;
                  return (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => void player.selectTrack(idx)}
                      className={`rounded-lg border-[1.5px] p-4 text-left transition ${
                        active
                          ? 'border-[#8f5b06] bg-[#efe7d5] shadow-[2px_2px_0_rgba(143,91,6,0.2)] dark:border-[#eab347] dark:bg-[#232017]'
                          : 'border-[#23201b]/20 bg-[#fbf8f2] hover:border-[#8f5b06]/60 dark:border-[#2f333c] dark:bg-[#16181d] dark:hover:border-[#eab347]/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-[#181715] dark:text-[#f0ece2]">
                          {track.title}
                        </span>
                        <span className="font-mono text-[10px] font-semibold text-[#8f5b06] dark:text-[#eab347]">
                          {active && player.isPlaying ? 'Playing' : `${track.vibe} · ${track.bpm} BPM`}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#575147] dark:text-[#a39d91]">
                        {track.subtitle}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'spotify' && (
            <div className="space-y-5">
              {/* Connection Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border-[1.5px] border-[#23201b]/25 bg-[#efe9dc] p-3.5 dark:border-[#2f333c] dark:bg-[#131519]">
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-[11px] font-semibold text-[#1f6e43] dark:text-[#5ed18f]">
                    {player.spotifyConnected
                      ? `Spotify connected · ${player.spotifyProfile?.display_name || 'Listener'}`
                      : 'Instant playable albums ready · Connect Spotify for Favorites & full playback'}
                  </div>
                  {player.spotifyError && (
                    <p role="alert" className="mt-1 text-xs font-medium text-[#a63026] dark:text-[#f08378]">
                      {player.spotifyError}
                    </p>
                  )}
                  {player.spotifyConfigured === false && !player.spotifyConnected && callbackUrl && (
                    <p className="mt-1 font-mono text-[10px] text-[#6d665b] dark:text-[#8f897d]">
                      Callback URL: {callbackUrl}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={player.loadingAllAlbums}
                    onClick={() => void handleShuffleAllArtists()}
                    className="retro-btn-amber px-3 py-1.5 text-xs disabled:opacity-60"
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                    <span>Shuffle Any Album</span>
                  </button>
                  {player.spotifyConnected ? (
                    <button
                      type="button"
                      onClick={() => void player.disconnectSpotify()}
                      className="retro-btn-secondary px-3 py-1.5 text-xs"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Disconnect</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={player.spotifyConnecting}
                      onClick={() => void player.connectSpotify()}
                      className="inline-flex items-center gap-1.5 rounded-lg border-[1.5px] border-[#181715] bg-[#1db954] px-3.5 py-1.5 text-xs font-bold text-[#0c1a10] shadow-[2px_2px_0_rgba(24,23,21,0.28)] transition hover:brightness-105 disabled:opacity-60"
                    >
                      <Music2 className="h-3.5 w-3.5" />
                      <span>{player.spotifyConnecting ? 'Connecting…' : 'Connect Spotify'}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Artist Pills */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold text-[#181715] dark:text-[#f0ece2]">
                    All 10 Featured Artists
                  </h3>
                  <span className="font-mono text-[10px] text-[#6d665b] dark:text-[#8f897d]">
                    Tap any artist to browse albums &amp; songs
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {FEATURED_ARTISTS.map((artist) => {
                    const active = selectedArtistKey === artist.id;
                    return (
                      <button
                        key={artist.id}
                        type="button"
                        onClick={() => void handleSelectArtist(artist)}
                        className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? 'border-[#181715] bg-[#181715] text-[#f4c96b] dark:border-[#eab347] dark:bg-[#eab347] dark:text-[#141311]'
                            : 'border-[#23201b]/20 bg-[#fbf8f2] text-[#2f2b25] hover:border-[#8f5b06] dark:border-[#2f333c] dark:bg-[#16181d] dark:text-[#d7d2c7]'
                        }`}
                      >
                        <span>{artist.name}</span>
                        {artist.note && (
                          <span className="font-mono text-[9px] opacity-75">(1945)</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Selected Album — FULL SONG LIST filled to tap & play */}
              {activeAlbum && (
                <div className="space-y-3 rounded-xl border-[1.5px] border-[#8f5b06]/45 bg-[#f4efe3] p-4 dark:border-[#eab347]/45 dark:bg-[#191b20]">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      {activeAlbum.image ? (
                        <img
                          src={activeAlbum.image}
                          alt={activeAlbum.name}
                          referrerPolicy="no-referrer"
                          className="h-14 w-14 shrink-0 rounded-md border border-[#23201b]/20 object-cover"
                        />
                      ) : (
                        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-md bg-[#24272f] text-[#eab347]">
                          <Disc3 className="h-6 w-6" />
                        </span>
                      )}
                      <div className="min-w-0">
                        <div className="font-mono text-[10px] font-semibold uppercase text-[#8f5b06] dark:text-[#eab347]">
                          {activeAlbum.albumType} · {activeAlbum.releaseDate.slice(0, 4)} ·{' '}
                          {activeAlbumTracks.length || activeAlbum.totalTracks} songs
                        </div>
                        <h3 className="truncate font-display text-lg font-bold text-[#181715] dark:text-[#f0ece2]">
                          {activeAlbum.name}
                        </h3>
                        <div className="truncate text-xs text-[#575147] dark:text-[#a39d91]">
                          {activeAlbum.artistName}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handlePlayAllInAlbum(activeAlbum, false)}
                        className="retro-btn-primary px-3.5 py-2 text-xs"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>Play Album</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePlayAllInAlbum(activeAlbum, true)}
                        className="retro-btn-secondary px-3 py-2 text-xs"
                      >
                        <Shuffle className="h-3.5 w-3.5" />
                        <span>Shuffle Songs</span>
                      </button>
                    </div>
                  </div>

                  {isLoadingActiveAlbumTracks ? (
                    <div className="flex items-center justify-center gap-2 py-6 text-xs text-[#575147] dark:text-[#a39d91]">
                      <Loader2 className="h-4 w-4 animate-spin text-[#8f5b06] dark:text-[#eab347]" />
                      <span>Loading songs in “{activeAlbum.name}”…</span>
                    </div>
                  ) : (
                    <div className="max-h-64 overflow-y-auto pr-0.5">
                      <SongListRows
                        tracks={activeAlbumTracks}
                        player={player}
                        emptyLabel="No songs found for this release."
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Artist Albums Grid */}
              <div>
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-sm font-bold text-[#181715] dark:text-[#f0ece2]">
                      {selectedArtistEntry ? `${selectedArtistEntry.name} — Albums & Singles` : 'Albums'} ({visibleAlbums.length})
                    </h3>
                    {selectedArtistEntry && (
                      <a
                        href={spotifyArtistSearchUrl(selectedArtistEntry.name)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-[#1f6e43] hover:underline dark:text-[#5ed18f]"
                      >
                        <span>Spotify</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                  <div className="flex items-center gap-1 rounded-md border border-[#23201b]/20 bg-[#fbf8f2] p-0.5 font-mono text-[10px] dark:border-[#2f333c] dark:bg-[#131519]">
                    {(['all', 'album', 'single'] as const).map((kind) => (
                      <button
                        key={kind}
                        type="button"
                        onClick={() => setAlbumTypeFilter(kind)}
                        className={`rounded-sm px-2 py-1 font-semibold capitalize ${
                          albumTypeFilter === kind
                            ? 'bg-[#181715] text-[#f4c96b] dark:bg-[#eab347] dark:text-[#141311]'
                            : 'text-[#575147] dark:text-[#a39d91]'
                        }`}
                      >
                        {kind === 'all' ? 'All' : kind === 'album' ? 'Albums' : 'Singles'}
                      </button>
                    ))}
                  </div>
                </div>

                {isLoadingSelectedArtist && visibleAlbums.length === 0 ? (
                  <div className="flex items-center justify-center gap-2 py-8 text-xs text-[#575147] dark:text-[#a39d91]">
                    <Loader2 className="h-4 w-4 animate-spin text-[#8f5b06] dark:text-[#eab347]" />
                    <span>Loading albums for {selectedArtistEntry?.name}…</span>
                  </div>
                ) : visibleAlbums.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[#23201b]/25 py-8 text-center text-xs text-[#575147] dark:border-[#31353e] dark:text-[#a39d91]">
                    No albums returned for this filter yet. Try tapping “All” or another artist above.
                  </div>
                ) : (
                  <div className="grid max-h-[280px] gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
                    {visibleAlbums.map((album) => {
                      const isActive = activeAlbum?.id === album.id && activeAlbum.source === album.source;
                      return (
                        <button
                          key={`${album.source}-${album.id}`}
                          type="button"
                          onClick={() => void handleOpenAlbum(album)}
                          className={`flex items-center gap-2.5 rounded-lg border-[1.5px] p-2 text-left transition ${
                            isActive
                              ? 'border-[#8f5b06] bg-[#efe7d5] dark:border-[#eab347] dark:bg-[#232017]'
                              : 'border-[#23201b]/20 bg-[#fbf8f2] hover:border-[#8f5b06]/70 dark:border-[#2f333c] dark:bg-[#16181d] dark:hover:border-[#eab347]/70'
                          }`}
                        >
                          {album.image ? (
                            <img
                              src={album.image}
                              alt={album.name}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="h-12 w-12 shrink-0 rounded-sm object-cover"
                            />
                          ) : (
                            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-sm bg-[#24272f] text-[#eab347]">
                              <Disc3 className="h-5 w-5" />
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-bold text-[#181715] dark:text-[#f0ece2]">
                              {album.name}
                            </div>
                            <div className="truncate text-[11px] text-[#575147] dark:text-[#a39d91]">
                              {album.artistName}
                            </div>
                            <div className="font-mono text-[10px] text-[#7a7265] dark:text-[#8f897d]">
                              {album.albumType} · {album.releaseDate.slice(0, 4)} · {album.totalTracks} tracks
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Official Spotify Full-Album Embed Player */}
              <div className="overflow-hidden rounded-lg border-[1.5px] border-[#23201b]/25 bg-[#121212] dark:border-[#2f333c]">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-[#1c1f24] px-3.5 py-2 text-xs text-[#e6e1d6]">
                  <span className="font-mono text-[10px] font-semibold uppercase text-[#1db954]">
                    Official Spotify Embed Player
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {VERIFIED_SPOTIFY_ALBUMS.slice(0, 3).map((alb) => (
                      <button
                        key={alb.id}
                        type="button"
                        onClick={() => {
                          setShowSpotifyEmbed(true);
                          player.setEmbedTarget({
                            kind: 'album',
                            id: alb.id,
                            title: alb.name,
                            subtitle: `${alb.artistName} · ${alb.year}`,
                          });
                        }}
                        className="rounded-sm bg-[#2a2e37] px-2 py-0.5 font-mono text-[10px] text-[#e6e1d6] hover:bg-[#383e4b]"
                      >
                        {alb.name}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setShowSpotifyEmbed((v) => !v)}
                      className="rounded-sm px-2 py-0.5 font-mono text-[10px] text-[#f4c96b] hover:bg-[#2a2e37]"
                    >
                      {showSpotifyEmbed ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>
                {showSpotifyEmbed && player.embedTarget && (
                  <iframe
                    key={`${player.embedTarget.kind}-${player.embedTarget.id}`}
                    title={`Spotify player for ${player.embedTarget.title}`}
                    src={spotifyEmbedUrl(player.embedTarget.kind, player.embedTarget.id)}
                    width="100%"
                    height={player.embedTarget.kind === 'track' ? '152' : '352'}
                    allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                    loading="lazy"
                    className="block border-0"
                  />
                )}
              </div>
            </div>
          )}

          {tab === 'favorites' && (
            <div className="space-y-4">
              {!player.spotifyConnected ? (
                <div className="mx-auto max-w-md rounded-xl border-[1.5px] border-[#23201b]/25 bg-[#efe9dc] p-6 text-center dark:border-[#2f333c] dark:bg-[#131519]">
                  <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[#1db954]/15 text-[#1db954]">
                    <Heart className="h-6 w-6" />
                  </div>
                  <h3 className="mt-3 font-display text-lg font-bold text-[#181715] dark:text-[#f0ece2]">
                    Your Spotify Favorites
                  </h3>
                  <p className="mt-1.5 text-xs leading-5 text-[#575147] dark:text-[#a39d91]">
                    Connect your Spotify account to automatically display all of your Liked Songs here — ready to tap, play, and shuffle while coding.
                  </p>
                  <button
                    type="button"
                    disabled={player.spotifyConnecting}
                    onClick={() => void player.connectSpotify()}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg border-[1.5px] border-[#181715] bg-[#1db954] px-4 py-2 text-xs font-bold text-[#0c1a10] shadow-[2px_2px_0_rgba(24,23,21,0.28)] transition hover:brightness-105 disabled:opacity-60"
                  >
                    <Music2 className="h-3.5 w-3.5" />
                    <span>{player.spotifyConnecting ? 'Connecting…' : 'Connect Spotify'}</span>
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-bold text-[#181715] dark:text-[#f0ece2]">
                        Your Spotify Liked Songs ({player.spotifySavedTotal || player.spotifySavedTracks.length})
                      </h3>
                      <p className="text-xs text-[#575147] dark:text-[#a39d91]">
                        Tap any favorite song to play immediately.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {player.spotifySavedTracks.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const shuffled = shuffleArray(player.spotifySavedTracks);
                            void player.playTrackPreview(shuffled[0], shuffled);
                          }}
                          className="retro-btn-amber px-3 py-1.5 text-xs"
                        >
                          <Shuffle className="h-3.5 w-3.5" />
                          <span>Shuffle Favorites</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={player.loadingSavedTracks}
                        onClick={() => void player.loadSpotifySavedTracks()}
                        className="retro-btn-secondary px-3 py-1.5 text-xs"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${player.loadingSavedTracks ? 'animate-spin' : ''}`} />
                        <span>Refresh</span>
                      </button>
                    </div>
                  </div>

                  {player.savedTracksError && (
                    <div className="rounded-lg border border-[#b9382c]/40 bg-[#b9382c]/10 px-3.5 py-2.5 text-xs text-[#8f251c] dark:text-[#f2a8a0]">
                      {player.savedTracksError}
                    </div>
                  )}

                  {player.loadingSavedTracks ? (
                    <div className="flex items-center justify-center gap-2 py-10 text-xs text-[#575147] dark:text-[#a39d91]">
                      <Loader2 className="h-4 w-4 animate-spin text-[#8f5b06] dark:text-[#eab347]" />
                      <span>Loading your liked songs from Spotify…</span>
                    </div>
                  ) : (
                    <SongListRows
                      tracks={player.spotifySavedTracks}
                      player={player}
                      emptyLabel="No saved/liked songs found in your Spotify library yet."
                    />
                  )}
                </>
              )}
            </div>
          )}

          {tab === 'search' && (
            <div className="space-y-4">
              <div className="rounded-lg border border-[#23201b]/20 bg-[#efe9dc] p-3.5 dark:border-[#2f333c] dark:bg-[#131519]">
                <form
                  className="flex flex-wrap gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void player.searchSongs(searchInput);
                  }}
                >
                  <div className="relative min-w-[200px] flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6d665b]" />
                    <input
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      placeholder={
                        player.spotifyConnected
                          ? 'Search any song on Spotify…'
                          : 'Search songs by title or artist…'
                      }
                      className="retro-input w-full py-2 pl-9 pr-3 text-xs"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={player.searchLoading || !searchInput.trim()}
                    className="retro-btn-primary px-4 py-2 text-xs disabled:opacity-50"
                  >
                    {player.searchLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Search className="h-3.5 w-3.5" />
                    )}
                    <span>Search</span>
                  </button>
                </form>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[10px] text-[#575147] dark:text-[#a39d91]">
                    {player.spotifyConnected ? 'Searching live Spotify:' : 'Quick search:'}
                  </span>
                  {FEATURED_ARTISTS.slice(0, 6).map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => {
                        setSearchInput(a.name);
                        void player.searchSongs(a.name);
                      }}
                      className="rounded-sm border border-[#23201b]/20 bg-[#fbf8f2] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#3f3a32] hover:border-[#8f5b06] dark:border-[#323640] dark:bg-[#202329] dark:text-[#cfc8bb]"
                    >
                      {a.name}
                    </button>
                  ))}
                </div>
              </div>

              {player.searchError && (
                <div className="rounded-lg border border-[#b9382c]/40 bg-[#b9382c]/10 px-3.5 py-2.5 text-xs text-[#8f251c] dark:text-[#f2a8a0]">
                  {player.searchError}
                </div>
              )}

              {player.searchLoading ? (
                <div className="flex items-center justify-center gap-2 py-10 text-xs text-[#575147] dark:text-[#a39d91]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#8f5b06] dark:text-[#eab347]" />
                  <span>Searching songs…</span>
                </div>
              ) : (
                <SongListRows
                  tracks={player.searchResults}
                  player={player}
                  emptyLabel={
                    searchInput.trim()
                      ? 'No matching songs found. Try another title or artist.'
                      : 'Search any song or tap an artist shortcut above to play immediately.'
                  }
                />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
