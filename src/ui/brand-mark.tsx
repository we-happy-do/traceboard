import { palette } from './palette';

// 与浏览器标签共用几何和色板。16px 下三列及间隔均为整数像素。
export function BrandMark({ size, className }: { size: number; className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      className={className}
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="8" fill={palette.primary} />
      <rect x="6" y="8" width="4" height="16" rx="2" fill={palette.surface} />
      <rect x="14" y="8" width="4" height="8" rx="2" fill={palette.surface} />
      <circle cx="16" cy="22" r="2" fill={palette['primary-soft']} />
      <rect x="22" y="8" width="4" height="12" rx="2" fill={palette.surface} />
    </svg>
  );
}
