import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FileCode2,
  Folder,
  FolderInput,
  FolderLock,
  HardDrive,
  Lock,
  MoreHorizontal,
  Pencil,
  Play,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { FileDropZone } from './FileDropZone';
import { FileIconBadge } from './FileIconBadge';
import {
  analyzeTextAsCode,
  buildConvertedFileName,
  getLanguageSpec,
  isLanguageRunnable,
  isServerRunnableLanguage,
  isTextFileCandidate,
} from '../utils/codeAnalyzer';
import {
  extractDocxTextFromDataUrl,
  FILE_KIND_OPTIONS,
  fmtSize,
  isCodeStudioFile,
  isEditableTextFile,
  languageFor,
} from '../utils/fileHelpers';
import { isCombinedPortalFile } from '../utils/it111Portals';
import { isSafePdfUrl, resolveAssetUrl } from '../utils/workspaceRecovery';
import type { CustomFolder, ModalState, Subject, WorkspaceFile } from '../types/workspace';
import { ReviewStudioModal } from './ReviewStudioModal';
import { TeamCreditsSection } from './TeamCreditsSection';
import { WebStudioModal } from './WebStudioModal';

function formatTimestamp(value?: string): string {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString();
}

interface ModalLayerProps {
  modal: ModalState;
  files: WorkspaceFile[];
  subjects: Subject[];
  folders: CustomFolder[];
  runOutput: string;
  onClose: () => void;
  onCreateFolder: (name: string) => void;
  onRenameFolder: (id: number, newName: string) => void;
  onCreateSubject: (code: string, name: string, semester: string, instructor: string) => void;
  onCreateFile: (name: string, kind: string, destination: string) => void;
  onUploadFiles: (files: File[], destination: string) => void;
  onRenameFile: (id: number, newName: string) => void;
  onMoveFile: (id: number, destination: string) => void;
  onBatchMoveFiles: (ids: number[], destination: string) => void;
  onOpenFile: (id: number) => void;
  onOpenInCodeStudio: (id: number) => void;
  onUpdateFileContent: (id: number, content: string) => void;
  onSaveFile: (id: number) => void;
  onDownloadFile: (id: number) => void;
  onShareFileWithDevice: (id: number) => void;
  onCopyFileDetails: (id: number) => void;
  onDeleteFile: (id: number) => void;
  onSaveEditor: () => void;
  onSaveToDevice: () => void;
  onSaveToFolder: () => void;
  onSaveToGoogleDrive?: () => void;
  onVerifySensitive: (password: string) => Promise<string | null>;
  onCancelSensitive: () => void;
  onSwitchToMenuAction: (next: ModalState) => void;
  onOpenSubject?: (subjectName: string) => void;
  onConvertTextFile?: (
    id: number,
    options: {
      targetLanguage: string;
      targetName: string;
      createCopy: boolean;
      runAfter: boolean;
      stdin?: string;
    }
  ) => void;
  activeFileIsReadOnly?: boolean;
  onToast?: (msg: string) => void;
}

