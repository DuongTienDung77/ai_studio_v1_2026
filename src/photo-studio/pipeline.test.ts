import { describe, expect, it } from 'vitest';
import {
  applyPreset,
  clampCrop,
  DEFAULT_EDITS,
  isEdited,
  maskFrameKey,
  PHOTO_PRESETS,
  PRESET_GROUPS,
  RETOUCH_LIP_SHADES,
  RETOUCH_RADIUS_MAX,
  RETOUCH_RADIUS_MIN,
  remapCrop,
  type PhotoEdits,
  type RetouchStroke,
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
    expect(isEdited(withEdits({ smoothSkin: 30 }))).toBe(true);
    expect(isEdited(withEdits({ skinTone: -20 }))).toBe(true);
  });
});

describe('preset mới (Tết + Lightroom)', () => {
  it('id duy nhất, có nhóm hợp lệ, thông số trong khoảng cho phép', () => {
    const ids = new Set(PHOTO_PRESETS.map((preset) => preset.id));
    expect(ids.size).toBe(PHOTO_PRESETS.length);
    const groupIds = new Set(PRESET_GROUPS.map((group) => group.id));
    for (const preset of PHOTO_PRESETS) {
      expect(groupIds.has(preset.group)).toBe(true);
      for (const [field, value] of Object.entries(preset.edits)) {
        if (field === 'smoothSkin' || field === 'sharpen' || field === 'vignette' || field === 'grain') {
          expect(value as number).toBeGreaterThanOrEqual(0);
          expect(value as number).toBeLessThanOrEqual(100);
        } else {
          expect(Math.abs(value as number)).toBeLessThanOrEqual(100);
        }
      }
    }
  });

  it('mỗi nhóm đều có preset và nhóm Tết có 5 kiểu', () => {
    for (const group of PRESET_GROUPS) {
      expect(PHOTO_PRESETS.some((preset) => preset.group === group.id)).toBe(true);
    }
    expect(PHOTO_PRESETS.filter((preset) => preset.group === 'tet')).toHaveLength(5);
  });

  it('preset Chân dung bật sẵn mịn da + tông da, applyPreset giữ hình học', () => {
    const portrait = PHOTO_PRESETS.find((preset) => preset.id === 'portrait')!;
    expect(portrait.edits.smoothSkin).toBeGreaterThan(0);
    const current = withEdits({ rotate: 90, crop: { x: 0.2, y: 0.2, w: 0.5, h: 0.5 }, contrast: 40 });
    const next = applyPreset(current, portrait);
    expect(next.smoothSkin).toBe(portrait.edits.smoothSkin);
    expect(next.rotate).toBe(90);
    expect(next.crop).toEqual(current.crop);
  });
});

describe('danh mục màu máy ảnh (port dữ liệu DarkRoom)', () => {
  it('4 nhóm hãng đủ số màu đúng theo danh mục gốc: Fuji 13, Sony 12, Ricoh 11, Sigma 14', () => {
    expect(PHOTO_PRESETS.filter((preset) => preset.group === 'fuji')).toHaveLength(13);
    expect(PHOTO_PRESETS.filter((preset) => preset.group === 'sony')).toHaveLength(12);
    expect(PHOTO_PRESETS.filter((preset) => preset.group === 'ricoh')).toHaveLength(11);
    expect(PHOTO_PRESETS.filter((preset) => preset.group === 'sigma')).toHaveLength(14);
  });

  it('mỗi look hãng đều có nhãn, mô tả và đủ 12 Creative Look của Sony', () => {
    for (const group of ['fuji', 'sony', 'ricoh', 'sigma'] as const) {
      for (const look of PHOTO_PRESETS.filter((preset) => preset.group === group)) {
        expect(look.label.length).toBeGreaterThan(0);
        expect(look.hint.length).toBeGreaterThan(0);
      }
    }
    const sonyIds = PHOTO_PRESETS.filter((preset) => preset.group === 'sony').map((preset) => preset.id);
    expect(sonyIds).toEqual([
      'sony-st', 'sony-pt', 'sony-nt', 'sony-vv', 'sony-vv2', 'sony-fl',
      'sony-fl2', 'sony-fl3', 'sony-in', 'sony-sh', 'sony-bw', 'sony-se',
    ]);
  });

  it('các màu đen trắng từng hãng thật sự trắng đen (saturation -100)', () => {
    for (const id of ['fuji-acros', 'sony-bw', 'ricoh-soft-monotone', 'ricoh-hi-contrast-bw', 'sigma-monochrome']) {
      const look = PHOTO_PRESETS.find((preset) => preset.id === id)!;
      expect(look.edits.saturation).toBe(-100);
    }
  });

  it('SE sepia là mono ấm, Duotone R1 là mono lạnh', () => {
    const se = PHOTO_PRESETS.find((preset) => preset.id === 'sony-se')!;
    expect(se.edits.saturation).toBe(-100);
    expect(se.edits.temperature).toBeGreaterThan(0);
    const duotone = PHOTO_PRESETS.find((preset) => preset.id === 'sigma-duotone-r1')!;
    expect(duotone.edits.saturation).toBe(-100);
    expect(duotone.edits.temperature).toBeLessThan(0);
  });

  it('applyPreset từ look hãng giữ hình học và trả thông số AI về 0', () => {
    const velvia = PHOTO_PRESETS.find((preset) => preset.id === 'fuji-velvia')!;
    const current = withEdits({ bgBlur: 50, aiSkin: 25, rotate: 270, crop: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } });
    const next = applyPreset(current, velvia);
    expect(next.preset).toBe('fuji-velvia');
    expect(next.bgBlur).toBe(0);
    expect(next.aiSkin).toBe(0);
    expect(next.rotate).toBe(270);
    expect(next.crop).toEqual(current.crop);
  });
});

