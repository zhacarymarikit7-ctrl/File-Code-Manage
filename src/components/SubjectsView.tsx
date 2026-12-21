import React, { useState } from 'react';
import { ArrowLeft, BookOpen, Check, Lock, MoreHorizontal, Plus } from 'lucide-react';
import { FileDropZone } from './FileDropZone';
import { FileIconBadge } from './FileIconBadge';
import { WebsitePortalGrid } from './WebsitePortalGrid';
import { useLongPressList } from '../hooks/useLongPress';
import { FILE_SORT_OPTIONS, fmtSize, sortWorkspaceFiles, timeAgo } from '../utils/fileHelpers';
import { isCombinedPortalFile } from '../utils/it111Portals';
import type { FileSortMode, Subject, WorkspaceFile } from '../types/workspace';

interface SubjectsViewProps {
  subjects: Subject[];
  files: WorkspaceFile[];
  openSubject: string | null;
  onSelectSubject: (name: string | null) => void;
  onOpenSubjectModal: () => void;
  onSubjectMenu: (id: number) => void;
  onOpenCreateFile: (folder?: string) => void;
  onUploadFiles: (files: File[], destination: string) => void;
  onOpenFile: (id: number) => void;
  onFileMenu: (id: number) => void;
  onFileQuickActions?: (id: number) => void;
  selectedIds?: number[];
  selectionMode?: boolean;
  onToggleSelectFile?: (id: number) => void;
  onOpenDoneProjects: () => void;
}

