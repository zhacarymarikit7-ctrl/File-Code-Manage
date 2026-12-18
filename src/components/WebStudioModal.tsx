import React, { useEffect, useMemo, useState } from 'react';
import {
  Code2,
  Download,
  Edit3,
  FolderInput,
  Globe,
  Layers,
  Lock,
  Monitor,
  Play,
  Plus,
  Save,
  Smartphone,
  Tablet,
  X,
} from 'lucide-react';
import { fmtSize } from '../utils/fileHelpers';
import {
  combinePortalHtml,
  findMatchingCssFile,
  splitPortalHtml,
  stripStylesheetLink,
} from '../utils/it111Portals';
import type { WorkspaceFile } from '../types/workspace';

interface WebStudioModalProps {
  file: WorkspaceFile;
  files: WorkspaceFile[];
  onClose: () => void;
  onUpdateContent: (id: number, content: string) => void;
  onSaveFile?: (id: number) => void;
  onRenameFile: (id: number) => void;
  onMoveFile: (id: number) => void;
  onDownloadFile: (id: number) => void;
  onToast: (msg: string) => void;
}

type ViewportSize = 'desktop' | 'tablet' | 'mobile';

const VIEWPORT_WIDTH: Record<ViewportSize, string> = {
  desktop: 'w-full',
  tablet: 'w-[768px] max-w-full',
  mobile: 'w-[390px] max-w-full',
};

function insertBeforeBodyClose(html: string, snippet: string): string {
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, `${snippet}\n</body>`);
  }
  return `${html}\n${snippet}`;
}

