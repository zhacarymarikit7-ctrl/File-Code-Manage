import React, { useEffect, useState } from 'react';
import { Download, HardDriveDownload, RotateCcw, Save, ShieldCheck, Trash2 } from 'lucide-react';
import {
  clearBackupSnapshots,
  downloadBackupSnapshotJson,
  isAutoBackupEnabled,
  listBackupSnapshots,
  setAutoBackupEnabled,
  type BackupSnapshotMeta,
} from '../utils/autoBackup';
import { fmtSize } from '../utils/fileHelpers';

interface AutoBackupPanelProps {
  refreshSignal: number;
  onSaveNow: () => void;
  onRestoreSnapshot: (snapshotId: string) => void;
  onToast: (msg: string) => void;
}

function formatWhen(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

const REASON_LABEL: Record<string, string> = {
  shutdown: 'Shutdown save',
  auto: 'Auto save',
  manual: 'Manual backup',
};

export function AutoBackupPanel({
  refreshSignal,
  onSaveNow,
  onRestoreSnapshot,
  onToast,
}: AutoBackupPanelProps) {
  const [enabled, setEnabled] = useState<boolean>(() => isAutoBackupEnabled());
  const [snapshots, setSnapshots] = useState<BackupSnapshotMeta[]>(() => listBackupSnapshots());
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    setSnapshots(listBackupSnapshots());
  }, [refreshSignal]);

  const toggleEnabled = () => {
    const next = !enabled;
    setEnabled(next);
    setAutoBackupEnabled(next);
    onToast(
      next
        ? 'Auto-backup on shutdown enabled'
        : 'Auto-backup on shutdown paused'
    );
  };

  return (
    <div className="ios-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border-[1.5px] border-[#181715] bg-[#181715] text-[#f4c96b] dark:border-[#eab347] dark:bg-[#eab347] dark:text-[#141311]">
            <HardDriveDownload className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-display text-lg font-bold text-[#181715] dark:text-[#f0ece2]">
              Auto-Backup on Shutdown
            </h3>
            <p className="mt-1 text-xs text-[#575147] dark:text-[#a39d91]">
              Auto-saves on shutdown, tab close, and every minute.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleEnabled}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              enabled
                ? 'border-emerald-700/40 bg-emerald-600/15 text-emerald-900 dark:border-emerald-400/40 dark:bg-emerald-500/20 dark:text-emerald-300'
                : 'border-[#23201b]/25 bg-[#fbf8f2] text-[#575147] dark:border-[#31353e] dark:bg-[#131519] dark:text-[#a39d91]'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {enabled ? 'Enabled' : 'Paused'}
          </button>
          <button
            type="button"
            onClick={() => {
              onSaveNow();
              setSnapshots(listBackupSnapshots());
            }}
            className="retro-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
          >
            <Save className="h-3.5 w-3.5" />
            Save Backup Now
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-[#181715] dark:text-[#f0ece2]">
          Saved Recovery Snapshots ({snapshots.length})
        </div>
        {snapshots.length > 0 &&
          (!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#575147] hover:text-red-700 dark:text-[#a39d91] dark:hover:text-red-400"
            >
              <Trash2 className="h-3 w-3" />
              Clear snapshots
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  clearBackupSnapshots();
                  setSnapshots([]);
                  setConfirmClear(false);
                  onToast('Saved recovery snapshots cleared');
                }}
                className="rounded bg-red-700 px-2 py-0.5 font-semibold text-white hover:bg-red-800"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="text-[#575147] dark:text-[#a39d91]"
              >
                Cancel
              </button>
            </div>
          ))}
      </div>

      {snapshots.length === 0 ? (
        <div className="mt-3 rounded-lg border border-dashed border-[#23201b]/20 py-7 text-center text-xs text-[#575147] dark:border-[#31353e] dark:text-[#a39d91]">
          No snapshots yet. Click <b>Save Backup Now</b> to create one.
        </div>
      ) : (
        <div className="mt-3 divide-y divide-[#23201b]/15 rounded-lg border border-[#23201b]/15 bg-[#fbf8f2] dark:divide-[#2c3038] dark:border-[#31353e] dark:bg-[#131519]">
          {snapshots.map((snap) => (
            <div
              key={snap.id}
              className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-[#181715] dark:text-[#f0ece2]">
                    {REASON_LABEL[snap.reason] || snap.reason}
                  </span>
                  <span className="font-mono text-[11px] text-[#575147] dark:text-[#a39d91]">
                    {formatWhen(snap.savedAt)}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] text-[#575147] dark:text-[#a39d91]">
                  {snap.fileCount} files · {snap.subjectCount} subjects · {fmtSize(snap.sizeBytes)}
                  {snap.skippedLargeFiles > 0
                    ? ` · ${snap.skippedLargeFiles} large media content skipped`
                    : ''}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const ok = downloadBackupSnapshotJson(snap.id);
                    onToast(ok ? 'Downloaded backup snapshot' : 'Could not download snapshot');
                  }}
                  className="retro-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px]"
                >
                  <Download className="h-3 w-3" />
                  JSON
                </button>
                <button
                  type="button"
                  onClick={() => onRestoreSnapshot(snap.id)}
                  className="retro-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px]"
                >
                  <RotateCcw className="h-3 w-3" />
                  Restore
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