export function SubjectsView({
  subjects,
  files,
  openSubject,
  onSelectSubject,
  onOpenSubjectModal,
  onSubjectMenu,
  onOpenCreateFile,
  onUploadFiles,
  onOpenFile,
  onFileMenu,
  onFileQuickActions,
  selectedIds,
  selectionMode = false,
  onToggleSelectFile,
  onOpenDoneProjects,
}: SubjectsViewProps) {
  const [sortMode, setSortMode] = useState<FileSortMode>('locked-asc');
  const { pressingId, bind: bindLongPress } = useLongPressList<number>(
    selectionMode ? undefined : onFileQuickActions
  );
  const selectedSet = selectionMode && selectedIds ? new Set(selectedIds) : null;
  if (openSubject) {
    const subject = subjects.find((s) => s.subject_name === openSubject);
    if (!subject) {
      return (
        <div className="ios-card p-6 text-center">
          <h2 className="font-display text-lg font-bold text-[#181715] dark:text-[#f0ece2]">
            Subject unavailable
          </h2>
          <p className="mt-1.5 text-xs text-[#575147] dark:text-[#a39d91]">
            &ldquo;{openSubject}&rdquo; was removed or renamed.
          </p>
          <button
            type="button"
            onClick={() => onSelectSubject(null)}
            className="retro-btn-primary mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to all subjects</span>
          </button>
        </div>
      );
    }
    const subjectFiles = files.filter((f) => f.subject === subject.subject_name);
    const portalFiles = subjectFiles.filter(isCombinedPortalFile);
    const regularFiles = sortWorkspaceFiles(
      subjectFiles.filter((f) => !isCombinedPortalFile(f)),
      sortMode
    );

    return (
      <div className="space-y-6">
        <div className="ios-line flex flex-wrap items-end justify-between gap-4 border-b pb-4">
          <div>
            <div className="font-mono text-xs font-medium text-[#8f5b06] dark:text-[#eab347]">
              Subject library
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#181715] dark:text-[#f0ece2] sm:text-3xl">
              {subject.subject_name}
            </h1>
            <p className="mt-1.5 text-sm text-[#575147] dark:text-[#a39d91]">
              Your course files, notes, photos, and finished work, kept together.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectSubject(null)}
              className="retro-btn-secondary px-3.5 py-2 text-xs"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>All subjects</span>
            </button>
            <label className="retro-btn-primary cursor-pointer px-3.5 py-2 text-xs">
              <Plus className="h-3.5 w-3.5" />
              <span>Add files or photos</span>
              <input
                type="file"
                multiple
                className="sr-only"
                onChange={(e) => {
                  const picked = Array.from(e.target.files || []);
                  e.target.value = '';
                  if (picked.length > 0) onUploadFiles(picked, subject.subject_name);
                }}
              />
            </label>
          </div>
        </div>

        <FileDropZone
          destination={subject.subject_name}
          title="Drop course files here"
          description="Drag files from your device into this dashed box, or click anywhere inside to browse."
          hint="Photos, PDFs, documents, code, and other file types · saved in this browser"
          onFilesSelected={onUploadFiles}
        />

        {portalFiles.length > 0 && (
          <WebsitePortalGrid
            portals={portalFiles}
            onOpenPortal={onOpenFile}
            onPortalMenu={onFileMenu}
            onLongPressPortal={onFileQuickActions}
            selectedIds={selectedIds}
            selectionMode={selectionMode}
            onToggleSelectPortal={onToggleSelectFile}
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
              {portalFiles.length > 0
                ? 'Documents & Reports'
                : `${subjectFiles.length} library ${subjectFiles.length === 1 ? 'item' : 'items'}`}
            </h2>
            <p className="mt-1 text-xs text-[#575147] dark:text-[#a39d91]">
              {selectionMode
                ? 'Tap files to add or remove them from your selection, then choose an action below.'
                : portalFiles.length > 0
                ? `${regularFiles.length} ${regularFiles.length === 1 ? 'file' : 'files'} · Tap to open, or hold a file to select.`
                : 'Tap to open, or hold a file to select one or more to download, transfer, or delete.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {regularFiles.length > 1 && (
              <select
                aria-label="Sort subject files"
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as FileSortMode)}
                className="retro-input px-2.5 py-2 font-mono text-xs font-medium"
              >
                {FILE_SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => onOpenCreateFile(subject.subject_name)}
              className="retro-btn-secondary px-3.5 py-2 text-xs"
            >
              <Plus className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
              <span>New file</span>
            </button>
          </div>
        </div>

        {(regularFiles.length > 0 || subjectFiles.length === 0) && (
          <div className="ios-card overflow-hidden">
            {regularFiles.length > 0 ? (
              <div className="divide-y divide-[#23201b]/18 px-4 dark:divide-[#2c3038] sm:px-5">
                {regularFiles.map((f) => {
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
                      className={`group -mx-4 flex items-center gap-3 px-4 py-3 transition sm:-mx-5 sm:px-5 ${
                        onFileQuickActions || selectionMode ? 'retro-pressable' : ''
                      } ${selectionMode ? 'cursor-pointer' : ''} ${
                        pressingId === f.id ? 'retro-pressing' : ''
                      } ${isSelected ? 'retro-selected' : ''}`}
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
                      <button
                        type="button"
                        tabIndex={selectionMode ? -1 : 0}
                        onClick={(e) => {
                          if (selectionMode) {
                            e.stopPropagation();
                            onToggleSelectFile?.(f.id);
                            return;
                          }
                          onOpenFile(f.id);
                        }}
                        className="shrink-0"
                      >
                        <FileIconBadge type={f.file_type} />
                      </button>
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
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="truncate text-sm font-semibold text-[#181715] group-hover:text-[#8f5b06] dark:text-[#f0ece2] dark:group-hover:text-[#eab347]">
                          {f.file_name}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-xs text-[#575147] dark:text-[#a39d91]">
                          <span>
                            {f.file_type === 'pdf'
                              ? 'PDF Report'
                              : f.file_type === 'docx'
                              ? 'Document'
                              : f.subject || 'No subject'}
                          </span>
                          <span>·</span>
                          <span>{timeAgo(f.updated_at || f.created_at)}</span>
                          {f.isBuiltIn && (
                            <>
                              <span>·</span>
                              <span
                                title={
                                  f.isReadOnly
                                    ? 'Locked built-in file — cannot be deleted, renamed, or edited'
                                    : 'Locked file — cannot be deleted'
                                }
                                className="inline-flex items-center gap-1 font-mono text-[11px] text-[#754904] dark:text-[#f4c96b]"
                              >
                                <Lock className="h-3 w-3" />
                                {f.isReadOnly ? 'Built-in · Read-only' : 'Locked'}
                              </span>
                            </>
                          )}
                        </div>
                      </button>
                      <span className="hidden font-mono text-xs text-[#575147] dark:text-[#a39d91] sm:inline">
                        {fmtSize(f.file_size || 0)}
                      </span>
                      {selectionMode ? (
                        <span className="shrink-0 font-mono text-[11px] text-[#575147] dark:text-[#a39d91]">
                          {isSelected ? 'Selected' : 'Tap'}
                        </span>
                      ) : (
                        <button
                          type="button"
                          data-no-long-press
                          onClick={() => onFileMenu(f.id)}
                          aria-label={`Actions for ${f.file_name}`}
                          className="rounded-md p-1.5 text-[#575147] hover:bg-[#e2dac9] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#252931] dark:hover:text-[#f0ece2]"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="px-5 py-10 text-center">
                <div className="font-display text-sm font-bold text-[#181715] dark:text-[#f0ece2]">
                  Your subject library is ready
                </div>
                <p className="mt-1 text-xs text-[#575147] dark:text-[#a39d91]">
                  Drop files or photos above to keep everything for this class together.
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
            Course organization
          </div>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-[#181715] dark:text-[#f0ece2]">
            Subjects
          </h1>
          <p className="mt-1.5 text-sm text-[#575147] dark:text-[#a39d91]">
            Open a subject library to add course files, photos, and finished projects.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenSubjectModal}
          className="retro-btn-primary px-4 py-2.5 text-xs"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add subject</span>
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {subjects.map((subject) => {
          const itemsForSubject = files.filter((f) => f.subject === subject.subject_name);
          const count = itemsForSubject.length;
          const portalCount = itemsForSubject.filter(isCombinedPortalFile).length;
          const pdfCount = itemsForSubject.filter((f) => f.file_type === 'pdf').length;
          const lockedCount = itemsForSubject.filter((f) => f.isBuiltIn).length;
          const lockedSuffix = lockedCount > 0 ? ` · ${lockedCount} locked` : '';
          const summaryLabel =
            portalCount > 0 && portalCount + pdfCount === count
              ? `${portalCount} ${portalCount === 1 ? 'portal' : 'portals'} · ${pdfCount} ${pdfCount === 1 ? 'PDF' : 'PDFs'}${lockedSuffix}`
              : `${count} ${count === 1 ? 'item' : 'items'}${lockedSuffix}`;
          return (
            <article
              key={subject.id}
              className="ios-card flex flex-col justify-between p-5 hover:-translate-y-0.5 hover:border-[#8f5b06] dark:hover:border-[#eab347]"
            >
              <div>
                <div className="flex justify-between">
                  <div className="grid h-11 w-11 place-items-center rounded-md border-[1.5px] border-[#181715] bg-[#181715] font-mono text-xs font-bold text-[#f4c96b] shadow-[2px_2px_0_rgba(24,23,21,0.22)] dark:border-[#eab347] dark:bg-[#eab347] dark:text-[#141311] dark:shadow-[0_2px_0_#07080a]">
                    {subject.subject_code.slice(0, 3)}
                  </div>
                  <button
                    type="button"
                    onClick={() => onSubjectMenu(subject.id)}
                    aria-label={`Options for ${subject.subject_name}`}
                    className="rounded-md p-1.5 text-[#575147] hover:bg-[#e2dac9] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#252931] dark:hover:text-[#f0ece2]"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-4 font-mono text-xs font-semibold text-[#8f5b06] dark:text-[#eab347]">
                  {subject.subject_code}
                </div>
                <h2 className="mt-1 font-display text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
                  {subject.subject_name}
                </h2>
                <p className="mt-1.5 text-xs text-[#575147] dark:text-[#a39d91]">
                  {subject.semester}
                </p>
              </div>

              <div className="mt-5 flex items-center justify-between gap-2 border-t border-[#23201b]/20 pt-3.5 text-xs dark:border-[#2c3038]">
                <span className="truncate text-[#575147] dark:text-[#a39d91]">{subject.instructor}</span>
                <button
                  type="button"
                  onClick={() => onSelectSubject(subject.subject_name)}
                  className="shrink-0 whitespace-nowrap font-semibold text-[#181715] underline-offset-4 hover:text-[#8f5b06] hover:underline dark:text-[#eab347] dark:hover:text-[#f4c96b]"
                >
                  Open · {summaryLabel} →
                </button>
              </div>
            </article>
          );
        })}

        <button
          type="button"
          onClick={onOpenSubjectModal}
          className="grid min-h-[210px] place-content-center rounded-lg border-2 border-dashed border-[#23201b]/45 bg-[#f7f3ea]/80 p-5 text-center transition hover:border-[#8f5b06] hover:bg-[#f2ebdb] dark:border-[#3c414d] dark:bg-[#17191d]/80 dark:hover:border-[#eab347]/75"
        >
          <span className="mx-auto grid h-11 w-11 place-items-center rounded-md border-[1.5px] border-[#181715] bg-[#181715] text-[#f4c96b] dark:border-[#eab347] dark:bg-[#eab347] dark:text-[#141311]">
            <BookOpen className="h-5 w-5" />
          </span>
          <span className="mt-3 font-display text-sm font-bold text-[#181715] dark:text-[#f0ece2]">
            Add a subject
          </span>
          <span className="mt-1 text-xs text-[#575147] dark:text-[#a39d91]">
            Make a space for your next class
          </span>
        </button>
      </div>

      <div className="ios-card flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          <h2 className="font-display font-bold text-[#181715] dark:text-[#f0ece2]">Done projects</h2>
          <p className="mt-1 text-xs text-[#575147] dark:text-[#a39d91]">
            Keep completed work together in its own folder.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenDoneProjects}
          className="retro-btn-secondary px-4 py-2 text-xs"
        >
          Open finished work →
        </button>
      </div>
    </div>
  );
}
