import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  Download,
  ExternalLink,
  FileCode2,
  FileJson,
  FolderOpen,
  HardDrive,
  Loader2,
  LogOut,
  RefreshCw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import type { GoogleDriveAuthState } from '../hooks/useGoogleDrive';
import type { WorkspaceFile } from '../types/workspace';
import { fmtSize, timeAgo } from '../utils/fileHelpers';
import {
  DRIVE_APP_FOLDER_NAME,
  DriveAuthError,
  downloadDriveFileAsBrowserFile,
  findExistingDriveFileByName,
  getOrCreateAppFolderId,
  listDriveFiles,
  uploadBlobToDrive,
  type DriveFileItem,
} from '../utils/googleDrive';

export type DriveModalTab = 'import' | 'export';

interface GoogleDriveModalProps {
  open: boolean;
  initialTab?: DriveModalTab;
  initialFileId?: number | null;
  initialFolderName?: string | null;
  driveAuth: GoogleDriveAuthState;
  files: WorkspaceFile[];
  folderNames: string[];
  buildBackupBlob: () => Blob;
  buildFolderZipBlob: (folderName: string) => Promise<{ name: string; blob: Blob }>;
  buildWorkspaceFileBlob: (file: WorkspaceFile) => Promise<Blob>;
  onImportFiles: (files: File[], destination: string) => Promise<void>;
  onRestoreBackup: (file: File) => Promise<void>;
  onClose: () => void;
  onToast: (msg: string) => void;
}

interface PendingOverwrite {
  name: string;
  existing: DriveFileItem;
  blob: Blob;
  mimeType: string;
  folderId: string | null;
}

function GoogleLogoSvg() {
  return (
    <svg
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className="h-[18px] w-[18px] shrink-0"
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
      <path fill="none" d="M0 0h48v48H0z" />
    </svg>
  );
}

function makeUniqueCopyName(name: string): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const dot = name.lastIndexOf('.');
  if (dot > 0) {
    return `${name.slice(0, dot)}-${stamp}${name.slice(dot)}`;
  }
  return `${name}-${stamp}`;
}

