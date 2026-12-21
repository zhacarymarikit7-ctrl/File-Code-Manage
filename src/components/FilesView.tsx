import React, { useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Check,
  Folder,
  FolderLock,
  FolderPlus,
  HardDrive,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { FileDropZone } from './FileDropZone';
import { FileIconBadge } from './FileIconBadge';
import { WebsitePortalGrid } from './WebsitePortalGrid';
import { useLongPressList } from '../hooks/useLongPress';
import { isTextFileCandidate } from '../utils/codeAnalyzer';
import {
  extractDroppedFiles,
  FILE_SORT_OPTIONS,
  fmtSize,
  hasDraggedFiles,
  sortWorkspaceFiles,
  timeAgo,
} from '../utils/fileHelpers';
import { isCombinedPortalFile } from '../utils/it111Portals';
import type { CustomFolder, FileSortMode, Subject, WorkspaceFile } from '../types/workspace';

interface FilesViewProps {
  files: WorkspaceFile[];
  subjects: Subject[];
  folders: CustomFolder[];
  openFolder: string | null;
  search: string;
  onOpenFolder: (folderName: string | null) => void;
  onOpenCreateFolder: () => void;
  onRenameFolder: (id: number) => void;
  onDeleteFolder: (id: number) => void;
  onDownloadFolderZip: (folderName: string) => void;
  onOpenGoogleDrive?: (folderName: string | null) => void;
  onOpenCreateFile: (folder?: string) => void;
  onUploadFiles: (files: File[], destination: string) => void;
  onOpenFile: (id: number) => void;
  onMoveFile: (id: number) => void;
  onRenameFile: (id: number) => void;
  onShareFile: (id: number) => void;
  onPropertiesFile: (id: number) => void;
  onDeleteFile: (id: number) => void;
  onConvertTextFile?: (id: number) => void;
  onFileMenu?: (id: number) => void;
  onFileQuickActions?: (id: number) => void;
  onStartSelectMode?: () => void;
  selectedIds?: number[];
  selectionMode?: boolean;
  onToggleSelectFile?: (id: number) => void;
}

export function FilesView({
  files,
  subjects,
  folders,
  openFolder,
  search,
  onOpenFolder,
  onOpenCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onDownloadFolderZip,
  onOpenGoogleDrive,
  onOpenCreateFile,
  onUploadFiles,
  onOpenFile,
  onMoveFile,
  onRenameFile,
  onShareFile,
  onPropertiesFile,
  onDeleteFile,
  onConvertTextFile,
  onFileMenu,
  onFileQuickActions,
  onStartSelectMode,
  selectedIds,
  selectionMode = false,
  onToggleSelectFile,
}: FilesViewProps) {
  const [hoveredFolder, setHoveredFolder] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<FileSortMode>('locked-asc');
  const { pressingId, bind: bindLongPress } = useLongPressList<number>(
    selectionMode ? undefined : onFileQuickActions
  );
  const selectedSet = selectionMode && selectedIds ? new Set(selectedIds) : null;

  const folderNames = Array.from(
    new Set([
      'Personal workspace',
      ...subjects.map((s) => s.subject_name),
      'Done projects',
      ...folders.map((f) => f.name).filter((name) => name !== 'Done projects'),
      'Secret folder',
    ])
  );

  const folderItems = (name: string) =>
    files.filter((f) => (f.subject || 'Personal workspace') === name);

  if (openFolder !== null) {
    const q = search.trim().toLowerCase();
    const items = folderItems(openFolder).filter(
      (f) =>
        !q ||
        `${f.file_name} ${f.language || ''} ${
          f.content && !f.content.startsWith('data:') ? f.content.slice(0, 4000) : ''
        }`
          .toLowerCase()
          .includes(q)
    );
    const portalItems = items.filter(isCombinedPortalFile);
    const regularItems = sortWorkspaceFiles(
      items.filter((f) => !isCombinedPortalFile(f)),
      sortMode
    );
    const regularBytes = regularItems.reduce((sum, f) => sum + (Number(f.file_size) || 0), 0);
    const hasDeletableItems = items.some((f) => !f.isBuiltIn);

    return (
      <div className="space-y-6">
        <div className="ios-line flex flex-wrap items-end justify-between gap-4 border-b pb-4">
          <div>
            <div className="font-mono text-xs font-medium text-[#8f5b06] dark:text-[#eab347]">
              File manager
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#181715] dark:text-[#f0ece2] sm:text-3xl">
              {openFolder}
            </h1>
            <p className="mt-1.5 text-sm text-[#575147] dark:text-[#a39d91]">
              {selectionMode
                ? 'Tap files to add or remove them from your selection, then choose an action below.'
                : 'Files saved in this folder. Hold or right-click any file to select one or more to download, transfer, or delete.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenFolder(null)}
              className="retro-btn-secondary px-3.5 py-2 text-xs"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>All folders</span>
            </button>
            <button
              type="button"
              onClick={onOpenCreateFolder}
              className="retro-btn-secondary px-3.5 py-2 text-xs"
            >
              <FolderPlus className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
              <span>New folder</span>
            </button>
            <button
              type="button"
              onClick={() => onDownloadFolderZip(openFolder)}
              className="retro-btn-secondary px-3.5 py-2 text-xs"
            >
              <Archive className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
              <span>Export ZIP</span>
            </button>
            {onOpenGoogleDrive && (
              <button
                type="button"
                onClick={() => onOpenGoogleDrive(openFolder)}
                className="retro-btn-secondary px-3.5 py-2 text-xs"
              >
                <HardDrive className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
                <span>Google Drive</span>
              </button>
            )}
            {!selectionMode && hasDeletableItems && onStartSelectMode && (
              <button
                type="button"
                onClick={onStartSelectMode}
                className="retro-btn-secondary px-3.5 py-2 text-xs"
              >
                <Trash2 className="h-3.5 w-3.5 text-[#a63026] dark:text-[#f08378]" />
                <span className="text-[#8f251c] dark:text-[#f2a8a0]">Delete</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenCreateFile(openFolder)}
              className="retro-btn-primary px-3.5 py-2 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New file</span>
            </button>
          </div>
        </div>

        <FileDropZone
          destination={openFolder}
          title={`Drop files into ${openFolder}`}
          description="Drag files anywhere inside the dashed line, or click to select from your device."
          onFilesSelected={onUploadFiles}
        />

        {portalItems.length > 0 && (
          <WebsitePortalGrid
            portals={portalItems}
            onOpenPortal={onOpenFile}
            onPortalMenu={onFileMenu}
            onLongPressPortal={onFileQuickActions}
            selectedIds={selectedIds}
            selectionMode={selectionMode}
            onToggleSelectPortal={onToggleSelectFile}
          />
        )}

        {(regularItems.length > 0 || items.length === 0) && (
          <div className="ios-card overflow-hidden">
            <div className="retro-chrome-bar flex-wrap gap-2">
              <span className="font-mono text-xs font-semibold text-[#181715] dark:text-[#f0ece2]">
                {portalItems.length > 0 ? 'Documents & Reports' : 'Name'}
              </span>
              <div className="flex flex-wrap items-center gap-2.5">
                {regularItems.length > 1 && (
                  <select
                    aria-label="Sort files"
                    value={sortMode}
                    onChange={(e) => setSortMode(e.target.value as FileSortMode)}
                    className="retro-input px-2 py-1 font-mono text-[11px] font-medium"
                  >
                    {FILE_SORT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                )}
                <span className="font-mono text-[11px] text-[#575147] dark:text-[#a39d91]">
                  {regularItems.length} {regularItems.length === 1 ? 'item' : 'items'} · {fmtSize(regularBytes)}
                </span>
              </div>
            </div>

            {regularItems.length > 0 ? (
              <div className="divide-y divide-[#23201b]/18 px-4 dark:divide-[#2c3038] sm:px-5">
                {regularItems.map((f) => {
                  const isSelected = Boolean(selectedSet?.has(f.id));
                  return (
                    <div
                      key={f.id}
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
                      onClick={selectionMode ? () => onToggleSelectFile?.(f.id) : undefined}
                      className={`-mx-4 grid items-center gap-3 px-4 py-3 transition sm:-mx-5 sm:px-5 md:grid-cols-[minmax(220px,1fr)_120px_90px_auto] ${
                        onFileQuickActions || selectionMode ? 'retro-pressable' : ''
                      } ${selectionMode ? 'cursor-pointer' : ''} ${
                        pressingId === f.id ? 'retro-pressing' : ''
                      } ${isSelected ? 'retro-selected' : ''}`}
                    >
                      <button
                        type="button"
                        aria-pressed={selectionMode ? isSelected : undefined}
                        onClick={(e) => {
                          if (selectionMode) {
                            e.stopPropagation();
                            onToggleSelectFile?.(f.id);
                            return;
                          }
                          onOpenFile(f.id);
                        }}
                        className="group flex min-w-0 items-center gap-3 text-left"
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
                        <span className="truncate text-sm font-semibold text-[#181715] group-hover:text-[#8f5b06] dark:text-[#f0ece2] dark:group-hover:text-[#eab347]">
                          {f.file_name}
                        </span>
                      </button>
                      <span className="text-xs text-[#575147] dark:text-[#a39d91]">
                        {timeAgo(f.updated_at || f.created_at)}
                      </span>
                      <span className="font-mono text-xs text-[#575147] dark:text-[#a39d91]">
                        {fmtSize(f.file_size || 0)}
                      </span>
                      {selectionMode ? (
                        <div className="flex items-center justify-end gap-2">
                          {f.isBuiltIn && (
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#8f5b06] dark:text-[#eab347]">
                              <Lock className="h-3 w-3" />
                              <span>Locked</span>
                            </span>
                          )}
                          <span className="font-mono text-[11px] text-[#575147] dark:text-[#a39d91]">
                            {isSelected ? 'Selected' : 'Tap to select'}
                          </span>
                        </div>
                      ) : (
                        <div
                          data-no-long-press
                          className="flex flex-wrap items-center justify-end gap-1.5"
                        >
                          <button
                            type="button"
                            onClick={() => onOpenFile(f.id)}
                            className="retro-btn-primary px-2.5 py-1 text-xs"
                          >
                            {f.isReadOnly ? 'View' : 'Open / Edit'}
                          </button>
                          {onConvertTextFile && isTextFileCandidate(f) && (
                            <button
                              type="button"
                              onClick={() => onConvertTextFile(f.id)}
                              title="Analyze language and convert .txt to code"
                              className="shrink-0 whitespace-nowrap rounded-md border border-[#8f5b06]/45 bg-[#f4e8ca]/60 px-2.5 py-1 text-xs font-semibold text-[#754904] transition hover:bg-[#efe0b8] dark:border-[#eab347]/45 dark:bg-[#272011] dark:text-[#f4c96b] dark:hover:bg-[#332a16]"
                            >
                              To code
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onMoveFile(f.id)}
                            className="shrink-0 whitespace-nowrap rounded-md border border-[#23201b]/30 px-2.5 py-1 text-xs font-medium text-[#2d2923] transition hover:border-[#8f5b06] hover:bg-[#ebe4d4] dark:border-[#353943] dark:text-[#d7d2c7] dark:hover:bg-[#252931]"
                          >
                            {f.isBuiltIn ? 'Copy' : 'Move'}
                          </button>
                          {!f.isReadOnly && (
                            <button
                              type="button"
                              onClick={() => onRenameFile(f.id)}
                              className="shrink-0 whitespace-nowrap rounded-md border border-[#23201b]/30 px-2.5 py-1 text-xs font-medium text-[#2d2923] transition hover:border-[#8f5b06] hover:bg-[#ebe4d4] dark:border-[#353943] dark:text-[#d7d2c7] dark:hover:bg-[#252931]"
                            >
                              Rename
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onShareFile(f.id)}
                            className="shrink-0 whitespace-nowrap rounded-md border border-[#23201b]/30 px-2.5 py-1 text-xs font-medium text-[#2d2923] transition hover:border-[#8f5b06] hover:bg-[#ebe4d4] dark:border-[#353943] dark:text-[#d7d2c7] dark:hover:bg-[#252931]"
                          >
                            Share
                          </button>
                          <button
                            type="button"
                            onClick={() => onPropertiesFile(f.id)}
                            className="shrink-0 whitespace-nowrap rounded-md border border-[#23201b]/30 px-2.5 py-1 text-xs font-medium text-[#2d2923] transition hover:border-[#8f5b06] hover:bg-[#ebe4d4] dark:border-[#353943] dark:text-[#d7d2c7] dark:hover:bg-[#252931]"
                          >
                            Info
                          </button>
                          {f.isBuiltIn ? (
                            <span
                              title={
                                f.isReadOnly
                                  ? 'Locked built-in file — cannot be deleted, renamed, or edited'
                                  : 'Locked file — cannot be deleted'
                              }
                              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#8f5b06]/30 bg-[#f4e8ca]/60 px-2.5 py-1 font-mono text-[11px] font-medium text-[#754904] dark:border-[#eab347]/30 dark:bg-[#272011] dark:text-[#f4c96b]"
                            >
                              <Lock className="h-3 w-3" />
                              <span>{f.isReadOnly ? 'Read-only' : 'Locked'}</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onDeleteFile(f.id)}
                              className="shrink-0 whitespace-nowrap rounded-md border border-[#8f2d24]/45 px-2.5 py-1 text-xs font-medium text-[#7a2119] transition hover:bg-[#f5e0dd] dark:border-[#e07a70]/35 dark:text-[#f2a8a0] dark:hover:bg-[#331a18]"
                            >
                              Delete
                            </button>
                          )}
                          {onFileMenu && (
                            <button
                              type="button"
                              onClick={() => onFileMenu(f.id)}
                              aria-label={`Actions for ${f.file_name}`}
                              className="rounded-md p-1.5 text-[#575147] transition hover:bg-[#e2dac9] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#252931] dark:hover:text-[#f0ece2]"
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="px-5 py-10 text-center">
                <div className="font-display text-sm font-bold text-[#181715] dark:text-[#f0ece2]">
                  This folder is empty
                </div>
                <p className="mt-1 text-xs text-[#575147] dark:text-[#a39d91]">
                  Drop files above or create a new file inside this folder.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="ios-line flex flex-wrap items-end justify-between gap-4 border-b pb-4">
        <div>
          <div className="font-mono text-xs font-medium text-[#8f5b06] dark:text-[#eab347]">
            Your library
          </div>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-[#181715] dark:text-[#f0ece2]">
            My files
          </h1>
          <p className="mt-1.5 text-sm text-[#575147] dark:text-[#a39d91]">
            Open a folder or drop files directly onto any folder row below.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenCreateFolder}
            className="retro-btn-secondary px-3.5 py-2 text-xs"
          >
            <FolderPlus className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
            <span>New folder</span>
          </button>
          {onOpenGoogleDrive && (
            <button
              type="button"
              onClick={() => onOpenGoogleDrive(null)}
              className="retro-btn-secondary px-3.5 py-2 text-xs"
            >
              <HardDrive className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
              <span>Google Drive</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenCreateFile('Personal workspace')}
            className="retro-btn-primary px-3.5 py-2 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New file</span>
          </button>
          <label className="retro-btn-secondary cursor-pointer px-3.5 py-2 text-xs">
            <Upload className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
            <span>Upload</span>
            <input
              type="file"
              multiple
              className="sr-only"
              onChange={(e) => {
                const picked = Array.from(e.target.files || []);
                e.target.value = '';
                if (picked.length > 0) onUploadFiles(picked, 'Personal workspace');
              }}
            />
          </label>
        </div>
      </div>

      <FileDropZone
        destination="Personal workspace"
        title="Drop files here to save to Personal workspace"
        description="Drag files from your device into this dashed drop box, or drop directly onto any folder below."
        compact
        onFilesSelected={onUploadFiles}
      />

      <div className="ios-card overflow-hidden">
        <div className="hidden grid-cols-[1fr_100px_140px] gap-3 border-b-[1.5px] border-[#23201b] bg-[#e6dfd0] px-5 py-2.5 font-mono text-[11px] font-semibold text-[#454038] dark:border-b dark:border-[#2d313a] dark:bg-[#14161a] dark:text-[#a39d91] sm:grid">
          <span>Name</span>
          <span>Items</span>
          <span className="text-right">Actions</span>
        </div>

        <div className="divide-y divide-[#23201b]/18 dark:divide-[#2c3038]">
          {folderNames.map((name) => {
            const items = folderItems(name);
            const isSecret = name === 'Secret folder';
            const customFolder = folders.find((cf) => cf.name === name && cf.name !== 'Done projects');
            const isHovered = hoveredFolder === name;

            return (
              <div
                key={name}
                role="button"
                tabIndex={0}
                data-upload-folder={name}
                onClick={() => onOpenFolder(name)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenFolder(name);
                  }
                }}
                onDragEnter={(e) => {
                  if (!hasDraggedFiles(e.dataTransfer)) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setHoveredFolder(name);
                }}
                onDragOver={(e) => {
                  if (!hasDraggedFiles(e.dataTransfer)) return;
                  e.preventDefault();
                  e.stopPropagation();
                  e.dataTransfer.dropEffect = 'copy';
                  if (hoveredFolder !== name) setHoveredFolder(name);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setHoveredFolder((prev) => (prev === name ? null : prev));
                  }
                }}
                onDrop={(e) => {
                  const dropped = extractDroppedFiles(e.dataTransfer);
                  setHoveredFolder(null);
                  if (!dropped.length) return;
                  e.preventDefault();
                  e.stopPropagation();
                  onUploadFiles(dropped, name);
                }}
                className={`grid w-full cursor-pointer grid-cols-1 items-center gap-2 px-5 py-4 text-left transition sm:grid-cols-[minmax(0,1fr)_100px_140px] sm:gap-3 ${
                  isHovered
                    ? 'border-2 border-dashed border-[#8f5b06] bg-[#f4e8ca] dark:border-[#eab347] dark:bg-[#262013]'
                    : 'hover:bg-[#efe9db] dark:hover:bg-[#1f2228]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span
                    className={`grid h-10 w-10 shrink-0 place-items-center rounded-md border shadow-[1px_1px_0_rgba(24,23,21,0.18)] ${
                      isSecret
                        ? 'border-[#181715] bg-[#181715] text-[#f4c96b] dark:border-[#eab347] dark:bg-[#eab347] dark:text-[#141311]'
                        : 'border-[#8f5b06]/45 bg-[#f2e4c2] text-[#6f4400] dark:border-[#eab347]/40 dark:bg-[#2a2212] dark:text-[#f2c975]'
                    }`}
                  >
                    {isSecret ? <FolderLock className="h-5 w-5" /> : <Folder className="h-5 w-5" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-display text-sm font-bold text-[#181715] dark:text-[#f0ece2]">
                      {name}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-[#575147] dark:text-[#a39d91]">
                      {isHovered
                        ? `Drop to save inside ${name}`
                        : (() => {
                            const pCount = items.filter(isCombinedPortalFile).length;
                            const dCount = items.filter((f) => f.file_type === 'pdf').length;
                            const lockedCount = items.filter((f) => f.isBuiltIn).length;
                            if (pCount > 0 && pCount + dCount === items.length) {
                              return `${pCount} website ${pCount === 1 ? 'portal' : 'portals'} · ${dCount} ${dCount === 1 ? 'PDF report' : 'PDF reports'}${lockedCount > 0 ? ` · ${lockedCount} locked` : ''}`;
                            }
                            const previewItems = sortWorkspaceFiles(items, 'locked-asc');
                            if (lockedCount > 0) {
                              return `${lockedCount} locked · ${previewItems.slice(0, 2).map((f) => f.file_name).join(' · ')}`;
                            }
                            return (
                              previewItems.slice(0, 3).map((f) => f.file_name).join(' · ') ||
                              'Folder is empty'
                            );
                          })()}
                    </span>
                  </span>
                </span>
                <span className="pl-[52px] font-mono text-xs text-[#575147] dark:text-[#a39d91] sm:pl-0">
                  {items.length} {items.length === 1 ? 'item' : 'items'}
                </span>
                <span
                  className="flex items-center justify-end gap-1 pl-[52px] sm:pl-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  {items.length > 0 && !isSecret && (
                    <button
                      type="button"
                      title={`Export ${name} as ZIP`}
                      aria-label={`Export ${name} as ZIP`}
                      onClick={() => onDownloadFolderZip(name)}
                      className="rounded-md p-1.5 text-[#575147] hover:bg-[#e2dac9] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#2a2e37] dark:hover:text-[#f0ece2]"
                    >
                      <Archive className="h-4 w-4" />
                    </button>
                  )}
                  {customFolder ? (
                    <>
                      <button
                        type="button"
                        title={`Rename ${name}`}
                        aria-label={`Rename ${name}`}
                        onClick={() => onRenameFolder(customFolder.id)}
                        className="rounded-md p-1.5 text-[#575147] hover:bg-[#e2dac9] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#2a2e37] dark:hover:text-[#f0ece2]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title={`Delete ${name}`}
                        aria-label={`Delete ${name}`}
                        onClick={() => onDeleteFolder(customFolder.id)}
                        className="rounded-md p-1.5 text-[#7a2119] hover:bg-[#f5e0dd] dark:text-[#f2a8a0] dark:hover:bg-[#331a18]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  ) : (
                    <span
                      className={`font-mono text-[11px] ${
                        isSecret
                          ? 'font-semibold text-[#8f5b06] dark:text-[#eab347]'
                          : 'text-[#575147] dark:text-[#a39d91]'
                      }`}
                    >
                      {isSecret ? 'Private' : 'Folder'}
                    </span>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="ios-card px-4 py-3 font-mono text-[11px] text-[#575147] dark:text-[#a39d91]">
        {files.length} files arranged across {folderNames.length} folders in this browser.
      </div>
    </div>
  );
}
