import React, { useEffect, useState } from 'react';
import {
  Code2,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  FolderInput,
  Lock,
  Save,
  X,
} from 'lucide-react';
import { isTextFileCandidate } from '../utils/codeAnalyzer';
import { fmtSize } from '../utils/fileHelpers';
import { isSafePdfUrl, resolveAssetUrl } from '../utils/workspaceRecovery';
import type { WorkspaceFile } from '../types/workspace';

interface ReviewStudioModalProps {
  file: WorkspaceFile;
  onClose: () => void;
  onUpdateContent: (id: number, content: string) => void;
  onSaveFile?: (id: number) => void;
  onRenameFile: (id: number) => void;
  onMoveFile: (id: number) => void;
  onDownloadFile: (id: number) => void;
  onOpenInCodeStudio?: (id: number) => void;
  onConvertTextFile?: (id: number) => void;
  onToast: (msg: string) => void;
}

export function ReviewStudioModal({
  file,
  onClose,
  onUpdateContent,
  onRenameFile,
  onMoveFile,
  onDownloadFile,
  onConvertTextFile,
  onToast,
}: ReviewStudioModalProps) {
  const [content, setContent] = useState(file.content || '');
  const [activeTab, setActiveTab] = useState<'preview' | 'edit'>('preview');
  const [pdfViewMode, setPdfViewMode] = useState<'pdf' | 'text'>('pdf');
  const [pdfAvailable, setPdfAvailable] = useState<'checking' | 'ready' | 'fallback'>('checking');

  useEffect(() => {
    setContent(file.content || '');
    setActiveTab('preview');
    setPdfViewMode('pdf');
  }, [file.id]);

  useEffect(() => {
    setContent(file.content || '');
  }, [file.content]);

  const isReadOnly = Boolean(file.isReadOnly);
  const effectiveTab = isReadOnly ? 'preview' : activeTab;
  const canConvertTxt = isTextFileCandidate(file);
  const isDirty = !isReadOnly && content !== (file.content || '');
  const isPdf = file.file_type === 'pdf';
  const rawPdfSrc = isPdf
    ? file.content?.startsWith('data:')
      ? file.content
      : file.assetUrl || null
    : null;
  const pdfSrc = isSafePdfUrl(rawPdfSrc) ? resolveAssetUrl(rawPdfSrc) : null;
  const isBinaryDataUrl = Boolean(file.content?.startsWith('data:'));

  useEffect(() => {
    if (!pdfSrc) {
      setPdfAvailable('fallback');
      return;
    }
    if (pdfSrc.startsWith('data:')) {
      setPdfAvailable('ready');
      return;
    }
    const controller = new AbortController();
    setPdfAvailable('checking');
    const verifyPdf = async () => {
      try {
        let resp = await fetch(pdfSrc, { method: 'HEAD', signal: controller.signal });
        if (resp.status === 405 || resp.status === 501) {
          resp = await fetch(pdfSrc, {
            method: 'GET',
            headers: { Range: 'bytes=0-3' },
            signal: controller.signal,
          });
        }
        const ct = (resp.headers.get('content-type') || '').toLowerCase();
        if (!resp.ok || ct.includes('text/html')) {
          setPdfAvailable('fallback');
        } else {
          setPdfAvailable('ready');
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        setPdfAvailable('fallback');
      }
    };
    void verifyPdf();
    return () => controller.abort();
  }, [file.id, pdfSrc]);

  const handleSave = () => {
    if (isReadOnly) {
      onToast(`"${file.file_name}" is a locked built-in file and cannot be changed or updated.`);
      return;
    }
    onUpdateContent(file.id, content);
    onToast('Review Studio changes saved.');
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0a0b0e]/92 p-3 backdrop-blur-xs sm:p-5 md:p-6">
      {/* Header */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#30343d] bg-[#16181d] px-4 py-3 shadow-[0_3px_0_#060709,inset_0_1px_0_rgba(255,255,255,0.05)] sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-md border border-[#eab347]/50 bg-[#2a2212] text-[#eab347]">
            <FileText className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h2 className="truncate font-display text-base font-bold text-[#f2eee4] sm:text-lg">
                {file.file_name}
              </h2>
              <span className="inline-flex items-center gap-1 whitespace-nowrap font-mono text-xs font-medium text-[#eab347]">
                {isReadOnly && <Lock className="h-3 w-3" />}
                <span>
                  Review Studio{isReadOnly ? ' · Read-only' : isDirty ? ' · Unsaved' : ''}
                </span>
              </span>
            </div>
            <div className="mt-0.5 truncate font-mono text-[11px] text-[#a39d91]">
              {file.subject || 'Personal workspace'} · {fmtSize(file.file_size || 0)} · Modified{' '}
              {new Date(file.updated_at || Date.now()).toLocaleString()}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border border-[#2a2e37] bg-[#0f1115] p-1">
            <button
              type="button"
              onClick={() => setActiveTab('preview')}
              className={`shrink-0 whitespace-nowrap rounded-sm px-3 py-1.5 text-xs font-semibold transition ${
                effectiveTab === 'preview'
                  ? 'bg-[#eab347] text-[#141311]'
                  : 'text-[#a39d91] hover:text-[#f2eee4]'
              }`}
            >
              Document Preview
            </button>
            {!isReadOnly && (
              <button
                type="button"
                onClick={() => setActiveTab('edit')}
                className={`shrink-0 whitespace-nowrap rounded-sm px-3 py-1.5 text-xs font-semibold transition ${
                  effectiveTab === 'edit'
                    ? 'bg-[#eab347] text-[#141311]'
                    : 'text-[#a39d91] hover:text-[#f2eee4]'
                }`}
              >
                Edit &amp; Notes
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-l border-[#2a2e37] pl-2">
            {pdfSrc && (
              <a
                href={pdfSrc}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#323640] bg-[#202329] px-3 py-2 text-xs font-semibold text-[#e6e1d6] shadow-[0_2px_0_#08090b] transition hover:border-[#eab347]/60 hover:bg-[#272b33]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Open PDF</span>
              </a>
            )}
            {canConvertTxt && onConvertTextFile && (
              <button
                type="button"
                onClick={() => onConvertTextFile(file.id)}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#eab347]/60 bg-[#2a2212] px-3 py-2 text-xs font-semibold text-[#f4c96b] shadow-[0_2px_0_#08090b] transition hover:bg-[#352b17]"
              >
                <Code2 className="h-3.5 w-3.5" />
                <span>Convert to code</span>
              </button>
            )}
            {!isReadOnly && (
              <button
                type="button"
                onClick={handleSave}
                disabled={isBinaryDataUrl}
                className="retro-btn-amber px-3.5 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Save</span>
              </button>
            )}
            {!isReadOnly && (
              <button
                type="button"
                onClick={() => onRenameFile(file.id)}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#323640] bg-[#202329] px-3 py-2 text-xs font-semibold text-[#e6e1d6] shadow-[0_2px_0_#08090b] transition hover:border-[#eab347]/60 hover:bg-[#272b33]"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>Rename</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onMoveFile(file.id)}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#323640] bg-[#202329] px-3 py-2 text-xs font-semibold text-[#e6e1d6] shadow-[0_2px_0_#08090b] transition hover:border-[#eab347]/60 hover:bg-[#272b33]"
            >
              <FolderInput className="h-3.5 w-3.5" />
              <span>{file.isBuiltIn ? 'Copy' : 'Move'}</span>
            </button>
            <button
              type="button"
              onClick={() => onDownloadFile(file.id)}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#323640] bg-[#202329] px-3 py-2 text-xs font-semibold text-[#e6e1d6] shadow-[0_2px_0_#08090b] transition hover:border-[#eab347]/60 hover:bg-[#272b33]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Review Studio"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-[#323640] bg-[#202329] text-[#c7c1b6] transition hover:border-[#eab347]/60 hover:bg-[#272b33] hover:text-[#f2eee4]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Studio Area */}
      <div className="flex-1 overflow-hidden rounded-lg border border-[#30343d] bg-[#131519] shadow-[0_4px_0_#060709]">
        {effectiveTab === 'preview' ? (
          <div className="flex h-full flex-col">
            <div className="retro-chrome-bar-dark gap-2 text-xs text-[#a39d91]">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  <span className="retro-pip-accent" />
                  <span className="retro-pip" />
                  <span className="retro-pip" />
                </div>
                <span className="truncate font-mono text-[11px]">
                  {pdfSrc ? `PDF Reader · ${file.file_name}` : `Document Viewer · ${file.file_name}`}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2.5">
                {pdfSrc && content.trim() && !isBinaryDataUrl && (
                  <div className="flex rounded-sm border border-[#2a2e37] bg-[#0f1115] p-0.5">
                    <button
                      type="button"
                      onClick={() => setPdfViewMode('pdf')}
                      className={`rounded-[2px] px-2 py-0.5 font-mono text-[10px] font-semibold transition ${
                        pdfViewMode === 'pdf'
                          ? 'bg-[#eab347] text-[#141311]'
                          : 'text-[#a39d91] hover:text-[#f2eee4]'
                      }`}
                    >
                      PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => setPdfViewMode('text')}
                      className={`rounded-[2px] px-2 py-0.5 font-mono text-[10px] font-semibold transition ${
                        pdfViewMode === 'text'
                          ? 'bg-[#eab347] text-[#141311]'
                          : 'text-[#a39d91] hover:text-[#f2eee4]'
                      }`}
                    >
                      Text
                    </button>
                  </div>
                )}
                <span className="font-mono text-[11px]">{fmtSize(file.file_size || 0)}</span>
              </div>
            </div>
            {pdfSrc && pdfViewMode === 'pdf' && pdfAvailable === 'ready' ? (
              <iframe
                title={file.file_name}
                src={pdfSrc}
                className="h-full w-full flex-1 border-0 bg-white"
              />
            ) : pdfSrc && pdfViewMode === 'pdf' && pdfAvailable === 'checking' ? (
              <div className="retro-screen grid flex-1 place-content-center p-6 font-mono text-xs text-[#a39d91]">
                Loading PDF preview…
              </div>
            ) : (
              <div className="flex flex-1 flex-col overflow-hidden">
                {pdfSrc && pdfAvailable === 'fallback' && pdfViewMode === 'pdf' && (
                  <div className="border-b border-[#3a311d] bg-[#241e10] px-5 py-2 font-mono text-[11px] text-[#f2c975]">
                    Inline PDF preview is unavailable on this host. Showing the bundled document text below — use Open PDF or Download above if needed.
                  </div>
                )}
                <div className="retro-screen flex-1 overflow-y-auto whitespace-pre-wrap p-6 font-mono text-sm leading-7 text-[#f0eadc]">
                  {(!isBinaryDataUrl && content) ||
                    (isReadOnly
                      ? 'No text content available. Use Open PDF or Download above.'
                      : 'No text content available. Use Open PDF or Download above, or switch to Edit & Notes to add notes.')}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="flex h-full flex-col">
            <div className="retro-chrome-bar-dark flex-wrap text-xs text-[#a39d91]">
              <div className="flex items-center gap-2.5">
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  <span className="retro-pip-accent" />
                  <span className="retro-pip" />
                  <span className="retro-pip" />
                </div>
                <span className="font-mono text-[11px]">
                  {file.assetUrl
                    ? 'Extracted text & study notes (original PDF preview stays intact)'
                    : 'Document notes & content'}
                </span>
              </div>
              <span className="font-mono text-[11px]">{content.length} characters</span>
            </div>
            {isBinaryDataUrl ? (
              <div className="retro-screen grid flex-1 place-content-center p-8 text-center">
                <p className="text-sm font-medium text-[#f0eadc]">
                  This uploaded file is stored as binary PDF/document data.
                </p>
                <p className="mt-1.5 text-xs text-[#a39d91]">
                  View it in Document Preview or download a copy to edit it in an external editor.
                </p>
              </div>
            ) : (
              <>
                <textarea
                  aria-label={`Notes for ${file.file_name}`}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Type document notes, summaries, or structured contents here..."
                  className="retro-screen font-mono flex-1 resize-none border-0 p-5 text-sm leading-6 text-[#f0eadc] caret-[#eab347] outline-none sm:p-6"
                />
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#2a2e37] bg-[#15171c] px-5 py-3">
                  <span className="font-mono text-[11px] text-[#a39d91]">
                    Changes save directly to your workspace database and cloud sync when signed in.
                  </span>
                  <button
                    type="button"
                    onClick={handleSave}
                    className="retro-btn-amber px-5 py-2 text-xs"
                  >
                    Save Changes
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
