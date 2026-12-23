import React, { useCallback, useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  Award,
  BookOpen,
  Check,
  ChevronRight,
  Code2,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Headphones,
  Menu,
  Music2,
  Pause,
  Play,
  Plus,
  Radio,
  Search,
  Settings as SettingsIcon,
  ShieldAlert,
  ShieldCheck,
  Shuffle,
  Upload,
  User,
  X,
} from 'lucide-react';
import { auth, testConnection } from './firebase';
import { AnimatedGreeting } from './components/AnimatedGreeting';
import { MiniMusicBar, MusicStudioModal } from './components/BackgroundMusicPlayer';
import { CodeStudioView } from './components/CodeStudioView';
import { FileDropZone } from './components/FileDropZone';
import { BrandMark, FileIconBadge } from './components/FileIconBadge';
import { FilesView } from './components/FilesView';
import { GoogleDriveModal, type DriveModalTab } from './components/GoogleDriveModal';
import { ModalLayer } from './components/ModalLayer';
import { MotivationQuoteCard } from './components/MotivationQuoteCard';
import { OfflineIndicator, PWAInstallButton } from './components/PWABanner';
import { SelectionActionBar } from './components/SelectionActionBar';
import { SettingsView } from './components/SettingsView';
import { SubjectsView } from './components/SubjectsView';
import { useGoogleDriveAuth } from './hooks/useGoogleDrive';
import { useMusicPlayer } from './hooks/useMusicPlayer';
import { useWorkspaceSocket } from './hooks/useWorkspaceSocket';
import {
  clearSecurityLogsInCloud,
  deleteFileFromCloud,
  deleteFolderFromCloud,
  deleteSubjectFromCloud,
  loadOrSeedCloudWorkspace,
  loadSecurityLogsFromCloud,
  signInWithGoogleCloud,
  signOutGoogleCloud,
  syncFileToCloud,
  syncFolderToCloud,
  syncSecurityLogToCloud,
  syncSubjectToCloud,
  syncUserProfileToCloud,
} from './utils/cloudSync';
import {
  clearLocalSecurityEvents,
  fetchServerSecuritySnapshot,
  getSensitiveCooldownRemainingSec,
  loadLocalSecurityEvents,
  mergeSecurityEvents,
  recordPasswordFailure,
  reportClientSecurityEvent,
  requestClearServerSecurityEvents,
  requestUnblockFingerprint,
  resetPasswordFailures,
  saveLocalSecurityEvents,
  type SecurityEvent,
  type SecurityOverview,
  type SuspectProfile,
} from './utils/securitySensor';
import {
  computeWorkspaceSignature,
  getBackupSnapshotById,
  isAutoBackupEnabled,
  saveWorkspaceBackup,
} from './utils/autoBackup';
import {
  extractDroppedFiles,
  fetchFileBlob,
  fileType,
  fmtSize,
  hasDraggedFiles,
  isCodeStudioFile,
  isDroppedLink,
  languageFor,
  MAX_WORKSPACE_BYTES,
  readUploadContent,
  sanitizeFileNameInput,
} from './utils/fileHelpers';
import { dataUrlOrTextToBlob } from './utils/googleDrive';
import { isHtmlWebFile } from './utils/it111Portals';
import {
  clearLocalWorkspaceKeys,
  DEFAULT_WORKSPACE,
  deleteWorkspaceFromDb,
  getLocalAccount,
  loadLegacyWorkspace,
  openWorkspaceDb,
  passwordDigest,
  persistToLocalStorage,
  readWorkspaceFromDb,
  REMOVABLE_BUILT_IN_IDS,
  writeWorkspaceToDb,
} from './utils/storage';
import { APP_VERSION_LABEL } from './utils/appVersion';
import {
  analyzeTextAsCode,
  buildConvertedFileName,
  getLanguageSpec,
  isHtmlPreviewFile,
  isServerRunnableLanguage,
} from './utils/codeAnalyzer';
import { copyTextCrossPlatform, triggerBlobDownload } from './utils/platformCompat';
import { getSeasonLabel, getThemeColorHex, resolveSeasonalTheme } from './utils/seasonalThemes';
import {
  isSafePdfUrl,
  repairCorruptedLocalStorage,
  resolveApiUrl,
  sanitizeWorkspaceData,
} from './utils/workspaceRecovery';
import type {
  ActivityEntry,
  CustomFolder,
  DeviceConnection,
  ModalState,
  SeasonalThemeId,
  Section,
  SettingsTab,
  Subject,
  UserProfile,
  WorkspaceData,
  WorkspaceFile,
} from './types/workspace';

