import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  Clock,
  Cloud,
  CloudOff,
  Globe,
  GraduationCap,
  HardDrive,
  Laptop,
  Lock,
  Mail,
  MapPin,
  Palette,
  ShieldCheck,
  Upload,
  User,
} from 'lucide-react';
import { FileIconBadge } from './FileIconBadge';
import { AutoBackupPanel } from './AutoBackupPanel';
import { SecurityShieldPanel } from './SecurityShieldPanel';
import { SystemHealthPanel } from './SystemHealthPanel';
import { useLongPressList } from '../hooks/useLongPress';
import { APP_VERSION_LABEL } from '../utils/appVersion';
import { fmtSize, MAX_WORKSPACE_BYTES, timeAgo } from '../utils/fileHelpers';
import {
  detectDeviceEnvironment,
  DEVICE_PRESETS,
  type DetectedEnvironment,
  type PlatformId,
} from '../utils/platformCompat';
import { getSeasonLabel, resolveSeasonalTheme, SEASONAL_THEMES } from '../utils/seasonalThemes';
import type { SecurityEvent, SecurityOverview, SuspectProfile } from '../utils/securitySensor';
import type {
  ActivityEntry,
  DeviceConnection,
  SeasonalThemeId,
  SettingsTab,
  UserProfile,
  WorkspaceFile,
} from '../types/workspace';

interface SettingsViewProps {
  activeTab: SettingsTab;
  user: UserProfile;
  files: WorkspaceFile[];
  subjectsCount: number;
  activity: ActivityEntry[];
  devices: DeviceConnection[];
  theme: 'light' | 'dark';
  seasonalTheme: SeasonalThemeId;
  background: '' | 'Subtle Dot Matrix';
  dbReady: boolean;
  dbError: string;
  persistentStorage: boolean;
  cloudUserEmail?: string | null;
  cloudSyncing?: boolean;
  onSelectTab: (tab: SettingsTab) => void;
  onSaveProfile: (updated: UserProfile) => void;
  onUploadAvatar: (file: File) => void;
  onSetTheme: (theme: 'light' | 'dark') => void;
  onSetSeasonalTheme: (season: SeasonalThemeId) => void;
  onSetBackground: (bg: '' | 'Subtle Dot Matrix') => void;
  onRequestPersistentStorage: () => void;
  onExportData: () => void;
  onImportBackup: (file: File) => Promise<void>;
  onOpenGoogleDrive?: (tab: 'import' | 'export') => void;
  onConnectGoogleCloud: () => Promise<void>;
  onDisconnectGoogleCloud: () => Promise<void>;
  onConfirmDeleteAccount: () => void;
  onOpenSecretFolder: () => void;
  onOpenFile: (id: number) => void;
  onFileQuickActions?: (id: number) => void;
  selectedIds?: number[];
  selectionMode?: boolean;
  onToggleSelectFile?: (id: number) => void;
  onConnectDevice: (device: DeviceConnection) => void;
  onImportDeviceFiles: (files: File[], platform: PlatformId) => void;
  onToast: (msg: string) => void;
  securityOverview: SecurityOverview;
  securityEvents: SecurityEvent[];
  securitySuspects: SuspectProfile[];
  securityLoading: boolean;
  onRefreshSecurity: () => void | Promise<void>;
  onUnblockFingerprint: (fingerprint: string) => void | Promise<void>;
  onClearSecurityLogs: () => void | Promise<void>;
  backupRefreshSignal: number;
  onSaveBackupNow: () => void;
  onRestoreBackupSnapshot: (snapshotId: string) => void;
}

