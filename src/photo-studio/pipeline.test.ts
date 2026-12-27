import { describe, expect, it } from 'vitest';
import {
  applyPreset,
  clampCrop,
  DEFAULT_EDITS,
  isEdited,
  PHOTO_PRESETS,
  remapCrop,
  type PhotoEdits,
} from './pipeline';

function withEdits(patch: Partial<PhotoEdits>): PhotoEdits {
  return { ...DEFAULT_EDITS, ...patch, crop: { ...DEFAULT_EDITS.crop, ...(patch.crop ?? {}) } };
}

describe('clampCrop', () => {
  it('giữ kích thước tối thiểu và giới hạn trong khung', () => {
    expect(clampCrop({ x: -0.5, y: -0.5, w: 0.01, h: 2 })).toEqual({ x: 0, y: 0, w: 0.05, h: 1 });
    expect(clampCrop({ x: 0.9, y: 0.8, w: 0.5, h: 0.5 })).toEqual({ x: 0.5, y: 0.5, w: 0.5, h: 0.5 });
  });
});

describe('remapCrop', () => {
  it('crop góc trên-phải quay theo ảnh khi xoay phải 90° (cạnh phải → đáy)', () => {
    // Xoay phải (chiều kim đồng hồ): cạnh phải của ảnh nguồn nằm ở đáy khung mới.
    const right = { x: 0.5, y: 0, w: 0.5, h: 1 };
    const rotated = remapCrop(right, 'rot90');
    expect(rotated).toEqual({ x: 0, y: 0.5, w: 1, h: 0.5 });
  });

  it('lật ngang chuyển vùng bên trái sang bên phải', () => {
    const left = { x: 0, y: 0, w: 0.5, h: 1 };
    expect(remapCrop(left, 'flipH')).toEqual({ x: 0.5, y: 0, w: 0.5, h: 1 });
  });

  it('xoay 180° giữ đúng diện tích', () => {
    const crop = { x: 0.1, y: 0.2, w: 0.3, h: 0.4 };
    const rotated = remapCrop(crop, 'rot180');
    expect(rotated.w).toBeCloseTo(0.3);
    expect(rotated.h).toBeCloseTo(0.4);
    expect(rotated.x).toBeCloseTo(0.6);
    expect(rotated.y).toBeCloseTo(0.4);
  });
});

describe('applyPreset', () => {
  it('thay thông số màu nhưng giữ hình học (xoay/lật/cắt)', () => {
    const current = withEdits({ rotate: 90, flipH: true, crop: { x: 0.1, y: 0.1, w: 0.6, h: 0.6 }, saturation: 40 });
    const preset = PHOTO_PRESETS.find((entry) => entry.id === 'mono')!;
    const next = applyPreset(current, preset);
    expect(next.preset).toBe('mono');
    expect(next.saturation).toBe(-100);
    expect(next.rotate).toBe(90);
    expect(next.flipH).toBe(true);
    expect(next.crop).toEqual({ x: 0.1, y: 0.1, w: 0.6, h: 0.6 });
  });

  it('preset "Gốc" trả mọi thông số về mặc định', () => {
    const original = PHOTO_PRESETS.find((entry) => entry.id === 'original')!;
    const next = applyPreset(withEdits({ grain: 40, vignette: 60 }), original);
    expect(next.preset).toBe('original');
    expect(next.grain).toBe(0);
    expect(next.vignette).toBe(0);
  });
});

describe('isEdited', () => {
  it('nhận diện đúng trạng thái mặc định và đã chỉnh', () => {
    expect(isEdited(DEFAULT_EDITS)).toBe(false);
    expect(isEdited(withEdits({ contrast: 15 }))).toBe(true);
    expect(isEdited(withEdits({ rotate: 90 }))).toBe(true);
    expect(isEdited(withEdits({ crop: { x: 0.1, y: 0, w: 1, h: 1 } }))).toBe(true);
    expect(isEdited(withEdits({ preset: 'film' }))).toBe(true);
  });
});
