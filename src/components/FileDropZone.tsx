import React, { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { extractDroppedFiles, hasDraggedFiles } from '../utils/fileHelpers';

interface FileDropZoneProps {
  destination: string;
  title?: string;
  description?: string;
  hint?: string;
  compact?: boolean;
  onFilesSelected: (files: File[], destination: string) => void;
}

export function FileDropZone({
  destination,
  title = 'Drop files here to upload',
  description = 'Drag files from your computer, or click anywhere inside this dashed box to browse.',
  hint = 'Code, web files, photos, PDFs, and documents · saved locally in this browser',
  compact = false,
  onFilesSelected,
}: FileDropZoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const dragDepthRef = useRef(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(e.dataTransfer) && dragDepthRef.current === 0) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    const dropped = extractDroppedFiles(e.dataTransfer);
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (!dropped.length) return;
    e.preventDefault();
    e.stopPropagation();
    onFilesSelected(dropped, destination);
  };

  const openPicker = () => {
    inputRef.current?.click();
  };

  return (
    <div
      role="button"
      tabIndex={0}
      data-upload-folder={destination}
      onClick={openPicker}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openPicker();
        }
      }}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`group relative cursor-pointer select-none rounded-lg border-2 border-dashed text-center transition duration-150 ${
        compact ? 'p-4 sm:p-5' : 'p-7 sm:p-9'
      } ${
        isDragging
          ? 'border-[#8f5b06] bg-[#f4e8ca] shadow-[3px_3px_0_rgba(143,91,6,0.28)] dark:border-[#eab347] dark:bg-[#262013] dark:shadow-[0_3px_0_#07080a]'
          : 'border-[#23201b]/45 bg-[#f7f3ea]/85 shadow-[inset_0_1px_2px_rgba(24,23,21,0.06)] hover:border-[#8f5b06] hover:bg-[#f3ecdc] dark:border-[#3c414d] dark:bg-[#17191d]/90 dark:hover:border-[#eab347]/75 dark:hover:bg-[#1c1f24]'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="*/*"
        className="hidden"
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          const picked = Array.from(e.target.files || []);
          e.target.value = '';
          if (picked.length > 0) {
            onFilesSelected(picked, destination);
          }
        }}
      />

      <div className={isDragging ? 'pointer-events-none' : ''}>
        <div
          className={`mx-auto grid place-items-center rounded-md border-[1.5px] border-[#181715] bg-[#181715] text-[#f4c96b] shadow-[2px_2px_0_rgba(24,23,21,0.26)] transition-transform duration-150 group-hover:-translate-y-0.5 dark:border-[#eab347] dark:bg-[#eab347] dark:text-[#141311] dark:shadow-[0_2px_0_#07080a] ${
            compact ? 'h-10 w-10' : 'h-12 w-12'
          } ${isDragging ? 'scale-105' : ''}`}
        >
          <Upload className={compact ? 'h-5 w-5' : 'h-6 w-6'} />
        </div>

        <h3
          className={`font-display font-bold text-[#181715] dark:text-[#f0ece2] ${
            compact ? 'mt-3 text-sm' : 'mt-4 text-lg'
          }`}
        >
          {isDragging ? `Release to drop into ${destination}` : title}
        </h3>

        <p className={`text-[#575147] dark:text-[#a39d91] ${compact ? 'mt-1 text-xs' : 'mt-1.5 text-sm'}`}>
          {description}
        </p>

        {hint && (
          <p className="mt-2.5 font-mono text-[11px] text-[#665f54] dark:text-[#8f897e]">
            {hint}
          </p>
        )}
      </div>
    </div>
  );
}