export default function App() {
  const [workspace, setWorkspace] = useState<WorkspaceData>(DEFAULT_WORKSPACE);
  const [section, setSection] = useState<Section>('Dashboard');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('account');
  const [convertStdinHint, setConvertStdinHint] = useState<{
    fileId: number;
    stdin: string;
    seq: number;
  } | null>(null);
  const [openFolder, setOpenFolder] = useState<string | null>(null);
  const [openSubject, setOpenSubject] = useState<string | null>(null);
  const [activeFileId, setActiveFileId] = useState<number | null>(1);
  const [editorText, setEditorText] = useState<string>(DEFAULT_WORKSPACE.files[0]?.content || '');
  const [runOutput, setRunOutput] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [searchFocused, setSearchFocused] = useState<boolean>(false);
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [modal, setModal] = useState<ModalState>(null);
  const [musicStudioOpen, setMusicStudioOpen] = useState(false);
  const [musicStudioTab, setMusicStudioTab] = useState<'radio' | 'spotify'>('radio');
  const [driveModalState, setDriveModalState] = useState<{
    open: boolean;
    tab: DriveModalTab;
    fileId: number | null;
    folderName: string | null;
  }>({ open: false, tab: 'import', fileId: null, folderName: null });
  const [selectedFileIds, setSelectedFileIds] = useState<number[]>([]);
  const [selectionOpen, setSelectionOpen] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string>('');
  const [dbReady, setDbReady] = useState<boolean>(false);
  const [dbError, setDbError] = useState<string>('');
  const [persistentStorage, setPersistentStorage] = useState<boolean>(false);
  const [isWindowDragging, setIsWindowDragging] = useState<boolean>(false);
  const [cloudUser, setCloudUser] = useState<FirebaseUser | null>(null);
  const [cloudSyncing, setCloudSyncing] = useState<boolean>(false);
  const [securityEvents, setSecurityEvents] = useState<SecurityEvent[]>(() => loadLocalSecurityEvents());
  const [securitySuspects, setSecuritySuspects] = useState<SuspectProfile[]>([]);
  const [securityOverview, setSecurityOverview] = useState<SecurityOverview>({
    shieldActive: true,
    sensorsEnabled: [
      'Path & sensitive-file probe sensor',
      'SQLi / XSS / command-injection firewall',
      'Repeat intruder fingerprint recognizer',
      'Origin & OAuth CSRF guard',
      'Rate-limit & WebSocket flood detector',
      'Browser tamper & brute-force sensor',
    ],
    totalEvents: 0,
    highCriticalCount: 0,
    recognizedIntruders: 0,
    activeBlocks: 0,
    lastEventAt: null,
  });
  const [securityLoading, setSecurityLoading] = useState<boolean>(false);
  const [securityBannerAlert, setSecurityBannerAlert] = useState<SecurityEvent | null>(null);
  const [backupRefreshSignal, setBackupRefreshSignal] = useState<number>(0);
  const lastBackupSigRef = useRef<string>('');

  const dbRef = useRef<IDBDatabase | null>(null);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const toastTimerRef = useRef<number | null>(null);
  const windowDragDepthRef = useRef<number>(0);
  const pendingSensitiveRef = useRef<(() => void | Promise<void>) | null>(null);
  const secretUnlockedUntilRef = useRef<number>(0);
  const cloudUserRef = useRef<FirebaseUser | null>(null);
  const syncedUidRef = useRef<string | null>(null);
  const workspaceRef = useRef<WorkspaceData>(workspace);
  workspaceRef.current = workspace;

  const selectionMode = selectionOpen || selectedFileIds.length > 0;

  const clearSelection = useCallback(() => {
    setSelectedFileIds([]);
    setSelectionOpen(false);
  }, []);

  const handleStartSelectMode = useCallback(() => {
    setSelectedFileIds([]);
    setSelectionOpen(true);
  }, []);

  const handleStartSelectFile = useCallback((id: number) => {
    setSelectedFileIds([id]);
    setSelectionOpen(false);
  }, []);

  const handleToggleSelectFile = useCallback((id: number) => {
    setSelectedFileIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, []);

  useEffect(() => {
    clearSelection();
  }, [section, openFolder, openSubject, settingsTab, clearSelection]);

  useEffect(() => {
    setSelectedFileIds((prev) => {
      if (prev.length === 0) return prev;
      const existing = new Set(workspace.files.map((f) => f.id));
      const next = prev.filter((id) => existing.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [workspace.files]);

  useEffect(() => {
    if (!selectionMode || modal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearSelection();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectionMode, modal, clearSelection]);

  const selectedFileIdSet = selectionMode ? new Set(selectedFileIds) : null;
  const selectedFiles = selectedFileIdSet
    ? workspace.files.filter((f) => selectedFileIdSet.has(f.id))
    : [];
  const selectedLockedCount = selectedFiles.filter((f) => f.isBuiltIn).length;
  const selectedDeletableCount = selectedFiles.length - selectedLockedCount;

  const visibleSelectableIds = (() => {
    if (!selectionMode) return [] as number[];
    if (section === 'Files' && openFolder !== null) {
      const q = search.trim().toLowerCase();
      return workspace.files
        .filter((f) => (f.subject || 'Personal workspace') === openFolder)
        .filter(
          (f) =>
            !q ||
            `${f.file_name} ${f.language || ''} ${
              f.content && !f.content.startsWith('data:') ? f.content.slice(0, 4000) : ''
            }`
              .toLowerCase()
              .includes(q)
        )
        .map((f) => f.id);
    }
    if (section === 'Subjects' && openSubject !== null) {
      return workspace.files
        .filter((f) => f.subject === openSubject)
        .map((f) => f.id);
    }
    return [] as number[];
  })();

  const allVisibleSelected =
    visibleSelectableIds.length > 0 &&
    Boolean(selectedFileIdSet) &&
    visibleSelectableIds.every((id) => selectedFileIdSet!.has(id));

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg('');
    }, 3000);
  }, []);

  const musicPlayer = useMusicPlayer(showToast);

  const driveAuth = useGoogleDriveAuth(
    (fbUser) => {
      cloudUserRef.current = fbUser;
      setCloudUser(fbUser);
    },
    () => {
      syncedUidRef.current = null;
      cloudUserRef.current = null;
      setCloudUser(null);
    }
  );

  const openGoogleDrive = useCallback(
    (opts: { tab?: DriveModalTab; fileId?: number | null; folderName?: string | null } = {}) => {
      setDriveModalState({
        open: true,
        tab: opts.tab || 'import',
        fileId: opts.fileId ?? null,
        folderName: opts.folderName ?? null,
      });
    },
    []
  );

  const persistWorkspace = useCallback((nextData: WorkspaceData): Promise<void> => {
    persistToLocalStorage(nextData);
    const db = dbRef.current;
    if (!db) return Promise.resolve();
    const nextWrite = saveQueueRef.current
      .catch(() => undefined)
      .then(() => writeWorkspaceToDb(db, nextData));
    saveQueueRef.current = nextWrite;
    nextWrite.catch((err) => {
      setDbError(err instanceof Error ? err.message : 'Database save failed');
    });
    return nextWrite;
  }, []);

  const updateWorkspace = useCallback(
    (updater: (prev: WorkspaceData) => WorkspaceData): WorkspaceData => {
      let computed = DEFAULT_WORKSPACE;
      setWorkspace((prev) => {
        computed = updater(prev);
        persistWorkspace(computed);
        return computed;
      });
      return computed;
    },
    [persistWorkspace]
  );

  const displayUserName =
    [workspace.user.first_name, workspace.user.last_name].filter(Boolean).join(' ').trim() ||
    'Student';

  const handleRemoteActivity = useCallback(
    (entry: {
      action_type: string;
      file_name: string;
      details: string;
      timestamp: string;
      actor: string;
    }) => {
      setWorkspace((prev) => {
        const next: WorkspaceData = {
          ...prev,
          activity: [
            {
              action_type: entry.action_type,
              file_name: entry.file_name,
              details: `${entry.actor}: ${entry.details || 'synced update'}`,
              timestamp: entry.timestamp,
            },
            ...prev.activity,
          ].slice(0, 30),
        };
        persistWorkspace(next);
        return next;
      });
    },
    [persistWorkspace]
  );

  const ingestSecurityEvent = useCallback((event: SecurityEvent, showBanner = true) => {
    setSecurityEvents((prev) => {
      const merged = mergeSecurityEvents([event], prev);
      saveLocalSecurityEvents(merged);
      return merged;
    });
    if (showBanner && (event.severity === 'high' || event.severity === 'critical')) {
      setSecurityBannerAlert(event);
    }
    const uid = cloudUserRef.current?.uid;
    if (uid && !event.cloudSynced) {
      void syncSecurityLogToCloud(uid, event)
        .then((ok) => {
          if (!ok) return;
          setSecurityEvents((prev) => {
            const next = prev.map((item) =>
              item.id === event.id ? { ...item, cloudSynced: true } : item
            );
            saveLocalSecurityEvents(next);
            return next;
          });
        })
        .catch(() => undefined);
    }
  }, []);

  const triggerClientSensor = useCallback(
    (input: {
      category: 'brute_force' | 'locked_file' | 'tamper' | 'auth_fail';
      severity: SecurityEvent['severity'];
      title: string;
      detail: string;
      path?: string;
      showBanner?: boolean;
    }) => {
      void reportClientSecurityEvent(input)
        .then((ev) => ingestSecurityEvent(ev, input.showBanner !== false))
        .catch(() => undefined);
    },
    [ingestSecurityEvent]
  );

  const refreshSecurityLogs = useCallback(async () => {
    setSecurityLoading(true);
    try {
      const [serverSnap, cloudLogs] = await Promise.all([
        fetchServerSecuritySnapshot(),
        cloudUserRef.current
          ? loadSecurityLogsFromCloud(cloudUserRef.current.uid).catch(() => [])
          : Promise.resolve([]),
      ]);
      if (serverSnap) {
        setSecurityOverview(serverSnap.overview);
        setSecuritySuspects(serverSnap.suspects);
      }
      setSecurityEvents((prev) => {
        const merged = mergeSecurityEvents(cloudLogs, serverSnap?.events || [], prev);
        saveLocalSecurityEvents(merged);
        return merged;
      });
    } finally {
      setSecurityLoading(false);
    }
  }, []);

  const handleUnblockFingerprint = useCallback(
    async (fingerprint: string) => {
      const ok = await requestUnblockFingerprint(fingerprint);
      if (ok) {
        showToast(`Unblocked fingerprint #${fingerprint}`);
        await refreshSecurityLogs();
      } else {
        showToast('Could not unblock that fingerprint');
      }
    },
    [refreshSecurityLogs, showToast]
  );

  const handleClearSecurityLogs = useCallback(async () => {
    clearLocalSecurityEvents();
    setSecurityEvents([]);
    setSecurityBannerAlert(null);
    await requestClearServerSecurityEvents();
    if (cloudUserRef.current) {
      await clearSecurityLogsInCloud(cloudUserRef.current.uid).catch(() => undefined);
    }
    await refreshSecurityLogs();
    showToast('Security event log cleared');
  }, [refreshSecurityLogs, showToast]);

  const handleSocketSecurityAlert = useCallback(
    (event: SecurityEvent) => {
      ingestSecurityEvent(event, true);
      if (event.severity === 'high' || event.severity === 'critical') {
        showToast(`Security Alert: ${event.title}`);
      }
    },
    [ingestSecurityEvent, showToast]
  );

  const { wsConnected, wsUnavailable, onlineCount, publishActivity } = useWorkspaceSocket({
    userName: displayUserName,
    section,
    onRemoteActivity: handleRemoteActivity,
    onSecurityAlert: handleSocketSecurityAlert,
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const repairedLocalKeys = repairCorruptedLocalStorage();
      const legacy = loadLegacyWorkspace();
      try {
        const db = await openWorkspaceDb();
        if (cancelled) return;
        dbRef.current = db;
        const stored = await readWorkspaceFromDb(db);
        const candidate = {
          ...DEFAULT_WORKSPACE,
          ...legacy,
          ...(stored && typeof stored === 'object' ? stored : {}),
        };
        const { data: merged, repaired } = sanitizeWorkspaceData(candidate);
        setWorkspace(merged);
        setDbReady(true);
        const firstCode = merged.files.find((f) => isCodeStudioFile(f));
        setActiveFileId(firstCode?.id ?? null);
        setEditorText(firstCode?.content || '');
        if (!stored || repaired || repairedLocalKeys > 0) {
          await writeWorkspaceToDb(db, merged);
          persistToLocalStorage(merged);
          if (repairedLocalKeys > 0) {
            triggerClientSensor({
              category: 'tamper',
              severity: 'medium',
              title: 'Unexpected browser storage change repaired',
              detail: `Detected and repaired ${repairedLocalKeys} corrupted local storage ${
                repairedLocalKeys === 1 ? 'entry' : 'entries'
              } on startup.`,
              showBanner: false,
            });
          }
        }
      } catch (err) {
        if (cancelled) return;
        setDbError(err instanceof Error ? err.message : 'Local database is unavailable');
        const { data: fallbackWorkspace } = sanitizeWorkspaceData(legacy);
        setWorkspace(fallbackWorkspace);
        setDbReady(true);
        const firstCode = fallbackWorkspace.files.find((f) => isCodeStudioFile(f));
        setActiveFileId(firstCode?.id ?? null);
        setEditorText(firstCode?.content || '');
      }

      try {
        if (navigator.storage?.persisted) {
          const persisted = await navigator.storage.persisted();
          if (!cancelled) setPersistentStorage(persisted);
        }
      } catch {
        // Ignore browser storage query errors.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const resolvedSeason = resolveSeasonalTheme(workspace.seasonalTheme);
    document.documentElement.classList.toggle('dark', workspace.theme === 'dark');
    document.documentElement.dataset.season = resolvedSeason;
    const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.content = getThemeColorHex(resolvedSeason, workspace.theme);
    }
  }, [workspace.theme, workspace.seasonalTheme]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      cloudUserRef.current = fbUser;
      setCloudUser(fbUser);
      if (fbUser) {
        void testConnection();
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!cloudUser || !dbReady || syncedUidRef.current === cloudUser.uid) return;
    syncedUidRef.current = cloudUser.uid;
    let cancelled = false;
    setCloudSyncing(true);
    loadOrSeedCloudWorkspace(cloudUser, workspaceRef.current)
      .then((cloudData) => {
        if (cancelled) return;
        setWorkspace((prev) => {
          const deletedIds = Array.isArray(prev.deletedBuiltInIds) ? prev.deletedBuiltInIds : [];
          const { data: merged } = sanitizeWorkspaceData({
            ...prev,
            ...cloudData,
            seasonalTheme: prev.seasonalTheme,
            deletedBuiltInIds: deletedIds,
            user: { ...prev.user, ...(cloudData.user || {}) },
            files: cloudData.files ?? prev.files,
            subjects: cloudData.subjects ?? prev.subjects,
            folders: cloudData.folders ?? prev.folders,
          });
          persistWorkspace(merged);
          return merged;
        });
        setCloudSyncing(false);
        void refreshSecurityLogs().then(() => {
          const unsynced = loadLocalSecurityEvents()
            .filter((e) => !e.cloudSynced)
            .slice(0, 10);
          unsynced.forEach((ev) => {
            void syncSecurityLogToCloud(cloudUser.uid, ev)
              .then((ok) => {
                if (!ok) return;
                setSecurityEvents((prev) => {
                  const next = prev.map((item) =>
                    item.id === ev.id ? { ...item, cloudSynced: true } : item
                  );
                  saveLocalSecurityEvents(next);
                  return next;
                });
              })
              .catch(() => undefined);
          });
        });
      })
      .catch(() => {
        if (!cancelled) {
          setCloudSyncing(false);
          showToast('Cloud sync offline — using local workspace cache.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [cloudUser, dbReady, persistWorkspace, refreshSecurityLogs, showToast]);

  useEffect(() => {
    if (section === 'Settings' && settingsTab === 'security') {
      void refreshSecurityLogs();
    }
  }, [section, settingsTab, refreshSecurityLogs]);

  // Auto-backup on device shutdown, tab close, visibility hidden, and every 60s if changed
  useEffect(() => {
    if (!dbReady) return;
    const performShutdownSave = () => {
      if (!isAutoBackupEnabled()) return;
      const meta = saveWorkspaceBackup(workspaceRef.current, 'shutdown');
      if (meta) {
        lastBackupSigRef.current = computeWorkspaceSignature(workspaceRef.current);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        performShutdownSave();
      }
    };

    window.addEventListener('beforeunload', performShutdownSave);
    window.addEventListener('pagehide', performShutdownSave);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const intervalId = window.setInterval(() => {
      if (!isAutoBackupEnabled()) return;
      const sig = computeWorkspaceSignature(workspaceRef.current);
      if (sig === lastBackupSigRef.current) return;
      const meta = saveWorkspaceBackup(workspaceRef.current, 'auto');
      if (meta) {
        lastBackupSigRef.current = sig;
        setBackupRefreshSignal((n) => n + 1);
      }
    }, 60_000);

    return () => {
      window.removeEventListener('beforeunload', performShutdownSave);
      window.removeEventListener('pagehide', performShutdownSave);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, [dbReady]);

  const handleSaveBackupNow = useCallback(() => {
    const meta = saveWorkspaceBackup(workspaceRef.current, 'manual');
    if (meta) {
      lastBackupSigRef.current = computeWorkspaceSignature(workspaceRef.current);
      setBackupRefreshSignal((n) => n + 1);
      showToast(`Backup saved (${meta.fileCount} files)`);
    } else {
      showToast('Could not save backup in this browser.');
    }
  }, [showToast]);

  const handleRestoreBackupSnapshot = useCallback(
    (snapshotId: string) => {
      const snap = getBackupSnapshotById(snapshotId);
      if (!snap) {
        showToast('Backup snapshot not found.');
        return;
      }
      setModal({
        type: 'confirm',
        title: 'Restore recovery snapshot?',
        message: `Restore ${snap.fileCount} files saved on ${new Date(
          snap.savedAt
        ).toLocaleString()}? Locked built-in files and oversized existing media content will remain preserved.`,
        confirmLabel: 'Restore backup',
        onConfirm: () => {
          const liveById = new Map(workspaceRef.current.files.map((f) => [f.id, f]));
          const restoredFiles = Array.isArray(snap.workspace.files)
            ? snap.workspace.files.map((f) => {
                const live = liveById.get(f.id);
                if (live && !f.content && live.content) {
                  return { ...f, content: live.content };
                }
                return f;
              })
            : workspaceRef.current.files;
          const { data: merged } = sanitizeWorkspaceData({
            ...workspaceRef.current,
            ...snap.workspace,
            files: restoredFiles,
          });
          setWorkspace(merged);
          persistWorkspace(merged);
          setModal(null);
          showToast('Recovery snapshot restored.');
        },
      });
    },
    [persistWorkspace, showToast]
  );

  const handleGoogleSignIn = useCallback(async (): Promise<string | null> => {
    try {
      setCloudSyncing(true);
      const user = await signInWithGoogleCloud();
      cloudUserRef.current = user;
      setCloudUser(user);
      showToast(`Signed in as ${user.email || user.displayName || 'Google user'}`);
      return null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      if (msg.includes('popup-closed-by-user')) {
        return 'Google sign-in popup was closed before finishing.';
      }
      if (msg.includes('popup-blocked') || msg.includes('operation-not-supported')) {
        return 'Sign-in popup was blocked or unavailable on this OS/browser. Local workspace, Device Import, and JSON backups continue working offline.';
      }
      if (msg.includes('unauthorized-domain')) {
        return 'This domain is not authorized for Google Sign-In yet. Add it in Firebase Console → Authentication → Settings → Authorized domains.';
      }
      return msg;
    } finally {
      setCloudSyncing(false);
    }
  }, [showToast]);

  const handleDisconnectGoogleCloud = useCallback(async () => {
    try {
      await signOutGoogleCloud();
      syncedUidRef.current = null;
      cloudUserRef.current = null;
      setCloudUser(null);
      showToast('Disconnected Google Cloud Sync (local files kept)');
    } catch {
      showToast('Could not disconnect Google Cloud Sync');
    }
  }, [showToast]);

  const usedBytes = workspace.files.reduce((sum, f) => sum + (Number(f.file_size) || 0), 0);

  const handleUploadFiles = useCallback(
    async (incomingFiles: File[], destination = '') => {
      if (!incomingFiles.length) {
        showToast('No file was selected. Choose or drop a file and try again.');
        return;
      }

      const targetDestination =
        destination ||
        (section === 'Subjects' && openSubject
          ? openSubject
          : section === 'Files' && openFolder
          ? openFolder
          : 'Personal workspace');

      const imported: WorkspaceFile[] = [];
      const failed: string[] = [];
      let runningBytes = workspaceRef.current.files.reduce(
        (sum, f) => sum + (Number(f.file_size) || 0),
        0
      );

      for (const file of incomingFiles) {
        if (runningBytes + file.size > MAX_WORKSPACE_BYTES) {
          failed.push(`${file.name} (100 MB workspace limit)`);
          continue;
        }
        try {
          const type = file.type.startsWith('image/') ? 'image' : fileType(file.name);
          const content = await readUploadContent(file);
          const now = new Date().toISOString();
          const record: WorkspaceFile = {
            id: Date.now() + Math.floor(Math.random() * 1000000),
            file_name: file.name,
            file_type: type,
            language: languageFor(file.name),
            subject: targetDestination,
            file_size: file.size,
            mime_type: file.type || 'application/octet-stream',
            source_device: 'This device',
            content,
            created_at: now,
            updated_at: now,
          };
          imported.push(record);
          runningBytes += file.size;
        } catch {
          failed.push(file.name);
        }
      }

      if (!imported.length) {
        showToast(
          failed.length
            ? `Could not add ${failed.join(', ')}`
            : 'No files were added. Try dropping them again.'
        );
        return;
      }

      const nowEntries: ActivityEntry[] = imported.map((rec) => ({
        action_type: 'uploaded',
        file_name: rec.file_name,
        details: `Saved to ${targetDestination}`,
        timestamp: rec.created_at || new Date().toISOString(),
      }));

      updateWorkspace((prev) => ({
        ...prev,
        files: [...imported, ...prev.files],
        activity: [...nowEntries, ...prev.activity].slice(0, 30),
      }));

      if (cloudUserRef.current) {
        const uid = cloudUserRef.current.uid;
        imported.forEach((rec) => {
          void syncFileToCloud(uid, rec).catch(() => undefined);
        });
      }

      publishActivity({
        action_type: 'uploaded',
        file_name: imported[0].file_name,
        details: `Added ${imported.length} ${imported.length === 1 ? 'file' : 'files'} to ${targetDestination}`,
      });

      const isSubject = workspaceRef.current.subjects.some(
        (s) => s.subject_name === targetDestination
      );
      if (isSubject) {
        setSection('Subjects');
        setOpenSubject(targetDestination);
        setOpenFolder(null);
      } else {
        setSection('Files');
        setOpenFolder(targetDestination);
        setOpenSubject(null);
      }

      let txtHint = '';
      if (imported.length === 1 && /\.txt$/i.test(imported[0].file_name)) {
        const detected = analyzeTextAsCode(imported[0].content || '', imported[0].file_name);
        if (detected.isCode) {
          txtHint = ` · Looks like ${detected.label} — click “To code” to convert & run`;
        }
      }

      showToast(
        `${imported.length} ${imported.length === 1 ? 'file' : 'files'} saved in “${targetDestination}”${
          failed.length ? ` · ${failed.length} skipped` : ''
        }${txtHint}`
      );
    },
    [openFolder, openSubject, publishActivity, section, showToast, updateWorkspace]
  );

  // Global window drag-and-drop safety + fallback drop handler
  useEffect(() => {
    const onWindowDragEnter = (e: DragEvent) => {
      if (!hasDraggedFiles(e.dataTransfer)) return;
      e.preventDefault();
      windowDragDepthRef.current += 1;
      setIsWindowDragging(true);
    };

    const onWindowDragOver = (e: DragEvent) => {
      const transfer = e.dataTransfer;
      if (!transfer) return;
      if (hasDraggedFiles(transfer)) {
        e.preventDefault();
        transfer.dropEffect = 'copy';
        if (!isWindowDragging) setIsWindowDragging(true);
        return;
      }
      if (isDroppedLink(transfer)) {
        e.preventDefault();
        transfer.dropEffect = 'none';
      }
    };

    const onWindowDragLeave = (e: DragEvent) => {
      if (windowDragDepthRef.current === 0) return;
      if (e.relatedTarget === null || (e.clientX === 0 && e.clientY === 0)) {
        windowDragDepthRef.current = 0;
        setIsWindowDragging(false);
        return;
      }
      windowDragDepthRef.current = Math.max(0, windowDragDepthRef.current - 1);
      if (windowDragDepthRef.current === 0) {
        setIsWindowDragging(false);
      }
    };

    const onWindowDrop = (e: DragEvent) => {
      windowDragDepthRef.current = 0;
      setIsWindowDragging(false);
      const transfer = e.dataTransfer;
      if (!transfer) return;

      const dropped = extractDroppedFiles(transfer);
      if (dropped.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        const rawTarget = e.target as Node | null;
        const el =
          rawTarget instanceof Element ? rawTarget : rawTarget?.parentElement || null;
        const folderAttr = el
          ?.closest('[data-upload-folder]')
          ?.getAttribute('data-upload-folder');
        setModal(null);
        void handleUploadFiles(dropped, folderAttr || '');
        return;
      }

      if (isDroppedLink(transfer)) {
        e.preventDefault();
        e.stopPropagation();
        showToast('Link drop blocked so your workspace stays open.');
      }
    };

    window.addEventListener('dragenter', onWindowDragEnter, true);
    window.addEventListener('dragover', onWindowDragOver, true);
    window.addEventListener('dragleave', onWindowDragLeave, true);
    window.addEventListener('drop', onWindowDrop, false);

    return () => {
      window.removeEventListener('dragenter', onWindowDragEnter, true);
      window.removeEventListener('dragover', onWindowDragOver, true);
      window.removeEventListener('dragleave', onWindowDragLeave, true);
      window.removeEventListener('drop', onWindowDrop, false);
    };
  }, [handleUploadFiles, isWindowDragging, showToast]);

  const requestSensitiveAction = (
    actionLabel: string,
    action: () => void | Promise<void>
  ) => {
    const account = getLocalAccount();
    if (!account) {
      void action();
      return;
    }
    pendingSensitiveRef.current = action;
    setModal({ type: 'verify-sensitive', actionLabel });
  };

  const handleVerifySensitive = async (password: string): Promise<string | null> => {
    const account = getLocalAccount();
    if (!account) return null;
    const cooldown = getSensitiveCooldownRemainingSec();
    if (cooldown > 0) {
      return `Too many failed attempts. Wait ${cooldown}s before trying again.`;
    }
    try {
      const digest = await passwordDigest(password, account.salt);
      if (digest !== account.digest) {
        const result = recordPasswordFailure();
        triggerClientSensor({
          category: result.escalated ? 'brute_force' : 'auth_fail',
          severity: result.escalated ? 'high' : 'medium',
          title: result.escalated
            ? 'Repeated password attack blocked'
            : 'Failed password verification',
          detail: result.escalated
            ? `${result.streak} consecutive wrong passwords entered. Sensitive actions locked for ${result.cooldownSec}s.`
            : `Wrong local password attempt (#${result.streak}) during sensitive verification.`,
        });
        return result.escalated
          ? `Too many failed attempts. Locked for ${result.cooldownSec} seconds.`
          : 'Password not accepted.';
      }
      resetPasswordFailures();
      const action = pendingSensitiveRef.current;
      pendingSensitiveRef.current = null;
      setModal(null);
      if (action) await action();
      return null;
    } catch {
      return 'Could not verify password in this browser.';
    }
  };

  const navigate = (dest: Section) => {
    setSection(dest);
    setMenuOpen(false);
    setSearchFocused(false);
  };

  const handleOpenFolder = (folderName: string | null) => {
    if (folderName === 'Secret folder' && Date.now() > secretUnlockedUntilRef.current) {
      requestSensitiveAction('open your Secret folder', () => {
        secretUnlockedUntilRef.current = Date.now() + 60000;
        setSection('Files');
        setOpenFolder('Secret folder');
      });
      return;
    }
    setOpenFolder(folderName);
  };

  const handleOpenInCodeStudio = (id: number) => {
    const f = workspaceRef.current.files.find((x) => x.id === id);
    if (!f) return;
    if (!isCodeStudioFile(f)) {
      handleOpenFile(id);
      return;
    }
    if (f.subject === 'Secret folder' && Date.now() > secretUnlockedUntilRef.current) {
      requestSensitiveAction('open a file in the Secret folder', () => {
        secretUnlockedUntilRef.current = Date.now() + 60000;
        handleOpenInCodeStudio(id);
      });
      return;
    }
    setModal(null);
    if (f.id !== activeFileId) setRunOutput('');
    setActiveFileId(f.id);
    setEditorText(f.content || '');
    setSection('Code Studio');
  };

  const handleOpenFile = (id: number) => {
    const f = workspaceRef.current.files.find((x) => x.id === id);
    if (!f) return;
    if (f.subject === 'Secret folder' && Date.now() > secretUnlockedUntilRef.current) {
      requestSensitiveAction('open a file in the Secret folder', () => {
        secretUnlockedUntilRef.current = Date.now() + 60000;
        handleOpenFile(id);
      });
      return;
    }
    setModal(null);
    if (isHtmlWebFile(f)) {
      setModal({ type: 'web-studio', id: f.id });
    } else if (f.file_type === 'code' || f.file_type === 'web') {
      if (f.id !== activeFileId) setRunOutput('');
      setActiveFileId(f.id);
      setEditorText(f.content || '');
      setSection('Code Studio');
    } else if (
      f.file_type === 'image' ||
      f.file_type === 'png' ||
      f.mime_type?.startsWith('image/')
    ) {
      setModal({ type: 'image', id: f.id });
    } else if (f.file_type === 'pdf') {
      setModal({ type: 'review-studio', id: f.id });
    } else if (f.file_type === 'docx') {
      setModal({ type: 'review-studio', id: f.id });
    } else {
      setModal({ type: 'review-studio', id: f.id });
    }
  };

  const handleCreateFolder = (rawName: string) => {
    const name = rawName.trim();
    if (!name) {
      showToast('Enter a folder name');
      return;
    }
    const existingNames = [
      'Personal workspace',
      'Done projects',
      'Secret folder',
      ...workspace.subjects.map((s) => s.subject_name),
      ...workspace.folders.map((f) => f.name),
    ];
    if (existingNames.some((n) => n.toLowerCase() === name.toLowerCase())) {
      showToast('A folder with that name already exists');
      return;
    }
    const nextFolder: CustomFolder = { id: Date.now(), name };
    updateWorkspace((prev) => ({
      ...prev,
      folders: [...prev.folders, nextFolder],
      activity: [
        {
          action_type: 'created',
          file_name: name,
          details: 'Folder created',
          timestamp: new Date().toISOString(),
        },
        ...prev.activity,
      ].slice(0, 30),
    }));
    if (cloudUserRef.current) {
      void syncFolderToCloud(cloudUserRef.current.uid, nextFolder).catch(() => undefined);
    }
    publishActivity({
      action_type: 'created',
      file_name: name,
      details: 'Created folder',
    });
    setModal(null);
    showToast('Folder created');
  };

  const handleRenameFolder = (id: number, rawName: string) => {
    const nextName = rawName.trim();
    const target = workspace.folders.find((f) => f.id === id);
    if (!target) return;
    if (!nextName) {
      showToast('Enter a folder name');
      return;
    }
    const existingNames = [
      'Personal workspace',
      'Done projects',
      'Secret folder',
      ...workspace.subjects.map((s) => s.subject_name),
      ...workspace.folders.filter((f) => f.id !== id).map((f) => f.name),
    ];
    if (existingNames.some((n) => n.toLowerCase() === nextName.toLowerCase())) {
      showToast('A folder with that name already exists');
      return;
    }
    const updatedFiles = workspace.files.filter((f) => f.subject === target.name);
    updateWorkspace((prev) => ({
      ...prev,
      folders: prev.folders.map((f) => (f.id === id ? { ...f, name: nextName } : f)),
      files: prev.files.map((f) =>
        f.subject === target.name ? { ...f, subject: nextName, updated_at: new Date().toISOString() } : f
      ),
      activity: [
        {
          action_type: 'edited',
          file_name: nextName,
          details: `Renamed folder from ${target.name}`,
          timestamp: new Date().toISOString(),
        },
        ...prev.activity,
      ].slice(0, 30),
    }));
    if (openFolder === target.name) {
      setOpenFolder(nextName);
    }
    if (cloudUserRef.current) {
      const uid = cloudUserRef.current.uid;
      void syncFolderToCloud(uid, { id, name: nextName }).catch(() => undefined);
      updatedFiles.forEach((f) => {
        void syncFileToCloud(uid, { ...f, subject: nextName }).catch(() => undefined);
      });
    }
    setModal(null);
    showToast('Folder renamed');
  };

  const handleDeleteFolder = (id: number) => {
    const target = workspace.folders.find((f) => f.id === id);
    if (!target) return;
    setModal({
      type: 'confirm',
      title: `Delete folder "${target.name}"?`,
      message: 'Files inside this folder will be kept and moved to Personal workspace.',
      confirmLabel: 'Delete folder',
      onConfirm: () => {
        const affectedFiles = workspaceRef.current.files.filter((f) => f.subject === target.name);
        const now = new Date().toISOString();
        updateWorkspace((prev) => ({
          ...prev,
          folders: prev.folders.filter((f) => f.id !== id),
          files: prev.files.map((f) =>
            f.subject === target.name ? { ...f, subject: 'Personal workspace', updated_at: now } : f
          ),
          activity: [
            {
              action_type: 'deleted',
              file_name: target.name,
              details: 'Folder removed',
              timestamp: now,
            },
            ...prev.activity,
          ].slice(0, 30),
        }));
        if (openFolder === target.name) {
          setOpenFolder(null);
        }
        if (cloudUserRef.current) {
          const uid = cloudUserRef.current.uid;
          void deleteFolderFromCloud(uid, id).catch(() => undefined);
          affectedFiles.forEach((f) => {
            void syncFileToCloud(uid, { ...f, subject: 'Personal workspace', updated_at: now }).catch(
              () => undefined
            );
          });
        }
        setModal(null);
        showToast('Folder deleted');
      },
    });
  };

  const handleDownloadFolderZip = async (folderName: string) => {
    const runExport = async () => {
      const items = workspaceRef.current.files.filter(
        (f) => (f.subject || 'Personal workspace') === folderName
      );
      if (!items.length) {
        showToast(`"${folderName}" has no files to export`);
        return;
      }
      try {
        const zip = new JSZip();
        const usedNames = new Set<string>();
        for (const f of items) {
          const blob = await fetchFileBlob(f);
          const original = f.file_name || `file-${f.id}`;
          let entryName = original;
          let counter = 2;
          while (usedNames.has(entryName.toLowerCase())) {
            const dotIdx = original.lastIndexOf('.');
            entryName =
              dotIdx > 0
                ? `${original.slice(0, dotIdx)} (${counter})${original.slice(dotIdx)}`
                : `${original} (${counter})`;
            counter += 1;
          }
          usedNames.add(entryName.toLowerCase());
          zip.file(entryName, blob);
        }
        const archiveBlob = await zip.generateAsync({ type: 'blob' });
        const safeName = folderName.toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
        const url = URL.createObjectURL(archiveBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${safeName || 'folder'}.zip`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast(`Downloaded ${items.length} ${items.length === 1 ? 'file' : 'files'} as ZIP`);
      } catch {
        showToast(`Could not export "${folderName}" as ZIP`);
      }
    };

    if (folderName === 'Secret folder' && Date.now() > secretUnlockedUntilRef.current) {
      requestSensitiveAction('export the Secret folder as a ZIP archive', () => {
        secretUnlockedUntilRef.current = Date.now() + 60000;
        void runExport();
      });
      return;
    }
    await runExport();
  };

  const handleMoveFile = (id: number, destination: string) => {
    const f = workspaceRef.current.files.find((x) => x.id === id);
    if (!f) return;
    const currentFolder = f.subject || 'Personal workspace';
    if (currentFolder === destination) {
      setModal(null);
      showToast(`Already in "${destination}"`);
      return;
    }
    const executeMove = () => {
      const now = new Date().toISOString();
      if (f.isBuiltIn) {
        const copied: WorkspaceFile = {
          ...f,
          id: Date.now() + Math.floor(Math.random() * 1000),
          subject: destination,
          isBuiltIn: false,
          isReadOnly: false,
          source_device: 'Workspace copy',
          created_at: now,
          updated_at: now,
        };
        updateWorkspace((prev) => ({
          ...prev,
          files: [copied, ...prev.files],
          activity: [
            {
              action_type: 'copied',
              file_name: copied.file_name,
              details: `Copied to ${destination}`,
              timestamp: now,
            },
            ...prev.activity,
          ].slice(0, 30),
        }));
        if (cloudUserRef.current) {
          void syncFileToCloud(cloudUserRef.current.uid, copied).catch(() => undefined);
        }
        setModal(null);
        showToast(`Copied to "${destination}" (original kept in ${currentFolder})`);
        return;
      }

      updateWorkspace((prev) => ({
        ...prev,
        files: prev.files.map((item) =>
          item.id === id ? { ...item, subject: destination, updated_at: now } : item
        ),
        activity: [
          {
            action_type: 'edited',
            file_name: f.file_name,
            details: `Moved to ${destination}`,
            timestamp: now,
          },
          ...prev.activity,
        ].slice(0, 30),
      }));
      if (cloudUserRef.current) {
        void syncFileToCloud(cloudUserRef.current.uid, {
          ...f,
          subject: destination,
          updated_at: now,
        }).catch(() => undefined);
      }
      setModal(null);
      showToast(`Transferred to "${destination}"`);
    };

    if (destination === 'Secret folder' && Date.now() > secretUnlockedUntilRef.current) {
      requestSensitiveAction('transfer a file into the Secret folder', () => {
        secretUnlockedUntilRef.current = Date.now() + 60000;
        executeMove();
      });
      return;
    }
    executeMove();
  };

  const handleBatchMoveFiles = (ids: number[], destination: string) => {
    const idSet = new Set(ids);
    const initialTargets = workspaceRef.current.files.filter((x) => idSet.has(x.id));
    if (!initialTargets.length) {
      setModal(null);
      clearSelection();
      return;
    }
    const initialMovable = initialTargets.filter(
      (f) => (f.subject || 'Personal workspace') !== destination
    );
    if (!initialMovable.length) {
      setModal(null);
      clearSelection();
      showToast(
        initialTargets.length === 1
          ? `Already in "${destination}"`
          : `Selected files are already in "${destination}"`
      );
      return;
    }

    const executeBatchMove = () => {
      const currentFiles = workspaceRef.current.files;
      const targets = currentFiles.filter(
        (f) => idSet.has(f.id) && (f.subject || 'Personal workspace') !== destination
      );
      if (!targets.length) {
        setModal(null);
        clearSelection();
        return;
      }

      const now = new Date().toISOString();
      const existingIds = new Set(currentFiles.map((f) => f.id));
      const baseId = Date.now();
      const copiedFiles: WorkspaceFile[] = [];
      const movedIds = new Set<number>();
      const movedFiles: WorkspaceFile[] = [];

      targets.forEach((f, idx) => {
        if (f.isBuiltIn) {
          let nextId = baseId + idx * 17 + Math.floor(Math.random() * 16);
          while (existingIds.has(nextId)) nextId += 1;
          existingIds.add(nextId);
          copiedFiles.push({
            ...f,
            id: nextId,
            subject: destination,
            isBuiltIn: false,
            isReadOnly: false,
            source_device: 'Workspace copy',
            created_at: now,
            updated_at: now,
          });
        } else {
          movedIds.add(f.id);
          movedFiles.push({ ...f, subject: destination, updated_at: now });
        }
      });

      const totalCount = movedFiles.length + copiedFiles.length;
      const summaryName =
        totalCount === 1
          ? (movedFiles[0] || copiedFiles[0]).file_name
          : `${totalCount} files`;
      const details =
        movedFiles.length > 0 && copiedFiles.length > 0
          ? `Moved ${movedFiles.length} and copied ${copiedFiles.length} locked to ${destination}`
          : copiedFiles.length > 0
          ? `Copied to ${destination}`
          : `Moved to ${destination}`;

      updateWorkspace((prev) => ({
        ...prev,
        files: [
          ...copiedFiles,
          ...prev.files.map((item) =>
            movedIds.has(item.id) ? { ...item, subject: destination, updated_at: now } : item
          ),
        ],
        activity: [
          {
            action_type: copiedFiles.length > 0 && movedFiles.length === 0 ? 'copied' : 'edited',
            file_name: summaryName,
            details,
            timestamp: now,
          },
          ...prev.activity,
        ].slice(0, 30),
      }));

      if (cloudUserRef.current) {
        const uid = cloudUserRef.current.uid;
        [...copiedFiles, ...movedFiles].forEach((item) => {
          void syncFileToCloud(uid, item).catch(() => undefined);
        });
      }

      setModal(null);
      clearSelection();
      if (movedFiles.length > 0 && copiedFiles.length > 0) {
        showToast(
          `Transferred ${movedFiles.length} ${
            movedFiles.length === 1 ? 'file' : 'files'
          } and copied ${copiedFiles.length} locked ${
            copiedFiles.length === 1 ? 'file' : 'files'
          } to "${destination}"`
        );
      } else if (copiedFiles.length > 0) {
        showToast(
          copiedFiles.length === 1
            ? `Copied to "${destination}" (original kept)`
            : `Copied ${copiedFiles.length} locked files to "${destination}"`
        );
      } else {
        showToast(
          movedFiles.length === 1
            ? `Transferred to "${destination}"`
            : `Transferred ${movedFiles.length} files to "${destination}"`
        );
      }
    };

    if (destination === 'Secret folder' && Date.now() > secretUnlockedUntilRef.current) {
      requestSensitiveAction('transfer files into the Secret folder', () => {
        secretUnlockedUntilRef.current = Date.now() + 60000;
        executeBatchMove();
      });
      return;
    }
    executeBatchMove();
  };

  const handleCreateSubject = (
    code: string,
    name: string,
    semester: string,
    instructor: string
  ) => {
    const trimmedCode = code.trim();
    const trimmedName = name.trim();
    if (!trimmedCode || !trimmedName) {
      showToast('Enter both a subject code and name');
      return;
    }
    const existingNames = [
      'Personal workspace',
      'Done projects',
      'Secret folder',
      ...workspaceRef.current.subjects.map((s) => s.subject_name),
      ...workspaceRef.current.folders.map((f) => f.name),
    ];
    if (existingNames.some((n) => n.toLowerCase() === trimmedName.toLowerCase())) {
      showToast('A subject or folder with that name already exists');
      return;
    }
    const nextSubject: Subject = {
      id: Date.now(),
      subject_code: trimmedCode,
      subject_name: trimmedName,
      semester: semester.trim(),
      instructor: instructor.trim(),
    };
    updateWorkspace((prev) => ({
      ...prev,
      subjects: [nextSubject, ...prev.subjects],
    }));
    if (cloudUserRef.current) {
      void syncSubjectToCloud(cloudUserRef.current.uid, nextSubject).catch(() => undefined);
    }
    setModal(null);
    showToast('Subject created');
  };

  const handleCreateFile = (rawName: string, kind: string, destination: string) => {
    let name = sanitizeFileNameInput(rawName);
    if (!name || name.includes('..') || name.startsWith('.') || name.endsWith('.')) {
      showToast('Enter a valid file name');
      return;
    }
    const extMap: Record<string, string> = {
      javascript: 'js',
      typescript: 'ts',
      python: 'py',
      java: 'java',
      c: 'c',
      cpp: 'cpp',
      csharp: 'cs',
      go: 'go',
      rust: 'rs',
      php: 'php',
      ruby: 'rb',
      swift: 'swift',
      kotlin: 'kt',
      sql: 'sql',
      html: 'html',
      css: 'css',
      json: 'json',
      markdown: 'md',
      shell: 'sh',
      plaintext: 'txt',
      pdf: 'pdf',
      docx: 'docx',
    };
    if (!name.includes('.')) {
      name += `.${extMap[kind] || 'txt'}`;
    }
    const ext = (name.split('.').pop() || '').toLowerCase();
    const isDoc = ext === 'pdf' || ext === 'docx';
    const content =
      ext === 'html'
        ? '<!doctype html>\n<html>\n<head><title>New page</title></head>\n<body>\n  <h1>Hello, world.</h1>\n</body>\n</html>'
        : isDoc || ext === 'txt' || ext === 'md'
        ? ''
        : ext === 'py' || ext === 'sh'
        ? '# Start writing here\n'
        : ext === 'sql'
        ? '-- Write SQL queries here\n'
        : ext === 'json'
        ? '{\n  \n}\n'
        : ext === 'css'
        ? '/* Stylesheet */\n'
        : '// Start writing here\n';

    const now = new Date().toISOString();
    const record: WorkspaceFile = {
      id: Date.now(),
      file_name: name,
      file_type: isDoc ? (ext as 'pdf' | 'docx') : fileType(name),
      language: languageFor(name),
      subject: destination || 'Personal workspace',
      file_size: new Blob([content]).size,
      source_device: 'Workspace Editor',
      content,
      created_at: now,
      updated_at: now,
    };

    updateWorkspace((prev) => ({
      ...prev,
      files: [record, ...prev.files],
      activity: [
        {
          action_type: 'created',
          file_name: name,
          details: `Saved in ${record.subject}`,
          timestamp: now,
        },
        ...prev.activity,
      ].slice(0, 30),
    }));
    if (cloudUserRef.current) {
      void syncFileToCloud(cloudUserRef.current.uid, record).catch(() => undefined);
    }
    publishActivity({
      action_type: 'created',
      file_name: name,
      details: `Saved in ${record.subject}`,
    });

    setRunOutput('');
    setActiveFileId(record.id);
    setEditorText(record.content);
    setOpenFolder(record.subject);
    if (record.file_type === 'code' || record.file_type === 'web') {
      setModal(null);
      setSection('Code Studio');
    } else {
      setSection('Files');
      setModal({
        type: 'document',
        id: record.id,
        docType:
          record.file_type === 'pdf'
            ? 'pdf'
            : record.file_type === 'docx'
            ? 'docx'
            : 'text',
      });
    }
    showToast('File created');
  };

  const handleUpdateFileContent = (id: number, nextContent: string) => {
    const currentFiles = workspaceRef.current.files;
    const f = currentFiles.find((x) => x.id === id);
    if (!f) return;
    if (f.isReadOnly) {
      showToast(`"${f.file_name}" is a locked built-in file and cannot be changed or updated.`);
      return;
    }
    const contentBytes = new Blob([nextContent]).size;
    const nextSize =
      f.assetUrl && !nextContent.startsWith('data:') ? f.file_size || contentBytes : contentBytes;
    const currentUsed = currentFiles.reduce((sum, item) => sum + (Number(item.file_size) || 0), 0);
    if (currentUsed - (Number(f.file_size) || 0) + nextSize > MAX_WORKSPACE_BYTES) {
      showToast('Save rejected: 100 MB workspace limit exceeded');
      return;
    }
    const now = new Date().toISOString();
    updateWorkspace((prev) => ({
      ...prev,
      files: prev.files.map((item) =>
        item.id === f.id
          ? { ...item, content: nextContent, file_size: nextSize, updated_at: now }
          : item
      ),
      activity: [
        { action_type: 'edited', file_name: f.file_name, details: '', timestamp: now },
        ...prev.activity,
      ].slice(0, 30),
    }));
    if (cloudUserRef.current) {
      void syncFileToCloud(cloudUserRef.current.uid, {
        ...f,
        content: nextContent,
        file_size: nextSize,
        updated_at: now,
      }).catch(() => undefined);
    }
    publishActivity({
      action_type: 'edited',
      file_name: f.file_name,
      details: 'Saved changes',
    });
    if (activeFileId === f.id) {
      setEditorText(nextContent);
    }
    showToast(dbReady ? 'File changes saved' : 'File changes saved in this browser');
  };

  const handleSaveEditor = () => {
    const currentFiles = workspaceRef.current.files;
    const f =
      currentFiles.find((x) => x.id === activeFileId) ||
      currentFiles.find((x) => isCodeStudioFile(x));
    if (!f) return;
    if (f.isReadOnly) {
      setEditorText(f.content || '');
      showToast(`"${f.file_name}" is a locked built-in file and cannot be changed or updated.`);
      return;
    }
    if (f.id !== activeFileId) {
      setActiveFileId(f.id);
    }
    handleUpdateFileContent(f.id, editorText);
  };

  const handleSaveFile = (id: number) => {
    const latest = workspaceRef.current;
    const f = latest.files.find((x) => x.id === id);
    if (!f) return;
    if (f.isReadOnly) {
      if (modal?.type === 'menu') {
        setModal(null);
      }
      showToast(`"${f.file_name}" is a locked built-in file and cannot be changed or updated.`);
      return;
    }
    if (id === activeFileId) {
      handleSaveEditor();
      return;
    }
    void persistWorkspace(latest);
    if (cloudUserRef.current) {
      void syncFileToCloud(cloudUserRef.current.uid, f).catch(() => undefined);
    }
    if (modal?.type === 'menu') {
      setModal(null);
    }
    showToast(dbReady ? 'File saved to browser database' : 'File saved in this browser');
  };

  const handleRenameFile = (id: number, rawName: string) => {
    const target = workspaceRef.current.files.find((x) => x.id === id);
    if (target?.isReadOnly) {
      setModal(null);
      triggerClientSensor({
        category: 'locked_file',
        severity: 'medium',
        title: 'Blocked edit on protected built-in file',
        detail: `Attempted to rename locked file "${target.file_name}".`,
        showBanner: false,
      });
      showToast(`"${target.file_name}" is a locked built-in file and cannot be renamed or changed.`);
      return;
    }
    const name = sanitizeFileNameInput(rawName);
    const dotIdx = name.lastIndexOf('.');
    if (
      !name ||
      name.includes('..') ||
      name.startsWith('.') ||
      name.endsWith('.') ||
      dotIdx <= 0 ||
      dotIdx >= name.length - 1
    ) {
      showToast('Enter a valid file name with its extension');
      return;
    }
    const now = new Date().toISOString();
    const nextLang = languageFor(name);
    const nextType = fileType(name);
    updateWorkspace((prev) => ({
      ...prev,
      files: prev.files.map((item) =>
        item.id === id
          ? {
              ...item,
              file_name: name,
              language: nextLang,
              file_type: nextType,
              updated_at: now,
            }
          : item
      ),
      activity: [
        { action_type: 'edited', file_name: name, details: 'Renamed file', timestamp: now },
        ...prev.activity,
      ].slice(0, 30),
    }));
    if (cloudUserRef.current && target) {
      void syncFileToCloud(cloudUserRef.current.uid, {
        ...target,
        file_name: name,
        language: nextLang,
        file_type: nextType,
        updated_at: now,
      }).catch(() => undefined);
    }
    publishActivity({
      action_type: 'edited',
      file_name: name,
      details: 'Renamed file',
    });
    setModal(null);
    showToast('File renamed and saved');
  };

  const handleDeleteFile = (id: number) => {
    const f = workspaceRef.current.files.find((x) => x.id === id);
    if (f && f.isBuiltIn) {
      triggerClientSensor({
        category: 'locked_file',
        severity: 'medium',
        title: 'Blocked deletion of protected built-in file',
        detail: `Attempted to delete locked file "${f.file_name}".`,
        showBanner: false,
      });
      showToast(`"${f.file_name}" is locked and cannot be deleted.`);
      return;
    }
    setModal({
      type: 'confirm',
      title: `Delete ${f?.file_name || 'this file'}?`,
      message: 'This removes the file from this workspace. This action cannot be undone.',
      confirmLabel: 'Delete file',
      onConfirm: () => {
        const now = new Date().toISOString();
        const remaining = workspaceRef.current.files.filter((x) => x.id !== id);
        const trackRemovedBuiltIn = REMOVABLE_BUILT_IN_IDS.has(id);
        updateWorkspace((prev) => ({
          ...prev,
          files: prev.files.filter((x) => x.id !== id),
          deletedBuiltInIds: trackRemovedBuiltIn
            ? Array.from(new Set([...(prev.deletedBuiltInIds || []), id]))
            : prev.deletedBuiltInIds || [],
          activity: [
            {
              action_type: 'deleted',
              file_name: f?.file_name || 'File',
              details: '',
              timestamp: now,
            },
            ...prev.activity,
          ].slice(0, 30),
        }));
        if (cloudUserRef.current) {
          void deleteFileFromCloud(cloudUserRef.current.uid, id).catch(() => undefined);
        }
        publishActivity({
          action_type: 'deleted',
          file_name: f?.file_name || 'File',
          details: 'Removed from workspace',
        });
        if (activeFileId === id) {
          const nextCode = remaining.find((x) => isCodeStudioFile(x));
          setActiveFileId(nextCode?.id ?? null);
          setEditorText(nextCode?.content || '');
          setRunOutput('');
        }
        setSelectedFileIds((prev) => prev.filter((x) => x !== id));
        setModal(null);
        showToast('File deleted');
      },
    });
  };

  const handleDeleteSelectedFiles = (ids: number[]) => {
    const idSet = new Set(ids);
    const targets = workspaceRef.current.files.filter((x) => idSet.has(x.id));
    if (!targets.length) {
      clearSelection();
      return;
    }
    const deletable = targets.filter((f) => !f.isBuiltIn);
    const lockedFiles = targets.filter((f) => f.isBuiltIn);
    if (deletable.length === 0) {
      triggerClientSensor({
        category: 'locked_file',
        severity: 'medium',
        title: 'Blocked bulk delete of protected files',
        detail: `Attempted to delete ${lockedFiles.length} locked built-in file(s).`,
        showBanner: false,
      });
      showToast('Locked files cannot be deleted.');
      return;
    }

    const deletableIds = new Set(deletable.map((f) => f.id));
    const lockedNote =
      lockedFiles.length > 0
        ? ` ${lockedFiles.length} locked ${
            lockedFiles.length === 1 ? 'file' : 'files'
          } will remain untouched.`
        : '';

    setModal({
      type: 'confirm',
      title:
        deletable.length === 1
          ? `Delete ${deletable[0].file_name}?`
          : `Delete ${deletable.length} files?`,
      message: `This removes ${
        deletable.length === 1 ? 'the selected file' : `${deletable.length} selected files`
      } from this workspace. This action cannot be undone.${lockedNote}`,
      confirmLabel: deletable.length === 1 ? 'Delete file' : `Delete ${deletable.length} files`,
      onConfirm: () => {
        const now = new Date().toISOString();
        const currentFiles = workspaceRef.current.files;
        const removed = currentFiles.filter((x) => deletableIds.has(x.id) && !x.isBuiltIn);
        const remaining = currentFiles.filter((x) => !deletableIds.has(x.id) || x.isBuiltIn);
        if (!removed.length) {
          clearSelection();
          setModal(null);
          return;
        }
        const removedBuiltInIds = removed
          .filter((x) => REMOVABLE_BUILT_IN_IDS.has(x.id))
          .map((x) => x.id);
        const summaryName =
          removed.length === 1 ? removed[0].file_name : `${removed.length} files`;
        const details =
          removed.length > 1
            ? `${removed
                .slice(0, 3)
                .map((f) => f.file_name)
                .join(', ')}${removed.length > 3 ? ` +${removed.length - 3} more` : ''}`
            : '';

        updateWorkspace((prev) => ({
          ...prev,
          files: prev.files.filter((x) => !deletableIds.has(x.id) || x.isBuiltIn),
          deletedBuiltInIds:
            removedBuiltInIds.length > 0
              ? Array.from(new Set([...(prev.deletedBuiltInIds || []), ...removedBuiltInIds]))
              : prev.deletedBuiltInIds || [],
          activity: [
            {
              action_type: 'deleted',
              file_name: summaryName,
              details,
              timestamp: now,
            },
            ...prev.activity,
          ].slice(0, 30),
        }));

        if (cloudUserRef.current) {
          const uid = cloudUserRef.current.uid;
          removed.forEach((f) => {
            void deleteFileFromCloud(uid, f.id).catch(() => undefined);
          });
        }
        publishActivity({
          action_type: 'deleted',
          file_name: summaryName,
          details: details || 'Removed from workspace',
        });

        if (activeFileId !== null && deletableIds.has(activeFileId)) {
          const nextCode = remaining.find((x) => isCodeStudioFile(x));
          setActiveFileId(nextCode?.id ?? null);
          setEditorText(nextCode?.content || '');
          setRunOutput('');
        }
        clearSelection();
        setModal(null);
        showToast(removed.length === 1 ? 'File deleted' : `Deleted ${removed.length} files`);
      },
    });
  };

  const handleDownloadFile = (id: number, contentOverride?: string) => {
    const f = workspaceRef.current.files.find((x) => x.id === id);
    if (!f) return;
    requestSensitiveAction('download a workspace file', async () => {
      try {
        const latest = workspaceRef.current.files.find((x) => x.id === id) || f;
        const targetFile =
          contentOverride !== undefined && !latest.isReadOnly
            ? { ...latest, content: contentOverride }
            : latest;
        const blob = await fetchFileBlob(targetFile);
        triggerBlobDownload(blob, f.file_name);
        setModal((prev) =>
          prev?.type === 'menu' || prev?.type === 'share' || prev?.type === 'quick-actions'
            ? null
            : prev
        );
        showToast('Download started');
      } catch {
        showToast('Could not download this file');
      }
    });
  };

  const handleDownloadSelectedFiles = (ids: number[]) => {
    const idSet = new Set(ids);
    const targets = workspaceRef.current.files.filter((x) => idSet.has(x.id));
    if (!targets.length) {
      clearSelection();
      return;
    }
    if (targets.length === 1) {
      handleDownloadFile(targets[0].id);
      clearSelection();
      return;
    }

    requestSensitiveAction('download selected workspace files', async () => {
      try {
        const zip = new JSZip();
        const usedNames = new Set<string>();
        for (const f of targets) {
          const blob = await fetchFileBlob(f);
          const original = f.file_name || `file-${f.id}`;
          let entryName = original;
          let counter = 2;
          while (usedNames.has(entryName.toLowerCase())) {
            const dotIdx = original.lastIndexOf('.');
            entryName =
              dotIdx > 0
                ? `${original.slice(0, dotIdx)} (${counter})${original.slice(dotIdx)}`
                : `${original} (${counter})`;
            counter += 1;
          }
          usedNames.add(entryName.toLowerCase());
          zip.file(entryName, blob);
        }
        const archiveBlob = await zip.generateAsync({ type: 'blob' });
        triggerBlobDownload(archiveBlob, 'selected-files.zip');
        clearSelection();
        showToast(`Downloaded ${targets.length} files as ZIP`);
      } catch {
        showToast('Could not download the selected files');
      }
    });
  };

  const handleShareWithDevice = async (id: number) => {
    const f = workspaceRef.current.files.find((x) => x.id === id);
    if (!f) return;
    const blob = await fetchFileBlob(f);
    const file = new File([blob], f.file_name, {
      type: f.mime_type || blob.type || 'application/octet-stream',
    });
    try {
      if (navigator.canShare?.({ files: [file] }) && navigator.share) {
        await navigator.share({
          files: [file],
          title: f.file_name,
          text: 'Shared from File Code Manager',
        });
        showToast('Share sheet opened');
      } else {
        showToast('Browser share sheet unavailable; download a copy to attach.');
      }
    } catch (err) {
      if (err instanceof Error && err.name !== 'AbortError') {
        showToast('Could not open device share sheet');
      }
    }
  };

  const handleCopyFileDetails = async (id: number) => {
    const f = workspaceRef.current.files.find((x) => x.id === id);
    if (!f) return;
    const text = `File: ${f.file_name}\nType: ${f.file_type.toUpperCase()}\nSize: ${fmtSize(
      f.file_size || 0
    )}\nFolder: ${f.subject || 'Personal workspace'}`;
    const copied = await copyTextCrossPlatform(text);
    showToast(copied ? 'File details copied' : 'Clipboard unavailable in this browser');
  };

  const handleRunCode = async (options?: {
    stdin?: string;
    languageOverride?: string;
    codeOverride?: string;
    fileIdOverride?: number;
    fileOverride?: WorkspaceFile;
  }) => {
    const currentFiles = workspaceRef.current.files;
    const lookupId = options?.fileIdOverride ?? activeFileId;
    const activeFile =
      options?.fileOverride ||
      currentFiles.find((x) => x.id === lookupId) ||
      currentFiles.find((x) => isCodeStudioFile(x)) ||
      null;
    if (!activeFile) return;

    const sourceCode =
      options?.codeOverride !== undefined
        ? options.codeOverride
        : activeFile.isReadOnly || activeFile.id !== activeFileId
        ? activeFile.content || ''
        : editorText;

    let effectiveLang = (options?.languageOverride || activeFile.language || 'plaintext').toLowerCase();
    let detectionNotice = '';
    if (effectiveLang === 'plaintext') {
      const detected = analyzeTextAsCode(sourceCode, activeFile.file_name);
      if (detected.isCode || detected.language === 'markdown') {
        effectiveLang = detected.language;
        detectionNotice = `[Detected ${detected.label} from ${activeFile.file_name} — convert to .${detected.extension} to save as a code file]\n`;
      } else {
        const msg =
          'No executable code was detected in this .txt file. Use "Analyze / Convert…" to pick a language if you want to convert it.';
        setRunOutput(msg);
        return { output: msg };
      }
    }

    if (isHtmlPreviewFile({ file_name: activeFile.file_name, language: effectiveLang })) {
      if (!activeFile.isReadOnly && options?.codeOverride === undefined) {
        updateWorkspace((prev) => ({
          ...prev,
          files: prev.files.map((item) =>
            item.id === activeFile.id ? { ...item, content: sourceCode } : item
          ),
        }));
      }
      setRunOutput('HTML preview updated');
      showToast('HTML preview updated in Output');
      return { output: 'HTML preview updated' };
    }

    if (effectiveLang === 'json') {
      try {
        const parsed = JSON.parse(sourceCode);
        const pretty = `${detectionNotice}[Valid JSON]\n${JSON.stringify(parsed, null, 2)}`;
        setRunOutput(pretty);
        return { output: pretty };
      } catch (err) {
        const msg = `${detectionNotice}JSON syntax error: ${
          err instanceof Error ? err.message : 'Invalid JSON'
        }`;
        setRunOutput(msg);
        return { output: msg };
      }
    }

    if (effectiveLang === 'markdown') {
      const msg = `${detectionNotice}Markdown preview ready.`;
      setRunOutput(msg);
      return { output: msg };
    }

    const stdin = options?.stdin || '';

    if (isServerRunnableLanguage(effectiveLang)) {
      setRunOutput(`Running ${getLanguageSpec(effectiveLang).label}…`);
      try {
        const resp = await fetch(resolveApiUrl('api/compile-run'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            language: effectiveLang,
            code: sourceCode,
            stdin,
          }),
        });
        const contentType = (resp.headers.get('content-type') || '').toLowerCase();
        if (!contentType.includes('application/json')) {
          const staticMsg =
            `${detectionNotice}Server compiler is unavailable on static hosting. HTML, JavaScript, and JSON still run directly in your browser.`;
          setRunOutput(staticMsg);
          return { output: staticMsg, compilerOutput: staticMsg };
        }
        const data = (await resp.json()) as {
          compiled?: boolean;
          compiler?: string;
          compilerOutput?: string;
          stdout?: string;
          stderr?: string;
          exitCode?: number;
          timedOut?: boolean;
          durationMs?: number;
          error?: string;
        };

        if (!resp.ok || data.error) {
          const msg = `${detectionNotice}${data.error || 'Compiler request failed.'}`;
          setRunOutput(msg);
          return { output: msg, compilerOutput: msg };
        }

        if (!data.compiled) {
          const errOut = `${detectionNotice}[${data.compiler} compilation failed · exit ${data.exitCode}]\n${data.compilerOutput || ''}`;
          setRunOutput(errOut);
          return {
            output: errOut,
            compilerOutput: data.compilerOutput || errOut,
          };
        }

        const parts = [
          detectionNotice ? detectionNotice.trimEnd() : '',
          data.compilerOutput ? `[Compiler warnings]\n${data.compilerOutput}` : '',
          data.stdout || '',
          data.stderr ? `[stderr]\n${data.stderr}` : '',
          `\n[Exited with code ${data.exitCode ?? 0}${data.timedOut ? ' (timed out)' : ''} in ${data.durationMs ?? 0} ms]`,
        ].filter(Boolean);
        const formatted = parts.join('\n');
        setRunOutput(formatted);
        return {
          output: formatted,
          compilerOutput: data.compilerOutput || '',
        };
      } catch {
        const offlineMsg =
          `${detectionNotice}Offline or compiler server unreachable. Server compilation (C, C++, Python, TypeScript, SQL, Bash) requires an active connection; HTML, JavaScript, and JSON still run offline in your browser.`;
        setRunOutput(offlineMsg);
        return { output: offlineMsg, compilerOutput: offlineMsg };
      }
    }

    if (effectiveLang !== 'javascript') {
      const spec = getLanguageSpec(effectiveLang);
      const msg = `${detectionNotice}${spec.label}: ${spec.runtimeLabel}. Built-in execution supports C, C++, Python, TypeScript, JavaScript, SQL, Bash, JSON, and HTML.`;
      setRunOutput(msg);
      return { output: msg };
    }

    setRunOutput('Running…');
    return await new Promise<{ output: string }>((resolve) => {
      const doneToken = `__DONE_${Math.random().toString(36).slice(2)}_${Date.now()}__`;
      const workerCode = `const __fmt=(x)=>{if(x===undefined)return'undefined';if(x===null)return'null';if(typeof x==='string')return x;if(typeof x==='bigint')return x.toString()+'n';if(typeof x==='symbol'||typeof x==='function')return x.toString();try{const s=JSON.stringify(x);return s===undefined?String(x):s;}catch{return String(x);}};self.console={log:(...a)=>postMessage(a.map(__fmt).join(' ')),error:(...a)=>postMessage('Error: '+a.map(__fmt).join(' ')),warn:(...a)=>postMessage(a.map(__fmt).join(' '))};try{(new Function(${JSON.stringify(
        sourceCode
      )}))()}catch(e){postMessage('Error: '+(e&&e.message?e.message:String(e)))}postMessage(${JSON.stringify(
        doneToken
      )});close();`;
      const blobUrl = URL.createObjectURL(
        new Blob([workerCode], { type: 'text/javascript' })
      );
      const worker = new Worker(blobUrl);
      const lines: string[] = [];
      let totalChars = 0;
      let truncated = false;
      let finished = false;
      let timerId = 0;
      const finish = (completed: boolean) => {
        if (finished) return;
        finished = true;
        window.clearTimeout(timerId);
        worker.terminate();
        URL.revokeObjectURL(blobUrl);
        if (truncated) lines.push('… Output truncated.');
        if (!completed) lines.push('Execution timed out (2000 ms limit).');
        const body = lines.join('\n') || 'Program finished with no console output.';
        const outText = detectionNotice ? `${detectionNotice}${body}` : body;
        setRunOutput(outText);
        resolve({ output: outText });
      };
      worker.onmessage = (e) => {
        if (e.data === doneToken) {
          finish(true);
          return;
        }
        if (lines.length >= 500 || totalChars >= 65_536) {
          truncated = true;
          return;
        }
        const entry = String(e.data).slice(0, 4096);
        totalChars += entry.length;
        lines.push(entry);
      };
      worker.onerror = (e) => {
        lines.push(e.message || 'Runtime error');
        finish(true);
      };
      timerId = window.setTimeout(() => finish(false), 2000);
    });
  };

  const handleConvertTextFile = (
    id: number,
    options: {
      targetLanguage: string;
      targetName: string;
      createCopy: boolean;
      runAfter: boolean;
      stdin?: string;
    }
  ) => {
    const currentFiles = workspaceRef.current.files;
    const f = currentFiles.find((x) => x.id === id);
    if (!f) return;

    const targetLang = (options.targetLanguage || 'c').toLowerCase();
    const spec = getLanguageSpec(targetLang);
    const sanitizedTarget = sanitizeFileNameInput(options.targetName || '');
    let finalName = sanitizedTarget || buildConvertedFileName(f.file_name, targetLang);
    if (finalName.includes('..') || finalName.startsWith('.') || finalName.endsWith('.')) {
      showToast('Enter a valid file name');
      return;
    }
    if (!finalName.includes('.')) {
      finalName = `${finalName}.${spec.extension}`;
    }
    const mustCopy = Boolean(f.isReadOnly || options.createCopy);
    const nextType = fileType(finalName);
    const sourceContent = f.content || '';
    const nextSize = new Blob([sourceContent]).size;
    const now = new Date().toISOString();

    if (mustCopy) {
      const currentUsed = currentFiles.reduce((sum, item) => sum + (Number(item.file_size) || 0), 0);
      if (currentUsed + nextSize > MAX_WORKSPACE_BYTES) {
        showToast('Conversion rejected: 100 MB workspace limit exceeded');
        return;
      }
      const existingNames = new Set(
        currentFiles
          .filter((item) => (item.subject || 'Personal workspace') === (f.subject || 'Personal workspace'))
          .map((item) => item.file_name.toLowerCase())
      );
      if (existingNames.has(finalName.toLowerCase())) {
        const dot = finalName.lastIndexOf('.');
        const stem = dot > 0 ? finalName.slice(0, dot) : finalName;
        const ext = dot > 0 ? finalName.slice(dot) : '';
        let suffix = 1;
        while (existingNames.has(`${stem}_copy${suffix === 1 ? '' : suffix}${ext}`.toLowerCase())) {
          suffix += 1;
        }
        finalName = `${stem}_copy${suffix === 1 ? '' : suffix}${ext}`;
      }
    }

    let resultFile: WorkspaceFile;
    if (mustCopy) {
      let nextId = Date.now() + Math.floor(Math.random() * 1000);
      const idSet = new Set(currentFiles.map((item) => item.id));
      while (idSet.has(nextId)) nextId += 1;
      resultFile = {
        ...f,
        id: nextId,
        file_name: finalName,
        file_type: nextType,
        language: targetLang,
        mime_type: spec.mimeType,
        file_size: nextSize,
        source_device: `Converted from ${f.file_name}`,
        isBuiltIn: false,
        isReadOnly: false,
        created_at: now,
        updated_at: now,
      };
      updateWorkspace((prev) => ({
        ...prev,
        files: [resultFile, ...prev.files],
        activity: [
          {
            action_type: 'created',
            file_name: finalName,
            details: `Converted from ${f.file_name} (${spec.label})`,
            timestamp: now,
          },
          ...prev.activity,
        ].slice(0, 30),
      }));
    } else {
      resultFile = {
        ...f,
        file_name: finalName,
        file_type: nextType,
        language: targetLang,
        mime_type: spec.mimeType,
        file_size: nextSize,
        updated_at: now,
      };
      updateWorkspace((prev) => ({
        ...prev,
        files: prev.files.map((item) => (item.id === f.id ? resultFile : item)),
        activity: [
          {
            action_type: 'edited',
            file_name: finalName,
            details: `Converted from ${f.file_name} to ${spec.label}`,
            timestamp: now,
          },
          ...prev.activity,
        ].slice(0, 30),
      }));
    }

    if (cloudUserRef.current) {
      void syncFileToCloud(cloudUserRef.current.uid, resultFile).catch(() => undefined);
    }

    setModal(null);
    setActiveFileId(resultFile.id);
    setEditorText(sourceContent);
    setSection('Code Studio');
    if (options.stdin !== undefined) {
      setConvertStdinHint({ fileId: resultFile.id, stdin: options.stdin, seq: Date.now() });
    }
    showToast(
      mustCopy
        ? `Saved editable ${spec.label} copy “${finalName}”`
        : `Converted to ${spec.label} (${finalName})`
    );
    if (options.runAfter) {
      void handleRunCode({
        stdin: options.stdin || '',
        fileIdOverride: resultFile.id,
        fileOverride: resultFile,
        languageOverride: targetLang,
        codeOverride: sourceContent,
      });
    } else {
      setRunOutput('');
    }
  };

  const handleImportTxtAndConvert = async (picked: File) => {
    try {
      const text = await readUploadContent(picked);
      const size = new Blob([text]).size;
      const currentFiles = workspaceRef.current.files;
      const currentUsed = currentFiles.reduce((sum, item) => sum + (Number(item.file_size) || 0), 0);
      if (currentUsed + size > MAX_WORKSPACE_BYTES) {
        showToast('Import rejected: 100 MB workspace limit exceeded');
        return;
      }
      const now = new Date().toISOString();
      let nextId = Date.now() + Math.floor(Math.random() * 1000);
      const idSet = new Set(currentFiles.map((item) => item.id));
      while (idSet.has(nextId)) nextId += 1;
      const destination = openFolder || openSubject || 'Personal workspace';
      const record: WorkspaceFile = {
        id: nextId,
        file_name: picked.name || 'imported.txt',
        file_type: fileType(picked.name || 'imported.txt'),
        language: languageFor(picked.name || 'imported.txt'),
        subject: destination,
        file_size: size,
        mime_type: picked.type || 'text/plain',
        source_device: 'Imported (.txt)',
        content: text,
        created_at: now,
        updated_at: now,
      };
      updateWorkspace((prev) => ({
        ...prev,
        files: [record, ...prev.files],
        activity: [
          {
            action_type: 'uploaded',
            file_name: record.file_name,
            details: `Imported for analysis in ${destination}`,
            timestamp: now,
          },
          ...prev.activity,
        ].slice(0, 30),
      }));
      if (cloudUserRef.current) {
        void syncFileToCloud(cloudUserRef.current.uid, record).catch(() => undefined);
      }
      setActiveFileId(record.id);
      setEditorText(text);
      setModal({ type: 'convert-txt', id: record.id });
    } catch {
      showToast('Could not read the selected .txt file');
    }
  };

  const handleSaveToFolder = async () => {
    const f = workspaceRef.current.files.find((x) => x.id === activeFileId);
    if (!f) return;
    if (!f.isReadOnly) {
      handleSaveEditor();
    }
    const picker = (
      window as unknown as {
        showSaveFilePicker?: (opts: { suggestedName: string }) => Promise<{
          createWritable: () => Promise<{
            write: (data: string) => Promise<void>;
            close: () => Promise<void>;
          }>;
        }>;
      }
    ).showSaveFilePicker;

    if (!picker) {
      setModal(null);
      handleDownloadFile(f.id, f.isReadOnly ? undefined : editorText);
      return;
    }
    try {
      const handle = await picker({ suggestedName: f.file_name });
      const writable = await handle.createWritable();
      await writable.write(f.isReadOnly ? f.content || '' : editorText);
      await writable.close();
      setModal(null);
      showToast('Saved to selected location');
    } catch (err) {
      if (err instanceof Error && err.name !== 'AbortError') {
        showToast('Could not save to that location');
      }
    }
  };

  const handleExportData = () => {
    requestSensitiveAction('export workspace data', () => {
      const current = workspaceRef.current;
      const data = JSON.stringify(
        {
          profile: current.user,
          subjects: current.subjects,
          folders: current.folders,
          files: current.files,
          activity: current.activity,
        },
        null,
        2
      );
      triggerBlobDownload(new Blob([data], { type: 'application/json' }), 'campus-workspace-export.json');
      showToast('Workspace export downloaded');
    });
  };

  const handleImportBackup = async (file: File) => {
    if (file.size > 25 * 1024 * 1024) {
      showToast('Backup file exceeds 25 MB limit');
      return;
    }
    try {
      const rawText = await file.text();
      const parsed = JSON.parse(rawText) as {
        profile?: Partial<UserProfile>;
        subjects?: unknown[];
        folders?: unknown[];
        files?: unknown[];
      };
      if (!parsed || typeof parsed !== 'object') {
        showToast('Invalid backup JSON structure');
        return;
      }

      const incomingFilesRaw = Array.isArray(parsed.files) ? parsed.files : [];
      const incomingSubjectsRaw = Array.isArray(parsed.subjects) ? parsed.subjects : [];
      const incomingFoldersRaw = Array.isArray(parsed.folders) ? parsed.folders : [];

      const currentWorkspace = workspaceRef.current;
      const existingIds = new Set(currentWorkspace.files.map((f) => f.id));
      const builtInIds = new Set(
        currentWorkspace.files.filter((f) => f.isBuiltIn || f.isReadOnly).map((f) => f.id)
      );
      const builtInKeys = new Set(
        currentWorkspace.files
          .filter((f) => f.isBuiltIn || f.isReadOnly)
          .map((f) => `${(f.subject || 'Personal workspace').toLowerCase()}::${f.file_name.toLowerCase()}`)
      );
      let nextBytes = currentWorkspace.files.reduce(
        (sum, f) => sum + (Number(f.file_size) || 0),
        0
      );
      const restoredFiles: WorkspaceFile[] = [];

      for (const item of incomingFilesRaw) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Partial<WorkspaceFile>;
        if (rec.isBuiltIn === true || rec.isReadOnly === true) continue;
        if (typeof rec.id === 'number' && builtInIds.has(Math.floor(rec.id))) continue;
        const name = typeof rec.file_name === 'string' ? rec.file_name.trim().slice(0, 180) : '';
        if (!name) continue;
        const subject =
          typeof rec.subject === 'string' && rec.subject.trim()
            ? rec.subject.trim().slice(0, 120)
            : 'Personal workspace';
        if (builtInKeys.has(`${subject.toLowerCase()}::${name.toLowerCase()}`)) continue;
        const inferredType = fileType(name);
        const content = typeof rec.content === 'string' ? rec.content : '';
        if (
          inferredType === 'pdf' &&
          content.trimStart().toLowerCase().startsWith('data:') &&
          !isSafePdfUrl(content)
        ) {
          continue;
        }
        const actualSize = new Blob([content]).size;
        const parsedSize = Number(rec.file_size);
        const size =
          Number.isFinite(parsedSize) && parsedSize >= actualSize
            ? Math.floor(parsedSize)
            : actualSize;
        if (nextBytes + size > MAX_WORKSPACE_BYTES) continue;
        let id =
          typeof rec.id === 'number' && Number.isFinite(rec.id) && rec.id > 0
            ? Math.floor(rec.id)
            : Date.now() + Math.floor(Math.random() * 100000);
        while (existingIds.has(id)) {
          id += 1;
        }
        existingIds.add(id);
        nextBytes += size;
        restoredFiles.push({
          id,
          file_name: name,
          file_type: inferredType,
          language: typeof rec.language === 'string' ? rec.language : languageFor(name),
          subject,
          file_size: size,
          mime_type: typeof rec.mime_type === 'string' ? rec.mime_type : undefined,
          source_device: 'Backup Restore',
          content,
          created_at:
            typeof rec.created_at === 'string' ? rec.created_at : new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      }

      const existingSubjectNames = new Set(
        currentWorkspace.subjects.map((s) => s.subject_name.toLowerCase())
      );
      const existingSubjectIds = new Set(currentWorkspace.subjects.map((s) => s.id));
      const restoredSubjects: Subject[] = [];
      for (const item of incomingSubjectsRaw) {
        if (!item || typeof item !== 'object') continue;
        const sub = item as Partial<Subject>;
        const sName =
          typeof sub.subject_name === 'string' ? sub.subject_name.trim().slice(0, 120) : '';
        const sCode =
          typeof sub.subject_code === 'string' ? sub.subject_code.trim().slice(0, 40) : '';
        if (!sName || !sCode || existingSubjectNames.has(sName.toLowerCase())) continue;
        existingSubjectNames.add(sName.toLowerCase());
        let sid = Number(sub.id) || Date.now() + Math.floor(Math.random() * 100000);
        while (existingSubjectIds.has(sid)) sid += 1;
        existingSubjectIds.add(sid);
        restoredSubjects.push({
          id: sid,
          subject_code: sCode,
          subject_name: sName,
          semester: typeof sub.semester === 'string' ? sub.semester.slice(0, 80) : '',
          instructor: typeof sub.instructor === 'string' ? sub.instructor.slice(0, 80) : '',
        });
      }

      const existingFolderNames = new Set(
        currentWorkspace.folders.map((f) => f.name.toLowerCase())
      );
      const existingFolderIds = new Set(currentWorkspace.folders.map((f) => f.id));
      const restoredFolders: CustomFolder[] = [];
      for (const item of incomingFoldersRaw) {
        if (!item || typeof item !== 'object') continue;
        const fld = item as Partial<CustomFolder>;
        const fname = typeof fld.name === 'string' ? fld.name.trim().slice(0, 80) : '';
        if (!fname || existingFolderNames.has(fname.toLowerCase())) continue;
        existingFolderNames.add(fname.toLowerCase());
        let fid = Number(fld.id) || Date.now() + Math.floor(Math.random() * 100000);
        while (existingFolderIds.has(fid)) fid += 1;
        existingFolderIds.add(fid);
        restoredFolders.push({
          id: fid,
          name: fname,
        });
      }

      if (!restoredFiles.length && !restoredSubjects.length && !restoredFolders.length) {
        showToast('No new workspace items found in that backup');
        return;
      }

      const now = new Date().toISOString();
      updateWorkspace((prev) => ({
        ...prev,
        files: [...restoredFiles, ...prev.files],
        subjects: [...restoredSubjects, ...prev.subjects],
        folders: [...prev.folders, ...restoredFolders],
        activity: [
          {
            action_type: 'uploaded',
            file_name: file.name,
            details: `Restored ${restoredFiles.length} files, ${restoredSubjects.length} subjects`,
            timestamp: now,
          },
          ...prev.activity,
        ].slice(0, 30),
      }));

      if (cloudUserRef.current) {
        const uid = cloudUserRef.current.uid;
        restoredFiles.forEach((rf) => void syncFileToCloud(uid, rf).catch(() => undefined));
        restoredSubjects.forEach((rs) => void syncSubjectToCloud(uid, rs).catch(() => undefined));
        restoredFolders.forEach((rfl) => void syncFolderToCloud(uid, rfl).catch(() => undefined));
      }

      showToast(
        `Restored ${restoredFiles.length} files & ${restoredSubjects.length} subjects`
      );
    } catch {
      showToast('Could not parse backup JSON file');
    }
  };

  const handleConfirmDeleteAccount = () => {
    setModal({
      type: 'confirm',
      title: 'Delete this workspace?',
      message:
        'This clears your local profile, custom subjects, personal files, and activity on this browser. Locked IT111 & IT112 built-in files remain available.',
      confirmLabel: 'Delete workspace',
      onConfirm: async () => {
        clearLocalWorkspaceKeys();
        if (dbRef.current) {
          await deleteWorkspaceFromDb(dbRef.current);
        }
        const { data: resetState } = sanitizeWorkspaceData({
          ...DEFAULT_WORKSPACE,
          files: [],
          subjects: DEFAULT_WORKSPACE.subjects,
          deletedBuiltInIds: Array.from(REMOVABLE_BUILT_IN_IDS),
          activity: [],
          devices: [],
          folders: [],
        });
        setWorkspace(resetState);
        void persistWorkspace(resetState);
        const firstCode = resetState.files.find((f) => isCodeStudioFile(f));
        setActiveFileId(firstCode?.id ?? null);
        setEditorText(firstCode?.content || '');
        setRunOutput('');
        clearSelection();
        setOpenFolder(null);
        setOpenSubject(null);
        setModal(null);
        showToast('Local workspace cleared (locked built-in files kept)');
      },
    });
  };

  const q = search.trim().toLowerCase();
  const matchedFiles = workspace.files
    .filter((f) => {
      if (f.subject === 'Secret folder') return false;
      if (!q) return true;
      const metaMatch = `${f.file_name} ${f.subject || ''}`.toLowerCase().includes(q);
      const bodyMatch =
        typeof f.content === 'string' &&
        !f.content.startsWith('data:') &&
        f.content.toLowerCase().includes(q);
      return metaMatch || bodyMatch;
    })
    .slice(0, 5);
  const matchedSubjects = workspace.subjects
    .filter((s) => !q || `${s.subject_name} ${s.subject_code}`.toLowerCase().includes(q))
    .slice(0, 3);

  const navItems: Array<[Section, string, React.ReactNode]> = [
    ['Dashboard', 'Home', <BookOpen key="home" className="h-4 w-4" />],
    ['Subjects', 'Subjects', <BookOpen key="sub" className="h-4 w-4" />],
    ['Code Studio', 'Code Studio', <Code2 key="code" className="h-4 w-4" />],
    ['Files', 'My files', <FolderOpen key="files" className="h-4 w-4" />],
    ['Settings', 'Settings', <SettingsIcon key="set" className="h-4 w-4" />],
  ];

  const currentDropDestination =
    section === 'Subjects' && openSubject
      ? openSubject
      : section === 'Files' && openFolder
      ? openFolder
      : 'Personal workspace';

  return (
    <div
      className={`retro-canvas min-h-screen text-[#181715] dark:text-[#f0ece2] ${
        workspace.background === 'Subtle Dot Matrix' ? 'dot-grid-bg' : ''
      }`}
    >
      {/* Global Drag-Over Visual Frame */}
      {isWindowDragging && (
        <div className="pointer-events-none fixed inset-4 z-40 grid place-items-center rounded-lg border-2 border-dashed border-[#8f5b06] bg-[#ebe5d8]/92 backdrop-blur-xs dark:border-[#eab347] dark:bg-[#111214]/92">
          <div className="ios-card px-7 py-5 text-center">
            <Upload className="mx-auto h-7 w-7 text-[#8f5b06] dark:text-[#eab347]" />
            <div className="mt-2 font-display text-lg font-bold">
              Drop files to save into {currentDropDestination}
            </div>
            <div className="mt-1 text-xs text-[#575147] dark:text-[#a39d91]">
              Release to import directly into your workspace
            </div>
          </div>
        </div>
      )}

      {/* Top Navigation */}
      <header className="ios-glass sticky top-0 z-30 border-b-[1.5px] border-[#23201b] dark:border-b dark:border-[#2f333c]">
        <div className="mx-auto flex h-[64px] max-w-6xl items-center gap-2 px-2.5 sm:h-[70px] sm:gap-3 sm:px-4 md:gap-4 md:px-6">
          <button
            type="button"
            aria-label="Open navigation menu"
            onClick={() => setMenuOpen((v) => !v)}
            className="retro-btn-secondary h-9 w-9 p-0 sm:h-10 sm:w-10"
          >
            <Menu className="h-4 w-4 sm:h-5 sm:w-5" />
          </button>

          <button
            type="button"
            onClick={() => navigate('Dashboard')}
            className="flex shrink-0 items-center gap-2 whitespace-nowrap sm:gap-3"
          >
            <BrandMark size={36} />
            <div className="text-left leading-none">
              <span className="font-display text-lg font-extrabold tracking-tight text-[#181715] dark:text-[#f2eee4] sm:text-2xl">
                Study<span className="text-[#8f5b06] dark:text-[#eab347]">space</span>
              </span>
              <span className="hidden font-mono text-[10px] font-medium text-[#575147] dark:text-[#a39d91] sm:block sm:mt-0.5">
                File Code Manager · {APP_VERSION_LABEL}
              </span>
            </div>
          </button>

          <div className="relative mx-auto min-w-0 flex-1 max-w-lg">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[#575147] dark:text-[#8f897e] sm:left-3.5 sm:top-3" />
            <input
              value={search}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => window.setTimeout(() => setSearchFocused(false), 160)}
              onChange={(e) => {
                setSearch(e.target.value);
                setSearchFocused(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  setSearchFocused(false);
                  navigate('Files');
                }
                if (e.key === 'Escape') {
                  setSearchFocused(false);
                }
              }}
              placeholder="Search files or subjects"
              className="retro-input w-full py-1.5 pl-8 pr-2.5 text-xs placeholder:text-[#736c60] dark:placeholder:text-[#7a756b] sm:py-2 sm:pl-10 sm:pr-4 sm:text-sm"
            />

            {searchFocused && (
              <div className="ios-card absolute left-0 right-0 top-12 z-40 p-2">
                <div className="px-3 py-1.5 font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                  {q ? 'Search results' : 'Quick access'}
                </div>
                {matchedFiles.map((f) => {
                  const isContentMatch =
                    Boolean(q) &&
                    !`${f.file_name} ${f.subject || ''}`.toLowerCase().includes(q);
                  return (
                    <button
                      key={`file-${f.id}`}
                      type="button"
                      onMouseDown={() => handleOpenFile(f.id)}
                      className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left transition hover:bg-[#e8e0cf] dark:hover:bg-[#23272f]"
                    >
                      <FileIconBadge type={f.file_type} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{f.file_name}</span>
                        <span className="text-xs text-[#575147] dark:text-[#a39d91]">
                          {f.subject || 'Personal workspace'}
                        </span>
                      </span>
                      <span className="font-mono text-[11px] text-[#575147] dark:text-[#a39d91]">
                        {isContentMatch ? 'Content match' : 'File'}
                      </span>
                    </button>
                  );
                })}
                {matchedSubjects.map((s) => (
                  <button
                    key={`subject-${s.id}`}
                    type="button"
                    onMouseDown={() => {
                      setSection('Subjects');
                      setOpenSubject(s.subject_name);
                    }}
                    className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left transition hover:bg-[#e8e0cf] dark:hover:bg-[#23272f]"
                  >
                    <span className="grid h-9 w-9 place-items-center rounded-md border border-[#181715] bg-[#181715] text-[#f4c96b] dark:border-[#eab347] dark:bg-[#eab347] dark:text-[#141311]">
                      <BookOpen className="h-4 w-4" />
                    </span>
                    <span className="flex-1 text-sm font-medium">{s.subject_name}</span>
                    <span className="font-mono text-[11px] text-[#575147] dark:text-[#a39d91]">Subject</span>
                  </button>
                ))}
                {matchedFiles.length === 0 && matchedSubjects.length === 0 && (
                  <div className="p-3 text-xs text-[#575147] dark:text-[#a39d91]">
                    No matching files or subjects.
                  </div>
                )}
              </div>
            )}
          </div>

          {wsConnected && (
            <div
              title={`Live workspace connected · ${onlineCount} active ${onlineCount === 1 ? 'session' : 'sessions'}`}
              className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap px-1.5 font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91] md:inline-flex"
            >
              <Radio className="h-3.5 w-3.5 text-[#236b5e] dark:text-[#eab347]" />
              <span className="text-[#181715] dark:text-[#f0ece2]">Live · {onlineCount}</span>
            </div>
          )}

          <PWAInstallButton />

          <button
            type="button"
            onClick={() => {
              setSettingsTab('account');
              navigate('Settings');
            }}
            aria-label="Account profile and settings"
            className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-lg border-[1.5px] border-[#181715] bg-[#181715] font-mono text-sm font-bold text-[#f4c96b] shadow-[2px_2px_0_rgba(24,23,21,0.28)] transition hover:-translate-y-0.5 hover:border-[#8f5b06] dark:border-[#eab347] dark:bg-[#eab347] dark:text-[#141311] dark:shadow-[0_2px_0_#6d4c0e]"
          >
            {workspace.user.avatar ? (
              <img
                src={workspace.user.avatar}
                alt="Profile"
                className="h-full w-full object-cover"
              />
            ) : (
              (workspace.user.first_name || 'A')[0]
            )}
          </button>
        </div>
      </header>

      {securityBannerAlert && (
        <div
          role="alert"
          className="sticky top-[68px] z-30 border-b-2 border-red-700/50 bg-red-600/15 px-4 py-2.5 text-xs backdrop-blur-sm dark:border-red-500/50 dark:bg-[#2a1416]/95"
        >
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2 text-red-900 dark:text-red-200">
              <ShieldAlert className="h-4 w-4 shrink-0 text-red-700 dark:text-red-400" />
              <span className="font-semibold">
                Security alert ({securityBannerAlert.severity.toUpperCase()}):
              </span>
              <span className="truncate">{securityBannerAlert.title}</span>
              <span className="hidden font-mono text-[11px] opacity-80 sm:inline">
                · ID #{securityBannerAlert.fingerprint} ({securityBannerAlert.repeatCount}x)
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSecurityBannerAlert(null);
                  setSettingsTab('security');
                  navigate('Settings');
                }}
                className="rounded border border-red-800/40 bg-red-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-800"
              >
                Inspect log
              </button>
              <button
                type="button"
                onClick={() => setSecurityBannerAlert(null)}
                aria-label="Dismiss security alert"
                className="rounded p-1 text-red-900 hover:bg-red-700/15 dark:text-red-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Slide-out Navigation Drawer */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/45 backdrop-blur-[2px]"
          onClick={() => setMenuOpen(false)}
        >
          <nav
            aria-label="Primary navigation"
            className="flex h-full w-[min(300px,86vw)] flex-col overflow-y-auto border-r-[1.5px] border-[#23201b] bg-[#f4efe3] p-4 shadow-[6px_0_0_rgba(24,23,21,0.18)] dark:border-r dark:border-[#31353e] dark:bg-[#15171b] dark:shadow-[8px_0_24px_rgba(0,0,0,0.65)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ios-line mb-4 flex items-center gap-3 border-b px-1 pb-4 pt-1">
              <BrandMark size={40} />
              <div className="min-w-0">
                <div className="font-display text-lg font-extrabold tracking-tight text-[#181715] dark:text-[#f2eee4]">
                  Study<span className="text-[#8f5b06] dark:text-[#eab347]">space</span>
                </div>
                <div className="truncate font-mono text-[10px] font-medium text-[#575147] dark:text-[#a39d91]">
                  File Code Manager · {APP_VERSION_LABEL}
                </div>
              </div>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMenuOpen(false)}
                className="ml-auto rounded-md p-1.5 text-[#575147] transition hover:bg-[#e2dac9] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#23272f] dark:hover:text-[#f0ece2]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Tap Account -> Shows Profile First */}
            <button
              type="button"
              onClick={() => {
                setSettingsTab('account');
                navigate('Settings');
              }}
              className="ios-card mb-4 flex w-full items-center gap-3 p-3 text-left hover:border-[#8f5b06] dark:hover:border-[#eab347]"
            >
              <div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-md border-[1.5px] border-[#181715] bg-[#181715] font-mono text-sm font-bold text-[#f4c96b] dark:border-[#eab347] dark:bg-[#eab347] dark:text-[#141311]">
                {workspace.user.avatar ? (
                  <img
                    src={workspace.user.avatar}
                    alt="Profile"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  (workspace.user.first_name || 'A')[0]
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate font-display text-sm font-bold text-[#181715] dark:text-[#f0ece2]">
                  {displayUserName}
                </div>
                <div className="truncate text-[11px] text-[#575147] dark:text-[#a39d91]">
                  {workspace.user.course || 'Student'} · View profile
                </div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-[#8f5b06] dark:text-[#eab347]" />
            </button>

            <div className="space-y-1.5">
              {navItems.map(([key, label, icon]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    if (key === 'Settings') setSettingsTab('account');
                    navigate(key);
                  }}
                  className={`flex w-full items-center gap-3 rounded-md px-3.5 py-2.5 text-sm font-semibold transition ${
                    section === key
                      ? 'border-[1.5px] border-[#181715] bg-[#181715] text-[#f4c96b] shadow-[2px_2px_0_rgba(24,23,21,0.28)] dark:border-[#eab347] dark:bg-[#eab347] dark:text-[#141311] dark:shadow-[0_2px_0_#6d4c0e]'
                      : 'border border-transparent text-[#2d2923] hover:border-[#23201b]/20 hover:bg-[#e8e0cf] dark:text-[#d7d2c7] dark:hover:border-[#323640] dark:hover:bg-[#1f2228]'
                  }`}
                >
                  {icon}
                  <span>{label}</span>
                  {key === 'Files' && (
                    <span
                      className={`ml-auto font-mono text-xs ${
                        section === key ? 'text-[#f4c96b]/85 dark:text-[#141311]/75' : 'text-[#575147] dark:text-[#a39d91]'
                      }`}
                    >
                      {workspace.files.length}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="ios-line mt-4 space-y-1 border-t pt-3">
              <div className="px-3 py-1 font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                Account
              </div>
              <button
                type="button"
                onClick={() => {
                  setSettingsTab('account');
                  navigate('Settings');
                }}
                className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs font-semibold text-[#2d2923] transition hover:bg-[#e8e0cf] dark:text-[#d7d2c7] dark:hover:bg-[#1f2228]"
              >
                <User className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
                <span>Account Profile</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSettingsTab('privacy');
                  navigate('Settings');
                }}
                className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs font-semibold text-[#2d2923] transition hover:bg-[#e8e0cf] dark:text-[#d7d2c7] dark:hover:bg-[#1f2228]"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
                <span>Privacy &amp; Information</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  openGoogleDrive({ tab: 'import' });
                }}
                className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs font-semibold text-[#2d2923] transition hover:bg-[#e8e0cf] dark:text-[#d7d2c7] dark:hover:bg-[#1f2228]"
              >
                <HardDrive className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
                <span>Google Drive</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setModal({ type: 'credits' });
                }}
                className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs font-semibold text-[#2d2923] transition hover:bg-[#e8e0cf] dark:text-[#d7d2c7] dark:hover:bg-[#1f2228]"
              >
                <Award className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
                <span>Credits</span>
              </button>
            </div>

            <div className="ios-line mt-4 space-y-2 border-t pt-3">
              <div className="flex items-center justify-between px-3">
                <span className="font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                  Music
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setMusicStudioTab('radio');
                    setMusicStudioOpen(true);
                  }}
                  className="font-mono text-[10px] font-semibold text-[#8f5b06] hover:underline dark:text-[#eab347]"
                >
                  Open Studio
                </button>
              </div>

              <div className="rounded-md border border-[#23201b]/20 bg-[#efe9da] p-2.5 dark:border-[#2c3038] dark:bg-[#111317]">
                {(() => {
                  const activeSpotify = musicPlayer.spotifyPlayback?.isPlaying
                    ? musicPlayer.spotifyPlayback.track
                    : null;
                  const activeSong = musicPlayer.currentPreviewTrack;
                  const drawerPlaying = Boolean(
                    activeSpotify || musicPlayer.previewPlaying || musicPlayer.isPlaying
                  );
                  const drawerTitle = activeSpotify
                    ? activeSpotify.name
                    : activeSong
                    ? activeSong.name
                    : musicPlayer.currentTrack.title;
                  const drawerSub = activeSpotify
                    ? activeSpotify.artist
                    : activeSong
                    ? musicPlayer.playbackLoading
                      ? `${activeSong.artistName} · Loading full song`
                      : `${activeSong.artistName} · ${
                          musicPlayer.fullSongVideoId
                            ? 'Full song'
                            : musicPlayer.previewPlaying
                            ? '30s preview'
                            : 'Paused'
                        }`
                    : musicPlayer.isPlaying
                    ? 'Playing relaxing radio'
                    : musicPlayer.waitingForGesture
                    ? 'Auto-play armed'
                    : 'Paused';
                  return (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (activeSpotify) {
                            void musicPlayer.controlSpotify('pause');
                          } else if (
                            activeSong &&
                            (musicPlayer.fullSongVideoId || activeSong.previewUrl)
                          ) {
                            void musicPlayer.togglePreviewPlay();
                          } else {
                            void musicPlayer.togglePlay();
                          }
                        }}
                        aria-label={drawerPlaying ? 'Pause music' : 'Play music'}
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-md border-[1.5px] border-[#181715] bg-[#eab347] text-[#141311] shadow-[1.5px_1.5px_0_#181715] transition hover:bg-[#f4c96b]"
                      >
                        {drawerPlaying ? (
                          <Pause className="h-3.5 w-3.5" />
                        ) : (
                          <Play className="ml-0.5 h-3.5 w-3.5" />
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-bold text-[#181715] dark:text-[#f0ece2]">
                          {drawerTitle}
                        </div>
                        <div className="truncate font-mono text-[10px] text-[#575147] dark:text-[#a39d91]">
                          {drawerSub}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (activeSpotify) {
                            void musicPlayer.controlSpotify('next');
                          } else if (activeSong && musicPlayer.previewQueue.length > 1) {
                            musicPlayer.skipPreview(1);
                          } else {
                            musicPlayer.nextTrack();
                          }
                        }}
                        title="Next / Shuffle track"
                        aria-label="Next / Shuffle track"
                        className="rounded-md p-1.5 text-[#575147] transition hover:bg-[#e2dac9] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#23272f] dark:hover:text-[#f0ece2]"
                      >
                        <Shuffle className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })()}

                {musicPlayer.spotifyConnected ? (
                  <div className="mt-2 flex items-center gap-1.5 border-t border-[#23201b]/10 pt-2 dark:border-[#2c3038]">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setMusicStudioTab('spotify');
                        setMusicStudioOpen(true);
                      }}
                      className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md bg-[#1db954]/15 px-2.5 py-1.5 text-left text-[11px] font-semibold text-[#136f34] transition hover:bg-[#1db954]/25 dark:text-[#4ade80]"
                    >
                      <Music2 className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        {musicPlayer.spotifyProfile?.display_name || 'Spotify'} · Shuffle
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void musicPlayer.disconnectSpotify()}
                      className="rounded-md px-2 py-1.5 font-mono text-[10px] font-semibold text-[#575147] transition hover:bg-[#e2dac9] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#23272f] dark:hover:text-[#f0ece2]"
                    >
                      Sign out
                    </button>
                  </div>
                ) : (
                  <div className="mt-2 flex items-center gap-1.5 border-t border-[#23201b]/10 pt-2 dark:border-[#2c3038]">
                    <button
                      type="button"
                      onClick={() => {
                        if (musicPlayer.spotifyConfigured) {
                          void musicPlayer.connectSpotify();
                        } else {
                          setMenuOpen(false);
                          setMusicStudioTab('spotify');
                          setMusicStudioOpen(true);
                        }
                      }}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-md border-[1.5px] border-[#181715] bg-[#1db954] px-2.5 py-1.5 text-[11px] font-bold text-[#0b1f12] shadow-[1.5px_1.5px_0_#181715] transition hover:brightness-105"
                    >
                      <Music2 className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {musicPlayer.spotifyConnecting ? 'Connecting...' : 'Connect Spotify'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setMusicStudioTab('spotify');
                        setMusicStudioOpen(true);
                      }}
                      title="Open 10-artist shuffle lounge"
                      aria-label="Open 10-artist shuffle lounge"
                      className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-md border border-[#23201b]/25 text-[#454038] transition hover:bg-[#e2dac9] dark:border-[#323640] dark:text-[#c7c1b6] dark:hover:bg-[#23272f]"
                    >
                      <Headphones className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="ios-line mt-auto space-y-2 border-t pt-3">
              <div className="flex items-center justify-between rounded-md border border-[#23201b]/20 bg-[#e8e1d1] px-3 py-2 text-xs dark:border-[#2c3038] dark:bg-[#111317]">
                <span className="flex items-center gap-1.5 font-medium text-[#454038] dark:text-[#c7c1b6]">
                  <Radio className={`h-3.5 w-3.5 ${wsConnected ? 'text-[#236b5e] dark:text-[#eab347]' : 'text-[#8b8374]'}`} />
                  <span>WebSocket</span>
                </span>
                <span className="font-mono text-[11px] font-semibold text-[#181715] dark:text-[#eab347]">
                  {wsConnected ? `Connected (${onlineCount})` : wsUnavailable ? 'Local mode' : 'Connecting'}
                </span>
              </div>
            </div>
          </nav>
        </div>
      )}

      {/* Main Content */}
      <main className={`mx-auto max-w-6xl p-3 sm:p-4 md:p-6 ${selectionMode ? 'pb-32 md:pb-24' : ''}`}>
        {section === 'Dashboard' && (
          <div className="space-y-7 sm:space-y-9">
            <div>
              <AnimatedGreeting firstName={workspace.user.first_name} />

              <div className="mt-7 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setModal({ type: 'folder' })}
                  className="retro-btn-secondary px-4 py-2.5 text-sm"
                >
                  <FolderPlus className="h-4 w-4 text-[#8f5b06] dark:text-[#eab347]" />
                  <span>New folder</span>
                </button>
                <button
                  type="button"
                  onClick={() => setModal({ type: 'file', folder: 'Personal workspace' })}
                  className="retro-btn-primary px-5 py-2.5 text-sm"
                >
                  <Plus className="h-4 w-4" />
                  <span>New file</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('Code Studio')}
                  className="retro-btn-secondary px-4 py-2.5 text-sm"
                >
                  <Code2 className="h-4 w-4 text-[#8f5b06] dark:text-[#eab347]" />
                  <span>Code Studio</span>
                </button>
              </div>
            </div>

            <FileDropZone
              destination="Personal workspace"
              title="Drop files here to import into your workspace"
              description="Drag any code, document, PDF, or image file onto this dashed box — or click to choose files."
              onFilesSelected={handleUploadFiles}
            />

            <MotivationQuoteCard
              onViewAllFiles={() => {
                setOpenFolder(null);
                navigate('Files');
              }}
            />

            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <button
                type="button"
                onClick={() => setModal({ type: 'it-folder' })}
                className="retro-card-dark group p-5 text-left hover:-translate-y-0.5"
              >
                <div className="flex items-center justify-between">
                  <span className="grid h-10 w-10 place-items-center rounded-md border border-[#f4c96b]/60 bg-[#eab347] text-[#141311] shadow-[0_2px_0_#6d4c0e]">
                    <FolderOpen className="h-5 w-5" />
                  </span>
                  <span className="font-mono text-[11px] font-medium text-[#eab347]">
                    Built-in
                  </span>
                </div>
                <div className="mt-4 font-display text-xl font-bold text-[#f4f0e6]">IT Folder</div>
                <div className="mt-1 font-mono text-[11px] text-[#b5afa2]">
                  {workspace.files.filter((f) => f.subject === 'IT111' && f.isBuiltIn).length} locked IT111 ·{' '}
                  {workspace.files.filter((f) => f.subject === 'IT112').length} IT112 (
                  {workspace.files.filter((f) => f.subject === 'IT112' && f.isBuiltIn).length} locked)
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpenFolder(null);
                  navigate('Files');
                }}
                className="ios-card p-5 text-left hover:-translate-y-0.5 hover:border-[#8f5b06] dark:hover:border-[#eab347]"
              >
                <div className="font-mono text-xs font-medium text-[#575147] dark:text-[#a39d91]">My files</div>
                <div className="mt-2 font-mono text-3xl font-semibold tracking-tight text-[#181715] dark:text-[#f0ece2]">
                  {workspace.files.length}
                </div>
                <div className="mt-1 text-xs text-[#665f54] dark:text-[#8f897e]">Files stored on this device</div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpenSubject(null);
                  navigate('Subjects');
                }}
                className="ios-card p-5 text-left hover:-translate-y-0.5 hover:border-[#8f5b06] dark:hover:border-[#eab347]"
              >
                <div className="font-mono text-xs font-medium text-[#575147] dark:text-[#a39d91]">Subjects</div>
                <div className="mt-2 font-mono text-3xl font-semibold tracking-tight text-[#181715] dark:text-[#f0ece2]">
                  {workspace.subjects.length}
                </div>
                <div className="mt-1 text-xs text-[#665f54] dark:text-[#8f897e]">Coursework spaces</div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSettingsTab('storage');
                  navigate('Settings');
                }}
                className="ios-card p-5 text-left hover:-translate-y-0.5 hover:border-[#8f5b06] dark:hover:border-[#eab347]"
              >
                <div className="font-mono text-xs font-medium text-[#575147] dark:text-[#a39d91]">Storage used</div>
                <div className="mt-2 font-mono text-3xl font-semibold tracking-tight text-[#8f5b06] dark:text-[#eab347]">
                  {fmtSize(usedBytes)}
                </div>
                <div className="mt-1 text-xs text-[#665f54] dark:text-[#8f897e]">of 100 MB available</div>
              </button>
            </section>
          </div>
        )}

        {section === 'Subjects' && (
          <SubjectsView
            subjects={workspace.subjects}
            files={workspace.files}
            openSubject={openSubject}
            onSelectSubject={setOpenSubject}
            onOpenSubjectModal={() => setModal({ type: 'subject' })}
            onSubjectMenu={(id) => {
              const target = workspace.subjects.find((s) => s.id === id);
              if (target && (target.subject_name === 'IT111' || target.subject_name === 'IT112')) {
                showToast(`${target.subject_name} is a built-in subject and cannot be removed.`);
                return;
              }
              setModal({
                type: 'confirm',
                title: `Remove ${target?.subject_name || 'subject'}?`,
                message:
                  'Files associated with this subject will remain in your workspace.',
                confirmLabel: 'Remove subject',
                    onConfirm: () => {
                  const affectedFiles = target
                    ? workspaceRef.current.files.filter((f) => f.subject === target.subject_name)
                    : [];
                  const now = new Date().toISOString();
                  updateWorkspace((prev) => ({
                    ...prev,
                    subjects: prev.subjects.filter((s) => s.id !== id),
                    files: prev.files.map((f) =>
                      target && f.subject === target.subject_name
                        ? { ...f, subject: 'Personal workspace', updated_at: now }
                        : f
                    ),
                  }));
                  if (cloudUserRef.current) {
                    const uid = cloudUserRef.current.uid;
                    void deleteSubjectFromCloud(uid, id).catch(() => undefined);
                    affectedFiles.forEach((f) => {
                      void syncFileToCloud(uid, {
                        ...f,
                        subject: 'Personal workspace',
                        updated_at: now,
                      }).catch(() => undefined);
                    });
                  }
                  setModal(null);
                  showToast('Subject removed');
                },
              });
            }}
            onOpenCreateFile={(folder) =>
              setModal({ type: 'file', folder: folder || 'Personal workspace' })
            }
            onUploadFiles={handleUploadFiles}
            onOpenFile={handleOpenFile}
            onFileMenu={(id) => setModal({ type: 'menu', id })}
            onFileQuickActions={handleStartSelectFile}
            selectedIds={selectedFileIds}
            selectionMode={selectionMode}
            onToggleSelectFile={handleToggleSelectFile}
            onOpenDoneProjects={() => {
              setSection('Files');
              setOpenFolder('Done projects');
            }}
          />
        )}

        {section === 'Code Studio' && (
          <CodeStudioView
            files={workspace.files}
            activeFileId={activeFileId}
            editorText={editorText}
            runOutput={runOutput}
            stdinOverride={convertStdinHint}
            onSelectFile={(id) => {
              const f = workspaceRef.current.files.find((x) => x.id === id);
              if (f) {
                if (f.id !== activeFileId) setRunOutput('');
                setActiveFileId(f.id);
                setEditorText(f.content || '');
              }
            }}
            onChangeText={setEditorText}
            onCreateFile={() =>
              setModal({ type: 'file', folder: openFolder || openSubject || 'Personal workspace' })
            }
            onSaveEditor={handleSaveEditor}
            onOpenSaveOptions={() => setModal({ type: 'save-options' })}
            onRunCode={handleRunCode}
            onDownloadFile={handleDownloadFile}
            onConvertTextFile={(id) => setModal({ type: 'convert-txt', id })}
            onImportTxtAndConvert={(file) => {
              void handleImportTxtAndConvert(file);
            }}
            onToast={showToast}
          />
        )}

        {section === 'Files' && (
          <FilesView
            files={workspace.files}
            subjects={workspace.subjects}
            folders={workspace.folders}
            openFolder={openFolder}
            search={search}
            onOpenFolder={handleOpenFolder}
            onOpenCreateFolder={() => setModal({ type: 'folder' })}
            onRenameFolder={(id) => setModal({ type: 'rename-folder', id })}
            onDeleteFolder={handleDeleteFolder}
            onDownloadFolderZip={(name) => void handleDownloadFolderZip(name)}
            onOpenGoogleDrive={(folderName) =>
              openGoogleDrive({ tab: folderName ? 'export' : 'import', folderName })
            }
            onOpenCreateFile={(folder) =>
              setModal({ type: 'file', folder: folder || 'Personal workspace' })
            }
            onUploadFiles={handleUploadFiles}
            onOpenFile={handleOpenFile}
            onMoveFile={(id) => setModal({ type: 'move', id })}
            onRenameFile={(id) => {
              const target = workspace.files.find((x) => x.id === id);
              if (target?.isReadOnly) {
                showToast(`"${target.file_name}" is a locked built-in file and cannot be renamed or changed.`);
                return;
              }
              setModal({ type: 'rename', id });
            }}
            onShareFile={(id) =>
              requestSensitiveAction('prepare file sharing', () =>
                setModal({ type: 'share', id })
              )
            }
            onPropertiesFile={(id) => setModal({ type: 'properties', id })}
            onDeleteFile={handleDeleteFile}
            onConvertTextFile={(id) => setModal({ type: 'convert-txt', id })}
            onFileMenu={(id) => setModal({ type: 'menu', id })}
            onFileQuickActions={handleStartSelectFile}
            onStartSelectMode={handleStartSelectMode}
            selectedIds={selectedFileIds}
            selectionMode={selectionMode}
            onToggleSelectFile={handleToggleSelectFile}
          />
        )}

        {section === 'Settings' && (
          <SettingsView
            activeTab={settingsTab}
            user={workspace.user}
            files={workspace.files}
            subjectsCount={workspace.subjects.length}
            activity={workspace.activity}
            devices={workspace.devices}
            theme={workspace.theme}
            seasonalTheme={workspace.seasonalTheme || 'classic'}
            background={workspace.background}
            dbReady={dbReady}
            dbError={dbError}
            persistentStorage={persistentStorage}
            cloudUserEmail={cloudUser?.email || null}
            cloudSyncing={cloudSyncing}
            onSelectTab={setSettingsTab}
            onOpenFile={handleOpenFile}
            onFileQuickActions={handleStartSelectFile}
            selectedIds={selectedFileIds}
            selectionMode={selectionMode}
            onToggleSelectFile={handleToggleSelectFile}
            onSaveProfile={(updated: UserProfile) => {
              const account = getLocalAccount();
              if (account && updated.email) {
                account.email = updated.email.trim().toLowerCase();
                localStorage.setItem('fcm_local_account', JSON.stringify(account));
              }
              updateWorkspace((prev) => ({ ...prev, user: updated }));
              if (cloudUserRef.current) {
                void syncUserProfileToCloud(cloudUserRef.current.uid, updated, {
                  theme: workspace.theme,
                  background: workspace.background,
                  fontSize: workspace.fontSize,
                }).catch(() => undefined);
              }
              showToast('Profile saved');
            }}
            onUploadAvatar={(file) => {
              if (!file.type.startsWith('image/')) {
                showToast('Choose an image file');
                return;
              }
              if (file.size > 2 * 1024 * 1024) {
                showToast('Choose an image smaller than 2 MB');
                return;
              }
              const reader = new FileReader();
              reader.onload = () => {
                if (typeof reader.result === 'string') {
                  updateWorkspace((prev) => ({
                    ...prev,
                    user: { ...prev.user, avatar: reader.result as string },
                  }));
                  showToast('Profile picture updated');
                }
              };
              reader.readAsDataURL(file);
            }}
            onSetTheme={(theme) => {
              updateWorkspace((prev) => ({ ...prev, theme }));
              if (cloudUserRef.current) {
                void syncUserProfileToCloud(cloudUserRef.current.uid, workspace.user, {
                  theme,
                  background: workspace.background,
                  fontSize: workspace.fontSize,
                }).catch(() => undefined);
              }
            }}
            onSetSeasonalTheme={(seasonalTheme: SeasonalThemeId) => {
              updateWorkspace((prev) => ({ ...prev, seasonalTheme }));
              const label =
                seasonalTheme === 'auto'
                  ? `Auto (${getSeasonLabel(resolveSeasonalTheme('auto'))})`
                  : getSeasonLabel(resolveSeasonalTheme(seasonalTheme));
              showToast(`Theme updated to ${label}`);
            }}
            onSetBackground={(background) => {
              updateWorkspace((prev) => ({ ...prev, background }));
              if (cloudUserRef.current) {
                void syncUserProfileToCloud(cloudUserRef.current.uid, workspace.user, {
                  theme: workspace.theme,
                  background,
                  fontSize: workspace.fontSize,
                }).catch(() => undefined);
              }
              showToast('Background preference updated');
            }}
            onRequestPersistentStorage={async () => {
              try {
                if (!navigator.storage?.persist) {
                  showToast('Persistent storage is not supported in this browser');
                  return;
                }
                const granted = await navigator.storage.persist();
                setPersistentStorage(granted);
                showToast(
                  granted
                    ? 'Browser storage persistence enabled'
                    : 'Browser did not grant persistent storage'
                );
              } catch {
                showToast('Could not update storage settings');
              }
            }}
            onExportData={handleExportData}
            onImportBackup={handleImportBackup}
            onOpenGoogleDrive={(tab) => openGoogleDrive({ tab })}
            onConnectGoogleCloud={async () => {
              const err = await handleGoogleSignIn();
              if (err) showToast(err);
            }}
            onDisconnectGoogleCloud={handleDisconnectGoogleCloud}
            onConfirmDeleteAccount={handleConfirmDeleteAccount}
            onOpenSecretFolder={() => {
              setSection('Files');
              handleOpenFolder('Secret folder');
            }}
            onConnectDevice={(device: DeviceConnection) => {
              updateWorkspace((prev) => ({
                ...prev,
                devices: [...prev.devices, device],
              }));
              showToast('Device connection saved');
            }}
            onImportDeviceFiles={(picked, platform) => {
              void handleUploadFiles(picked, `Imported (${platform})`);
            }}
            onToast={showToast}
            securityOverview={securityOverview}
            securityEvents={securityEvents}
            securitySuspects={securitySuspects}
            securityLoading={securityLoading}
            onRefreshSecurity={refreshSecurityLogs}
            onUnblockFingerprint={handleUnblockFingerprint}
            onClearSecurityLogs={handleClearSecurityLogs}
            backupRefreshSignal={backupRefreshSignal}
            onSaveBackupNow={handleSaveBackupNow}
            onRestoreBackupSnapshot={handleRestoreBackupSnapshot}
          />
        )}

        <footer className="ios-line mt-12 border-t pb-24 pt-5 font-mono text-[11px] text-[#575147] dark:text-[#a39d91] sm:pb-20">
          Studyspace {APP_VERSION_LABEL}
        </footer>
      </main>

      <SelectionActionBar
        open={selectionMode}
        selectedCount={selectedFiles.length}
        deletableCount={selectedDeletableCount}
        lockedCount={selectedLockedCount}
        allVisibleSelected={allVisibleSelected}
        canToggleAll={visibleSelectableIds.length > 0}
        onToggleSelectAll={() => {
          if (allVisibleSelected) {
            clearSelection();
          } else {
            setSelectedFileIds(visibleSelectableIds);
          }
        }}
        onDownload={() => handleDownloadSelectedFiles(selectedFileIds)}
        onTransfer={() => setModal({ type: 'batch-move', ids: selectedFileIds })}
        onDelete={() => handleDeleteSelectedFiles(selectedFileIds)}
        onMoreSingle={
          selectedFiles.length === 1
            ? () => {
                const id = selectedFiles[0].id;
                clearSelection();
                setModal({ type: 'menu', id });
              }
            : undefined
        }
        onCancel={clearSelection}
      />

      <OfflineIndicator />

      <MiniMusicBar
        player={musicPlayer}
        selectionMode={selectionMode}
        onOpenStudio={(tab = 'radio') => {
          setMusicStudioTab(tab);
          setMusicStudioOpen(true);
        }}
      />

      <MusicStudioModal
        open={musicStudioOpen}
        initialTab={musicStudioTab}
        player={musicPlayer}
        onClose={() => setMusicStudioOpen(false)}
      />

      {toastMsg && (
        <div
          className={`ios-card fixed right-4 z-50 flex items-center gap-2 px-4 py-2.5 text-sm font-semibold sm:right-6 ${
            selectionMode ? 'bottom-32 sm:bottom-28' : 'bottom-20'
          }`}
        >
          <Check className="h-4 w-4 text-[#8f5b06] dark:text-[#eab347]" />
          <span>{toastMsg}</span>
        </div>
      )}

      <ModalLayer
        modal={modal}
        files={workspace.files}
        subjects={workspace.subjects}
        folders={workspace.folders}
        runOutput={runOutput}
        onClose={() => setModal(null)}
        onToast={showToast}
        onCreateFolder={handleCreateFolder}
        onRenameFolder={handleRenameFolder}
        onCreateSubject={handleCreateSubject}
        onCreateFile={handleCreateFile}
        onUploadFiles={(picked, dest) => {
          void handleUploadFiles(picked, dest);
        }}
        onRenameFile={handleRenameFile}
        onMoveFile={handleMoveFile}
        onBatchMoveFiles={handleBatchMoveFiles}
        onOpenFile={handleOpenFile}
        onOpenInCodeStudio={handleOpenInCodeStudio}
        onUpdateFileContent={handleUpdateFileContent}
        onSaveFile={handleSaveFile}
        onDownloadFile={handleDownloadFile}
        onShareFileWithDevice={handleShareWithDevice}
        onCopyFileDetails={handleCopyFileDetails}
        onDeleteFile={handleDeleteFile}
        onSaveEditor={handleSaveEditor}
        onSaveToDevice={() => {
          const active = workspaceRef.current.files.find((f) => f.id === activeFileId);
          if (active && !active.isReadOnly) {
            handleSaveEditor();
          }
          if (active) {
            handleDownloadFile(active.id, active.isReadOnly ? undefined : editorText);
          }
        }}
        onSaveToFolder={() => {
          void handleSaveToFolder();
        }}
        onSaveToGoogleDrive={() => {
          openGoogleDrive({ tab: 'export', fileId: activeFileId });
        }}
        onVerifySensitive={handleVerifySensitive}
        onCancelSensitive={() => {
          pendingSensitiveRef.current = null;
          setModal(null);
        }}
        onSwitchToMenuAction={(next) => {
          if (next?.type === 'rename') {
            const target = workspaceRef.current.files.find((x) => x.id === next.id);
            if (target?.isReadOnly) {
              showToast(`"${target.file_name}" is a locked built-in file and cannot be renamed or changed.`);
              return;
            }
          }
          setModal(next);
        }}
        onOpenSubject={(subjectName) => {
          setSection('Subjects');
          setOpenSubject(subjectName);
        }}
        onConvertTextFile={handleConvertTextFile}
        activeFileIsReadOnly={Boolean(
          workspace.files.find((f) => f.id === activeFileId)?.isReadOnly
        )}
      />

      <GoogleDriveModal
        open={driveModalState.open}
        initialTab={driveModalState.tab}
        initialFileId={driveModalState.fileId}
        initialFolderName={driveModalState.folderName}
        driveAuth={driveAuth}
        files={workspace.files}
        folderNames={Array.from(
          new Set([
            'Personal workspace',
            ...workspace.subjects.map((s) => s.subject_name),
            'Done projects',
            ...workspace.folders.map((f) => f.name),
            'Secret folder',
          ])
        )}
        buildBackupBlob={() => {
          const current = workspaceRef.current;
          const json = JSON.stringify(
            {
              profile: current.user,
              subjects: current.subjects,
              folders: current.folders,
              files: current.files,
              activity: current.activity,
            },
            null,
            2
          );
          return new Blob([json], { type: 'application/json' });
        }}
        buildFolderZipBlob={async (folderName) => {
          const items = workspaceRef.current.files.filter(
            (f) => (f.subject || 'Personal workspace') === folderName
          );
          const zip = new JSZip();
          for (const f of items) {
            const blob = f.assetUrl
              ? await fetchFileBlob(f)
              : dataUrlOrTextToBlob(f.content || '', f.mime_type || 'text/plain');
            zip.file(f.file_name, blob);
          }
          const zipBlob = await zip.generateAsync({ type: 'blob' });
          const safe = folderName.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'workspace';
          return { name: `${safe}.zip`, blob: zipBlob };
        }}
        buildWorkspaceFileBlob={async (file) => {
          if (file.assetUrl) return await fetchFileBlob(file);
          return dataUrlOrTextToBlob(file.content || '', file.mime_type || 'text/plain');
        }}
        onImportFiles={async (picked, dest) => {
          await handleUploadFiles(picked, dest);
        }}
        onRestoreBackup={handleImportBackup}
        onClose={() => setDriveModalState((prev) => ({ ...prev, open: false }))}
        onToast={showToast}
      />
    </div>
  );
}