export function ModalLayer({
  modal,
  files,
  subjects,
  folders,
  runOutput,
  onClose,
  onCreateFolder,
  onRenameFolder,
  onCreateSubject,
  onCreateFile,
  onUploadFiles,
  onRenameFile,
  onMoveFile,
  onBatchMoveFiles,
  onOpenFile,
  onOpenInCodeStudio,
  onUpdateFileContent,
  onSaveFile,
  onDownloadFile,
  onShareFileWithDevice,
  onCopyFileDetails,
  onDeleteFile,
  onSaveEditor,
  onSaveToDevice,
  onSaveToFolder,
  onSaveToGoogleDrive,
  onVerifySensitive,
  onCancelSensitive,
  onSwitchToMenuAction,
  onOpenSubject,
  onConvertTextFile,
  activeFileIsReadOnly = false,
  onToast,
}: ModalLayerProps) {
  const [folderName, setFolderName] = useState('');
  const [renameFolderText, setRenameFolderText] = useState('');
  const [subjectCode, setSubjectCode] = useState('');
  const [subjectName, setSubjectName] = useState('');
  const [subjectSemester, setSubjectSemester] = useState('1st Semester 2026-2027');
  const [subjectInstructor, setSubjectInstructor] = useState('Faculty Staff');
  const [fileKind, setFileKind] = useState('javascript');
  const [fileName, setFileName] = useState('');
  const [fileDest, setFileDest] = useState('Personal workspace');
  const [renameText, setRenameText] = useState('');
  const [moveDest, setMoveDest] = useState('Personal workspace');
  const [docText, setDocText] = useState('');
  const [extractedDocxText, setExtractedDocxText] = useState<string | null>(null);
  const [sensitivePassword, setSensitivePassword] = useState('');
  const [sensitiveError, setSensitiveError] = useState('');
  const [showTransferList, setShowTransferList] = useState(false);
  const [convertLang, setConvertLang] = useState('c');
  const [convertName, setConvertName] = useState('');
  const [convertCopy, setConvertCopy] = useState(false);
  const [convertStdin, setConvertStdin] = useState('');

  const modalDocId = modal?.type === 'document' ? modal.id : null;
  const modalKey = modal
    ? `${modal.type}:${'id' in modal ? modal.id : 'folder' in modal ? modal.folder || '' : ''}`
    : '';
  const modalType = modal?.type ?? null;

  useEffect(() => {
    if (!modalType) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      if (modalType === 'verify-sensitive') {
        onCancelSensitive();
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalType, onClose, onCancelSensitive]);

  useEffect(() => {
    if (!modal) return;
    if (modal.type === 'folder') setFolderName('');
    if (modal.type === 'rename-folder') {
      const cf = folders.find((x) => x.id === modal.id);
      setRenameFolderText(cf?.name || '');
    }
    if (modal.type === 'subject') {
      setSubjectCode('');
      setSubjectName('');
      setSubjectSemester('1st Semester 2026-2027');
      setSubjectInstructor('Faculty Staff');
    }
    if (modal.type === 'file') {
      setFileKind('javascript');
      setFileName('');
      setFileDest(modal.folder || 'Personal workspace');
    }
    if (modal.type === 'rename') {
      const f = files.find((x) => x.id === modal.id);
      setRenameText(f?.file_name || '');
    }
    if (modal.type === 'move') {
      const f = files.find((x) => x.id === modal.id);
      setMoveDest(f?.subject || 'Personal workspace');
    }
    if (modal.type === 'verify-sensitive') {
      setSensitivePassword('');
      setSensitiveError('');
    }
    // Reset modal inputs only when opening a different modal or target item.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modalKey]);

  const quickActionsId = modal?.type === 'quick-actions' ? modal.id : null;
  useEffect(() => {
    setShowTransferList(false);
  }, [quickActionsId]);

  const convertModalId = modal?.type === 'convert-txt' ? modal.id : null;
  const convertFileReady =
    convertModalId !== null && files.some((x) => x.id === convertModalId);
  useEffect(() => {
    if (convertModalId === null || !convertFileReady) return;
    const f = files.find((x) => x.id === convertModalId);
    if (!f) return;
    const analysis = analyzeTextAsCode(f.content || '', f.file_name);
    const initialLang = analysis.language !== 'plaintext' ? analysis.language : 'c';
    setConvertLang(initialLang);
    setConvertName(buildConvertedFileName(f.file_name, initialLang));
    setConvertCopy(Boolean(f.isReadOnly));
    setConvertStdin('');
    // Initialize only when opening a different file in the converter modal or when it loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [convertModalId, convertFileReady]);

  useEffect(() => {
    if (modalDocId === null) {
      setExtractedDocxText(null);
      return;
    }
    const f = files.find((x) => x.id === modalDocId);
    setDocText(f?.content || '');
    setExtractedDocxText(null);
    if (f && f.file_type === 'docx' && f.content?.startsWith('data:')) {
      void extractDocxTextFromDataUrl(f.content).then((text) => {
        setExtractedDocxText(text);
      });
    }
    // Sync only when opening a different document id so unsaved edits aren't overwritten
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modalDocId]);

  if (!modal) return null;

  if (modal.type === 'folder') {
    return (
      <div
        className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4 backdrop-blur-[2px]"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <form
          className="ios-card w-full max-w-md overflow-hidden"
          onSubmit={(e) => {
            e.preventDefault();
            onCreateFolder(folderName);
          }}
        >
          <div className="retro-chrome-bar">
            <div className="flex items-center gap-2">
              <span className="retro-pip-accent" />
              <span className="retro-pip" />
              <span className="retro-pip" />
              <span className="ml-1 font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                New folder
              </span>
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="rounded-md p-1 text-[#575147] transition hover:bg-[#d8cfc0] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#262a33] dark:hover:text-[#f0ece2]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="p-6">
            <div className="font-mono text-xs font-semibold text-[#8f5b06] dark:text-[#eab347]">
              Organize your work
            </div>
            <h2 className="mt-1 font-display text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
              Create a folder
            </h2>
            <p className="mt-1 text-sm text-[#575147] dark:text-[#a39d91]">
              Make a place for files you want to keep together.
            </p>
            <label className="mt-5 block text-xs font-semibold text-[#3f3a32] dark:text-[#cfc8bb]">
              Folder name
              <input
                autoFocus
                required
                maxLength={80}
                value={folderName}
                onChange={(e) => setFolderName(e.target.value)}
                placeholder="e.g. Biology project"
                className="retro-input mt-1.5 w-full px-3 py-2.5 text-sm"
              />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="retro-btn-secondary px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button type="submit" className="retro-btn-amber px-4 py-2 text-xs">
                Create folder
              </button>
            </div>
          </div>
        </form>
      </div>
    );
  }

  if (modal.type === 'rename-folder') {
    return (
      <div
        className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4 backdrop-blur-[2px]"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <form
          className="ios-card w-full max-w-md overflow-hidden"
          onSubmit={(e) => {
            e.preventDefault();
            onRenameFolder(modal.id, renameFolderText);
          }}
        >
          <div className="retro-chrome-bar">
            <div className="flex items-center gap-2">
              <span className="retro-pip-accent" />
              <span className="retro-pip" />
              <span className="retro-pip" />
              <span className="ml-1 font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                Rename folder
              </span>
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="rounded-md p-1 text-[#575147] transition hover:bg-[#d8cfc0] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#262a33] dark:hover:text-[#f0ece2]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="p-6">
            <div className="font-mono text-xs font-semibold text-[#8f5b06] dark:text-[#eab347]">
              Folder details
            </div>
            <h2 className="mt-1 font-display text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
              Rename folder
            </h2>
            <label className="mt-5 block text-xs font-semibold text-[#3f3a32] dark:text-[#cfc8bb]">
              Folder name
              <input
                autoFocus
                required
                maxLength={80}
                value={renameFolderText}
                onChange={(e) => setRenameFolderText(e.target.value)}
                className="retro-input mt-1.5 w-full px-3 py-2.5 text-sm"
              />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="retro-btn-secondary px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button type="submit" className="retro-btn-amber px-4 py-2 text-xs">
                Save folder name
              </button>
            </div>
          </div>
        </form>
      </div>
    );
  }

  if (modal.type === 'it-folder') {
    const it111Items = files.filter((f) => f.subject === 'IT111');
    const it111Files = it111Items.length;
    const it111Portals = it111Items.filter(isCombinedPortalFile).length;
    const it111Pdfs = it111Items.filter((f) => f.file_type === 'pdf').length;
    const it111Locked = it111Items.filter((f) => f.isBuiltIn).length;
    const it111LockedSuffix = it111Locked > 0 ? ` · ${it111Locked} locked` : '';
    const it111Summary =
      it111Portals > 0
        ? `${it111Portals} ${it111Portals === 1 ? 'portal' : 'portals'} · ${it111Pdfs} ${it111Pdfs === 1 ? 'PDF' : 'PDFs'}${
            it111Files > it111Portals + it111Pdfs
              ? ` · ${it111Files - it111Portals - it111Pdfs} other`
              : ''
          }${it111LockedSuffix}`
        : `${it111Files} ${it111Files === 1 ? 'file' : 'files'}${it111LockedSuffix} · Course library`;
    const it112Items = files.filter((f) => f.subject === 'IT112');
    const it112Files = it112Items.length;
    const it112Locked = it112Items.filter((f) => f.isBuiltIn).length;
    return (
      <div
        className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4 backdrop-blur-[2px]"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="ios-card w-full max-w-md overflow-hidden">
          <div className="retro-chrome-bar">
            <div className="flex items-center gap-2">
              <span className="retro-pip-accent" />
              <span className="retro-pip" />
              <span className="retro-pip" />
              <span className="ml-1 font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                IT Department
              </span>
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="rounded-md p-1 text-[#575147] transition hover:bg-[#d8cfc0] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#262a33] dark:hover:text-[#f0ece2]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="p-6">
            <div className="font-mono text-xs font-semibold text-[#8f5b06] dark:text-[#eab347]">
              Built-in IT Folder
            </div>
            <h2 className="mt-1 font-display text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
              IT Department
            </h2>
            <p className="mt-1 text-sm text-[#575147] dark:text-[#a39d91]">
              Select a subfolder below to open its course files and library.
            </p>

            <div className="mt-5 grid gap-3">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (onOpenSubject) onOpenSubject('IT111');
                }}
                className="flex items-center gap-3.5 rounded-lg border-[1.5px] border-[#23201b]/25 bg-[#fbf8f2] p-4 text-left transition hover:border-[#8f5b06] hover:bg-[#efe7d5] dark:border-[#31353e] dark:bg-[#131519] dark:hover:border-[#eab347]/70 dark:hover:bg-[#1e2128]"
              >
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-md border-[1.5px] border-[#181715] bg-[#181a1e] font-mono text-sm font-bold text-[#f4c96b] dark:border-[#eab347] dark:bg-[#eab347] dark:text-[#141311]">
                  IT
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-display text-base font-bold text-[#181715] dark:text-[#f0ece2]">
                    IT111
                  </div>
                  <div className="font-mono text-xs text-[#575147] dark:text-[#a39d91]">
                    {it111Summary}
                  </div>
                </div>
                <span className="font-mono text-xs font-semibold text-[#8f5b06] dark:text-[#eab347]">
                  Open →
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (onOpenSubject) onOpenSubject('IT112');
                }}
                className="flex items-center gap-3.5 rounded-lg border-[1.5px] border-[#23201b]/25 bg-[#fbf8f2] p-4 text-left transition hover:border-[#8f5b06] hover:bg-[#efe7d5] dark:border-[#31353e] dark:bg-[#131519] dark:hover:border-[#eab347]/70 dark:hover:bg-[#1e2128]"
              >
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-md border-[1.5px] border-[#181715] bg-[#e3a82b] font-mono text-sm font-bold text-[#181715] dark:border-[#eab347]/60 dark:bg-[#23262e] dark:text-[#f4c96b]">
                  IT
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-display text-base font-bold text-[#181715] dark:text-[#f0ece2]">
                    IT112
                  </div>
                  <div className="font-mono text-xs text-[#575147] dark:text-[#a39d91]">
                    {it112Files} {it112Files === 1 ? 'file' : 'files'}
                    {it112Locked > 0 ? ` · ${it112Locked} locked` : ''} · Course library
                  </div>
                </div>
                <span className="font-mono text-xs font-semibold text-[#8f5b06] dark:text-[#eab347]">
                  Open →
                </span>
              </button>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="retro-btn-secondary px-4 py-2 text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (modal.type === 'subject') {
    return (
      <div
        className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4 backdrop-blur-[2px]"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <form
          className="ios-card w-full max-w-lg overflow-hidden"
          onSubmit={(e) => {
            e.preventDefault();
            onCreateSubject(subjectCode, subjectName, subjectSemester, subjectInstructor);
          }}
        >
          <div className="retro-chrome-bar">
            <div className="flex items-center gap-2">
              <span className="retro-pip-accent" />
              <span className="retro-pip" />
              <span className="retro-pip" />
              <span className="ml-1 font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                New subject
              </span>
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="rounded-md p-1 text-[#575147] transition hover:bg-[#d8cfc0] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#262a33] dark:hover:text-[#f0ece2]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="p-6">
            <div className="font-mono text-xs font-semibold text-[#8f5b06] dark:text-[#eab347]">
              Academic organization
            </div>
            <h2 className="mt-1 font-display text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
              Add Subject Folder
            </h2>
            <div className="mt-5 space-y-3">
              <label className="block text-xs font-semibold text-[#3f3a32] dark:text-[#cfc8bb]">
                Subject Code
                <input
                  required
                  value={subjectCode}
                  onChange={(e) => setSubjectCode(e.target.value)}
                  placeholder="e.g. CS 301"
                  className="retro-input mt-1 w-full px-3 py-2 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold text-[#3f3a32] dark:text-[#cfc8bb]">
                Subject Name
                <input
                  required
                  value={subjectName}
                  onChange={(e) => setSubjectName(e.target.value)}
                  placeholder="e.g. Software Engineering"
                  className="retro-input mt-1 w-full px-3 py-2 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold text-[#3f3a32] dark:text-[#cfc8bb]">
                Semester
                <input
                  value={subjectSemester}
                  onChange={(e) => setSubjectSemester(e.target.value)}
                  className="retro-input mt-1 w-full px-3 py-2 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold text-[#3f3a32] dark:text-[#cfc8bb]">
                Instructor
                <input
                  value={subjectInstructor}
                  onChange={(e) => setSubjectInstructor(e.target.value)}
                  className="retro-input mt-1 w-full px-3 py-2 text-sm"
                />
              </label>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="retro-btn-secondary px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button type="submit" className="retro-btn-amber px-4 py-2 text-xs">
                Create Subject
              </button>
            </div>
          </div>
        </form>
      </div>
    );
  }

  if (modal.type === 'file') {
    const extMap: Record<string, string> = {
      ...Object.fromEntries(FILE_KIND_OPTIONS.map(([v, , ext]) => [v, ext])),
      pdf: 'pdf',
      docx: 'docx',
    };
    return (
      <div
        className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/55 p-4 backdrop-blur-[2px]"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="ios-card w-full max-w-lg overflow-hidden">
          <div className="retro-chrome-bar">
            <div className="flex items-center gap-2">
              <span className="retro-pip-accent" />
              <span className="retro-pip" />
              <span className="retro-pip" />
              <span className="ml-1 font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                New or upload file
              </span>
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="rounded-md p-1 text-[#575147] transition hover:bg-[#d8cfc0] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#262a33] dark:hover:text-[#f0ece2]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="p-6">
            <div className="font-mono text-xs font-semibold text-[#8f5b06] dark:text-[#eab347]">
              Workspace
            </div>
            <h2 className="mt-1 font-display text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
              Create or upload a file
            </h2>
            <p className="mt-1 text-xs text-[#575147] dark:text-[#a39d91]">
              Create a blank file below or drop existing files straight into the dashed box.
            </p>

            <div className="mt-5 space-y-3">
              <label className="block text-xs font-semibold text-[#3f3a32] dark:text-[#cfc8bb]">
                File kind
                <select
                  value={fileKind}
                  onChange={(e) => {
                    const next = e.target.value;
                    setFileKind(next);
                    const ext = extMap[next];
                    if (ext) {
                      const base = fileName.trim().replace(/\.[^.]+$/, '') || 'untitled';
                      setFileName(`${base}.${ext}`);
                    }
                  }}
                  className="retro-input mt-1 w-full px-3 py-2 text-sm"
                >
                  <optgroup label="Code & web">
                    {FILE_KIND_OPTIONS.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Documents & other">
                    <option value="pdf">PDF (.pdf)</option>
                    <option value="docx">Word document (.docx)</option>
                    <option value="custom">Other file extension</option>
                  </optgroup>
                </select>
              </label>

              <label className="block text-xs font-semibold text-[#3f3a32] dark:text-[#cfc8bb]">
                File name
                <input
                  value={fileName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFileName(val);
                    const detected = languageFor(val);
                    if (FILE_KIND_OPTIONS.some(([v]) => v === detected)) {
                      setFileKind(detected);
                    }
                  }}
                  placeholder="e.g. assignment.py"
                  className="retro-input mt-1 w-full px-3 py-2 text-sm"
                />
              </label>

              <label className="block text-xs font-semibold text-[#3f3a32] dark:text-[#cfc8bb]">
                Save inside
                <select
                  value={fileDest}
                  onChange={(e) => setFileDest(e.target.value)}
                  className="retro-input mt-1 w-full px-3 py-2 text-sm"
                >
                  <option value="Personal workspace">Personal workspace</option>
                  {subjects.map((s) => (
                    <option key={`sub-${s.id}`} value={s.subject_name}>
                      {s.subject_name}
                    </option>
                  ))}
                  <option value="Done projects">Done projects</option>
                  {folders
                    .filter((f) => f.name !== 'Done projects')
                    .map((f) => (
                      <option key={`folder-${f.id}`} value={f.name}>
                        {f.name}
                      </option>
                    ))}
                  <option value="Secret folder">Secret folder</option>
                </select>
              </label>
            </div>

            <div className="mt-5">
              <FileDropZone
                destination={fileDest}
                compact
                title="Drop existing files or photos here"
                description="Drag files straight into this dashed box or click to choose from your device."
                hint=""
                onFilesSelected={(picked, dest) => {
                  onClose();
                  onUploadFiles(picked, dest);
                }}
              />
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="retro-btn-secondary px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => onCreateFile(fileName, fileKind, fileDest)}
                className="retro-btn-amber px-4 py-2 text-xs"
              >
                Create &amp; Open
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (modal.type === 'rename') {
    const f = files.find((x) => x.id === modal.id);
    const isReadOnly = Boolean(f?.isReadOnly);
    return (
      <div
        className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4 backdrop-blur-[2px]"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <form
          className="ios-card w-full max-w-md overflow-hidden"
          onSubmit={(e) => {
            e.preventDefault();
            if (isReadOnly) return;
            onRenameFile(modal.id, renameText);
          }}
        >
          <div className="retro-chrome-bar">
            <div className="flex items-center gap-2">
              <span className="retro-pip-accent" />
              <span className="retro-pip" />
              <span className="retro-pip" />
              <span className="ml-1 font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                Rename file
              </span>
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="rounded-md p-1 text-[#575147] transition hover:bg-[#d8cfc0] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#262a33] dark:hover:text-[#f0ece2]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="p-6">
            <div className="font-mono text-xs font-semibold text-[#8f5b06] dark:text-[#eab347]">
              File details
            </div>
            <h2 className="mt-1 font-display text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
              Rename file
            </h2>
            {isReadOnly && (
              <div className="mt-4 flex items-center gap-2 rounded-lg border border-[#8f5b06]/35 bg-[#f4e8ca]/75 px-3 py-2.5 text-xs font-medium text-[#4b2f00] dark:border-[#eab347]/35 dark:bg-[#272011] dark:text-[#f4d48c]">
                <Lock className="h-3.5 w-3.5 shrink-0" />
                <span>
                  This built-in file is locked read-only and cannot be renamed. Copy it to another folder to edit a copy.
                </span>
              </div>
            )}
            <label className="mt-5 block text-xs font-semibold text-[#3f3a32] dark:text-[#cfc8bb]">
              File name
              <input
                required
                disabled={isReadOnly}
                readOnly={isReadOnly}
                maxLength={180}
                value={renameText}
                onChange={(e) => setRenameText(e.target.value)}
                className="retro-input mt-1.5 w-full px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-60"
              />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="retro-btn-secondary px-4 py-2 text-xs"
              >
                {isReadOnly ? 'Close' : 'Cancel'}
              </button>
              {!isReadOnly && (
                <button type="submit" className="retro-btn-amber px-4 py-2 text-xs">
                  Save name
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    );
  }

  if (modal.type === 'move') {
    const f = files.find((x) => x.id === modal.id);
    const currentFolder = f?.subject || 'Personal workspace';
    const isBuiltIn = Boolean(f?.isBuiltIn);
    const destinations = Array.from(
      new Set([
        'Personal workspace',
        ...subjects.map((s) => s.subject_name),
        'Done projects',
        ...folders.map((folder) => folder.name),
        'Secret folder',
      ])
    );
    return (
      <div
        className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4 backdrop-blur-[2px]"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <form
          className="ios-card w-full max-w-md overflow-hidden"
          onSubmit={(e) => {
            e.preventDefault();
            onMoveFile(modal.id, moveDest);
          }}
        >
          <div className="retro-chrome-bar">
            <div className="flex items-center gap-2">
              <span className="retro-pip-accent" />
              <span className="retro-pip" />
              <span className="retro-pip" />
              <span className="ml-1 font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                {isBuiltIn ? 'Transfer copy' : 'Transfer file'}
              </span>
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="rounded-md p-1 text-[#575147] transition hover:bg-[#d8cfc0] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#262a33] dark:hover:text-[#f0ece2]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="p-6">
            <div className="font-mono text-xs font-semibold text-[#8f5b06] dark:text-[#eab347]">
              Organize file
            </div>
            <h2 className="mt-1 font-display text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
              {isBuiltIn ? 'Transfer copy to folder' : 'Transfer file'}
            </h2>
            <p className="mt-1 text-xs text-[#575147] dark:text-[#a39d91]">
              {isBuiltIn
                ? `Locked files stay in ${currentFolder}. Choose a folder to save an editable copy of ${f?.file_name || 'this file'}.`
                : `Choose a new folder or subject for ${f?.file_name || 'this file'}.`}
            </p>
            <label className="mt-5 block text-xs font-semibold text-[#3f3a32] dark:text-[#cfc8bb]">
              Destination folder
              <select
                value={moveDest}
                onChange={(e) => setMoveDest(e.target.value)}
                className="retro-input mt-1.5 w-full px-3 py-2 text-sm"
              >
                {destinations.map((dest) => (
                  <option key={dest} value={dest}>
                    {dest === currentFolder ? `${dest} (Current)` : dest}
                  </option>
                ))}
              </select>
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="retro-btn-secondary px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button type="submit" className="retro-btn-amber px-4 py-2 text-xs">
                {isBuiltIn ? 'Copy here' : 'Transfer here'}
              </button>
            </div>
          </div>
        </form>
      </div>
    );
  }

  if (modal.type === 'batch-move') {
    const idSet = new Set(modal.ids);
    const targets = files.filter((x) => idSet.has(x.id));
    if (targets.length === 0) return null;
    const builtInCount = targets.filter((x) => x.isBuiltIn).length;
    const userCount = targets.length - builtInCount;
    const destinations = Array.from(
      new Set([
        'Personal workspace',
        ...subjects.map((s) => s.subject_name),
        'Done projects',
        ...folders.map((folder) => folder.name),
        'Secret folder',
      ])
    );

    return (
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-3 backdrop-blur-[2px] sm:items-center sm:p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="batch-move-title"
          className="ios-card w-full max-w-md overflow-hidden"
        >
          <div className="retro-chrome-bar">
            <div className="flex items-center gap-2">
              <span className="retro-pip-accent" />
              <span className="retro-pip" />
              <span className="retro-pip" />
              <span className="ml-1 font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                Transfer {targets.length === 1 ? 'file' : `${targets.length} files`}
              </span>
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="rounded-md p-1 text-[#575147] transition hover:bg-[#d8cfc0] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#262a33] dark:hover:text-[#f0ece2]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="p-5">
            <div className="font-mono text-xs font-semibold text-[#8f5b06] dark:text-[#eab347]">
              Organize selection
            </div>
            <h2
              id="batch-move-title"
              className="mt-1 font-display text-xl font-bold text-[#181715] dark:text-[#f0ece2]"
            >
              {targets.length === 1
                ? builtInCount === 1
                  ? 'Transfer copy to folder'
                  : 'Transfer file to folder'
                : `Transfer ${targets.length} selected files`}
            </h2>
            <p className="mt-1 text-xs leading-5 text-[#575147] dark:text-[#a39d91]">
              {targets.length === 1
                ? `Tap a folder for ${targets[0].file_name}.`
                : 'Tap a destination folder to move the selected files right away.'}
              {builtInCount > 0 &&
                (userCount === 0
                  ? ' Locked files remain in their original folder and will be copied.'
                  : ` ${builtInCount} locked ${
                      builtInCount === 1 ? 'file' : 'files'
                    } will be copied so the originals stay intact.`)}
            </p>

            <div className="mt-4 rounded-lg border-[1.5px] border-[#23201b]/30 bg-[#fbf8f2] p-2 dark:border-[#31353e] dark:bg-[#111317]">
              <div className="max-h-64 space-y-1 overflow-y-auto pr-0.5">
                {destinations.map((dest) => {
                  const allInDest = targets.every(
                    (f) => (f.subject || 'Personal workspace') === dest
                  );
                  const isSecret = dest === 'Secret folder';
                  const actionLabel =
                    userCount === 0 ? 'Copy →' : builtInCount > 0 ? 'Move / Copy →' : 'Move →';
                  return (
                    <button
                      key={dest}
                      type="button"
                      disabled={allInDest}
                      onClick={() => onBatchMoveFiles(modal.ids, dest)}
                      className={`flex w-full items-center gap-2.5 rounded-md border px-3 py-2.5 text-left text-xs font-medium transition ${
                        allInDest
                          ? 'cursor-default border-transparent bg-[#e6dfd0]/60 text-[#6e675b] dark:bg-[#1c1f26] dark:text-[#7c776c]'
                          : 'border-transparent text-[#181715] hover:border-[#8f5b06]/60 hover:bg-[#efe7d5] dark:text-[#f0ece2] dark:hover:border-[#eab347]/60 dark:hover:bg-[#1e2128]'
                      }`}
                    >
                      {isSecret ? (
                        <FolderLock className="h-4 w-4 shrink-0 text-[#8f5b06] dark:text-[#eab347]" />
                      ) : (
                        <Folder className="h-4 w-4 shrink-0 text-[#8f5b06] dark:text-[#eab347]" />
                      )}
                      <span className="min-w-0 flex-1 truncate">{dest}</span>
                      {allInDest ? (
                        <span className="inline-flex items-center gap-1 font-mono text-[10px]">
                          <Check className="h-3 w-3" />
                          Current
                        </span>
                      ) : (
                        <span className="shrink-0 font-mono text-[10px] font-semibold text-[#8f5b06] dark:text-[#eab347]">
                          {actionLabel}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="retro-btn-secondary px-4 py-2 text-xs"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (modal.type === 'quick-actions') {
    const f = files.find((x) => x.id === modal.id);
    if (!f) return null;
    const isPortal = isCombinedPortalFile(f);
    const isBuiltIn = Boolean(f.isBuiltIn);
    const isReadOnly = Boolean(f.isReadOnly);
    const currentFolder = f.subject || 'Personal workspace';
    const destinations = Array.from(
      new Set([
        'Personal workspace',
        ...subjects.map((s) => s.subject_name),
        'Done projects',
        ...folders.map((folder) => folder.name),
        'Secret folder',
      ])
    );

    return (
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-3 backdrop-blur-[2px] sm:items-center sm:p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-actions-title"
          className="ios-card w-full max-w-md overflow-hidden"
        >
          <div className="retro-chrome-bar">
            <div className="flex items-center gap-2">
              <span className="retro-pip-accent" />
              <span className="retro-pip" />
              <span className="retro-pip" />
              <span className="ml-1 font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                Quick actions
              </span>
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="rounded-md p-1 text-[#575147] transition hover:bg-[#d8cfc0] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#262a33] dark:hover:text-[#f0ece2]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="p-5">
            <div className="flex items-center gap-3 rounded-lg border border-[#23201b]/20 bg-[#efe9dc] p-3 dark:border-[#2e323b] dark:bg-[#131519]">
              <FileIconBadge type={f.file_type} />
              <div className="min-w-0 flex-1">
                <h2
                  id="quick-actions-title"
                  className="truncate font-display text-base font-bold text-[#181715] dark:text-[#f0ece2]"
                >
                  {f.file_name}
                </h2>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[#575147] dark:text-[#a39d91]">
                  <span className="truncate">{currentFolder}</span>
                  <span>·</span>
                  <span>{fmtSize(f.file_size || 0)}</span>
                  {isBuiltIn && (
                    <>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1 text-[#8f5b06] dark:text-[#eab347]">
                        <Lock className="h-3 w-3" />
                        Locked
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-4 space-y-2.5">
              <button
                type="button"
                onClick={() => onDownloadFile(f.id)}
                className="retro-btn-amber w-full px-4 py-3 text-sm"
              >
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2.5">
                    <Download className="h-4 w-4" />
                    <span>Download file</span>
                  </span>
                  <span className="font-mono text-[11px] opacity-80">Save copy</span>
                </span>
              </button>
              {isTextFileCandidate(f) && onConvertTextFile && (
                <button
                  type="button"
                  onClick={() => onSwitchToMenuAction({ type: 'convert-txt', id: f.id })}
                  className="retro-btn-secondary w-full px-4 py-2.5 text-xs"
                >
                  <FileCode2 className="h-4 w-4 text-[#8f5b06] dark:text-[#eab347]" />
                  <span>Analyze &amp; convert .txt to code</span>
                </button>
              )}

              <button
                type="button"
                aria-expanded={showTransferList}
                onClick={() => setShowTransferList((prev) => !prev)}
                className="retro-btn-primary w-full px-4 py-3 text-sm"
              >
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2.5">
                    <FolderInput className="h-4 w-4" />
                    <span>{isBuiltIn ? 'Transfer copy to folder' : 'Transfer to another folder'}</span>
                  </span>
                  {showTransferList ? (
                    <ChevronUp className="h-4 w-4 shrink-0" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0" />
                  )}
                </span>
              </button>

              {showTransferList && (
                <div className="rounded-lg border-[1.5px] border-[#23201b]/30 bg-[#fbf8f2] p-2.5 dark:border-[#31353e] dark:bg-[#111317]">
                  <div className="px-1.5 pb-2 text-[11px] leading-4 text-[#575147] dark:text-[#a39d91]">
                    {isBuiltIn
                      ? `Locked files remain in ${currentFolder}. Tap a folder to save a copy there.`
                      : 'Tap a destination folder to transfer this file immediately.'}
                  </div>
                  <div className="max-h-52 space-y-1 overflow-y-auto pr-0.5">
                    {destinations.map((dest) => {
                      const isCurrent = dest === currentFolder;
                      const isSecret = dest === 'Secret folder';
                      return (
                        <button
                          key={dest}
                          type="button"
                          disabled={isCurrent}
                          onClick={() => onMoveFile(f.id, dest)}
                          className={`flex w-full items-center gap-2.5 rounded-md border px-3 py-2 text-left text-xs font-medium transition ${
                            isCurrent
                              ? 'cursor-default border-transparent bg-[#e6dfd0]/60 text-[#6e675b] dark:bg-[#1c1f26] dark:text-[#7c776c]'
                              : 'border-transparent text-[#181715] hover:border-[#8f5b06]/60 hover:bg-[#efe7d5] dark:text-[#f0ece2] dark:hover:border-[#eab347]/60 dark:hover:bg-[#1e2128]'
                          }`}
                        >
                          {isSecret ? (
                            <FolderLock className="h-4 w-4 shrink-0 text-[#8f5b06] dark:text-[#eab347]" />
                          ) : (
                            <Folder className="h-4 w-4 shrink-0 text-[#8f5b06] dark:text-[#eab347]" />
                          )}
                          <span className="min-w-0 flex-1 truncate">{dest}</span>
                          {isCurrent ? (
                            <span className="inline-flex items-center gap-1 font-mono text-[10px]">
                              <Check className="h-3 w-3" />
                              Current
                            </span>
                          ) : (
                            <span className="font-mono text-[10px] font-semibold text-[#8f5b06] dark:text-[#eab347]">
                              {isBuiltIn ? 'Copy →' : 'Move →'}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="ios-line mt-4 grid grid-cols-4 gap-1.5 border-t pt-3.5">
              <button
                type="button"
                onClick={() => onOpenFile(f.id)}
                className="flex flex-col items-center gap-1 rounded-md border border-[#23201b]/20 bg-[#fbf8f2] px-2 py-2 text-[11px] font-semibold text-[#181715] transition hover:border-[#8f5b06] hover:bg-[#efe7d5] dark:border-[#2e323b] dark:bg-[#14161a] dark:text-[#f0ece2] dark:hover:border-[#eab347]/70"
              >
                <ExternalLink className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
                <span>{isPortal ? 'Open site' : 'Open'}</span>
              </button>
              <button
                type="button"
                disabled={isReadOnly}
                title={isReadOnly ? 'Locked built-in files cannot be renamed' : 'Rename file'}
                onClick={() => {
                  if (!isReadOnly) onSwitchToMenuAction({ type: 'rename', id: f.id });
                }}
                className={`flex flex-col items-center gap-1 rounded-md border border-[#23201b]/20 bg-[#fbf8f2] px-2 py-2 text-[11px] font-semibold text-[#181715] transition dark:border-[#2e323b] dark:bg-[#14161a] dark:text-[#f0ece2] ${
                  isReadOnly
                    ? 'cursor-not-allowed opacity-45'
                    : 'hover:border-[#8f5b06] hover:bg-[#efe7d5] dark:hover:border-[#eab347]/70'
                }`}
              >
                <Pencil className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
                <span>Rename</span>
              </button>
              <button
                type="button"
                onClick={() => onSwitchToMenuAction({ type: 'share', id: f.id })}
                className="flex flex-col items-center gap-1 rounded-md border border-[#23201b]/20 bg-[#fbf8f2] px-2 py-2 text-[11px] font-semibold text-[#181715] transition hover:border-[#8f5b06] hover:bg-[#efe7d5] dark:border-[#2e323b] dark:bg-[#14161a] dark:text-[#f0ece2] dark:hover:border-[#eab347]/70"
              >
                <Share2 className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
                <span>Share</span>
              </button>
              <button
                type="button"
                onClick={() => onSwitchToMenuAction({ type: 'menu', id: f.id })}
                className="flex flex-col items-center gap-1 rounded-md border border-[#23201b]/20 bg-[#fbf8f2] px-2 py-2 text-[11px] font-semibold text-[#181715] transition hover:border-[#8f5b06] hover:bg-[#efe7d5] dark:border-[#2e323b] dark:bg-[#14161a] dark:text-[#f0ece2] dark:hover:border-[#eab347]/70"
              >
                <MoreHorizontal className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
                <span>More</span>
              </button>
            </div>

            {isBuiltIn ? (
              <div className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-md border border-[#8f5b06]/30 bg-[#f4e8ca]/60 px-3 py-2 text-xs font-semibold text-[#754904] dark:border-[#eab347]/30 dark:bg-[#272011] dark:text-[#f4c96b]">
                <Lock className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {isReadOnly
                    ? 'Locked built-in file — cannot be deleted, renamed, or edited'
                    : 'Locked file — cannot be deleted'}
                </span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onDeleteFile(f.id)}
                className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-md border border-[#8f2d24]/45 bg-[#fbf4f3] px-3 py-2 text-xs font-semibold text-[#8f251c] transition hover:bg-[#f5e0dd] dark:border-[#e07a70]/35 dark:bg-[#231514] dark:text-[#f2a8a0] dark:hover:bg-[#331a18]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete file</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (modal.type === 'menu') {
    const f = files.find((x) => x.id === modal.id);
    const isPortal = Boolean(f && isCombinedPortalFile(f));
    const isLocked = Boolean(f?.isBuiltIn);
    const isReadOnly = Boolean(f?.isReadOnly);
    const actions: Array<[string, () => void]> = [
      [isPortal ? 'Open website' : isReadOnly ? 'Open / View' : 'Open / Edit', () => onOpenFile(modal.id)],
      ...(f && isEditableTextFile(f) && !f.assetUrl
        ? ([
            [
              isReadOnly ? 'Open in Code Studio' : 'Edit in Code Studio',
              () => onOpenInCodeStudio(modal.id),
            ],
          ] as Array<[string, () => void]>)
        : []),
      ...(f && isTextFileCandidate(f) && onConvertTextFile
        ? ([
            [
              'Analyze & convert to code',
              () => onSwitchToMenuAction({ type: 'convert-txt', id: modal.id }),
            ],
          ] as Array<[string, () => void]>)
        : []),
      [isLocked ? 'Copy to folder' : 'Move to folder', () => onSwitchToMenuAction({ type: 'move', id: modal.id })],
      ...(!isReadOnly ? ([['Save', () => onSaveFile(modal.id)]] as Array<[string, () => void]>) : []),
      ...(!isReadOnly
        ? ([['Rename', () => onSwitchToMenuAction({ type: 'rename', id: modal.id })]] as Array<
            [string, () => void]
          >)
        : []),
      ['Download', () => onDownloadFile(modal.id)],
      ['Share', () => onSwitchToMenuAction({ type: 'share', id: modal.id })],
      ['Properties', () => onSwitchToMenuAction({ type: 'properties', id: modal.id })],
    ];
    return (
      <div className="fixed inset-0 z-50 bg-black/35" onClick={onClose}>
        <div
          className="ios-card absolute right-4 top-20 w-56 overflow-hidden sm:right-8"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="border-b ios-line bg-[#e6dfd0] px-3 py-2 font-mono text-[11px] font-semibold text-[#181715] dark:bg-[#14161a] dark:text-[#f0ece2]">
            <div className="truncate">{f?.file_name || 'File actions'}</div>
          </div>
          <div className="p-1.5">
            {actions.map(([label, handler]) => (
              <button
                key={label}
                type="button"
                onClick={handler}
                className="w-full rounded-md px-2.5 py-2 text-left text-xs font-medium text-[#181715] transition hover:bg-[#e6dfd0] dark:text-[#f0ece2] dark:hover:bg-[#252932]"
              >
                {label}
              </button>
            ))}
            <div className="ios-line mt-1 border-t pt-1">
              {isLocked ? (
                <div className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium text-[#754904] dark:text-[#f4c96b]">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>{isReadOnly ? 'Locked (read-only)' : 'Locked (cannot delete)'}</span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onDeleteFile(modal.id)}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs font-semibold text-[#a63026] transition hover:bg-[#b9382c]/10 dark:text-[#f08378] dark:hover:bg-[#e06358]/15"
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" />
                  <span>Delete</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (modal.type === 'share') {
    const f = files.find((x) => x.id === modal.id);
    const text = encodeURIComponent(
      `File: ${f?.file_name || 'file'} (${fmtSize(f?.file_size || 0)}) — shared from File Code Manager.`
    );
    const socialLinks = [
      ['WhatsApp', `https://wa.me/?text=${text}`],
      ['Telegram', `https://t.me/share/url?url=&text=${text}`],
      ['Facebook', `https://www.facebook.com/sharer/sharer.php?quote=${text}`],
      ['X', `https://twitter.com/intent/tweet?text=${text}`],
    ];
    return (
      <div
        className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4 backdrop-blur-[2px]"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="ios-card w-full max-w-md overflow-hidden">
          <div className="retro-chrome-bar">
            <div className="flex items-center gap-2">
              <span className="retro-pip-accent" />
              <span className="retro-pip" />
              <span className="retro-pip" />
              <span className="ml-1 font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                Share file
              </span>
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="rounded-md p-1 text-[#575147] transition hover:bg-[#d8cfc0] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#262a33] dark:hover:text-[#f0ece2]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="p-6">
            <div className="font-mono text-xs font-semibold text-[#8f5b06] dark:text-[#eab347]">
              Share file
            </div>
            <h2 className="mt-1 truncate font-display text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
              {f?.file_name || 'Share file'}
            </h2>
            <p className="mt-4 rounded-lg border border-[#23201b]/20 bg-[#efe9dc] p-3 text-xs leading-5 text-[#4a443b] dark:border-[#2e323b] dark:bg-[#131519] dark:text-[#b5afa2]">
              Files are stored only in this browser. Share via your device sheet or download a copy to attach.
            </p>
            <div className="mt-4 grid gap-2.5">
              <button
                type="button"
                onClick={() => onShareFileWithDevice(modal.id)}
                className="retro-btn-amber w-full px-4 py-2.5 text-sm"
              >
                Share file using this device
              </button>
              <button
                type="button"
                onClick={() => onDownloadFile(modal.id)}
                className="retro-btn-secondary w-full px-4 py-2 text-sm"
              >
                Download a copy to attach
              </button>
              <button
                type="button"
                onClick={() => onCopyFileDetails(modal.id)}
                className="retro-btn-secondary w-full px-4 py-2 text-sm"
              >
                Copy file details
              </button>
              <div className="mt-1 grid grid-cols-2 gap-2">
                {socialLinks.map(([name, href]) => (
                  <a
                    key={name}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="retro-btn-secondary px-3 py-2 text-xs"
                  >
                    {name}
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (modal.type === 'review-studio') {
    const f = files.find((x) => x.id === modal.id);
    if (!f) return null;
    return (
      <ReviewStudioModal
        file={f}
        onClose={onClose}
        onUpdateContent={onUpdateFileContent}
        onSaveFile={onSaveFile}
        onRenameFile={(id) => onSwitchToMenuAction({ type: 'rename', id })}
        onMoveFile={(id) => onSwitchToMenuAction({ type: 'move', id })}
        onDownloadFile={onDownloadFile}
        onOpenInCodeStudio={onOpenInCodeStudio}
        onConvertTextFile={
          onConvertTextFile
            ? (id) => onSwitchToMenuAction({ type: 'convert-txt', id })
            : undefined
        }
        onToast={onToast || (() => {})}
      />
    );
  }

  if (modal.type === 'web-studio') {
    const f = files.find((x) => x.id === modal.id);
    if (!f) return null;
    return (
      <WebStudioModal
        file={f}
        files={files}
        onClose={onClose}
        onUpdateContent={onUpdateFileContent}
        onSaveFile={onSaveFile}
        onRenameFile={(id) => onSwitchToMenuAction({ type: 'rename', id })}
        onMoveFile={(id) => onSwitchToMenuAction({ type: 'move', id })}
        onDownloadFile={onDownloadFile}
        onToast={onToast || (() => {})}
      />
    );
  }

  if (modal.type === 'document') {
    const f = files.find((x) => x.id === modal.id);
    const rawPdfSrc =
      modal.docType === 'pdf'
        ? f?.content?.startsWith('data:')
          ? f.content
          : f?.assetUrl || null
        : null;
    const pdfSrc = isSafePdfUrl(rawPdfSrc) ? resolveAssetUrl(rawPdfSrc) : null;
    const editable = Boolean(f && isEditableTextFile(f));
    const isReadOnly = Boolean(f?.isReadOnly);
    const isDirty = Boolean(f && editable && !isReadOnly && docText !== (f.content || ''));
    const lineCount = docText ? docText.split('\n').length : 0;

    return (
      <div className="fixed inset-0 z-50 flex flex-col bg-[#0a0b0e]/92 p-3 backdrop-blur-xs md:p-6">
        <div className="mx-auto flex h-full w-full max-w-6xl flex-col overflow-hidden rounded-lg border border-[#31353e] bg-[#16181d] shadow-[0_3px_0_#050608]">
          <div className="retro-chrome-bar-dark flex-wrap gap-3 px-4 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="hidden items-center gap-1.5 sm:flex">
                <span className="retro-pip-accent" />
                <span className="retro-pip" />
                <span className="retro-pip" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate font-mono text-sm font-semibold text-[#f0ece2]">
                    {f?.file_name || 'Document'}
                  </span>
                  {editable && (
                    <span
                      className={`font-mono text-[11px] font-medium ${
                        isReadOnly
                          ? 'text-[#f4c96b]'
                          : isDirty
                          ? 'text-[#f4c96b]'
                          : 'text-[#5cc2ae]'
                      }`}
                    >
                      · {isReadOnly ? 'Read-only' : isDirty ? 'Unsaved changes' : 'Saved'}
                    </span>
                  )}
                </div>
                {f && (
                  <div className="font-mono text-[11px] text-[#9b9588]">
                    {f.subject || 'Personal workspace'} · {fmtSize(f.file_size || 0)}
                  </div>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {f && editable && (
                <>
                  {isTextFileCandidate(f) && onConvertTextFile && (
                    <button
                      type="button"
                      onClick={() => onSwitchToMenuAction({ type: 'convert-txt', id: f.id })}
                      className="rounded-md border border-[#eab347]/60 bg-[#2a2212] px-3 py-1.5 text-xs font-semibold text-[#f4c96b] transition hover:bg-[#352b17]"
                    >
                      Convert to code
                    </button>
                  )}
                  {isCodeStudioFile(f) && (
                    <button
                      type="button"
                      onClick={() => onOpenInCodeStudio(f.id)}
                      className="rounded-md border border-[#353943] bg-[#202329] px-3 py-1.5 text-xs font-semibold text-[#f0ece2] transition hover:border-[#eab347]/70 hover:bg-[#282c34]"
                    >
                      Open in Code Studio
                    </button>
                  )}
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => onUpdateFileContent(f.id, docText)}
                      className="retro-btn-amber px-3.5 py-1.5 text-xs"
                    >
                      Save changes
                    </button>
                  )}
                </>
              )}
              {f && (
                <>
                  <button
                    type="button"
                    onClick={() => onSwitchToMenuAction({ type: 'move', id: f.id })}
                    className="rounded-md border border-[#353943] bg-[#202329] px-3 py-1.5 text-xs font-semibold text-[#f0ece2] transition hover:border-[#eab347]/70 hover:bg-[#282c34]"
                  >
                    {f.isBuiltIn ? 'Copy' : 'Move'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDownloadFile(f.id)}
                    className="rounded-md border border-[#353943] bg-[#202329] px-3 py-1.5 text-xs font-semibold text-[#f0ece2] transition hover:border-[#eab347]/70 hover:bg-[#282c34]"
                  >
                    Download
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-[#353943] bg-[#202329] px-3 py-1.5 text-xs font-semibold text-[#f0ece2] transition hover:border-[#eab347]/70 hover:bg-[#282c34]"
              >
                Close
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto p-3 md:p-5">
            {pdfSrc && f ? (
              <iframe
                title={f.file_name}
                src={pdfSrc}
                className="h-full min-h-[480px] w-full rounded-md border border-[#2a2e37] bg-[#f7f3ea]"
              />
            ) : f && editable ? (
              <div className="mx-auto flex h-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[#31353e] bg-[#0e1014]">
                <textarea
                  aria-label={`${isReadOnly ? 'View' : 'Edit'} ${f.file_name}`}
                  readOnly={isReadOnly}
                  value={isReadOnly ? f.content || '' : docText}
                  onChange={(e) => {
                    if (!isReadOnly) setDocText(e.target.value);
                  }}
                  placeholder="Start typing inside this file..."
                  className="retro-screen font-mono min-h-[420px] flex-1 resize-none p-6 text-sm leading-6 text-[#efe9db] caret-[#eab347] outline-none placeholder:text-[#6f6a60]"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2a2e37] bg-[#15171c] px-5 py-2.5 font-mono text-xs text-[#9b9588]">
                  <span>
                    {lineCount} {lineCount === 1 ? 'line' : 'lines'} · {docText.length} chars
                  </span>
                  <span>
                    {isReadOnly
                      ? 'Read-only built-in file — cannot be edited or overwritten'
                      : 'Edit above and click Save changes to update this file'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="mx-auto flex max-w-3xl flex-col rounded-lg border-[1.5px] border-[#23201b] bg-[#f7f3ea] p-8 text-[#181715] shadow-[3px_3px_0_rgba(0,0,0,0.45)]">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b ios-line pb-4">
                  <div>
                    <h2 className="font-display text-xl font-bold">{f?.file_name || 'Binary file'}</h2>
                    <p className="mt-1 font-mono text-xs text-[#575147]">
                      {f?.mime_type || 'Binary attachment'} · {fmtSize(f?.file_size || 0)}
                    </p>
                  </div>
                  {f && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => onDownloadFile(f.id)}
                        className="rounded-lg border-[1.5px] border-[#181715] bg-[#181715] px-4 py-2 text-xs font-bold text-[#f4c96b] shadow-[2px_2px_0_rgba(24,23,21,0.28)] transition hover:bg-[#282622]"
                      >
                        Download file
                      </button>
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() => {
                            const starter = extractedDocxText || `# ${f.file_name}\n\n`;
                            onUpdateFileContent(f.id, starter);
                            setDocText(starter);
                          }}
                          className="rounded-lg border-[1.5px] border-[#23201b] bg-[#fbf8f2] px-4 py-2 text-xs font-semibold text-[#181715] transition hover:bg-[#efe7d5]"
                        >
                          {extractedDocxText ? 'Convert extracted text to editable note' : 'Replace with editable text note'}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {extractedDocxText ? (
                  <article className="mt-5 max-h-[55vh] overflow-auto whitespace-pre-wrap rounded-lg border border-[#23201b]/20 bg-[#fbf8f2] p-6 text-sm leading-7 text-[#181715]">
                    {extractedDocxText}
                  </article>
                ) : (
                  <p className="mt-6 text-center text-xs leading-5 text-[#575147]">
                    This file contains binary data. Download a copy to open it locally, or convert it into an editable text note in this workspace.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (modal.type === 'image') {
    const f = files.find((x) => x.id === modal.id);
    return (
      <div
        className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0a0b0e]/92 p-4 backdrop-blur-xs"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[#31353e] bg-[#16181d] shadow-[0_3px_0_#050608]">
          <div className="retro-chrome-bar-dark px-4 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="retro-pip-accent" />
              <span className="retro-pip" />
              <span className="retro-pip" />
              <span className="ml-1 truncate font-mono text-xs font-semibold text-[#f0ece2]">
                {f?.file_name || 'Image'}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#353943] bg-[#202329] px-3 py-1 text-xs font-semibold text-[#f0ece2] transition hover:border-[#eab347]/70 hover:bg-[#282c34]"
            >
              Close
            </button>
          </div>
          <div className="grid flex-1 place-items-center overflow-auto bg-[#0e1014] p-4">
            {f?.content && (
              <img
                src={f.content}
                alt={f.file_name}
                referrerPolicy="no-referrer"
                className="max-h-[78vh] max-w-full rounded-md object-contain"
              />
            )}
          </div>
        </div>
      </div>
    );
  }

  if (modal.type === 'properties') {
    const f = files.find((x) => x.id === modal.id);
    if (!f) return null;
    const rows = [
      ['Name', f.file_name],
      ['Type', f.file_type.toUpperCase()],
      ['Language', f.language],
      ['Size', fmtSize(f.file_size || 0)],
      ['Subject / Folder', f.subject || 'Personal workspace'],
      ['Source device', f.source_device || 'Workspace Editor'],
      ['Created', formatTimestamp(f.created_at)],
      ['Modified', formatTimestamp(f.updated_at)],
      [
        'Protection',
        f.isReadOnly
          ? 'Locked · Built-in (read-only)'
          : f.isBuiltIn
          ? 'Locked · Built-in (cannot delete)'
          : 'Unlocked · Editable',
      ],
    ];
    return (
      <div
        className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4 backdrop-blur-[2px]"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="ios-card w-full max-w-md overflow-hidden">
          <div className="retro-chrome-bar">
            <div className="flex items-center gap-2">
              <span className="retro-pip-accent" />
              <span className="retro-pip" />
              <span className="retro-pip" />
              <span className="ml-1 font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                Inspector
              </span>
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="rounded-md p-1 text-[#575147] transition hover:bg-[#d8cfc0] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#262a33] dark:hover:text-[#f0ece2]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="p-6">
            <h2 className="font-display text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
              File properties
            </h2>
            <div className="mt-5 space-y-2.5 text-xs">
              {rows.map(([k, v]) => (
                <div
                  key={k}
                  className="flex justify-between gap-4 border-b ios-line pb-2"
                >
                  <span className="text-[#575147] dark:text-[#a39d91]">{k}</span>
                  <span className="break-all text-right font-mono font-medium text-[#181715] dark:text-[#f0ece2]">
                    {v}
                  </span>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="retro-btn-secondary mt-5 w-full py-2 text-xs"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (modal.type === 'save-options') {
    return (
      <div
        className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4 backdrop-blur-[2px]"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="ios-card w-full max-w-md overflow-hidden">
          <div className="retro-chrome-bar">
            <div className="flex items-center gap-2">
              <span className="retro-pip-accent" />
              <span className="retro-pip" />
              <span className="retro-pip" />
              <span className="ml-1 font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                Save destination
              </span>
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="rounded-md p-1 text-[#575147] transition hover:bg-[#d8cfc0] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#262a33] dark:hover:text-[#f0ece2]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="p-6">
            <div className="font-mono text-xs font-semibold text-[#8f5b06] dark:text-[#eab347]">
              Save your work
            </div>
            <h2 className="mt-1 font-display text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
              Choose a destination
            </h2>
            <div className="mt-5 space-y-2.5">
              <button
                type="button"
                disabled={activeFileIsReadOnly}
                onClick={() => {
                  if (activeFileIsReadOnly) return;
                  onSaveEditor();
                  onClose();
                }}
                className={`w-full rounded-lg border-[1.5px] border-[#23201b]/25 bg-[#fbf8f2] p-3.5 text-left transition dark:border-[#31353e] dark:bg-[#131519] ${
                  activeFileIsReadOnly
                    ? 'cursor-not-allowed opacity-55'
                    : 'hover:border-[#8f5b06] hover:bg-[#efe7d5] dark:hover:border-[#eab347]/70 dark:hover:bg-[#1e2128]'
                }`}
              >
                <div className="flex items-center gap-1.5 text-sm font-semibold text-[#181715] dark:text-[#f0ece2]">
                  {activeFileIsReadOnly && <Lock className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />}
                  <span>This workspace</span>
                </div>
                <div className="mt-0.5 text-xs text-[#575147] dark:text-[#a39d91]">
                  {activeFileIsReadOnly
                    ? 'Locked built-in files cannot be overwritten. Download a copy below.'
                    : 'Save to this browser’s local database.'}
                </div>
              </button>
              <button
                type="button"
                onClick={onSaveToDevice}
                className="w-full rounded-lg border-[1.5px] border-[#23201b]/25 bg-[#fbf8f2] p-3.5 text-left transition hover:border-[#8f5b06] hover:bg-[#efe7d5] dark:border-[#31353e] dark:bg-[#131519] dark:hover:border-[#eab347]/70 dark:hover:bg-[#1e2128]"
              >
                <div className="text-sm font-semibold text-[#181715] dark:text-[#f0ece2]">
                  Download to this device
                </div>
                <div className="mt-0.5 text-xs text-[#575147] dark:text-[#a39d91]">
                  Save a copy to your Downloads folder.
                </div>
              </button>
              <button
                type="button"
                onClick={onSaveToFolder}
                className="w-full rounded-lg border-[1.5px] border-[#23201b]/25 bg-[#fbf8f2] p-3.5 text-left transition hover:border-[#8f5b06] hover:bg-[#efe7d5] dark:border-[#31353e] dark:bg-[#131519] dark:hover:border-[#eab347]/70 dark:hover:bg-[#1e2128]"
              >
                <div className="text-sm font-semibold text-[#181715] dark:text-[#f0ece2]">
                  Choose a folder…
                </div>
                <div className="mt-0.5 text-xs text-[#575147] dark:text-[#a39d91]">
                  Uses the browser’s native file picker where supported.
                </div>
              </button>
              {onSaveToGoogleDrive && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSaveToGoogleDrive();
                  }}
                  className="w-full rounded-lg border-[1.5px] border-[#8f5b06]/40 bg-[#f4c96b]/15 p-3.5 text-left transition hover:border-[#8f5b06] hover:bg-[#f4c96b]/30 dark:border-[#eab347]/40 dark:bg-[#eab347]/10 dark:hover:border-[#eab347]"
                >
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-[#181715] dark:text-[#f0ece2]">
                    <HardDrive className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
                    <span>Save to Google Drive</span>
                  </div>
                  <div className="mt-0.5 text-xs text-[#575147] dark:text-[#a39d91]">
                    Upload this file directly to your Google Drive account.
                  </div>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (modal.type === 'verify-sensitive') {
    return (
      <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-[2px]">
        <form
          className="ios-card w-full max-w-md overflow-hidden"
          onSubmit={async (e) => {
            e.preventDefault();
            const err = await onVerifySensitive(sensitivePassword);
            if (err) setSensitiveError(err);
          }}
        >
          <div className="retro-chrome-bar">
            <div className="flex items-center gap-2">
              <span className="retro-pip-accent" />
              <span className="retro-pip" />
              <span className="retro-pip" />
              <span className="ml-1 font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                Security check
              </span>
            </div>
          </div>
          <div className="p-6">
            <h2 className="font-display text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
              Confirm it’s you
            </h2>
            <p className="mt-2 text-xs leading-5 text-[#575147] dark:text-[#a39d91]">
              Enter your local workspace password to {modal.actionLabel}.
            </p>
            <label className="mt-4 block text-xs font-semibold text-[#3f3a32] dark:text-[#cfc8bb]">
              Workspace password
              <input
                type="password"
                required
                autoFocus
                value={sensitivePassword}
                onChange={(e) => setSensitivePassword(e.target.value)}
                className="retro-input mt-1.5 w-full px-3 py-2 text-sm"
              />
            </label>
            {sensitiveError && (
              <div className="mt-2 text-xs font-medium text-[#a63026] dark:text-[#f08378]">
                {sensitiveError}
              </div>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={onCancelSensitive}
                className="retro-btn-secondary px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button type="submit" className="retro-btn-amber px-4 py-2 text-xs">
                Continue
              </button>
            </div>
          </div>
        </form>
      </div>
    );
  }

  if (modal.type === 'output') {
    return (
      <div
        className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4 backdrop-blur-[2px]"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="ios-card w-full max-w-2xl overflow-hidden">
          <div className="retro-chrome-bar">
            <div className="flex items-center gap-2">
              <span className="retro-pip-accent" />
              <span className="retro-pip" />
              <span className="retro-pip" />
              <span className="ml-1 font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                Console output
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="retro-btn-secondary px-2.5 py-1 text-xs"
            >
              Close
            </button>
          </div>
          <div className="p-5">
            <div className="font-mono text-xs font-semibold text-[#8f5b06] dark:text-[#eab347]">
              Run output
            </div>
            <h2 className="mt-1 font-display text-lg font-bold text-[#181715] dark:text-[#f0ece2]">
              JavaScript · Browser sandbox
            </h2>
            <pre className="retro-screen font-mono mt-4 max-h-[55vh] min-h-32 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-[#23201b] p-4 text-sm text-[#efe9db] dark:border-[#31353e]">
              {runOutput || '(no output)'}
            </pre>
          </div>
        </div>
      </div>
    );
  }

  if (modal.type === 'confirm') {
    return (
      <div className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4 backdrop-blur-[2px]">
        <div className="ios-card w-full max-w-sm overflow-hidden">
          <div className="retro-chrome-bar">
            <div className="flex items-center gap-2">
              <span className="retro-pip-accent" />
              <span className="retro-pip" />
              <span className="retro-pip" />
              <span className="ml-1 font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                Confirm action
              </span>
            </div>
          </div>
          <div className="p-6">
            <h2 className="font-display text-lg font-bold text-[#181715] dark:text-[#f0ece2]">
              {modal.title}
            </h2>
            <p className="mt-2 text-xs leading-5 text-[#575147] dark:text-[#a39d91]">
              {modal.message}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="retro-btn-secondary px-3.5 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={modal.onConfirm}
                className="inline-flex items-center justify-center rounded-lg border-[1.5px] border-[#181715] bg-[#b9382c] px-3.5 py-2 text-xs font-bold text-[#fbf8f2] shadow-[2px_2px_0_rgba(24,23,21,0.28)] transition hover:bg-[#9f2e24] dark:border-[#e06358] dark:shadow-[0_2px_0_#4a1410]"
              >
                {modal.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (modal.type === 'convert-txt') {
    const f = files.find((x) => x.id === modal.id);
    if (!f) return null;
    const analysis = analyzeTextAsCode(f.content || '', f.file_name);
    const isReadOnly = Boolean(f.isReadOnly);
    const targetSpec = getLanguageSpec(convertLang);
    const runnable = isLanguageRunnable(convertLang);
    const canSubmit = Boolean(convertName.trim() && onConvertTextFile);
    const submitConversion = (runAfter: boolean) => {
      if (!canSubmit || !onConvertTextFile) return;
      onConvertTextFile(f.id, {
        targetLanguage: convertLang,
        targetName: convertName.trim(),
        createCopy: isReadOnly ? true : convertCopy,
        runAfter,
        stdin: convertStdin,
      });
    };

    return (
      <div
        className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/55 p-4 backdrop-blur-[2px]"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="ios-card w-full max-w-lg overflow-hidden">
          <div className="retro-chrome-bar">
            <div className="flex items-center gap-2">
              <span className="retro-pip-accent" />
              <span className="retro-pip" />
              <span className="retro-pip" />
              <span className="ml-1 font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                Code analyzer &amp; converter
              </span>
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="rounded-md p-1 text-[#575147] transition hover:bg-[#d8cfc0] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#262a33] dark:hover:text-[#f0ece2]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="space-y-4 p-6">
            <div>
              <div className="font-mono text-xs font-semibold text-[#8f5b06] dark:text-[#eab347]">
                Convert .txt to code
              </div>
              <h2 className="mt-1 truncate font-display text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
                {f.file_name}
              </h2>
              <div className="mt-0.5 font-mono text-[11px] text-[#575147] dark:text-[#a39d91]">
                {f.subject || 'Personal workspace'} · {fmtSize(f.file_size || 0)}
              </div>
            </div>

            <div className="rounded-lg border border-[#23201b]/20 bg-[#efe9dc] p-3.5 text-xs dark:border-[#2e323b] dark:bg-[#131519]">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold text-[#181715] dark:text-[#f0ece2]">
                  {analysis.language !== 'plaintext'
                    ? `Detected: ${analysis.label} (.${analysis.extension})`
                    : 'No specific programming language detected'}
                </span>
                <span className="font-mono text-[11px] capitalize text-[#754904] dark:text-[#f4c96b]">
                  {analysis.confidence} match
                </span>
              </div>
              <p className="mt-1 text-[#4a443b] dark:text-[#b5afa2]">
                {analysis.reasons.join(' · ')}
              </p>
              <div className="mt-2 font-mono text-[11px] text-[#575147] dark:text-[#a39d91]">
                Runtime: {targetSpec.runtimeLabel}
              </div>
              {analysis.needsInput && (
                <div className="mt-1.5 font-mono text-[11px] text-[#754904] dark:text-[#f4c96b]">
                  Reads {analysis.inputCount} user{' '}
                  {analysis.inputCount === 1 ? 'input' : 'inputs'}
                  {analysis.inputPrompts.length > 0
                    ? ` (${analysis.inputPrompts.slice(0, 3).join(', ')}${
                        analysis.inputPrompts.length > 3 ? '…' : ''
                      })`
                    : ''}
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-[#3f3a32] dark:text-[#cfc8bb]">
                Target language
                <select
                  value={convertLang}
                  onChange={(e) => {
                    const nextLang = e.target.value;
                    setConvertLang(nextLang);
                    setConvertName(buildConvertedFileName(f.file_name, nextLang));
                  }}
                  className="retro-input mt-1.5 w-full px-3 py-2 text-xs font-medium"
                >
                  {FILE_KIND_OPTIONS.filter(([id]) => id !== 'plaintext').map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs font-semibold text-[#3f3a32] dark:text-[#cfc8bb]">
                New file name
                <input
                  value={convertName}
                  maxLength={180}
                  onChange={(e) => setConvertName(e.target.value)}
                  className="retro-input font-mono mt-1.5 w-full px-3 py-2 text-xs"
                />
              </label>
            </div>

            {isReadOnly ? (
              <div className="flex items-center gap-2 rounded-lg border border-[#8f5b06]/30 bg-[#f4e8ca]/60 px-3 py-2 text-xs text-[#4b2f00] dark:border-[#eab347]/30 dark:bg-[#272011] dark:text-[#f4d48c]">
                <Lock className="h-3.5 w-3.5 shrink-0" />
                <span>
                  This built-in file is locked read-only. Converting saves a new editable copy and leaves the original untouched.
                </span>
              </div>
            ) : (
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#3f3a32] dark:text-[#cfc8bb]">
                <input
                  type="checkbox"
                  checked={convertCopy}
                  onChange={(e) => setConvertCopy(e.target.checked)}
                  className="h-4 w-4 rounded border-[#23201b]/40 accent-[#8f5b06] dark:accent-[#eab347]"
                />
                <span>Keep original {f.file_name} and save as a new copy</span>
              </label>
            )}

            {analysis.needsInput && runnable && isServerRunnableLanguage(convertLang) && (
              <label className="block text-xs font-semibold text-[#3f3a32] dark:text-[#cfc8bb]">
                Program input (optional, one value per line)
                <textarea
                  rows={Math.min(4, Math.max(2, analysis.inputCount))}
                  value={convertStdin}
                  onChange={(e) => setConvertStdin(e.target.value)}
                  placeholder={
                    analysis.inputPrompts.length > 0
                      ? analysis.inputPrompts.map((_, i) => `Value ${i + 1}`).join('\n')
                      : 'Enter input values for Convert & Run...'
                  }
                  className="retro-input font-mono mt-1.5 w-full px-3 py-2 text-xs"
                />
              </label>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 border-t ios-line pt-4">
              <button
                type="button"
                onClick={onClose}
                className="retro-btn-secondary px-3.5 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!canSubmit}
                onClick={() => submitConversion(false)}
                className="retro-btn-amber px-4 py-2 text-xs disabled:opacity-50"
              >
                <FileCode2 className="h-3.5 w-3.5" />
                <span>Convert &amp; Open</span>
              </button>
              {runnable && (
                <button
                  type="button"
                  disabled={!canSubmit}
                  onClick={() => submitConversion(true)}
                  className="retro-btn-primary px-4 py-2 text-xs disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Convert &amp; Run</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (modal.type === 'credits') {
    return (
      <div
        className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/55 p-4 backdrop-blur-[2px]"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="ios-card relative w-full max-w-3xl overflow-hidden">
          <div className="retro-chrome-bar">
            <div className="flex items-center gap-2">
              <span className="retro-pip-accent" />
              <span className="retro-pip" />
              <span className="retro-pip" />
              <span className="ml-1 font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                Credits · Group 4
              </span>
            </div>
            <button
              type="button"
              aria-label="Close credits"
              onClick={onClose}
              className="rounded-md p-1 text-[#575147] transition hover:bg-[#d8cfc0] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#262a33] dark:hover:text-[#f0ece2]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="p-6">
            <TeamCreditsSection />
            <div className="mt-6 flex justify-end border-t ios-line pt-4">
              <button
                type="button"
                onClick={onClose}
                className="retro-btn-primary px-5 py-2 text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
