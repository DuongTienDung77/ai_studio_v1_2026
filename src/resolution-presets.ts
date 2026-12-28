// Công thức xuất ảnh chuẩn cho Hàn Phong AI (Fashion Studio) và HP Photo.
// Bản chủ app cung cấp: mỗi tỉ lệ × mỗi mức (2K/4K/8K) cho đúng cặp pixel.
// Quy ước chung: cạnh dài của mức 2K/4K/8K luôn là 2048/4096/8192 px.

export const EXPORT_TIERS = ['2K', '4K', '8K'] as const;
export type ExportTier = (typeof EXPORT_TIERS)[number];

export const TIER_LONG_EDGE: Record<ExportTier, number> = {
  '2K': 2048,
  '4K': 4096,
  '8K': 8192,
};

export type ResolutionRatio = '1:1' | '3:4' | '4:3' | '9:16' | '16:9';

export const RESOLUTION_RATIOS: ResolutionRatio[] = ['1:1', '3:4', '4:3', '9:16', '16:9'];

export type PresetSize = { width: number; height: number };

export const RESOLUTION_PRESETS: Record<ResolutionRatio, Record<ExportTier, PresetSize>> = {
  '1:1': {
    '2K': { width: 2048, height: 2048 },
    '4K': { width: 4096, height: 4096 },
    '8K': { width: 8192, height: 8192 },
  },
  '3:4': {
    '2K': { width: 1536, height: 2048 },
    '4K': { width: 3072, height: 4096 },
    '8K': { width: 6144, height: 8192 },
  },
  '4:3': {
    '2K': { width: 2048, height: 1536 },
    '4K': { width: 4096, height: 3072 },
    '8K': { width: 8192, height: 6144 },
  },
  '9:16': {
    '2K': { width: 1152, height: 2048 },
    '4K': { width: 2304, height: 4096 },
    '8K': { width: 4608, height: 8192 },
  },
  '16:9': {
    '2K': { width: 2048, height: 1152 },
    '4K': { width: 4096, height: 2304 },
    '8K': { width: 8192, height: 4608 },
  },
};

const RATIO_AR: Record<ResolutionRatio, number> = {
  '1:1': 1,
  '3:4': 3 / 4,
  '4:3': 4 / 3,
  '9:16': 9 / 16,
  '16:9': 16 / 9,
};

// Tỉ lệ chuẩn khớp với ảnh (lệch dưới 2% coi như đúng tỉ lệ), null nếu tỉ lệ lạ.
export function nearestResolutionRatio(width: number, height: number, tolerance = 0.02): ResolutionRatio | null {
  if (!(width > 0) || !(height > 0)) return null;
  const ar = width / height;
  let best: ResolutionRatio | null = null;
  let bestDiff = Number.POSITIVE_INFINITY;
  for (const ratio of RESOLUTION_RATIOS) {
    const diff = Math.abs(ar - RATIO_AR[ratio]) / RATIO_AR[ratio];
    if (diff < bestDiff) {
      bestDiff = diff;
      best = ratio;
    }
  }
  return best && bestDiff <= tolerance ? best : null;
}

export type ExportTarget = PresetSize & { ratio: ResolutionRatio | null };

// Kích thước xuất theo công thức:
// - Ảnh đúng một tỉ lệ chuẩn → dùng đúng cặp px trong bảng.
// - Tỉ lệ khác (2:3, 4:5…) → giữ nguyên tỉ lệ ảnh, cạnh dài bằng cạnh dài của mức.
export function targetExportSize(width: number, height: number, tier: ExportTier): ExportTarget {
  const ratio = nearestResolutionRatio(width, height);
  if (ratio) return { ...RESOLUTION_PRESETS[ratio][tier], ratio };
  const scale = TIER_LONG_EDGE[tier] / Math.max(width, height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    ratio: null,
  };
}