export function SettingsView({
  activeTab,
  user,
  files,
  subjectsCount,
  activity,
  devices,
  theme,
  seasonalTheme,
  background,
  dbReady,
  dbError,
  persistentStorage,
  cloudUserEmail,
  cloudSyncing,
  onSelectTab,
  onSaveProfile,
  onUploadAvatar,
  onSetTheme,
  onSetSeasonalTheme,
  onSetBackground,
  onRequestPersistentStorage,
  onExportData,
  onImportBackup,
  onOpenGoogleDrive,
  onConnectGoogleCloud,
  onDisconnectGoogleCloud,
  onConfirmDeleteAccount,
  onOpenSecretFolder,
  onOpenFile,
  onFileQuickActions,
  selectedIds,
  selectionMode = false,
  onToggleSelectFile,
  onConnectDevice,
  onImportDeviceFiles,
  onToast,
  securityOverview,
  securityEvents,
  securitySuspects,
  securityLoading,
  onRefreshSecurity,
  onUnblockFingerprint,
  onClearSecurityLogs,
  backupRefreshSignal,
  onSaveBackupNow,
  onRestoreBackupSnapshot,
}: SettingsViewProps) {
  const { pressingId, bind: bindLongPress } = useLongPressList<number>(
    selectionMode ? undefined : onFileQuickActions
  );
  const selectedSet = selectionMode && selectedIds ? new Set(selectedIds) : null;
  const [profileDraft, setProfileDraft] = useState<UserProfile>(user);
  const [fbTab, setFbTab] = useState<'about' | 'files' | 'activity'>('about');
  const [originUsage, setOriginUsage] = useState<string>('Checking…');
  const [selectedPlatform, setSelectedPlatform] = useState<PlatformId | null>(null);
  const [detectedEnv, setDetectedEnv] = useState<DetectedEnvironment>(() =>
    detectDeviceEnvironment()
  );
  const [deviceName, setDeviceName] = useState('');
  const [folderPath, setFolderPath] = useState('');
  const [perm1, setPerm1] = useState(false);
  const [perm2, setPerm2] = useState(false);

  useEffect(() => {
    setProfileDraft(user);
  }, [user]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const updateEnv = () => setDetectedEnv(detectDeviceEnvironment());
    window.addEventListener('resize', updateEnv);
    return () => window.removeEventListener('resize', updateEnv);
  }, []);

  useEffect(() => {
    if (activeTab !== 'storage') return;
    if (!navigator.storage?.estimate) {
      setOriginUsage('Not available');
      return;
    }
    navigator.storage
      .estimate()
      .then((estimate) => {
        setOriginUsage(
          `${fmtSize(estimate.usage || 0)} used of ${
            estimate.quota ? fmtSize(estimate.quota) : 'browser quota'
          }`
        );
      })
      .catch(() => setOriginUsage('Not available'));
  }, [activeTab, files.length]);

  const usedBytes = files.reduce((sum, f) => sum + (Number(f.file_size) || 0), 0);
  const storagePct = Math.min(100, Math.round((usedBytes / MAX_WORKSPACE_BYTES) * 100));

  const breakdown: Record<string, number> = {
    code: 0,
    web: 0,
    pdf: 0,
    docx: 0,
    image: 0,
  };
  files.forEach((f) => {
    const key = f.file_type === 'png' ? 'image' : f.file_type;
    if (key in breakdown) {
      breakdown[key] += Number(f.file_size) || 0;
    }
  });

  const tabs: Array<[SettingsTab, string, React.ReactNode]> = [
    ['account', 'Account', <User key="u" className="h-4 w-4" />],
    ['privacy', 'Privacy & Information', <ShieldCheck key="pr" className="h-4 w-4" />],
    ['appearance', 'Appearance', <Palette key="p" className="h-4 w-4" />],
    ['storage', 'Storage', <HardDrive key="s" className="h-4 w-4" />],
    ['history', 'Activity history', <Clock key="h" className="h-4 w-4" />],
    ['security', 'Security', <Lock key="sec" className="h-4 w-4" />],
    ['bridge', 'Connected devices', <Laptop key="b" className="h-4 w-4" />],
  ];

  const fullName = [user.first_name, user.middle_name, user.last_name]
    .filter(Boolean)
    .join(' ')
    .trim() || 'Student User';

  const publicFiles = files.filter((f) => f.subject !== 'Secret folder');

  const selectDevicePreset = (platform: PlatformId) => {
    setSelectedPlatform(platform);
    setPerm1(false);
    setPerm2(false);
    const preset = DEVICE_PRESETS[platform];
    setDeviceName(preset.defaultDeviceName);
    setFolderPath(preset.defaultFolderPath);
  };

  const handleSavePrivacyInfo = (e: React.FormEvent) => {
    e.preventDefault();
    // Enforce immutable first_name and last_name on save
    onSaveProfile({
      ...profileDraft,
      first_name: user.first_name,
      last_name: user.last_name,
    });
  };

  return (
    <div className="space-y-6">
      <div className="border-b ios-line pb-4">
        <div className="font-mono text-xs font-semibold text-[#8f5b06] dark:text-[#eab347]">
          Website preferences &amp; profile
        </div>
        <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#181715] dark:text-[#f0ece2] sm:text-3xl">
          {activeTab === 'account'
            ? 'Account Profile'
            : activeTab === 'privacy'
            ? 'Privacy & Information'
            : 'Website Settings'}
        </h1>
        <p className="mt-1 text-sm text-[#575147] dark:text-[#a39d91]">
          {activeTab === 'account'
            ? 'Manage your profile and workspace.'
            : activeTab === 'privacy'
            ? 'Account details and privacy. Name is locked.'
            : 'Themes, storage, security, and devices.'}
        </p>
      </div>

      {/* Show Profile Hero Card FIRST when Account is tapped, before the rest of the settings */}
      {activeTab === 'account' && (
        <div className="space-y-5">
          <div className="ios-card overflow-hidden">
            <div className="retro-chrome-bar">
              <div className="flex items-center gap-2">
                <span className="retro-pip-accent" />
                <span className="retro-pip" />
                <span className="retro-pip" />
                <span className="ml-1 font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                  Account profile
                </span>
              </div>
              <div className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-[#754904] dark:text-[#f4c96b]">
                <Lock className="h-3 w-3" />
                <span>Read-only profile</span>
              </div>
            </div>

            {/* Avatar + Name + Action */}
            <div className="p-6 pb-5">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <div className="relative grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-xl border-[1.5px] border-[#181715] bg-[#181a1e] font-display text-3xl font-bold text-[#f4c96b] shadow-[3px_3px_0_rgba(24,23,21,0.22)] dark:border-[#eab347]/60 dark:shadow-[0_3px_0_#07080a] sm:h-28 sm:w-28">
                    {user.avatar ? (
                      <img
                        src={user.avatar}
                        alt={fullName}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      (user.first_name || 'A')[0]
                    )}
                  </div>

                  <div>
                    <h2 className="font-display text-2xl font-bold text-[#181715] dark:text-[#f0ece2] sm:text-3xl">
                      {fullName}
                    </h2>
                    <p className="mt-0.5 text-sm font-medium text-[#3f3a32] dark:text-[#cfc8bb]">
                      {user.course || 'Student'} · {user.year || '1st Year'} · Section{' '}
                      {user.section || 'A'}
                    </p>
                    <p className="mt-1 font-mono text-xs text-[#575147] dark:text-[#a39d91]">
                      {publicFiles.length} workspace files · {subjectsCount} subjects
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {cloudUserEmail ? (
                    <button
                      type="button"
                      disabled={cloudSyncing}
                      onClick={() => void onDisconnectGoogleCloud()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border-[1.5px] border-[#236b5e] bg-[#236b5e]/10 px-3.5 py-2 text-xs font-semibold text-[#1c564b] transition hover:bg-[#236b5e]/20 disabled:opacity-60 dark:border-[#5cc2ae]/50 dark:bg-[#236b5e]/20 dark:text-[#7bd6c4]"
                    >
                      <Cloud className="h-3.5 w-3.5" />
                      <span className="max-w-[160px] truncate font-mono">{cloudUserEmail}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={cloudSyncing}
                      onClick={() => void onConnectGoogleCloud()}
                      className="retro-btn-secondary px-3.5 py-2 text-xs disabled:opacity-60"
                    >
                      <Cloud className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
                      <span>{cloudSyncing ? 'Connecting…' : 'Connect Google Sync'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectTab('privacy')}
                    className="retro-btn-primary px-4 py-2 text-xs"
                  >
                    <span>Edit in Privacy &amp; Information</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Profile Sub-tabs */}
              <div className="mt-5 flex gap-1.5 border-t ios-line pt-3">
                {(
                  [
                    ['about', 'About'],
                    ['files', `Files (${publicFiles.length})`],
                    ['activity', `Activity (${activity.length})`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFbTab(id)}
                    className={`rounded-md px-3.5 py-1.5 text-sm font-semibold transition ${
                      fbTab === id
                        ? 'border border-[#23201b] bg-[#e6dfd0] text-[#181715] dark:border-[#eab347]/70 dark:bg-[#23262e] dark:text-[#f4c96b]'
                        : 'border border-transparent text-[#575147] hover:bg-[#ebe4d5] dark:text-[#a39d91] dark:hover:bg-[#22252d]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {fbTab === 'about' && (
            <div className="grid gap-5 lg:grid-cols-[0.95fr_1.05fr]">
              {/* Intro Card */}
              <div className="ios-card p-5">
                <h3 className="font-display text-lg font-bold text-[#181715] dark:text-[#f0ece2]">
                  Intro
                </h3>
                <p className="mt-2 text-sm leading-6 text-[#3f3a32] dark:text-[#cfc8bb]">
                  {user.bio || 'No bio added yet. Add one inside Privacy & Information.'}
                </p>

                <div className="mt-4 space-y-3 border-t ios-line pt-4 text-sm">
                  <div className="flex items-center gap-3 text-[#2f2b25] dark:text-[#ddd6c9]">
                    <GraduationCap className="h-4 w-4 shrink-0 text-[#8f5b06] dark:text-[#eab347]" />
                    <span>
                      Studies <strong className="font-semibold">{user.course || 'Computer Science'}</strong>
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-[#2f2b25] dark:text-[#ddd6c9]">
                    <BookOpen className="h-4 w-4 shrink-0 text-[#8f5b06] dark:text-[#eab347]" />
                    <span>
                      {user.year || '1st Year'} · Section {user.section || 'A'}
                    </span>
                  </div>
                  {user.school && (
                    <div className="flex items-center gap-3 text-[#2f2b25] dark:text-[#ddd6c9]">
                      <MapPin className="h-4 w-4 shrink-0 text-[#8f5b06] dark:text-[#eab347]" />
                      <span>{user.school}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-3 text-[#2f2b25] dark:text-[#ddd6c9]">
                    <Mail className="h-4 w-4 shrink-0 text-[#8f5b06] dark:text-[#eab347]" />
                    <span className="truncate">{user.email || 'Local workspace user'}</span>
                  </div>
                </div>

                <div className="mt-5 rounded-lg border border-[#23201b]/20 bg-[#efe9dc] p-3.5 text-xs leading-5 text-[#4a443b] dark:border-[#2e323b] dark:bg-[#131519] dark:text-[#b5afa2]">
                  Account info cannot be edited on this profile card. Use{' '}
                  <button
                    type="button"
                    onClick={() => onSelectTab('privacy')}
                    className="font-semibold text-[#8f5b06] hover:underline dark:text-[#eab347]"
                  >
                    Privacy &amp; Information
                  </button>{' '}
                  to update your details (your name remains locked).
                </div>
              </div>

              {/* Workspace Items Feed */}
              <div className="ios-card p-5">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-lg font-bold text-[#181715] dark:text-[#f0ece2]">
                    Workspace files
                  </h3>
                  <span className="font-mono text-xs text-[#575147] dark:text-[#a39d91]">
                    Quick access
                  </span>
                </div>
                <div className="mt-4 space-y-2.5">
                  {publicFiles.slice(0, 4).map((f) => {
                    const isSelected = Boolean(selectedSet?.has(f.id));
                    return (
                      <button
                        key={f.id}
                        type="button"
                        aria-pressed={selectionMode ? isSelected : undefined}
                        title={
                          selectionMode
                            ? isSelected
                              ? 'Tap to deselect'
                              : 'Tap to select'
                            : onFileQuickActions
                            ? 'Hold or right-click to select files'
                            : undefined
                        }
                        {...bindLongPress(f.id)}
                        onClick={() =>
                          selectionMode ? onToggleSelectFile?.(f.id) : onOpenFile(f.id)
                        }
                        className={`flex w-full items-center gap-3 rounded-lg border border-[#23201b]/20 bg-[#fbf8f2] p-3 text-left transition hover:border-[#8f5b06] hover:bg-[#efe7d5] dark:border-[#2e323b] dark:bg-[#14161a] dark:hover:border-[#eab347]/70 dark:hover:bg-[#1e2128] ${
                          onFileQuickActions || selectionMode ? 'retro-pressable' : ''
                        } ${pressingId === f.id ? 'retro-pressing' : ''} ${
                          isSelected ? 'retro-selected' : ''
                        }`}
                      >
                        {selectionMode && (
                          <span
                            aria-hidden="true"
                            className={`grid h-5 w-5 shrink-0 place-items-center rounded-[4px] border-[1.5px] transition ${
                              isSelected
                                ? 'border-[#181715] bg-[#e3a82b] text-[#181715] shadow-[1px_1px_0_#181715] dark:border-[#eab347] dark:bg-[#eab347] dark:text-[#141311] dark:shadow-none'
                                : 'border-[#23201b]/55 bg-[#fbf8f2] dark:border-[#6a707e] dark:bg-[#191b1f]'
                            }`}
                          >
                            {isSelected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                          </span>
                        )}
                        <FileIconBadge type={f.file_type} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold text-[#181715] dark:text-[#f0ece2]">
                            {f.file_name}
                          </div>
                          <div className="mt-0.5 text-xs text-[#575147] dark:text-[#a39d91]">
                            {f.subject || 'Personal workspace'} · {timeAgo(f.updated_at || f.created_at)}
                          </div>
                        </div>
                        <span className="font-mono text-xs text-[#575147] dark:text-[#a39d91]">
                          {fmtSize(f.file_size || 0)}
                        </span>
                      </button>
                    );
                  })}
                  {publicFiles.length === 0 && (
                    <p className="py-6 text-center text-xs text-[#575147] dark:text-[#a39d91]">
                      No workspace files yet.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {fbTab === 'files' && (
            <div className="ios-card p-5">
              <h3 className="font-display text-lg font-bold text-[#181715] dark:text-[#f0ece2]">
                Your files
              </h3>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {publicFiles.map((f) => {
                  const isSelected = Boolean(selectedSet?.has(f.id));
                  return (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={selectionMode ? isSelected : undefined}
                      title={
                        selectionMode
                          ? isSelected
                            ? 'Tap to deselect'
                            : 'Tap to select'
                          : onFileQuickActions
                          ? 'Hold or right-click to select files'
                          : undefined
                      }
                      {...bindLongPress(f.id)}
                      onClick={() =>
                        selectionMode ? onToggleSelectFile?.(f.id) : onOpenFile(f.id)
                      }
                      className={`flex items-center gap-3 rounded-lg border border-[#23201b]/20 bg-[#fbf8f2] p-3 text-left transition hover:border-[#8f5b06] hover:bg-[#efe7d5] dark:border-[#2e323b] dark:bg-[#14161a] dark:hover:border-[#eab347]/70 dark:hover:bg-[#1e2128] ${
                        onFileQuickActions || selectionMode ? 'retro-pressable' : ''
                      } ${pressingId === f.id ? 'retro-pressing' : ''} ${
                        isSelected ? 'retro-selected' : ''
                      }`}
                    >
                      {selectionMode && (
                        <span
                          aria-hidden="true"
                          className={`grid h-5 w-5 shrink-0 place-items-center rounded-[4px] border-[1.5px] transition ${
                            isSelected
                              ? 'border-[#181715] bg-[#e3a82b] text-[#181715] shadow-[1px_1px_0_#181715] dark:border-[#eab347] dark:bg-[#eab347] dark:text-[#141311] dark:shadow-none'
                              : 'border-[#23201b]/55 bg-[#fbf8f2] dark:border-[#6a707e] dark:bg-[#191b1f]'
                          }`}
                        >
                          {isSelected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                        </span>
                      )}
                      <FileIconBadge type={f.file_type} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-[#181715] dark:text-[#f0ece2]">
                          {f.file_name}
                        </div>
                        <div className="text-xs text-[#575147] dark:text-[#a39d91]">
                          {f.subject || 'Personal workspace'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {fbTab === 'activity' && (
            <div className="ios-card p-5">
              <h3 className="font-display text-lg font-bold text-[#181715] dark:text-[#f0ece2]">
                Recent activity
              </h3>
              {activity.length > 0 ? (
                <div className="mt-3 divide-y divide-[#23201b]/15 dark:divide-[#2c3038]">
                  {activity.slice(0, 10).map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between py-3 text-xs">
                      <span className="text-[#181715] dark:text-[#f0ece2]">
                        <strong className="capitalize">{item.action_type}</strong> {item.file_name}
                      </span>
                      <span className="font-mono text-[#575147] dark:text-[#a39d91]">
                        {timeAgo(item.timestamp)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-xs text-[#575147] dark:text-[#a39d91]">
                  No recent activity logged yet.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Rest of the Settings below Profile */}
      <div className="grid items-start gap-5 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-6">
        <nav
          aria-label="Settings sections"
          className="ios-card p-2 lg:sticky lg:top-24 lg:p-2.5"
        >
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5 lg:block lg:space-y-1 lg:overflow-visible lg:pb-0">
            {tabs.map(([id, label, icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-left text-xs font-medium transition sm:text-sm lg:w-full lg:gap-3 lg:py-2.5 ${
                  activeTab === id
                    ? 'border-[1.5px] border-[#181715] bg-[#181715] text-[#f4c96b] shadow-[2px_2px_0_rgba(24,23,21,0.24)] dark:border-[#eab347] dark:bg-[#eab347] dark:text-[#141311] dark:shadow-[0_2px_0_#7c5610]'
                    : 'border-[1.5px] border-transparent text-[#3f3a32] hover:bg-[#e6dfd0] dark:text-[#cfc8bb] dark:hover:bg-[#23262e]'
                }`}
              >
                {icon}
                <span className="truncate lg:flex-1">{label}</span>
              </button>
            ))}
          </div>
          <div className="ios-line mt-2.5 hidden items-center gap-2 border-t px-3 pb-1 pt-2.5 font-mono text-[11px] text-[#575147] dark:text-[#a39d91] lg:flex">
            <Globe className="h-3.5 w-3.5 shrink-0 text-[#8f5b06] dark:text-[#eab347]" />
            <span className="truncate">Studyspace Website · {APP_VERSION_LABEL}</span>
          </div>
        </nav>

        <div className="min-w-0 space-y-5">
          {/* PRIVACY & INFORMATION: ONLY PLACE WHERE ACCOUNT INFO CAN BE EDITED (NAME LOCKED) */}
          {activeTab === 'privacy' && (
            <div className="space-y-5">
              <form
                onSubmit={handleSavePrivacyInfo}
                className="ios-card p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
                      Account Information
                    </h2>
                    <p className="mt-1 text-sm text-[#575147] dark:text-[#a39d91]">
                      Edit your academic and contact info here. Your first and last name are locked and cannot be changed.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-[#8f5b06] dark:text-[#eab347]">
                    <Lock className="h-3.5 w-3.5" />
                    <span>Name locked</span>
                  </span>
                </div>

                {/* Avatar Upload */}
                <div className="mt-6 flex flex-wrap items-center gap-4 border-b ios-line pb-6">
                  <div className="grid h-14 w-14 place-items-center overflow-hidden rounded-lg border-[1.5px] border-[#181715] bg-[#181a1e] font-display text-lg font-bold text-[#f4c96b] dark:border-[#eab347]/60">
                    {user.avatar ? (
                      <img
                        src={user.avatar}
                        alt="Profile avatar"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      (user.first_name || 'A')[0]
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#181715] dark:text-[#f0ece2]">
                      {fullName}
                    </div>
                    <div className="mt-0.5 text-xs text-[#575147] dark:text-[#a39d91]">
                      Profile photo
                    </div>
                  </div>
                  <label className="retro-btn-secondary ml-auto cursor-pointer px-3.5 py-2 text-xs">
                    Change photo
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) onUploadAvatar(file);
                      }}
                    />
                  </label>
                </div>

                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                  {/* Locked First Name */}
                  <label className="text-xs font-semibold text-[#3f3a32] dark:text-[#cfc8bb]">
                    <span className="flex items-center gap-1.5">
                      <span>First name</span>
                      <Lock className="h-3 w-3 text-[#8f5b06] dark:text-[#eab347]" />
                    </span>
                    <input
                      value={user.first_name || ''}
                      disabled
                      readOnly
                      aria-readonly="true"
                      className="mt-1.5 w-full cursor-not-allowed rounded-lg border border-[#23201b]/20 bg-[#e6dfd0]/75 px-3 py-2 text-sm text-[#575147] dark:border-[#2e323b] dark:bg-[#111317]/60 dark:text-[#8f897d]"
                    />
                  </label>

                  {/* Locked Last Name */}
                  <label className="text-xs font-semibold text-[#3f3a32] dark:text-[#cfc8bb]">
                    <span className="flex items-center gap-1.5">
                      <span>Last name</span>
                      <Lock className="h-3 w-3 text-[#8f5b06] dark:text-[#eab347]" />
                    </span>
                    <input
                      value={user.last_name || ''}
                      disabled
                      readOnly
                      aria-readonly="true"
                      className="mt-1.5 w-full cursor-not-allowed rounded-lg border border-[#23201b]/20 bg-[#e6dfd0]/75 px-3 py-2 text-sm text-[#575147] dark:border-[#2e323b] dark:bg-[#111317]/60 dark:text-[#8f897d]"
                    />
                  </label>

                  {/* Editable fields */}
                  {(
                    [
                      ['Middle name', 'middle_name'],
                      ['Email address', 'email'],
                      ['Course', 'course'],
                      ['Year level', 'year'],
                      ['Section', 'section'],
                      ['School / Campus', 'school'],
                    ] as Array<[string, keyof UserProfile]>
                  ).map(([label, key]) => (
                    <label
                      key={key}
                      className="text-xs font-semibold text-[#3f3a32] dark:text-[#cfc8bb]"
                    >
                      {label}
                      <input
                        value={(profileDraft[key] as string) || ''}
                        onChange={(e) =>
                          setProfileDraft((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                        className="retro-input mt-1.5 w-full px-3 py-2 text-sm"
                      />
                    </label>
                  ))}

                  <label className="text-xs font-semibold text-[#3f3a32] dark:text-[#cfc8bb] sm:col-span-2">
                    Bio / Intro
                    <textarea
                      rows={3}
                      value={profileDraft.bio || ''}
                      onChange={(e) =>
                        setProfileDraft((prev) => ({ ...prev, bio: e.target.value }))
                      }
                      placeholder="Write a short student bio for your profile..."
                      className="retro-input mt-1.5 w-full px-3 py-2 text-sm"
                    />
                  </label>

                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t ios-line pt-5">
                  <button
                    type="button"
                    onClick={() => onSelectTab('account')}
                    className="font-mono text-xs font-semibold text-[#8f5b06] hover:underline dark:text-[#eab347]"
                  >
                    ← Back to Account profile
                  </button>
                  <button type="submit" className="retro-btn-primary px-4 py-2 text-xs">
                    Save account information
                  </button>
                </div>
              </form>

              <div className="ios-card p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#181715] dark:text-[#f0ece2]">
                      Privacy, Cloud Sync &amp; Backup
                    </h3>
                    <p className="mt-1.5 text-xs leading-6 text-[#575147] dark:text-[#a39d91]">
                      {cloudUserEmail
                        ? `Cloud Sync is active for ${cloudUserEmail}. Your workspace is backed up to Firebase Firestore and cached offline in this browser.`
                        : 'Files, subjects, and workspace preferences stay locally in this browser (IndexedDB and localStorage), or connect Google Cloud Sync to sync across devices.'}{' '}
                      Project attribution: Group 4 — Zhacary Marikit, Janiel Abastas, Jino Redoblado, and James Boniao.
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {cloudUserEmail ? (
                    <button
                      type="button"
                      disabled={cloudSyncing}
                      onClick={() => void onDisconnectGoogleCloud()}
                      className="inline-flex items-center gap-1.5 rounded-lg border-[1.5px] border-[#236b5e] bg-[#236b5e]/10 px-3.5 py-2 text-xs font-semibold text-[#1c564b] transition hover:bg-[#236b5e]/20 disabled:opacity-60 dark:border-[#5cc2ae]/50 dark:bg-[#236b5e]/20 dark:text-[#7bd6c4]"
                    >
                      <CloudOff className="h-3.5 w-3.5" />
                      <span>Disconnect Google Cloud</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={cloudSyncing}
                      onClick={() => void onConnectGoogleCloud()}
                      className="retro-btn-primary px-3.5 py-2 text-xs disabled:opacity-60"
                    >
                      <Cloud className="h-3.5 w-3.5" />
                      <span>{cloudSyncing ? 'Connecting…' : 'Connect Google Cloud Sync'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onOpenSecretFolder}
                    className="retro-btn-secondary px-3.5 py-2 text-xs"
                  >
                    Open Secret folder
                  </button>
                  <button
                    type="button"
                    onClick={onExportData}
                    className="retro-btn-secondary px-3.5 py-2 text-xs"
                  >
                    Export workspace backup
                  </button>
                  <label className="retro-btn-secondary cursor-pointer px-3.5 py-2 text-xs">
                    <Upload className="h-3.5 w-3.5" />
                    <span>Import / Restore backup (JSON)</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) void onImportBackup(file);
                      }}
                    />
                  </label>
                  {onOpenGoogleDrive && (
                    <button
                      type="button"
                      onClick={() => onOpenGoogleDrive('export')}
                      className="retro-btn-amber px-3.5 py-2 text-xs"
                    >
                      <HardDrive className="h-3.5 w-3.5" />
                      <span>Google Drive (Save / Import)</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onConfirmDeleteAccount}
                    className="ml-auto rounded-lg px-3.5 py-2 text-xs font-semibold text-[#a63026] transition hover:bg-[#b9382c]/10 dark:text-[#f08378] dark:hover:bg-[#e06358]/15"
                  >
                    Delete local workspace
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'appearance' && (
            <div className="ios-card p-6">
              <h2 className="font-display text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
                Appearance
              </h2>
              <p className="mt-1 text-sm text-[#575147] dark:text-[#a39d91]">
                Choose this website’s light or dark mode, seasonal color palette, and canvas pattern.
              </p>

              <div className="mt-6 space-y-6">
                <div>
                  <div className="text-xs font-semibold text-[#3f3a32] dark:text-[#cfc8bb]">
                    Brightness mode
                  </div>
                  <div className="mt-2 flex gap-2">
                    {(['light', 'dark'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onSetTheme(mode)}
                        className={`px-4 py-2 text-xs capitalize ${
                          theme === mode ? 'retro-btn-primary' : 'retro-btn-secondary'
                        }`}
                      >
                        {mode} mode
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="text-xs font-semibold text-[#3f3a32] dark:text-[#cfc8bb]">
                      Seasonal theme
                    </div>
                    {seasonalTheme === 'auto' && (
                      <span className="font-mono text-[11px] text-[#575147] dark:text-[#a39d91]">
                        Currently active: {getSeasonLabel(resolveSeasonalTheme('auto'))}
                      </span>
                    )}
                  </div>
                  <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                    {SEASONAL_THEMES.map((option) => {
                      const active = seasonalTheme === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onSetSeasonalTheme(option.id)}
                          className={`flex flex-col rounded-lg border-[1.5px] p-3 text-left transition ${
                            active
                              ? 'border-[#181715] bg-[#efe7d5] shadow-[2px_2px_0_rgba(24,23,21,0.24)] dark:border-[#eab347] dark:bg-[#23262e] dark:shadow-none'
                              : 'border-[#23201b]/20 bg-[#fbf8f2] hover:border-[#8f5b06] hover:bg-[#f2ebdb] dark:border-[#2e323b] dark:bg-[#14161a] dark:hover:border-[#eab347]/65 dark:hover:bg-[#1d2027]'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between gap-2">
                            <div
                              className="flex h-4 w-16 overflow-hidden rounded-[3px] border border-[#181715]/30 dark:border-white/15"
                              aria-hidden="true"
                            >
                              {option.swatches.map((swatchClass, idx) => (
                                <span
                                  key={idx}
                                  data-swatch="true"
                                  className={`h-full flex-1 ${swatchClass}`}
                                />
                              ))}
                            </div>
                            {active && (
                              <Check className="h-3.5 w-3.5 shrink-0 text-[#8f5b06] dark:text-[#eab347]" />
                            )}
                          </div>
                          <div className="mt-2.5 text-xs font-bold text-[#181715] dark:text-[#f0ece2]">
                            {option.label}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#575147] dark:text-[#a39d91]">
                            {option.description}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold text-[#3f3a32] dark:text-[#cfc8bb]">
                    Canvas background
                  </div>
                  <div className="mt-2 flex gap-2">
                    {(['', 'Subtle Dot Matrix'] as const).map((bg) => (
                      <button
                        key={bg || 'clean'}
                        type="button"
                        onClick={() => onSetBackground(bg)}
                        className={`px-4 py-2 text-xs ${
                          background === bg ? 'retro-btn-primary' : 'retro-btn-secondary'
                        }`}
                      >
                        {bg || 'Clean canvas'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'storage' && (
            <div className="space-y-5">
            <div className="ios-card p-6">
              <h2 className="font-display text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
                Storage management
              </h2>
              <p className="mt-1 font-mono text-xs text-[#575147] dark:text-[#a39d91]">
                Website files and records saved in your browser · 100 MB website storage limit
              </p>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#23201b]/20 bg-[#efe9dc] p-4 dark:border-[#2e323b] dark:bg-[#131519]">
                <div>
                  <div className="text-sm font-semibold text-[#181715] dark:text-[#f0ece2]">
                    {dbReady
                      ? 'Browser database connected'
                      : dbError
                      ? 'Browser database unavailable'
                      : 'Connecting to browser database…'}
                  </div>
                  <div className="mt-1 text-xs text-[#575147] dark:text-[#a39d91]">
                    {dbReady
                      ? persistentStorage
                        ? 'Browser storage persistence is enabled for this website.'
                        : 'Saved in this website’s browser storage (IndexedDB).'
                      : dbError || 'Opening your website database.'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onRequestPersistentStorage}
                  className="retro-btn-secondary px-3.5 py-2 text-xs"
                >
                  Keep data on this device
                </button>
              </div>

              <div className="mt-6 flex justify-between font-mono text-sm text-[#181715] dark:text-[#f0ece2]">
                <span>{fmtSize(usedBytes)} workspace files</span>
                <span className="text-[#575147] dark:text-[#a39d91]">100 MB limit</span>
              </div>
              <div className="mt-2 h-3 overflow-hidden rounded-sm border border-[#23201b]/25 bg-[#e2dac9] dark:border-[#2e323b] dark:bg-[#111317]">
                <div
                  className="h-full bg-[#e3a82b] dark:bg-[#eab347]"
                  style={{ width: `${storagePct}%` }}
                />
              </div>
              <div className="mt-2 font-mono text-xs text-[#575147] dark:text-[#a39d91]">
                {storagePct}% used · {fmtSize(Math.max(0, MAX_WORKSPACE_BYTES - usedBytes))} available
              </div>
              <div className="mt-2 text-xs text-[#575147] dark:text-[#a39d91]">
                Browser site estimate: <span className="font-mono">{originUsage}</span>
              </div>

              <div className="mt-6 space-y-3">
                <div className="text-sm font-semibold text-[#181715] dark:text-[#f0ece2]">
                  File breakdown
                </div>
                {Object.entries(breakdown).map(([kind, bytes]) => (
                  <div key={kind} className="flex items-center gap-3">
                    <span className="w-12 font-mono text-xs font-semibold uppercase text-[#575147] dark:text-[#a39d91]">
                      {kind}
                    </span>
                    <div className="h-2 flex-1 overflow-hidden rounded-sm border border-[#23201b]/20 bg-[#e2dac9] dark:border-[#2e323b] dark:bg-[#111317]">
                      <div
                        className="h-full bg-[#181715] dark:bg-[#eab347]"
                        style={{
                          width: `${
                            usedBytes ? Math.max(bytes ? 3 : 0, (bytes / usedBytes) * 100) : 0
                          }%`,
                        }}
                      />
                    </div>
                    <span className="w-16 text-right font-mono text-xs text-[#575147] dark:text-[#a39d91]">
                      {fmtSize(bytes)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-6 flex flex-wrap gap-2 border-t ios-line pt-5">
                <button
                  type="button"
                  onClick={onExportData}
                  className="retro-btn-secondary px-3.5 py-2 text-xs"
                >
                  Export workspace backup
                </button>
                <label className="retro-btn-secondary cursor-pointer px-3.5 py-2 text-xs">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Import / Restore backup (JSON)</span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) void onImportBackup(file);
                    }}
                  />
                </label>
                {onOpenGoogleDrive && (
                  <>
                    <button
                      type="button"
                      onClick={() => onOpenGoogleDrive('export')}
                      className="retro-btn-amber px-3.5 py-2 text-xs"
                    >
                      <HardDrive className="h-3.5 w-3.5" />
                      <span>Save backup to Drive</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenGoogleDrive('import')}
                      className="retro-btn-secondary px-3.5 py-2 text-xs"
                    >
                      <HardDrive className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
                      <span>Import from Drive</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <AutoBackupPanel
              refreshSignal={backupRefreshSignal}
              onSaveNow={onSaveBackupNow}
              onRestoreSnapshot={onRestoreBackupSnapshot}
              onToast={onToast}
            />
            </div>
          )}

          {activeTab === 'history' && (
            <div className="ios-card p-6">
              <h2 className="font-display text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
                Workspace activity
              </h2>
              <p className="mb-4 mt-1 text-xs text-[#575147] dark:text-[#a39d91]">
                Recent file imports, edits, and actions on this website.
              </p>
              {activity.length > 0 ? (
                <div className="divide-y divide-[#23201b]/15 dark:divide-[#2c3038]">
                  {activity.map((item, idx) => (
                    <div key={`${item.timestamp}-${idx}`} className="flex items-center gap-3 py-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm text-[#181715] dark:text-[#f0ece2]">
                          <b className="capitalize">{item.action_type}</b> {item.file_name}
                        </div>
                        <div className="mt-0.5 text-xs text-[#575147] dark:text-[#a39d91]">
                          {item.details ? `${item.details} · ` : ''}
                          {timeAgo(item.timestamp)}
                        </div>
                      </div>
                      <time className="font-mono text-xs text-[#575147] dark:text-[#a39d91]">
                        {new Date(item.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </time>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-10 text-center text-xs text-[#575147] dark:text-[#a39d91]">
                  Your file history will appear here as you work.
                </div>
              )}
            </div>
          )}

          {activeTab === 'security' && (
            <div className="space-y-5">
              <SecurityShieldPanel
                overview={securityOverview}
                events={securityEvents}
                suspects={securitySuspects}
                cloudUserEmail={cloudUserEmail}
                loading={securityLoading}
                onRefresh={onRefreshSecurity}
                onUnblock={onUnblockFingerprint}
                onClearLogs={onClearSecurityLogs}
                onConnectGoogleCloud={onConnectGoogleCloud}
              />

              <SystemHealthPanel onToast={onToast} />

              <div className="ios-card space-y-4 p-6">
                <h2 className="font-display text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
                  Website security
                </h2>
                <p className="text-xs leading-5 text-[#575147] dark:text-[#a39d91]">
                  Name is locked, IT111/IT112 built-in files are protected, and the Secret folder uses your local password.
                </p>
                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    onClick={onOpenSecretFolder}
                    className="retro-btn-secondary px-3.5 py-2 text-xs"
                  >
                    Open Secret folder
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectTab('privacy')}
                    className="retro-btn-secondary px-3.5 py-2 text-xs"
                  >
                    Go to Privacy &amp; Information
                  </button>
                </div>
              </div>

              <div className="ios-card p-6">
                <div className="flex items-center gap-2">
                  <Globe className="h-4 w-4 text-[#8f5b06] dark:text-[#eab347]" />
                  <h3 className="font-display text-lg font-bold text-[#181715] dark:text-[#f0ece2]">
                    About this website
                  </h3>
                </div>
                <dl className="mt-4 space-y-2.5 text-xs">
                  <div className="ios-line flex flex-wrap justify-between gap-2 border-b pb-2">
                    <dt className="text-[#575147] dark:text-[#a39d91]">Platform</dt>
                    <dd className="font-medium text-[#181715] dark:text-[#f0ece2]">
                      Website
                    </dd>
                  </div>
                  <div className="ios-line flex flex-wrap justify-between gap-2 border-b pb-2">
                    <dt className="text-[#575147] dark:text-[#a39d91]">Version</dt>
                    <dd className="font-mono font-medium text-[#181715] dark:text-[#f0ece2]">
                      Studyspace {APP_VERSION_LABEL}
                    </dd>
                  </div>
                  <div className="ios-line flex flex-wrap justify-between gap-2 border-b pb-2">
                    <dt className="text-[#575147] dark:text-[#a39d91]">Website address</dt>
                    <dd className="break-all font-mono font-medium text-[#181715] dark:text-[#f0ece2]">
                      {typeof window !== 'undefined' ? window.location.origin : '—'}
                    </dd>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2">
                    <dt className="text-[#575147] dark:text-[#a39d91]">Storage</dt>
                    <dd className="font-medium text-[#181715] dark:text-[#f0ece2]">
                      {cloudUserEmail
                        ? 'Browser storage + Google Cloud Sync'
                        : 'Browser-local website storage'}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          )}

          {activeTab === 'bridge' && (
            <div className="space-y-4">
              <div className="ios-card p-4 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
                      Device &amp; Folder Import
                    </h2>
                    <p className="mt-1 text-xs leading-5 text-[#575147] dark:text-[#a39d91]">
                      Works across Android (9–12+), Huawei HarmonyOS / EMUI &amp; independent OSes, Windows (9–12), macOS, mini-phones, and tablets.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectDevicePreset(detectedEnv.recommendedPlatform)}
                    className="retro-btn-secondary px-3 py-1.5 font-mono text-[11px]"
                  >
                    Use detected OS
                  </button>
                </div>

                {/* Live Detected Device Summary */}
                <div className="mt-4 grid gap-2 rounded-lg border border-[#23201b]/20 bg-[#efe9dc] p-3 text-xs dark:border-[#2e323b] dark:bg-[#131519] sm:grid-cols-3">
                  <div>
                    <div className="font-mono text-[10px] uppercase text-[#6d665b] dark:text-[#8f897d]">
                      Operating System
                    </div>
                    <div className="mt-0.5 font-semibold text-[#181715] dark:text-[#f0ece2]">
                      {detectedEnv.osLabel}
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-[10px] uppercase text-[#6d665b] dark:text-[#8f897d]">
                      Screen Form Factor
                    </div>
                    <div className="mt-0.5 font-semibold text-[#181715] dark:text-[#f0ece2]">
                      {detectedEnv.formFactor} · {detectedEnv.viewportWidth}px
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-[10px] uppercase text-[#6d665b] dark:text-[#8f897d]">
                      Browser &amp; Shortcuts
                    </div>
                    <div className="mt-0.5 font-semibold text-[#181715] dark:text-[#f0ece2]">
                      {detectedEnv.browserLabel} · {detectedEnv.shortcutPrefix}
                    </div>
                  </div>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {(['android', 'huawei', 'windows', 'macos'] as const).map((platformKey) => {
                    const preset = DEVICE_PRESETS[platformKey];
                    const active = selectedPlatform === platformKey;
                    const recommended = detectedEnv.recommendedPlatform === platformKey;
                    return (
                      <button
                        key={platformKey}
                        type="button"
                        onClick={() => selectDevicePreset(platformKey)}
                        className={`rounded-lg border-[1.5px] p-3.5 text-left transition sm:p-4 ${
                          active
                            ? 'border-[#8f5b06] bg-[#efe7d5] dark:border-[#eab347] dark:bg-[#23262e]'
                            : 'border-[#23201b]/25 bg-[#fbf8f2] hover:border-[#8f5b06] hover:bg-[#efe7d5] dark:border-[#31353e] dark:bg-[#131519] dark:hover:border-[#eab347]/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-sm font-semibold text-[#181715] dark:text-[#f0ece2]">
                            {preset.title}
                          </div>
                          {recommended && (
                            <span className="rounded bg-[#e3a82b]/25 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#754904] dark:bg-[#eab347]/20 dark:text-[#f4c96b]">
                              Detected
                            </span>
                          )}
                        </div>
                        <div className="mt-1 font-mono text-[11px] text-[#575147] dark:text-[#a39d91]">
                          {preset.subtitle}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {selectedPlatform && (
                  <div className="mt-4 rounded-lg border border-[#23201b]/20 bg-[#efe9dc] p-4 dark:border-[#2e323b] dark:bg-[#131519]">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="text-xs font-semibold text-[#3f3a32] dark:text-[#cfc8bb]">
                        Device name
                        <input
                          value={deviceName}
                          onChange={(e) => setDeviceName(e.target.value)}
                          className="retro-input mt-1 w-full px-3 py-2 text-xs"
                        />
                      </label>
                      <label className="text-xs font-semibold text-[#3f3a32] dark:text-[#cfc8bb]">
                        Folder path
                        <input
                          value={folderPath}
                          onChange={(e) => setFolderPath(e.target.value)}
                          className="retro-input mt-1 w-full px-3 py-2 font-mono text-xs"
                        />
                      </label>
                    </div>
                    <div className="mt-3 space-y-2 text-xs text-[#2f2b25] dark:text-[#ddd6c9]">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={perm1}
                          onChange={(e) => setPerm1(e.target.checked)}
                          className="accent-[#e3a82b]"
                        />
                        <span>Allow Data Files Connected.</span>
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={perm2}
                          onChange={(e) => setPerm2(e.target.checked)}
                          className="accent-[#e3a82b]"
                        />
                        <span>Allow local browser file &amp; folder selection.</span>
                      </label>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (!perm1 || !perm2) {
                            onToast('Enable both permissions before saving');
                            return;
                          }
                          onConnectDevice({
                            platform: selectedPlatform,
                            device_name: deviceName,
                            folder_path: folderPath,
                            last_synced_at: new Date().toISOString(),
                          });
                        }}
                        className="retro-btn-amber px-3.5 py-2 text-xs"
                      >
                        Save connection
                      </button>
                      <label className="retro-btn-secondary cursor-pointer px-3.5 py-2 text-xs">
                        Select local files
                        <input
                          type="file"
                          multiple
                          className="sr-only"
                          onChange={(e) => {
                            const picked = Array.from(e.target.files || []);
                            e.target.value = '';
                            if (picked.length > 0) onImportDeviceFiles(picked, selectedPlatform);
                          }}
                        />
                      </label>
                      <label className="retro-btn-secondary cursor-pointer px-3.5 py-2 text-xs">
                        Import folder
                        <input
                          type="file"
                          multiple
                          {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
                          className="sr-only"
                          onChange={(e) => {
                            const picked = Array.from(e.target.files || []);
                            e.target.value = '';
                            if (picked.length > 0) onImportDeviceFiles(picked, selectedPlatform);
                          }}
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>

              <div className="ios-card p-4 sm:p-6">
                <div className="font-display text-sm font-bold text-[#181715] dark:text-[#f0ece2]">
                  Connected devices ({devices.length})
                </div>
                {devices.length > 0 ? (
                  <div className="mt-3 divide-y divide-[#23201b]/15 dark:divide-[#2c3038]">
                    {devices.map((d, idx) => (
                      <div key={idx} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-[#181715] dark:text-[#f0ece2]">
                            {d.device_name}
                          </div>
                          <div className="break-all font-mono text-[#575147] dark:text-[#a39d91]">
                            {DEVICE_PRESETS[d.platform]?.badge || d.platform} · {d.folder_path}
                          </div>
                        </div>
                        <span className="shrink-0 font-mono font-semibold text-[#236b5e] dark:text-[#5cc2ae]">
                          Connected
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-2 text-xs text-[#575147] dark:text-[#a39d91]">
                    No device connections yet. Choose Android, Huawei, Windows, or macOS above.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
