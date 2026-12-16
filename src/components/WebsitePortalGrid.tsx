import React from 'react';
import { ArrowUpRight, Check, Globe, Lock, MoreHorizontal } from 'lucide-react';
import { useLongPressList } from '../hooks/useLongPress';
import { fmtSize } from '../utils/fileHelpers';
import type { WorkspaceFile } from '../types/workspace';

interface WebsitePortalGridProps {
  portals: WorkspaceFile[];
  onOpenPortal: (id: number) => void;
  onPortalMenu?: (id: number) => void;
  onLongPressPortal?: (id: number) => void;
  selectedIds?: number[];
  selectionMode?: boolean;
  onToggleSelectPortal?: (id: number) => void;
}

export function WebsitePortalGrid({
  portals,
  onOpenPortal,
  onPortalMenu,
  onLongPressPortal,
  selectedIds,
  selectionMode = false,
  onToggleSelectPortal,
}: WebsitePortalGridProps) {
  const { pressingId, bind } = useLongPressList<number>(
    selectionMode ? undefined : onLongPressPortal
  );
  if (portals.length === 0) return null;

  const selectedSet = selectionMode && selectedIds ? new Set(selectedIds) : null;

  return (
    <section aria-labelledby="website-portals-heading" className="space-y-4">
      <div className="ios-line flex flex-wrap items-end justify-between gap-2 border-b pb-3">
        <div>
          <div className="flex items-center gap-1.5 font-mono text-xs font-medium text-[#8f5b06] dark:text-[#eab347]">
            <Globe className="h-3.5 w-3.5" />
            <span>Matched HTML &amp; CSS</span>
          </div>
          <h2
            id="website-portals-heading"
            className="mt-1 font-display text-xl font-bold text-[#181715] dark:text-[#f0ece2]"
          >
            Website Portals
          </h2>
          <p className="mt-1 text-xs text-[#575147] dark:text-[#a39d91]">
            {selectionMode
              ? 'Tap any website portal to add or remove it from your selection.'
              : `${portals.length} combined ${portals.length === 1 ? 'website' : 'websites'} · Tap a portal to open the live page, or hold to select.`}
          </p>
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {portals.map((portal) => {
          const title =
            portal.portalTitle ||
            portal.file_name.replace(/\.html?$/i, '').replace(/[_-]+/g, ' ');
          const subtitle = portal.portalSubtitle || 'Combined HTML + CSS portal';
          const description =
            portal.portalDescription ||
            'Self-contained HTML and CSS website ready to view and edit in Web Studio.';
          const isSelected = Boolean(selectedSet?.has(portal.id));

          return (
            <article
              key={portal.id}
              title={
                selectionMode
                  ? isSelected
                    ? 'Tap to deselect'
                    : 'Tap to select'
                  : onLongPressPortal
                  ? 'Hold or right-click to select files'
                  : undefined
              }
              {...bind(portal.id)}
              className={`ios-card group flex flex-col overflow-hidden hover:-translate-y-0.5 hover:border-[#8f5b06] dark:hover:border-[#eab347]/80 ${
                onLongPressPortal || selectionMode ? 'retro-pressable' : ''
              } ${pressingId === portal.id ? 'retro-pressing' : ''} ${
                isSelected ? 'retro-selected' : ''
              }`}
            >
              <button
                type="button"
                aria-pressed={selectionMode ? isSelected : undefined}
                onClick={() =>
                  selectionMode ? onToggleSelectPortal?.(portal.id) : onOpenPortal(portal.id)
                }
                className="flex flex-1 flex-col text-left focus-visible:outline-none"
              >
                <div className="retro-chrome-bar w-full">
                  <div className="flex items-center gap-1.5" aria-hidden="true">
                    {selectionMode ? (
                      <span
                        className={`grid h-4 w-4 place-items-center rounded-[3px] border-[1.5px] transition ${
                          isSelected
                            ? 'border-[#181715] bg-[#e3a82b] text-[#181715] dark:border-[#eab347] dark:bg-[#eab347] dark:text-[#141311]'
                            : 'border-[#23201b]/55 bg-[#fbf8f2] dark:border-[#6a707e] dark:bg-[#191b1f]'
                        }`}
                      >
                        {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                      </span>
                    ) : (
                      <>
                        <span className="retro-pip-accent" />
                        <span className="retro-pip" />
                        <span className="retro-pip" />
                      </>
                    )}
                  </div>
                  <span className="truncate font-mono text-[10px] font-medium text-[#575147] dark:text-[#a39d91]">
                    {portal.file_name}
                  </span>
                </div>

                <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-[#23201b]/25 bg-[#e2dac9] dark:border-[#2d313a] dark:bg-[#0e1014]">
                  <iframe
                    title={`${title} preview`}
                    sandbox=""
                    loading="lazy"
                    tabIndex={-1}
                    aria-hidden="true"
                    srcDoc={portal.content}
                    className="pointer-events-none h-[333.333%] w-[333.333%] origin-top-left scale-[0.3] border-0 bg-white"
                  />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/25 to-transparent opacity-60 transition-opacity group-hover:opacity-15" />
                </div>

                <div className="flex flex-1 flex-col p-4 sm:p-5">
                  <div className="truncate font-mono text-[11px] font-medium text-[#8f5b06] dark:text-[#eab347]">
                    {subtitle}
                  </div>
                  <h3 className="mt-1 font-display text-lg font-bold leading-snug text-[#181715] transition-colors group-hover:text-[#8f5b06] dark:text-[#f0ece2] dark:group-hover:text-[#f4c96b]">
                    {title}
                  </h3>
                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#575147] dark:text-[#a39d91]">
                    {description}
                  </p>
                </div>
              </button>

              <div className="flex items-center justify-between gap-2 border-t border-[#23201b]/20 bg-[#efe9db]/65 px-4 py-2.5 text-xs dark:border-[#2a2e37] dark:bg-[#14161a]/80 sm:px-5">
                <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-mono text-[11px] text-[#575147] dark:text-[#a39d91]">
                  <span>{fmtSize(portal.file_size || 0)}</span>
                  {portal.isBuiltIn && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-[#8f5b06] dark:text-[#eab347]">
                        <Lock className="h-3 w-3 shrink-0" />
                        <span>Locked</span>
                      </span>
                    </>
                  )}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      selectionMode ? onToggleSelectPortal?.(portal.id) : onOpenPortal(portal.id)
                    }
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-semibold text-[#181715] transition hover:text-[#8f5b06] dark:text-[#eab347] dark:hover:text-[#f4c96b]"
                  >
                    {selectionMode ? (
                      <span>{isSelected ? 'Selected' : 'Tap to select'}</span>
                    ) : (
                      <>
                        <span>Open website</span>
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </>
                    )}
                  </button>
                  {!selectionMode && onPortalMenu && (
                    <button
                      type="button"
                      data-no-long-press
                      onClick={() => onPortalMenu(portal.id)}
                      aria-label={`Actions for ${portal.file_name}`}
                      className="ml-0.5 rounded-md p-1 text-[#575147] transition hover:bg-[#e2dac9] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#252931] dark:hover:text-[#f0ece2]"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
