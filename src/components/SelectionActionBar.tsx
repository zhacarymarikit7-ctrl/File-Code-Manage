import React from 'react';
import {
  CheckSquare,
  Download,
  FolderInput,
  Lock,
  MoreHorizontal,
  Square,
  Trash2,
  X,
} from 'lucide-react';

interface SelectionActionBarProps {
  open?: boolean;
  selectedCount: number;
  deletableCount: number;
  lockedCount: number;
  allVisibleSelected: boolean;
  canToggleAll: boolean;
  onToggleSelectAll: () => void;
  onDownload: () => void;
  onTransfer: () => void;
  onDelete: () => void;
  onMoreSingle?: () => void;
  onCancel: () => void;
}

export function SelectionActionBar({
  open = false,
  selectedCount,
  deletableCount,
  lockedCount,
  allVisibleSelected,
  canToggleAll,
  onToggleSelectAll,
  onDownload,
  onTransfer,
  onDelete,
  onMoreSingle,
  onCancel,
}: SelectionActionBarProps) {
  if (!open && selectedCount === 0) return null;

  const hasSelection = selectedCount > 0;
  const allLocked = hasSelection && deletableCount === 0;

  return (
    <div
      role="region"
      aria-label="Selected file actions"
      className="pointer-events-none fixed inset-x-0 bottom-3 z-40 px-3 sm:bottom-4 sm:px-4"
    >
      <div className="pointer-events-auto ios-card mx-auto max-w-3xl overflow-hidden">
        <div className="retro-chrome-bar">
          <div className="flex min-w-0 items-center gap-2">
            <span className="retro-pip-accent shrink-0" aria-hidden="true" />
            <span className="truncate font-mono text-xs font-semibold text-[#181715] dark:text-[#f0ece2]">
              {hasSelection
                ? `${selectedCount} ${selectedCount === 1 ? 'file' : 'files'} selected`
                : 'Select files'}
            </span>
            {lockedCount > 0 && (
              <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] font-medium text-[#8f5b06] dark:text-[#eab347]">
                <Lock className="h-3 w-3" />
                <span>{lockedCount} locked</span>
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {canToggleAll && (
              <button
                type="button"
                onClick={onToggleSelectAll}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#23201b]/25 bg-[#f7f3ea] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#181715] transition hover:border-[#8f5b06] hover:bg-[#efe7d5] dark:border-[#353943] dark:bg-[#202329] dark:text-[#f0ece2] dark:hover:border-[#eab347]/70"
              >
                {allVisibleSelected ? (
                  <CheckSquare className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
                ) : (
                  <Square className="h-3.5 w-3.5 text-[#575147] dark:text-[#a39d91]" />
                )}
                <span>{allVisibleSelected ? 'Deselect all' : 'Select all'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onCancel}
              aria-label="Cancel selection"
              className="rounded-md p-1 text-[#575147] transition hover:bg-[#d8cfc0] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#262a33] dark:hover:text-[#f0ece2]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
          <span className="hidden text-xs text-[#575147] dark:text-[#a39d91] md:inline">
            {hasSelection
              ? 'Tap other files to add or remove them.'
              : 'Tap files above to select them.'}
          </span>
          <div className="flex w-full flex-wrap items-center justify-end gap-2 md:w-auto">
            {selectedCount === 1 && onMoreSingle && (
              <button
                type="button"
                onClick={onMoreSingle}
                className="retro-btn-secondary px-3 py-2 text-xs"
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
                <span>More</span>
              </button>
            )}
            <button
              type="button"
              disabled={!hasSelection}
              onClick={onDownload}
              className="retro-btn-secondary flex-1 px-3 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-45 sm:flex-initial"
            >
              <Download className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
              <span>Download</span>
            </button>
            <button
              type="button"
              disabled={!hasSelection}
              onClick={onTransfer}
              className="retro-btn-primary flex-1 px-3 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-45 sm:flex-initial"
            >
              <FolderInput className="h-3.5 w-3.5" />
              <span>Transfer</span>
            </button>
            <button
              type="button"
              disabled={!hasSelection || allLocked}
              title={
                !hasSelection
                  ? 'Select at least one file to delete'
                  : allLocked
                  ? 'Locked files cannot be deleted'
                  : undefined
              }
              onClick={onDelete}
              className="retro-btn-danger flex-1 px-3 py-2 text-xs sm:flex-initial"
            >
              {allLocked ? (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  <span>Locked</span>
                </>
              ) : (
                <>
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>
                    {lockedCount > 0 && deletableCount > 0
                      ? `Delete (${deletableCount})`
                      : 'Delete'}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
