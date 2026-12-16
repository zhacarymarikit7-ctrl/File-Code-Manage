import type { FileCategory } from '../types/workspace';

export function FileIconBadge({ type }: { type: FileCategory }) {
  const styles: Record<FileCategory, string> = {
    web: 'border-[#255c54]/55 bg-[#dcece8] text-[#1a4a43] dark:border-[#4fa699]/40 dark:bg-[#19302c] dark:text-[#8fd4c9]',
    code: 'border-[#23201b]/55 bg-[#e7e0cf] text-[#181715] dark:border-[#eab347]/40 dark:bg-[#292214] dark:text-[#f4c96b]',
    pdf: 'border-[#8f2d24]/50 bg-[#f5e0dd] text-[#7a2119] dark:border-[#e07a70]/40 dark:bg-[#331a18] dark:text-[#f2a8a0]',
    docx: 'border-[#8f5b06]/55 bg-[#f4e7c8] text-[#6f4400] dark:border-[#eab347]/45 dark:bg-[#2e2412] dark:text-[#f2c975]',
    image: 'border-[#2f5e3e]/50 bg-[#dfece2] text-[#214a2e] dark:border-[#6eb583]/40 dark:bg-[#1a2c20] dark:text-[#9dd4ad]',
    png: 'border-[#2f5e3e]/50 bg-[#dfece2] text-[#214a2e] dark:border-[#6eb583]/40 dark:bg-[#1a2c20] dark:text-[#9dd4ad]',
    file: 'border-[#23201b]/35 bg-[#e8e2d4] text-[#454038] dark:border-[#404550] dark:bg-[#22252c] dark:text-[#c7c1b6]',
  };

  const label = type === 'docx' ? 'DOC' : type === 'image' ? 'IMG' : type.toUpperCase();

  return (
    <span
      className={`inline-grid h-9 w-9 shrink-0 place-items-center rounded-md border font-mono text-[10px] font-semibold tracking-wide shadow-[1px_1px_0_rgba(24,23,21,0.16)] dark:shadow-[0_1px_0_#07080a] ${
        styles[type] || styles.file
      }`}
    >
      {label}
    </span>
  );
}

const BRAND_SIZE_CLASSES: Record<number, string> = {
  28: 'h-7 w-7',
  32: 'h-8 w-8',
  36: 'h-9 w-9',
  40: 'h-10 w-10',
  44: 'h-11 w-11',
  48: 'h-12 w-12',
  52: 'h-[52px] w-[52px]',
  56: 'h-14 w-14',
  64: 'h-16 w-16',
};

export function BrandMark({ size = 40 }: { size?: number }) {
  const iconSize = Math.round(size * 0.62);
  const boxClass = BRAND_SIZE_CLASSES[size] || 'h-10 w-10';

  return (
    <div
      className={`grid shrink-0 place-items-center rounded-lg border-[1.5px] border-[#181715] bg-[#e3a82b] text-[#181715] shadow-[2px_2px_0_#181715] dark:border-[#f4c96b] dark:bg-[#eab347] dark:text-[#141311] dark:shadow-[0_2px_0_#6d4c0e] ${boxClass}`}
      aria-label="File Code Manager logo"
    >
      <svg
        viewBox="0 0 48 48"
        width={iconSize}
        height={iconSize}
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M8 10.5c5.8-2.1 11.2-1.3 16 2.4v25c-4.8-3.7-10.2-4.5-16-2.4v-25Z"
          stroke="currentColor"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <path
          d="M40 10.5c-5.8-2.1-11.2-1.3-16 2.4v25c4.8-3.7 10.2-4.5 16-2.4v-25Z"
          stroke="currentColor"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <path
          d="m17.5 21-3 3 3 3m13-6 3 3-3 3m-3.5-8-4 10"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