export function WebStudioModal({
  file,
  files,
  onClose,
  onUpdateContent,
  onRenameFile,
  onMoveFile,
  onDownloadFile,
  onToast,
}: WebStudioModalProps) {
  const isReadOnly = Boolean(file.isReadOnly);
  const initialSplit = useMemo(() => splitPortalHtml(file.content || ''), [file.id, file.content]);
  const linkedCssFile = useMemo(
    () =>
      initialSplit.hasEmbeddedPortalCss
        ? undefined
        : findMatchingCssFile(file, files, initialSplit.html),
    [file, files, initialSplit.hasEmbeddedPortalCss, initialSplit.html]
  );

  const [htmlContent, setHtmlContent] = useState(initialSplit.html);
  const [cssContent, setCssContent] = useState(
    initialSplit.css || linkedCssFile?.content || '/* CSS Stylesheet */\nbody {\n  font-family: Arial, sans-serif;\n}'
  );
  const [useEmbeddedCss, setUseEmbeddedCss] = useState(
    initialSplit.hasEmbeddedPortalCss || !linkedCssFile
  );
  const [activeTab, setActiveTab] = useState<'preview' | 'html' | 'css'>('preview');
  const [viewport, setViewport] = useState<ViewportSize>('desktop');

  useEffect(() => {
    const parsed = splitPortalHtml(file.content || '');
    const matched = parsed.hasEmbeddedPortalCss
      ? undefined
      : findMatchingCssFile(file, files, parsed.html);
    setHtmlContent(parsed.html);
    setCssContent(
      parsed.css ||
        matched?.content ||
        '/* CSS Stylesheet */\nbody {\n  font-family: Arial, sans-serif;\n}'
    );
    setUseEmbeddedCss(parsed.hasEmbeddedPortalCss || !matched);
    // Sync only when switching to a different file or when the saved file content changes externally.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id, file.content, linkedCssFile?.id]);

  const previewSrcDoc = useMemo(
    () => combinePortalHtml(htmlContent, cssContent),
    [htmlContent, cssContent]
  );

  const isDirty = useMemo(() => {
    if (isReadOnly) return false;
    if (useEmbeddedCss) {
      return previewSrcDoc !== (file.content || '');
    }
    const htmlChanged = htmlContent !== initialSplit.html;
    const cssChanged = linkedCssFile ? cssContent !== (linkedCssFile.content || '') : false;
    return htmlChanged || cssChanged;
  }, [
    isReadOnly,
    useEmbeddedCss,
    previewSrcDoc,
    file.content,
    htmlContent,
    initialSplit.html,
    linkedCssFile,
    cssContent,
  ]);

  const handleSave = () => {
    if (file.isReadOnly) {
      onToast(`"${file.file_name}" is a locked built-in file and cannot be changed or updated.`);
      return;
    }
    if (useEmbeddedCss || !linkedCssFile) {
      const combined = combinePortalHtml(htmlContent, cssContent);
      onUpdateContent(file.id, combined);
      onToast('Portal website saved with embedded HTML and CSS.');
      return;
    }
    onUpdateContent(file.id, htmlContent);
    onUpdateContent(linkedCssFile.id, cssContent);
    onToast(`Saved ${file.file_name} and ${linkedCssFile.file_name}.`);
  };

  const handleCombineIntoPortal = () => {
    if (file.isReadOnly) {
      onToast(`"${file.file_name}" is a locked built-in file and cannot be changed or updated.`);
      return;
    }
    const cleanedHtml = linkedCssFile
      ? stripStylesheetLink(htmlContent, linkedCssFile.file_name)
      : htmlContent;
    const combined = combinePortalHtml(cleanedHtml, cssContent);
    setHtmlContent(cleanedHtml);
    setUseEmbeddedCss(true);
    onUpdateContent(file.id, combined);
    onToast(
      `Combined ${linkedCssFile?.file_name || 'CSS'} into ${file.file_name} as a standalone portal.`
    );
  };

  const handleAddFeatureTemplate = (type: 'card' | 'gallery' | 'nav' | 'footer') => {
    if (isReadOnly) return;
    let snippet = '';
    if (type === 'card') {
      snippet =
        '\n<section class="ws-card" style="background:#fff;color:#1f2026;border:1px solid #dcdcdc;border-radius:8px;padding:20px;margin:20px auto;max-width:800px;">\n  <h3>Feature Section</h3>\n  <p>Edit this content inside Web Studio to customize your webpage.</p>\n</section>';
    } else if (type === 'gallery') {
      snippet =
        '\n<section class="ws-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px;margin:20px auto;max-width:800px;">\n  <div style="background:#f4f4f4;color:#222;border:1px solid #dcdcdc;border-radius:8px;padding:24px;text-align:center;">\n    <h4>Highlight 1</h4>\n    <p>Add a caption or image here.</p>\n  </div>\n  <div style="background:#f4f4f4;color:#222;border:1px solid #dcdcdc;border-radius:8px;padding:24px;text-align:center;">\n    <h4>Highlight 2</h4>\n    <p>Add a caption or image here.</p>\n  </div>\n</section>';
    } else if (type === 'nav') {
      snippet =
        '\n<nav style="background:#1a1a1a;color:#fff;padding:14px 20px;border-radius:8px;margin-bottom:20px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">\n  <strong>Portal Navigation</strong>\n  <div style="display:flex;gap:16px;"><a href="#home" style="color:#fff;text-decoration:none;">Home</a><a href="#about" style="color:#fff;text-decoration:none;">About</a></div>\n</nav>';
    } else if (type === 'footer') {
      snippet =
        '\n<footer style="text-align:center;font-size:0.85rem;color:#666;border-top:1px solid #dcdcdc;padding-top:20px;margin-top:30px;">\n  <p>IT111 Website Portal · Edited in Web Studio</p>\n</footer>';
    }
    setHtmlContent((prev) => insertBeforeBodyClose(prev, snippet));
    onToast(`Added ${type} block to HTML.`);
  };

  const cssLabel = useEmbeddedCss
    ? file.linkedCssName
      ? `Embedded (${file.linkedCssName})`
      : 'Embedded portal stylesheet'
    : linkedCssFile?.file_name || 'style.css';

  const headingTitle = file.portalTitle || file.file_name;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0a0b0e]/92 p-3 backdrop-blur-xs sm:p-5 md:p-6">
      {/* Header */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#30343d] bg-[#16181d] px-4 py-3 shadow-[0_3px_0_#060709,inset_0_1px_0_rgba(255,255,255,0.05)] sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-md border border-[#eab347]/50 bg-[#2a2212] text-[#eab347]">
            <Globe className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h2 className="truncate font-display text-base font-bold text-[#f2eee4] sm:text-lg">
                {headingTitle}
              </h2>
              <span className="inline-flex items-center gap-1 whitespace-nowrap font-mono text-xs font-medium text-[#eab347]">
                {isReadOnly && <Lock className="h-3 w-3" />}
                <span>Web Studio{isReadOnly ? ' · Read-only' : isDirty ? ' · Unsaved' : ''}</span>
              </span>
            </div>
            <div className="mt-0.5 truncate font-mono text-[11px] text-[#a39d91]">
              {file.file_name} · {file.subject || 'Personal workspace'} · {cssLabel}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border border-[#2a2e37] bg-[#0f1115] p-1">
            <button
              type="button"
              onClick={() => setActiveTab('preview')}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'preview'
                  ? 'bg-[#eab347] text-[#141311]'
                  : 'text-[#a39d91] hover:text-[#f2eee4]'
              }`}
            >
              <Play className="h-3.5 w-3.5" />
              <span>Live Preview</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('html')}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'html'
                  ? 'bg-[#eab347] text-[#141311]'
                  : 'text-[#a39d91] hover:text-[#f2eee4]'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              <span>HTML</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('css')}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'css'
                  ? 'bg-[#eab347] text-[#141311]'
                  : 'text-[#a39d91] hover:text-[#f2eee4]'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              <span>CSS</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-l border-[#2a2e37] pl-2">
            {!isReadOnly && linkedCssFile && !useEmbeddedCss && (
              <button
                type="button"
                onClick={handleCombineIntoPortal}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#eab347]/50 bg-[#2a2212] px-3 py-2 text-xs font-semibold text-[#f4c96b] transition hover:bg-[#382d16]"
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Combine CSS into Portal</span>
              </button>
            )}
            {!isReadOnly && (
              <button
                type="button"
                onClick={handleSave}
                className="retro-btn-amber px-3.5 py-2 text-xs"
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
              aria-label="Close Web Studio"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-[#323640] bg-[#202329] text-[#c7c1b6] transition hover:border-[#eab347]/60 hover:bg-[#272b33] hover:text-[#f2eee4]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Add Feature Toolbar (HTML tab) */}
      {activeTab === 'html' && !isReadOnly && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-[#2c3039] bg-[#16181d] px-4 py-2 text-xs text-[#d7d2c7]">
          <span className="font-mono text-[11px] font-semibold text-[#eab347]">Insert block:</span>
          <button
            type="button"
            onClick={() => handleAddFeatureTemplate('nav')}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#323640] bg-[#202329] px-2.5 py-1 transition hover:border-[#eab347]/60 hover:bg-[#272b33]"
          >
            <Plus className="h-3 w-3" /> Navigation
          </button>
          <button
            type="button"
            onClick={() => handleAddFeatureTemplate('card')}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#323640] bg-[#202329] px-2.5 py-1 transition hover:border-[#eab347]/60 hover:bg-[#272b33]"
          >
            <Plus className="h-3 w-3" /> Content card
          </button>
          <button
            type="button"
            onClick={() => handleAddFeatureTemplate('gallery')}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#323640] bg-[#202329] px-2.5 py-1 transition hover:border-[#eab347]/60 hover:bg-[#272b33]"
          >
            <Plus className="h-3 w-3" /> 2-column grid
          </button>
          <button
            type="button"
            onClick={() => handleAddFeatureTemplate('footer')}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#323640] bg-[#202329] px-2.5 py-1 transition hover:border-[#eab347]/60 hover:bg-[#272b33]"
          >
            <Plus className="h-3 w-3" /> Footer
          </button>
        </div>
      )}

      {/* Workspace Area */}
      <div className="flex-1 overflow-hidden rounded-lg border border-[#30343d] bg-[#131519] shadow-[0_4px_0_#060709]">
        {activeTab === 'preview' ? (
          <div className="flex h-full flex-col">
            <div className="retro-chrome-bar-dark flex-wrap text-xs text-[#a39d91]">
              <div className="flex items-center gap-2.5">
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  <span className="retro-pip-accent" />
                  <span className="retro-pip" />
                  <span className="retro-pip" />
                </div>
                <span className="font-mono text-[11px]">Live rendered website · HTML &amp; CSS combined</span>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1 rounded-md border border-[#2a2e37] bg-[#0e1014] p-0.5">
                  <button
                    type="button"
                    onClick={() => setViewport('desktop')}
                    aria-label="Desktop preview width"
                    title="Desktop"
                    className={`rounded-sm p-1.5 transition ${
                      viewport === 'desktop'
                        ? 'bg-[#eab347] text-[#141311]'
                        : 'text-[#a39d91] hover:text-[#f2eee4]'
                    }`}
                  >
                    <Monitor className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewport('tablet')}
                    aria-label="Tablet preview width"
                    title="Tablet"
                    className={`rounded-sm p-1.5 transition ${
                      viewport === 'tablet'
                        ? 'bg-[#eab347] text-[#141311]'
                        : 'text-[#a39d91] hover:text-[#f2eee4]'
                    }`}
                  >
                    <Tablet className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewport('mobile')}
                    aria-label="Mobile preview width"
                    title="Mobile"
                    className={`rounded-sm p-1.5 transition ${
                      viewport === 'mobile'
                        ? 'bg-[#eab347] text-[#141311]'
                        : 'text-[#a39d91] hover:text-[#f2eee4]'
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                  </button>
                </div>
                <span className="font-mono text-[11px]">{fmtSize(previewSrcDoc.length)}</span>
              </div>
            </div>
            <div className="flex flex-1 justify-center overflow-auto bg-[#0c0e12]">
              <iframe
                title={headingTitle}
                sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
                srcDoc={previewSrcDoc}
                className={`h-full border-0 bg-white transition-all duration-200 ${VIEWPORT_WIDTH[viewport]}`}
              />
            </div>
          </div>
        ) : activeTab === 'html' ? (
          <div className="flex h-full flex-col">
            <div className="retro-chrome-bar-dark text-xs text-[#a39d91]">
              <div className="flex items-center gap-2.5">
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  <span className="retro-pip-accent" />
                  <span className="retro-pip" />
                  <span className="retro-pip" />
                </div>
                <span className="font-mono text-[11px]">HTML source · {file.file_name}</span>
              </div>
              <span className="font-mono text-[11px]">{htmlContent.split('\n').length} lines</span>
            </div>
            <textarea
              aria-label={`HTML source for ${file.file_name}`}
              readOnly={isReadOnly}
              value={htmlContent}
              onChange={(e) => {
                if (!isReadOnly) setHtmlContent(e.target.value);
              }}
              spellCheck={false}
              placeholder="Edit HTML code here..."
              className="retro-screen font-mono flex-1 resize-none border-0 p-4 text-xs leading-6 text-[#f0eadc] caret-[#eab347] outline-none sm:p-5"
            />
          </div>
        ) : (
          <div className="flex h-full flex-col">
            <div className="retro-chrome-bar-dark text-xs text-[#a39d91]">
              <div className="flex items-center gap-2.5">
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  <span className="retro-pip-accent" />
                  <span className="retro-pip" />
                  <span className="retro-pip" />
                </div>
                <span className="font-mono text-[11px]">CSS stylesheet · {cssLabel}</span>
              </div>
              <span className="font-mono text-[11px]">{cssContent.split('\n').length} lines</span>
            </div>
            <textarea
              aria-label={`CSS stylesheet for ${file.file_name}`}
              readOnly={isReadOnly}
              value={cssContent}
              onChange={(e) => {
                if (!isReadOnly) setCssContent(e.target.value);
              }}
              spellCheck={false}
              placeholder="Edit CSS stylesheet rules here..."
              className="retro-screen font-mono flex-1 resize-none border-0 p-4 text-xs leading-6 text-[#f0eadc] caret-[#eab347] outline-none sm:p-5"
            />
          </div>
        )}
      </div>
    </div>
  );
}
