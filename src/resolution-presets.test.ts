import { describe, expect, it } from 'vitest';
import {
  EXPORT_TIERS,
  RESOLUTION_PRESETS,
  RESOLUTION_RATIOS,
  TIER_LONG_EDGE,
  nearestResolutionRatio,
  targetExportSize,
  type ExportTier,
} from './resolution-presets';

// Bản công thức chủ app cung cấp — so sánh nguyên văn từng cặp px.
const FORMULA = {
  '1:1': { '2K': [2048, 2048], '4K': [4096, 4096], '8K': [8192, 8192] },
  '3:4': { '2K': [1536, 2048], '4K': [3072, 4096], '8K': [6144, 8192] },
  '4:3': { '2K': [2048, 1536], '4K': [4096, 3072], '8K': [8192, 6144] },
  '9:16': { '2K': [1152, 2048], '4K': [2304, 4096], '8K': [4608, 8192] },
  '16:9': { '2K': [2048, 1152], '4K': [4096, 2304], '8K': [8192, 4608] },
} as const;

describe('công thức xuất ảnh', () => {
  it('đúng nguyên văn 5 tỉ lệ × 3 mức', () => {
    for (const ratio of RESOLUTION_RATIOS) {
      for (const tier of EXPORT_TIERS) {
        const [w, h] = FORMULA[ratio][tier];
        expect(RESOLUTION_PRESETS[ratio][tier]).toEqual({ width: w, height: h });
        // Cạnh dài luôn bằng mức: 2K→2048, 4K→4096, 8K→8192.
        expect(Math.max(w, h)).toBe(TIER_LONG_EDGE[tier]);
        // Không đổi tỉ lệ: w/h khớp tỉ lệ tuyên bố (±1 px làm tròn).
        const [rw, rh] = ratio.split(':').map(Number);
        expect(Math.abs(w / h - rw / rh)).toBeLessThan(0.01);
      }
    }
  });

  it('nhận diện tỉ lệ chuẩn, từ chối tỉ lệ lạ', () => {
    expect(nearestResolutionRatio(2048, 2048)).toBe('1:1');
    expect(nearestResolutionRatio(900, 1200)).toBe('3:4');
    expect(nearestResolutionRatio(1200, 900)).toBe('4:3');
    expect(nearestResolutionRatio(1080, 1920)).toBe('9:16');
    expect(nearestResolutionRatio(1920, 1080)).toBe('16:9');
    // 2:3 và 4:5 không nằm trong công thức → null.
    expect(nearestResolutionRatio(1000, 1500)).toBeNull();
    expect(nearestResolutionRatio(1000, 1250)).toBeNull();
    expect(nearestResolutionRatio(0, 100)).toBeNull();
  });

  it('ảnh đúng tỉ lệ chuẩn → đúng cặp px công thức', () => {
    expect(targetExportSize(900, 1200, '2K')).toEqual({ width: 1536, height: 2048, ratio: '3:4' });
    expect(targetExportSize(1080, 1920, '4K')).toEqual({ width: 2304, height: 4096, ratio: '9:16' });
    expect(targetExportSize(1920, 1080, '8K')).toEqual({ width: 8192, height: 4608, ratio: '16:9' });
    expect(targetExportSize(640, 636, '2K')).toEqual({ width: 2048, height: 2048, ratio: '1:1' });
  });

  it('tỉ lệ lạ → giữ nguyên tỉ lệ, cạnh dài bằng mức', () => {
    const target = targetExportSize(1000, 1500, '2K'); // 2:3
    expect(target.ratio).toBeNull();
    expect(target.height).toBe(2048);
    expect(target.width).toBe(1365);
    const wide = targetExportSize(3000, 2000, '8K'); // 3:2 ngang
    expect(wide.ratio).toBeNull();
    expect(wide.width).toBe(8192);
    expect(wide.height).toBe(5461);
  });
});

// Guard chống sửa nhầm kiểu tier.
const tiers: ExportTier[] = [...EXPORT_TIERS];
expect(tiers).toHaveLength(3);
