import type { WorkspaceData } from '../types/workspace';

export type BackupReason = 'auto' | 'shutdown' | 'manual';

export interface BackupSnapshotMeta {
  id: string;
  reason: BackupReason;
  savedAt: string;
  fileCount: number;
  subjectCount: number;
  folderCount: number;
  sizeBytes: number;
  skippedLargeFiles: number;
  version: number;
}

export interface BackupSnapshot extends BackupSnapshotMeta {
  workspace: Partial<WorkspaceData>;
}

const BACKUP_ENABLED_KEY = 'fcm_autobackup_enabled_v1';
const SHUTDOWN_SNAPSHOT_KEY = 'fcm_shutdown_backup_v1';
const SNAPSHOT_LIST_KEY = 'fcm_autobackup_snapshots_v1';
const MAX_SNAPSHOTS = 3;
const MAX_SINGLE_FILE_CHARS = 350_000;
const MAX_TOTAL_SNAPSHOT_CHARS = 2_400_000;

export function isAutoBackupEnabled(): boolean {
  try {
    const raw = localStorage.getItem(BACKUP_ENABLED_KEY);
    return raw !== 'false';
  } catch {
    return true;
  }
}

export function setAutoBackupEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(BACKUP_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

function buildCompactWorkspace(workspace: WorkspaceData): {
  compact: Partial<WorkspaceData>;
  skippedLargeFiles: number;
  sizeBytes: number;
} {
  let totalChars = 0;
  let skippedLargeFiles = 0;
  const safeFiles = [];

  for (const file of workspace.files || []) {
    const contentLen = (file.content || '').length;
    if (contentLen > MAX_SINGLE_FILE_CHARS || totalChars + contentLen > MAX_TOTAL_SNAPSHOT_CHARS) {
      skippedLargeFiles += 1;
      safeFiles.push({
        ...file,
        content: '',
      });
      continue;
    }
    totalChars += contentLen;
    safeFiles.push(file);
  }

  const compact: Partial<WorkspaceData> = {
    user: workspace.user,
    subjects: workspace.subjects,
    folders: workspace.folders,
    files: safeFiles,
    devices: workspace.devices,
    activity: (workspace.activity || []).slice(0, 30),
    theme: workspace.theme,
    seasonalTheme: workspace.seasonalTheme,
    background: workspace.background,
    fontSize: workspace.fontSize,
    deletedBuiltInIds: workspace.deletedBuiltInIds || [],
  };

  let sizeBytes = 0;
  try {
    sizeBytes = new Blob([JSON.stringify(compact)]).size;
  } catch {
    sizeBytes = totalChars;
  }
  return { compact, skippedLargeFiles, sizeBytes };
}

function readSnapshotListRaw(): BackupSnapshot[] {
  try {
    const raw = localStorage.getItem(SNAPSHOT_LIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is BackupSnapshot =>
        Boolean(item && typeof item === 'object' && typeof item.id === 'string' && item.workspace)
    );
  } catch {
    return [];
  }
}

export function getShutdownBackupSnapshot(): BackupSnapshot | null {
  try {
    const raw = localStorage.getItem(SHUTDOWN_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BackupSnapshot;
    if (!parsed || typeof parsed !== 'object' || !parsed.id || !parsed.workspace) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function listBackupSnapshots(): BackupSnapshotMeta[] {
  const shutdown = getShutdownBackupSnapshot();
  const list = readSnapshotListRaw();
  const combined = new Map<string, BackupSnapshot>();
  if (shutdown) combined.set(shutdown.id, shutdown);
  for (const s of list) combined.set(s.id, s);
  return Array.from(combined.values())
    .sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt))
    .map(({ workspace: _ws, ...meta }) => meta);
}

export function getBackupSnapshotById(id: string): BackupSnapshot | null {
  const shutdown = getShutdownBackupSnapshot();
  if (shutdown && shutdown.id === id) return shutdown;
  const list = readSnapshotListRaw();
  return list.find((s) => s.id === id) || null;
}

export function saveWorkspaceBackup(
  workspace: WorkspaceData,
  reason: BackupReason
): BackupSnapshotMeta | null {
  try {
    const { compact, skippedLargeFiles, sizeBytes } = buildCompactWorkspace(workspace);
    const snapshot: BackupSnapshot = {
      id: `bkp_${Date.now().toString(36)}_${reason}`,
      reason,
      savedAt: new Date().toISOString(),
      fileCount: (workspace.files || []).length,
      subjectCount: (workspace.subjects || []).length,
      folderCount: (workspace.folders || []).length,
      sizeBytes,
      skippedLargeFiles,
      version: 1,
      workspace: compact,
    };

    if (reason === 'shutdown') {
      try {
        localStorage.setItem(SHUTDOWN_SNAPSHOT_KEY, JSON.stringify(snapshot));
      } catch {
        // Fallback: clear older auto snapshots to free quota for emergency shutdown save
        localStorage.removeItem(SNAPSHOT_LIST_KEY);
        localStorage.setItem(SHUTDOWN_SNAPSHOT_KEY, JSON.stringify(snapshot));
      }
    } else {
      const existing = readSnapshotListRaw();
      const next = [snapshot, ...existing.filter((s) => s.reason !== 'auto' || reason !== 'auto')].slice(
        0,
        MAX_SNAPSHOTS
      );
      try {
        localStorage.setItem(SNAPSHOT_LIST_KEY, JSON.stringify(next));
      } catch {
        // Keep only the single newest snapshot if quota is tight
        localStorage.setItem(SNAPSHOT_LIST_KEY, JSON.stringify([snapshot]));
      }
      // Always refresh the emergency shutdown slot when user runs a manual backup
      if (reason === 'manual') {
        try {
          localStorage.setItem(SHUTDOWN_SNAPSHOT_KEY, JSON.stringify(snapshot));
        } catch {
          // Ignore secondary quota error
        }
      }
    }

    const { workspace: _ws, ...meta } = snapshot;
    return meta;
  } catch {
    return null;
  }
}

export function clearBackupSnapshots(): void {
  try {
    localStorage.removeItem(SHUTDOWN_SNAPSHOT_KEY);
    localStorage.removeItem(SNAPSHOT_LIST_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function downloadBackupSnapshotJson(id: string): boolean {
  const snap = getBackupSnapshotById(id);
  if (!snap) return false;
  try {
    const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `studyspace-backup-${snap.reason}-${snap.savedAt.slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}

export function computeWorkspaceSignature(workspace: WorkspaceData): string {
  const fileSig = (workspace.files || [])
    .map((f) => `${f.id}:${f.updated_at || ''}:${(f.content || '').length}`)
    .join('|');
  return `${workspace.files.length}:${workspace.subjects.length}:${workspace.folders.length}:${fileSig.slice(0, 400)}`;
}