describe('retouch (tẩy mụn / màu môi / trắng răng)', () => {
  it('khoảng bán kính cọ hợp lệ và màu môi là hex hợp lệ, không trùng', () => {
    expect(RETOUCH_RADIUS_MIN).toBeGreaterThan(0);
    expect(RETOUCH_RADIUS_MAX).toBeGreaterThan(RETOUCH_RADIUS_MIN);
    const hexes = new Set(RETOUCH_LIP_SHADES.map((shade) => shade.hex.toLowerCase()));
    expect(hexes.size).toBe(RETOUCH_LIP_SHADES.length);
    for (const shade of RETOUCH_LIP_SHADES) {
      expect(/^#[0-9a-f]{6}$/i.test(shade.hex)).toBe(true);
    }
  });

  it('nét cọ lưu đủ dữ liệu để vẽ lại ở mọi độ phân giải', () => {
    const stroke: RetouchStroke = {
      id: 's1',
      tool: 'lip',
      radius: 0.02,
      shade: RETOUCH_LIP_SHADES[0].hex,
      points: [{ x: 0.5, y: 0.6 }],
    };
    expect(stroke.radius).toBeGreaterThanOrEqual(RETOUCH_RADIUS_MIN);
    expect(stroke.radius).toBeLessThanOrEqual(RETOUCH_RADIUS_MAX);
    expect(stroke.points[0].x).toBeLessThanOrEqual(1);
  });
});

describe('AI trên máy (bgBlur / aiSkin / maskFrameKey)', () => {
  it('mặc định tắt và isEdited nhận diện khi bật', () => {
    expect(DEFAULT_EDITS.bgBlur).toBe(0);
    expect(DEFAULT_EDITS.aiSkin).toBe(0);
    expect(isEdited(withEdits({ bgBlur: 40 }))).toBe(true);
    expect(isEdited(withEdits({ aiSkin: 25 }))).toBe(true);
  });

  it('preset đặt lại thông số AI về 0 nhưng giữ hình học', () => {
    const preset = PHOTO_PRESETS.find((entry) => entry.id === 'portrait')!;
    const current = withEdits({ bgBlur: 60, aiSkin: 30, rotate: 90, crop: { x: 0.2, y: 0.2, w: 0.5, h: 0.5 } });
    const next = applyPreset(current, preset);
    expect(next.bgBlur).toBe(0);
    expect(next.aiSkin).toBe(0);
    expect(next.rotate).toBe(90);
    expect(next.crop).toEqual(current.crop);
  });

  it('maskFrameKey chỉ đổi khi hình học đổi (xoay/lật/cắt), không đổi khi chỉnh màu', () => {
    const base = withEdits({ bgBlur: 40 });
    expect(maskFrameKey(base)).toBe(maskFrameKey(withEdits({ bgBlur: 0, aiSkin: 0, saturation: 55, temperature: -20 })));
    expect(maskFrameKey(base)).not.toBe(maskFrameKey(withEdits({ rotate: 90 })));
    expect(maskFrameKey(base)).not.toBe(maskFrameKey(withEdits({ rotate: 180 })));
    expect(maskFrameKey(base)).not.toBe(maskFrameKey(withEdits({ flipH: true })));
    expect(maskFrameKey(base)).not.toBe(maskFrameKey(withEdits({ flipV: true })));
    expect(maskFrameKey(base)).not.toBe(maskFrameKey(withEdits({ crop: { x: 0.1, y: 0, w: 0.9, h: 1 } })));
    expect(maskFrameKey(base)).not.toBe(maskFrameKey(withEdits({ crop: { x: 0, y: 0.1, w: 1, h: 0.9 } })));
  });
});