export const GoogleDriveModal: React.FC<GoogleDriveModalProps> = ({
  open,
  initialTab = 'import',
  initialFileId = null,
  initialFolderName = null,
  driveAuth,
  files,
  folderNames,
  buildBackupBlob,
  buildFolderZipBlob,
  buildWorkspaceFileBlob,
  onImportFiles,
  onRestoreBackup,
  onClose,
  onToast,
}) => {
  const [tab, setTab] = useState<DriveModalTab>(initialTab);
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyAppFolder, setOnlyAppFolder] = useState(false);
  const [importDest, setImportDest] = useState('Personal workspace');
  const [selectedDriveIds, setSelectedDriveIds] = useState<string[]>([]);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const [saveToAppFolder, setSaveToAppFolder] = useState(true);
  const [exportFileId, setExportFileId] = useState<string>(initialFileId ? String(initialFileId) : '');
  const [exportFolderName, setExportFolderName] = useState<string>(
    initialFolderName || folderNames[0] || 'Personal workspace'
  );
  const [lastUploaded, setLastUploaded] = useState<DriveFileItem | null>(null);
  const [pendingOverwrite, setPendingOverwrite] = useState<PendingOverwrite | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setSelectedDriveIds([]);
    setListError(null);
    setPendingOverwrite(null);
    setLastUploaded(null);
    if (initialFileId) {
      setExportFileId(String(initialFileId));
    } else if (files[0]) {
      setExportFileId((prev) => prev || String(files[0].id));
    }
    if (initialFolderName) {
      setExportFolderName(initialFolderName);
      setImportDest(initialFolderName);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialTab, initialFileId, initialFolderName]);

  const fetchDriveList = useCallback(async () => {
    if (!driveAuth.accessToken) return;
    setLoadingList(true);
    setListError(null);
    try {
      const items = await listDriveFiles(driveAuth.accessToken, {
        search: searchQuery,
        onlyAppFolder,
        pageSize: 50,
      });
      setDriveFiles(items);
    } catch (err) {
      if (err instanceof DriveAuthError && err.status === 401) {
        driveAuth.markUnauthorized(err.message);
        setDriveFiles([]);
      } else {
        setListError(err instanceof Error ? err.message : 'Could not load Google Drive files.');
      }
    } finally {
      setLoadingList(false);
    }
  }, [driveAuth, onlyAppFolder, searchQuery]);

  useEffect(() => {
    if (!open || driveAuth.needsAuth || !driveAuth.accessToken || tab !== 'import') return;
    void fetchDriveList();
  }, [open, driveAuth.needsAuth, driveAuth.accessToken, tab, onlyAppFolder, fetchDriveList]);

  if (!open) return null;

  const toggleSelect = (id: string) => {
    setSelectedDriveIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleImportSelected = async () => {
    if (!driveAuth.accessToken || selectedDriveIds.length === 0) return;
    setBusyAction('import');
    setListError(null);
    try {
      const targets = driveFiles.filter((f) => selectedDriveIds.includes(f.id));
      const downloaded: File[] = [];
      for (const item of targets) {
        downloaded.push(await downloadDriveFileAsBrowserFile(driveAuth.accessToken, item));
      }
      await onImportFiles(downloaded, importDest);
      setSelectedDriveIds([]);
      onToast(`Imported ${downloaded.length} file${downloaded.length === 1 ? '' : 's'} from Google Drive`);
    } catch (err) {
      if (err instanceof DriveAuthError && err.status === 401) {
        driveAuth.markUnauthorized(err.message);
      } else {
        setListError(err instanceof Error ? err.message : 'Import from Google Drive failed.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleRestoreFromDriveItem = async (item: DriveFileItem) => {
    if (!driveAuth.accessToken) return;
    setBusyAction(`restore-${item.id}`);
    setListError(null);
    try {
      const file = await downloadDriveFileAsBrowserFile(driveAuth.accessToken, item);
      await onRestoreBackup(file);
    } catch (err) {
      if (err instanceof DriveAuthError && err.status === 401) {
        driveAuth.markUnauthorized(err.message);
      } else {
        setListError(err instanceof Error ? err.message : 'Could not restore backup from Drive.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const performUpload = async (
    name: string,
    blob: Blob,
    mimeType: string,
    actionKey: string,
    overwriteFileId?: string | null,
    explicitFolderId?: string | null
  ) => {
    if (!driveAuth.accessToken) return;
    setBusyAction(actionKey);
    setListError(null);
    try {
      const folderId =
        explicitFolderId !== undefined
          ? explicitFolderId
          : saveToAppFolder
          ? await getOrCreateAppFolderId(driveAuth.accessToken)
          : null;

      if (!overwriteFileId) {
        const existing = await findExistingDriveFileByName(driveAuth.accessToken, name, folderId);
        if (existing) {
          setPendingOverwrite({ name, existing, blob, mimeType, folderId });
          setBusyAction(null);
          return;
        }
      }

      const uploaded = await uploadBlobToDrive(driveAuth.accessToken, {
        name,
        blob,
        mimeType,
        folderId,
        overwriteFileId: overwriteFileId || null,
      });
      setLastUploaded(uploaded);
      setPendingOverwrite(null);
      onToast(
        overwriteFileId
          ? `Updated "${uploaded.name}" in Google Drive`
          : `Saved "${uploaded.name}" to Google Drive`
      );
    } catch (err) {
      if (err instanceof DriveAuthError && err.status === 401) {
        driveAuth.markUnauthorized(err.message);
      } else {
        setListError(err instanceof Error ? err.message : 'Failed to save to Google Drive.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveBackup = async () => {
    const datePart = new Date().toISOString().slice(0, 10);
    const blob = buildBackupBlob();
    await performUpload(
      `studyspace-backup-${datePart}.json`,
      blob,
      'application/json',
      'export-backup'
    );
  };

  const handleSaveFolderZip = async () => {
    setBusyAction('export-zip');
    try {
      const { name, blob } = await buildFolderZipBlob(exportFolderName);
      await performUpload(name, blob, 'application/zip', 'export-zip');
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Could not build folder ZIP.');
      setBusyAction(null);
    }
  };

  const handleSaveSelectedWorkspaceFile = async () => {
    const target = files.find((f) => String(f.id) === exportFileId);
    if (!target) {
      onToast('Choose a file to save first.');
      return;
    }
    setBusyAction('export-file');
    try {
      const blob = await buildWorkspaceFileBlob(target);
      const mimeType = blob.type || target.mime_type || 'text/plain';
      await performUpload(target.file_name, blob, mimeType, 'export-file');
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Could not prepare file for Drive.');
      setBusyAction(null);
    }
  };

  const isJsonItem = (item: DriveFileItem) =>
    item.name.toLowerCase().endsWith('.json') || item.mimeType === 'application/json';

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ios-card flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden">
        <div className="retro-chrome-bar shrink-0">
          <div className="flex items-center gap-2">
            <span className="retro-pip-accent" />
            <span className="retro-pip" />
            <span className="retro-pip" />
            <span className="ml-1 flex items-center gap-1.5 font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
              <HardDrive className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
              <span>Google Drive · Save, Export &amp; Import</span>
            </span>
          </div>
          <button
            type="button"
            aria-label="Close Google Drive"
            onClick={onClose}
            className="rounded-md p-1 text-[#575147] transition hover:bg-[#d8cfc0] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#262a33] dark:hover:text-[#f0ece2]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {driveAuth.isCheckingAuth ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Loader2 className="h-6 w-6 animate-spin text-[#8f5b06] dark:text-[#eab347]" />
              <p className="mt-3 text-xs text-[#575147] dark:text-[#a39d91]">
                Checking Google Drive connection…
              </p>
            </div>
          ) : driveAuth.needsAuth ? (
            <div className="mx-auto max-w-md py-6 text-center">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-xl border-[1.5px] border-[#181715] bg-[#f4c96b] text-[#181715] shadow-[3px_3px_0_#181715]">
                <HardDrive className="h-7 w-7" />
              </div>
              <h2 className="mt-4 font-display text-2xl font-bold text-[#181715] dark:text-[#f0ece2]">
                Connect Google Drive
              </h2>
              <p className="mt-2 text-sm leading-6 text-[#575147] dark:text-[#a39d91]">
                Sign in with Google to save individual files, export full workspace backups or folder ZIPs, and browse or import your existing Google Drive files directly into Studyspace.
              </p>

              {driveAuth.authNotice && (
                <div className="mt-4 rounded-lg border border-[#b9382c]/40 bg-[#b9382c]/10 px-3.5 py-2.5 text-left text-xs text-[#8f251c] dark:text-[#f2a8a0]">
                  {driveAuth.authNotice}
                </div>
              )}

              <div className="mt-6 flex justify-center">
                <button
                  type="button"
                  disabled={driveAuth.isSigningIn}
                  onClick={() => void driveAuth.connect()}
                  className="inline-flex h-11 items-center gap-3 rounded-md border border-[#747775] bg-white px-5 text-sm font-medium text-[#1f1f1f] shadow-sm transition hover:bg-[#f7f8f8] hover:shadow disabled:opacity-60"
                >
                  <GoogleLogoSvg />
                  <span>
                    {driveAuth.isSigningIn ? 'Signing in…' : 'Sign in with Google'}
                  </span>
                </button>
              </div>

              <p className="mt-4 font-mono text-[11px] text-[#665f54] dark:text-[#8f897e]">
                Your access stays in memory for this session only and is cleared when you sign out.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Connected account bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#23201b]/20 bg-[#efe9dc] px-4 py-2.5 dark:border-[#2e323b] dark:bg-[#131519]">
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-[#181715] dark:text-[#f0ece2]">
                    {driveAuth.user?.displayName || 'Google Drive connected'}
                  </div>
                  <div className="truncate font-mono text-[11px] text-[#575147] dark:text-[#a39d91]">
                    {driveAuth.user?.email || 'Ready to save, export, and import'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void driveAuth.disconnect()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#23201b]/25 px-2.5 py-1.5 text-[11px] font-semibold text-[#454038] transition hover:bg-[#e2dac9] dark:border-[#323640] dark:text-[#c7c1b6] dark:hover:bg-[#23272f]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign out</span>
                </button>
              </div>

              {/* Tabs */}
              <div className="flex gap-2 border-b ios-line pb-3">
                <button
                  type="button"
                  onClick={() => {
                    setTab('import');
                    setListError(null);
                  }}
                  className={
                    tab === 'import'
                      ? 'retro-btn-primary px-4 py-2 text-xs'
                      : 'retro-btn-secondary px-4 py-2 text-xs'
                  }
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Import from Drive</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('export');
                    setListError(null);
                  }}
                  className={
                    tab === 'export'
                      ? 'retro-btn-primary px-4 py-2 text-xs'
                      : 'retro-btn-secondary px-4 py-2 text-xs'
                  }
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Save &amp; Export to Drive</span>
                </button>
              </div>

              {listError && (
                <div className="rounded-lg border border-[#b9382c]/40 bg-[#b9382c]/10 px-3.5 py-2.5 text-xs text-[#8f251c] dark:text-[#f2a8a0]">
                  {listError}
                </div>
              )}

              {/* Mandatory confirmation prompt before overwriting an existing Drive file */}
              {pendingOverwrite && (
                <div className="rounded-lg border-[1.5px] border-[#b7791f] bg-[#f4c96b]/25 p-4 dark:border-[#eab347] dark:bg-[#eab347]/10">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#8f5b06] dark:text-[#eab347]" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-[#181715] dark:text-[#f0ece2]">
                        Update existing file in Google Drive?
                      </div>
                      <p className="mt-1 text-xs leading-5 text-[#454038] dark:text-[#cfc8bb]">
                        A file named <strong>{pendingOverwrite.name}</strong> already exists in this Drive location. Choose whether to replace its contents or save a new copy alongside it.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() =>
                            void performUpload(
                              pendingOverwrite.name,
                              pendingOverwrite.blob,
                              pendingOverwrite.mimeType,
                              'confirm-overwrite',
                              pendingOverwrite.existing.id,
                              pendingOverwrite.folderId
                            )
                          }
                          className="retro-btn-primary px-3.5 py-1.5 text-xs"
                        >
                          Update existing file
                        </button>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() =>
                            void performUpload(
                              makeUniqueCopyName(pendingOverwrite.name),
                              pendingOverwrite.blob,
                              pendingOverwrite.mimeType,
                              'confirm-copy',
                              null,
                              pendingOverwrite.folderId
                            )
                          }
                          className="retro-btn-secondary px-3.5 py-1.5 text-xs"
                        >
                          Save as new copy
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingOverwrite(null)}
                          className="rounded-md px-3 py-1.5 text-xs font-semibold text-[#575147] hover:bg-[#e2dac9] dark:text-[#a39d91] dark:hover:bg-[#23272f]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {lastUploaded && !pendingOverwrite && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#236b5e]/40 bg-[#236b5e]/10 px-4 py-3 text-xs text-[#1c564b] dark:border-[#5cc2ae]/40 dark:bg-[#236b5e]/20 dark:text-[#7bd6c4]">
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 shrink-0" />
                    <span>
                      Saved <strong>{lastUploaded.name}</strong> to Google Drive.
                    </span>
                  </div>
                  {lastUploaded.webViewLink && (
                    <a
                      href={lastUploaded.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold underline"
                    >
                      <span>Open in Drive</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}

              {tab === 'import' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <form
                      className="relative min-w-[200px] flex-1"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void fetchDriveList();
                      }}
                    >
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#665f54]" />
                      <input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search your Google Drive files…"
                        className="retro-input w-full py-2 pl-9 pr-3 text-xs"
                      />
                    </form>
                    <button
                      type="button"
                      onClick={() => void fetchDriveList()}
                      disabled={loadingList}
                      className="retro-btn-secondary px-3 py-2 text-xs"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${loadingList ? 'animate-spin' : ''}`} />
                      <span>Refresh</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                    <label className="flex items-center gap-2 text-[#3f3a32] dark:text-[#cfc8bb]">
                      <input
                        type="checkbox"
                        checked={onlyAppFolder}
                        onChange={(e) => setOnlyAppFolder(e.target.checked)}
                        className="accent-[#e3a82b]"
                      />
                      <span>Only show “{DRIVE_APP_FOLDER_NAME}”</span>
                    </label>
                    <label className="flex items-center gap-2 text-[#3f3a32] dark:text-[#cfc8bb]">
                      <span>Import to:</span>
                      <select
                        value={importDest}
                        onChange={(e) => setImportDest(e.target.value)}
                        className="retro-input px-2.5 py-1.5 text-xs"
                      >
                        {folderNames.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {loadingList ? (
                    <div className="space-y-2 py-2">
                      {[0, 1, 2, 3].map((row) => (
                        <div
                          key={row}
                          className="h-12 animate-pulse rounded-lg border border-[#23201b]/10 bg-[#efe9dc] dark:border-[#2c3038] dark:bg-[#191c22]"
                        />
                      ))}
                    </div>
                  ) : driveFiles.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-[#23201b]/25 py-10 text-center text-xs text-[#575147] dark:border-[#31353e] dark:text-[#a39d91]">
                      No matching files found in your Google Drive.
                    </div>
                  ) : (
                    <div className="max-h-72 divide-y divide-[#23201b]/15 overflow-y-auto rounded-lg border border-[#23201b]/20 bg-[#fbf8f2] dark:divide-[#2c3038] dark:border-[#2e323b] dark:bg-[#131519]">
                      {driveFiles.map((item) => {
                        const checked = selectedDriveIds.includes(item.id);
                        return (
                          <div
                            key={item.id}
                            className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-[#efe7d5]/70 dark:hover:bg-[#1d2027]"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSelect(item.id)}
                              aria-label={`Select ${item.name}`}
                              className="h-4 w-4 shrink-0 accent-[#e3a82b]"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs font-semibold text-[#181715] dark:text-[#f0ece2]">
                                {item.name}
                              </div>
                              <div className="truncate font-mono text-[10px] text-[#575147] dark:text-[#a39d91]">
                                {item.size ? fmtSize(Number(item.size)) : 'Google Doc'}
                                {item.modifiedTime ? ` · ${timeAgo(item.modifiedTime)}` : ''}
                              </div>
                            </div>
                            {isJsonItem(item) && (
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => void handleRestoreFromDriveItem(item)}
                                className="shrink-0 rounded-md border border-[#8f5b06]/40 px-2.5 py-1 text-[11px] font-semibold text-[#8f5b06] transition hover:bg-[#f4c96b]/25 dark:border-[#eab347]/40 dark:text-[#eab347]"
                              >
                                {busyAction === `restore-${item.id}` ? 'Restoring…' : 'Restore backup'}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="font-mono text-[11px] text-[#575147] dark:text-[#a39d91]">
                      {selectedDriveIds.length} selected
                    </span>
                    <button
                      type="button"
                      disabled={selectedDriveIds.length === 0 || busyAction !== null}
                      onClick={() => void handleImportSelected()}
                      className="retro-btn-primary px-4 py-2 text-xs disabled:opacity-50"
                    >
                      {busyAction === 'import' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      <span>
                        Import selected ({selectedDriveIds.length})
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {tab === 'export' && (
                <div className="space-y-4">
                  <label className="flex items-center gap-2 text-xs text-[#3f3a32] dark:text-[#cfc8bb]">
                    <input
                      type="checkbox"
                      checked={saveToAppFolder}
                      onChange={(e) => setSaveToAppFolder(e.target.checked)}
                      className="accent-[#e3a82b]"
                    />
                    <span>
                      Organize exports inside the <strong>{DRIVE_APP_FOLDER_NAME}</strong> folder
                    </span>
                  </label>

                  {/* Save single workspace file */}
                  <div className="rounded-lg border border-[#23201b]/20 bg-[#fbf8f2] p-4 dark:border-[#2e323b] dark:bg-[#131519]">
                    <div className="flex items-center gap-2 text-sm font-bold text-[#181715] dark:text-[#f0ece2]">
                      <FileCode2 className="h-4 w-4 text-[#8f5b06] dark:text-[#eab347]" />
                      <span>Save a single file</span>
                    </div>
                    <p className="mt-1 text-xs text-[#575147] dark:text-[#a39d91]">
                      Upload any code file, HTML portal, PDF, or document from your workspace to Google Drive.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <select
                        value={exportFileId}
                        onChange={(e) => setExportFileId(e.target.value)}
                        className="retro-input min-w-[200px] flex-1 px-3 py-2 text-xs"
                      >
                        {files.map((f) => (
                          <option key={f.id} value={String(f.id)}>
                            {f.subject || 'Personal workspace'} / {f.file_name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={busyAction !== null || !exportFileId}
                        onClick={() => void handleSaveSelectedWorkspaceFile()}
                        className="retro-btn-primary px-4 py-2 text-xs disabled:opacity-50"
                      >
                        {busyAction === 'export-file' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Upload className="h-3.5 w-3.5" />
                        )}
                        <span>Save file</span>
                      </button>
                    </div>
                  </div>

                  {/* Export folder ZIP */}
                  <div className="rounded-lg border border-[#23201b]/20 bg-[#fbf8f2] p-4 dark:border-[#2e323b] dark:bg-[#131519]">
                    <div className="flex items-center gap-2 text-sm font-bold text-[#181715] dark:text-[#f0ece2]">
                      <Archive className="h-4 w-4 text-[#8f5b06] dark:text-[#eab347]" />
                      <span>Export a folder as ZIP</span>
                    </div>
                    <p className="mt-1 text-xs text-[#575147] dark:text-[#a39d91]">
                      Bundle all files inside a subject or folder into one ZIP archive in Google Drive.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <select
                        value={exportFolderName}
                        onChange={(e) => setExportFolderName(e.target.value)}
                        className="retro-input min-w-[200px] flex-1 px-3 py-2 text-xs"
                      >
                        {folderNames.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleSaveFolderZip()}
                        className="retro-btn-secondary px-4 py-2 text-xs disabled:opacity-50"
                      >
                        {busyAction === 'export-zip' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <FolderOpen className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
                        )}
                        <span>Export ZIP</span>
                      </button>
                    </div>
                  </div>

                  {/* Export full workspace backup */}
                  <div className="rounded-lg border border-[#23201b]/20 bg-[#fbf8f2] p-4 dark:border-[#2e323b] dark:bg-[#131519]">
                    <div className="flex items-center gap-2 text-sm font-bold text-[#181715] dark:text-[#f0ece2]">
                      <FileJson className="h-4 w-4 text-[#8f5b06] dark:text-[#eab347]" />
                      <span>Export full workspace backup (JSON)</span>
                    </div>
                    <p className="mt-1 text-xs text-[#575147] dark:text-[#a39d91]">
                      Saves your profile, subjects, folders, files, and activity as a restorable JSON backup inside Google Drive.
                    </p>
                    <div className="mt-3">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleSaveBackup()}
                        className="retro-btn-amber px-4 py-2 text-xs disabled:opacity-50"
                      >
                        {busyAction === 'export-backup' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Upload className="h-3.5 w-3.5" />
                        )}
                        <span>Save backup to Google Drive</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
