// HP Photo — editing pipeline. Pure math helpers live here so they can be unit
// tested in node; renderPhoto() applies the full chain on a canvas. All edits
// are deterministic: preview and export share this exact code path.

import { mixLutPixels, type ParsedCubeLut } from './lut';

export type CropRect = { x: number; y: number; w: number; h: number };

// Kiểu hoà trộn của lớp phủ ảnh (tính năng "Lớp phủ" của Render LUT).
export type OverlayMode = 'screen' | 'soft-light' | 'lighten' | 'multiply' | 'overlay';

export const OVERLAY_MODES: { id: OverlayMode; label: string }[] = [
  { id: 'screen', label: 'Rò sáng' },
  { id: 'soft-light', label: 'Ánh mềm' },
  { id: 'lighten', label: 'Sáng hoà' },
  { id: 'multiply', label: 'Đậm bản in' },
  { id: 'overlay', label: 'Kính phân lớp' },
];

export type PhotoEdits = {
  preset: string;
  exposure: number; // -100..100, mapped to ±1 stop
  brightness: number; // -100..100
  contrast: number; // -100..100
  saturation: number; // -100..100, -100 = grayscale
  temperature: number; // -100..100, cool → warm
  tint: number; // -100..100, green → magenta
  highlights: number; // -100..100, recover / boost bright tones
  shadows: number; // -100..100, lift / crush dark tones
  sharpen: number; // 0..100
  vignette: number; // 0..100
  grain: number; // 0..100
  smoothSkin: number; // 0..100, làm mịn da tần suất thấp
  skinTone: number; // -100..100, lạnh → ấm hồng cho vùng da
  bgBlur: number; // 0..100, làm mờ phông theo mặt nạ AI tách người (chạy trên máy)
  aiSkin: number; // 0..100, mịn da riêng vùng da nhận diện bằng AI (chạy trên máy)
  lutId: string; // id của LUT .cube đã nạp trong phiên ("" = không dùng)
  lutIntensity: number; // 0..100 — thanh "Cường độ LUT" của Render LUT
  enhance: number; // 0..100 — công cụ "Tăng cường" của Render LUT: nổi chi tiết
  enhanceSmooth: number; // 0..100 — thanh "Mượt viền": viền liền mạch, không răng cưa/quầng
  overlayId: string; // id của lớp phủ ảnh đã nạp trong phiên ("" = không dùng)
  overlayIntensity: number; // 0..100 — đậm nhạt lớp phủ
  overlayMode: OverlayMode; // kiểu hoà trộn lớp phủ
  rotate: 0 | 90 | 180 | 270;
  flipH: boolean;
  flipV: boolean;
  crop: CropRect; // normalized to the rotated view frame
};

export const FULL_CROP: CropRect = { x: 0, y: 0, w: 1, h: 1 };

export const DEFAULT_EDITS: PhotoEdits = {
  preset: 'original',
  exposure: 0,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  tint: 0,
  highlights: 0,
  shadows: 0,
  sharpen: 0,
  vignette: 0,
  grain: 0,
  smoothSkin: 0,
  skinTone: 0,
  bgBlur: 0,
  aiSkin: 0,
  lutId: '',
  lutIntensity: 100,
  enhance: 0,
  enhanceSmooth: 0,
  overlayId: '',
  overlayIntensity: 100,
  overlayMode: 'screen',
  rotate: 0,
  flipH: false,
  flipV: false,
  crop: { ...FULL_CROP },
};

export type PhotoPreset = {
  id: string;
  label: string;
  hint: string;
  group: PresetGroupId;
  edits: Partial<Omit<PhotoEdits, 'rotate' | 'flipH' | 'flipV' | 'crop'>>;
};

export type PresetGroupId = 'tet' | 'studio' | 'core' | 'fuji' | 'sony' | 'ricoh' | 'sigma';

// Thứ tự hiển thị nhóm preset — Tết xếp đầu vì mùa xuân đang gần, tiếp theo là
// danh mục màu phim máy ảnh port từ gói dữ liệu DarkRoom.
export const PRESET_GROUPS: { id: PresetGroupId; label: string; note: string }[] = [
  { id: 'tet', label: 'Tết · Xuân ấm', note: 'Tông xuân cho ảnh chúc Tết, hoa đào, đèn lồng' },
  { id: 'fuji', label: 'Máy ảnh · Fujifilm', note: '13 kiểu film mô phỏng nổi tiếng của máy Fujifilm X / GFX' },
  { id: 'sony', label: 'Máy ảnh · Sony', note: '12 Creative Look của máy Sony Alpha' },
  { id: 'ricoh', label: 'Máy ảnh · Ricoh GR', note: '11 màu máy Ricoh GR III / GR IV' },
  { id: 'sigma', label: 'Máy ảnh · Sigma', note: '14 Color Mode của máy Sigma fp' },
  { id: 'studio', label: 'Kiểu Lightroom', note: 'Màu nhẹ kiểu preset chỉnh màu chuyên nghiệp' },
  { id: 'core', label: 'Cơ bản', note: 'Bộ lọc quen thuộc của HP Photo' },
];

// Presets only touch tone/color fields — geometry (rotate/flip/crop) survives.
export const PHOTO_PRESETS: PhotoPreset[] = [
  // ---- Tết · Xuân ấm ----
  { id: 'tet-hoa-dao', label: 'Hoa đào', group: 'tet', hint: 'Hồng xuân dịu, da sáng ấm', edits: { temperature: 18, tint: 14, saturation: 10, brightness: 6, shadows: 14, vignette: 8, smoothSkin: 18 } },
  { id: 'tet-den-long', label: 'Đèn lồng', group: 'tet', hint: 'Đêm Tết cam ấm, viền tối sâu', edits: { temperature: 30, exposure: -6, contrast: 18, saturation: 12, shadows: 10, vignette: 30, grain: 10 } },
  { id: 'tet-may-man', label: 'May mắn', group: 'tet', hint: 'Đỏ — vàng rực cho ảnh chúc Tết', edits: { temperature: 24, tint: 8, saturation: 22, contrast: 14, sharpen: 20 } },
  { id: 'tet-vang-xuan', label: 'Vàng xuân', group: 'tet', hint: 'Nắng xuân sáng vàng, bóng dịu', edits: { temperature: 26, exposure: 10, brightness: 8, shadows: 18, saturation: 8, smoothSkin: 12 } },
  { id: 'tet-truyen-thong', label: 'Truyền thống', group: 'tet', hint: 'Đỏ trầm cổ điển, nghiêm trang', edits: { temperature: 14, contrast: 16, saturation: 14, highlights: -10, vignette: 18, grain: 8 } },
  // ---- Máy ảnh · Fujifilm — 13 film mô phỏng theo danh mục DarkRoom ----
  { id: 'fuji-provia', label: 'Provia', group: 'fuji', hint: 'Màu chuẩn đa dụng, da tự nhiên', edits: { contrast: 10, saturation: 6, sharpen: 12 } },
  { id: 'fuji-velvia', label: 'Velvia', group: 'fuji', hint: 'Bão hòa mạnh, bóng sâu — phong cảnh', edits: { saturation: 30, contrast: 22, shadows: -8, sharpen: 16 } },
  { id: 'fuji-astia', label: 'Astia', group: 'fuji', hint: 'Mềm dịu, da ấm nhẹ — chân dung', edits: { contrast: -6, saturation: 10, highlights: -8, smoothSkin: 14 } },
  { id: 'fuji-classic-chrome', label: 'Classic Chrome', group: 'fuji', hint: 'Trầm kiểu tài liệu, màu lặng nhẹ', edits: { contrast: 14, saturation: -14, temperature: -6, highlights: -6, grain: 8 } },
  { id: 'fuji-reala-ace', label: 'Reala Ace', group: 'fuji', hint: 'Màu trung thực hiện đại, chuyển tông mịn', edits: { contrast: 8, saturation: 4, highlights: -4, shadows: 8, sharpen: 10 } },
  { id: 'fuji-pro-neg-hi', label: 'Pro Neg. Hi', group: 'fuji', hint: 'Studio tương phản rõ, da lạnh nhẹ', edits: { contrast: 16, saturation: -6, temperature: -4, smoothSkin: 10 } },
  { id: 'fuji-pro-neg-std', label: 'Pro Neg. Std', group: 'fuji', hint: 'Da mềm dịu, tương phản thấp studio', edits: { contrast: -8, saturation: -10, shadows: 10, smoothSkin: 18 } },
  { id: 'fuji-classic-neg', label: 'Classic Neg.', group: 'fuji', hint: 'Phim cổ tông ấm, đỏ — cyan hoài niệm', edits: { temperature: 12, tint: -6, contrast: 16, saturation: -12, highlights: -8, grain: 14, vignette: 10 } },
  { id: 'fuji-nostalgic-neg', label: 'Nostalgic Neg.', group: 'fuji', hint: 'Phim cũ sắc amber, bóng nổi mềm', edits: { temperature: 20, saturation: -8, contrast: 6, shadows: 14, highlights: -6, grain: 10 } },
  { id: 'fuji-eterna', label: 'Eterna', group: 'fuji', hint: 'Màu phim điện ảnh dịu, bão hòa thấp', edits: { contrast: -6, saturation: -20, temperature: -4, shadows: 12, highlights: -10, grain: 10, vignette: 14 } },
  { id: 'fuji-bleach-bypass', label: 'Bleach Bypass', group: 'fuji', hint: 'Tẩy bạc: tương phản gắt, màu bạc nhạt', edits: { contrast: 30, saturation: -30, highlights: -14, sharpen: 16, grain: 8 } },
  { id: 'fuji-forte-chrome', label: 'Forte Chrome', group: 'fuji', hint: 'Đậm rực kiểu slide, bóng tối dày', edits: { saturation: 24, contrast: 24, temperature: 8, shadows: -8, sharpen: 14 } },
  { id: 'fuji-acros', label: 'Acros', group: 'fuji', hint: 'Đen trắng mịn, dải xám đa tầng', edits: { saturation: -100, contrast: 18, sharpen: 16, grain: 6 } },
  // ---- Máy ảnh · Sony — 12 Creative Look (ST/PT/NT/VV/VV2/FL/FL2/FL3/IN/SH/BW/SE) ----
  { id: 'sony-st', label: 'ST · Chuẩn', group: 'sony', hint: 'Màu chuẩn cân bằng cho mọi chủ đề', edits: { contrast: 8, saturation: 8, sharpen: 10 } },
  { id: 'sony-pt', label: 'PT · Chân dung', group: 'sony', hint: 'Da mềm hồng dịu, tối cho chân dung', edits: { temperature: 8, saturation: -4, smoothSkin: 14, skinTone: 8 } },
  { id: 'sony-nt', label: 'NT · Trung tính', group: 'sony', hint: 'Tông lặng, bão hòa thấp dễ hậu kỳ', edits: { contrast: -6, saturation: -16, shadows: 8 } },
  { id: 'sony-vv', label: 'VV · Rực rỡ', group: 'sony', hint: 'Bão hòa và tương phản cao, màu nổi', edits: { saturation: 30, contrast: 18, sharpen: 14 } },
  { id: 'sony-vv2', label: 'VV2 · Rực 2', group: 'sony', hint: 'Sáng rực trong trẻo, da đỡ đỏ hơn VV', edits: { saturation: 22, contrast: 14, skinTone: -4, sharpen: 12 } },
  { id: 'sony-fl', label: 'FL · Film', group: 'sony', hint: 'Màu lặng tương phản sắc, chất phim', edits: { saturation: -14, contrast: 14, temperature: -6, shadows: 10, vignette: 12 } },
  { id: 'sony-fl2', label: 'FL2 · Film 2', group: 'sony', hint: 'Hoài niệm, tương phản cao màu trầm', edits: { saturation: -18, contrast: 18, temperature: 8, shadows: 6, grain: 12, vignette: 14 } },
  { id: 'sony-fl3', label: 'FL3 · Film 3', group: 'sony', hint: 'Trẻ trung, màu trong trẻo dịu tương phản', edits: { saturation: -10, contrast: -6, temperature: 6, shadows: 12, brightness: 4 } },
  { id: 'sony-in', label: 'IN · Instant', group: 'sony', hint: 'Matt mờ dịu, giảm tương phản — bão hòa', edits: { contrast: -14, saturation: -18, shadows: 18, highlights: -10, grain: 8 } },
  { id: 'sony-sh', label: 'SH · Soft Highkey', group: 'sony', hint: 'Sáng trong mềm mại, tông rực dịu', edits: { brightness: 10, contrast: -8, shadows: 16, saturation: 8, highlights: -6, smoothSkin: 10 } },
  { id: 'sony-bw', label: 'BW · Đen trắng', group: 'sony', hint: 'Đen trắng monotone chuẩn', edits: { saturation: -100, contrast: 16, sharpen: 12 } },
  { id: 'sony-se', label: 'SE · Sepia', group: 'sony', hint: 'Nâu sepia cổ điển', edits: { saturation: -100, contrast: 10, temperature: 26, tint: 6, grain: 8 } },
  // ---- Máy ảnh · Ricoh GR — 11 màu GR III / GR IV ----
  { id: 'ricoh-positive-film', label: 'Positive Film', group: 'ricoh', hint: 'Slide film: rực, tương phản, bóng sâu', edits: { saturation: 20, contrast: 18, temperature: 4, shadows: -6 } },
  { id: 'ricoh-negative-film', label: 'Negative Film', group: 'ricoh', hint: 'Phim âm bản dịu, dải tông rộng', edits: { saturation: -8, contrast: -6, shadows: 12, highlights: -8, grain: 8 } },
  { id: 'ricoh-cinema-yellow', label: 'Cinema (Yellow)', group: 'ricoh', hint: 'Tông điện ảnh vàng trầm', edits: { temperature: 18, saturation: -14, contrast: 14, vignette: 14, grain: 8 } },
  { id: 'ricoh-cinema-green', label: 'Cinema (Green)', group: 'ricoh', hint: 'Tông điện ảnh xanh lá mát', edits: { tint: -14, temperature: -8, saturation: -12, contrast: 12, vignette: 12 } },
  { id: 'ricoh-cross-process', label: 'Cross Processing', group: 'ricoh', hint: 'Rửa chéo: màu lệch độc đáo', edits: { tint: -8, temperature: -10, contrast: 22, saturation: 12, grain: 10, vignette: 8 } },
  { id: 'ricoh-vivid', label: 'Vivid', group: 'ricoh', hint: 'Rực đậm nét đặc trưng GR', edits: { saturation: 26, contrast: 16, sharpen: 18 } },
  { id: 'ricoh-soft-monotone', label: 'Soft Monotone', group: 'ricoh', hint: 'Đen trắng mềm, xám dịu', edits: { saturation: -100, contrast: -4, shadows: 10, grain: 10 } },
  { id: 'ricoh-hi-contrast-bw', label: 'Hi-Contrast B&W', group: 'ricoh', hint: 'Đen trắng gắt, tương phản mạnh', edits: { saturation: -100, contrast: 32, sharpen: 16, grain: 8 } },
  { id: 'ricoh-positive-gr3x', label: 'Positive GR IIIx', group: 'ricoh', hint: 'Slide kiểu GR IIIx: sâu mà dịu hơn', edits: { saturation: 16, contrast: 14, temperature: 6, shadows: 8 } },
  { id: 'ricoh-bleach-bypass', label: 'Bleach Bypass GR', group: 'ricoh', hint: 'Tẩy bạc cứng, bạc màu kiểu GR', edits: { contrast: 28, saturation: -26, sharpen: 14, grain: 8 } },
  { id: 'ricoh-retro', label: 'Retro', group: 'ricoh', hint: 'Hoài cổ ấm áp, hạt film nhẹ', edits: { temperature: 16, saturation: -6, contrast: 10, highlights: -6, grain: 16, vignette: 14 } },
  // ---- Máy ảnh · Sigma — 14 Color Mode của máy Sigma fp ----
  { id: 'sigma-teal-orange', label: 'Teal & Orange', group: 'sigma', hint: 'Cam da nổi trên nền xanh điện ảnh', edits: { temperature: 14, tint: 8, contrast: 20, saturation: 16, vignette: 10 } },
  { id: 'sigma-powder-blue', label: 'Powder Blue', group: 'sigma', hint: 'Xanh phấn dịu, sáng khí trong trẻo', edits: { temperature: -14, tint: -8, brightness: 6, saturation: -6, shadows: 12 } },
  { id: 'sigma-warm-gold', label: 'Warm Gold', group: 'sigma', hint: 'Vàng gold ấm sang, bóng mềm', edits: { temperature: 28, tint: 6, saturation: 10, contrast: 12, vignette: 8 } },
  { id: 'sigma-cinema', label: 'Cinema', group: 'sigma', hint: 'Tông điện ảnh chuẩn màn rộng', edits: { contrast: 16, saturation: -10, temperature: -6, shadows: 12, vignette: 14, grain: 8 } },
  { id: 'sigma-sunset-red', label: 'Sunset Red', group: 'sigma', hint: 'Đỏ hoàng hôn rực, bóng ấm', edits: { temperature: 30, tint: 12, saturation: 18, contrast: 14 } },
  { id: 'sigma-forest-green', label: 'Forest Green', group: 'sigma', hint: 'Xanh rừng rêu mát, trầm sâu', edits: { tint: -10, temperature: -6, saturation: 12, contrast: 12, shadows: 8 } },
  { id: 'sigma-fov-yellow', label: 'FOV Classic Yellow', group: 'sigma', hint: 'Vàng cổ điển FOV, chất hoài cổ', edits: { temperature: 22, saturation: -8, contrast: 14, grain: 14, vignette: 12 } },
  { id: 'sigma-fov-blue', label: 'FOV Classic Blue', group: 'sigma', hint: 'Xanh cổ điển FOV, trầm mát', edits: { temperature: -20, saturation: -8, contrast: 14, grain: 14, vignette: 12 } },
  { id: 'sigma-portrait', label: 'Portrait', group: 'sigma', hint: 'Da hồng tự nhiên, nền dịu nhẹ', edits: { temperature: 10, skinTone: 10, smoothSkin: 14, contrast: 6, saturation: 4 } },
  { id: 'sigma-landscape', label: 'Landscape', group: 'sigma', hint: 'Phong cảnh xanh rực, trời đậm', edits: { saturation: 22, contrast: 18, sharpen: 16, temperature: -6 } },
  { id: 'sigma-vivid', label: 'Vivid', group: 'sigma', hint: 'Rực rỡ màu đậm đa dụng', edits: { saturation: 26, contrast: 14, sharpen: 14 } },
  { id: 'sigma-neutral', label: 'Neutral', group: 'sigma', hint: 'Trung tính phẳng, dễ hậu kỳ', edits: { contrast: -6, saturation: -14, shadows: 8 } },
  { id: 'sigma-monochrome', label: 'Monochrome', group: 'sigma', hint: 'Đen trắng tông xám mượt', edits: { saturation: -100, contrast: 14, sharpen: 12, grain: 6 } },
  { id: 'sigma-duotone-r1', label: 'Duotone R1', group: 'sigma', hint: 'Song tông xám lạnh nghiêng xanh tím', edits: { saturation: -100, contrast: 18, temperature: -14, tint: -8, vignette: 10 } },
  // ---- Kiểu Lightroom ----
  { id: 'moody-teal', label: 'Moody Teal', group: 'studio', hint: 'Lạnh trầm, tương phản sâu', edits: { temperature: -20, tint: -6, saturation: -18, contrast: 22, highlights: -12, vignette: 16 } },
  { id: 'teal-orange', label: 'Teal & Orange', group: 'studio', hint: 'Cam da nổi trên nền xanh ngả', edits: { temperature: 18, tint: 10, contrast: 20, saturation: 14, sharpen: 16 } },
  { id: 'golden-hour', label: 'Hoàng hôn', group: 'studio', hint: 'Ánh vàng chiều muộn, bóng ấm', edits: { temperature: 34, tint: 6, brightness: 6, shadows: 20, saturation: 10 } },
  { id: 'bright-airy', label: 'Sáng khí', group: 'studio', hint: 'Sáng bong, bóng nhè nhẹ', edits: { exposure: 14, contrast: -12, shadows: 30, highlights: -6, saturation: -4 } },
  { id: 'cinematic', label: 'Điện ảnh', group: 'studio', hint: 'Tông phim điện ảnh, hạt nhẹ', edits: { contrast: 24, saturation: -8, temperature: -10, shadows: 8, grain: 18, vignette: 24 } },
  { id: 'faded-film', label: 'Phim bạc', group: 'studio', hint: 'Film phai màu, hạt nổi bật', edits: { contrast: -8, saturation: -22, shadows: 22, highlights: -14, grain: 30, vignette: 12 } },
  { id: 'noir', label: 'Noir', group: 'studio', hint: 'Đen trắng tương phản gắt', edits: { saturation: -100, contrast: 30, sharpen: 20, vignette: 26, grain: 16 } },
  // ---- Cơ bản ----
  { id: 'original', label: 'Gốc', group: 'core', hint: 'Không áp dụng bộ lọc', edits: {} },
  { id: 'crisp', label: 'Sáng nét', group: 'core', hint: 'Phơi sáng cân bằng, ảnh sạch', edits: { exposure: 12, contrast: 14, sharpen: 28 } },
  { id: 'warm', label: 'Ánh vàng', group: 'core', hint: 'Tông ấm cho ảnh ngoài trời', edits: { temperature: 32, saturation: 8, brightness: 6, shadows: 10 } },
  { id: 'cool', label: 'Trầm lạnh', group: 'core', hint: 'Tông lạnh, tối giản', edits: { temperature: -28, contrast: 10, saturation: -6 } },
  { id: 'film', label: 'Phim retro', group: 'core', hint: 'Hạt film, viền tối nhẹ', edits: { temperature: 16, contrast: 12, saturation: -14, grain: 26, vignette: 20 } },
  { id: 'mono', label: 'Đen trắng', group: 'core', hint: 'Tương phản đen trắng cổ điển', edits: { saturation: -100, contrast: 20, sharpen: 18 } },
  { id: 'vivid', label: 'Rực rỡ', group: 'core', hint: 'Màu đậm cho ảnh sản phẩm', edits: { saturation: 30, contrast: 16, sharpen: 22, exposure: 6 } },
  { id: 'soft', label: 'Mềm mại', group: 'core', hint: 'Tông sáng dịu, nền sáng bung', edits: { brightness: 10, contrast: -10, shadows: 24, highlights: -8 } },
  { id: 'portrait', label: 'Chân dung', group: 'core', hint: 'Da sáng mịn, tông ấm nhẹ', edits: { temperature: 12, exposure: 8, shadows: 16, sharpen: 26, vignette: 14, smoothSkin: 35, skinTone: 14 } },
];

const PRESET_FIELDS: (keyof PhotoEdits)[] = [
  'exposure', 'brightness', 'contrast', 'saturation', 'temperature', 'tint',
  'highlights', 'shadows', 'sharpen', 'vignette', 'grain', 'smoothSkin', 'skinTone',
  'bgBlur', 'aiSkin', 'enhance', 'enhanceSmooth', 'overlayIntensity',
];

export function applyPreset(current: PhotoEdits, preset: PhotoPreset): PhotoEdits {
  // Tone/color reset to the preset's values; geometry (rotate/flip/crop),
  // LUT .cube và lớp phủ ảnh (các lớp độc lập) survive.
  const reset: PhotoEdits = {
    ...DEFAULT_EDITS,
    rotate: current.rotate,
    flipH: current.flipH,
    flipV: current.flipV,
    crop: { ...current.crop },
    lutId: current.lutId,
    lutIntensity: current.lutIntensity,
    overlayId: current.overlayId,
    overlayIntensity: current.overlayIntensity,
    overlayMode: current.overlayMode,
  };
  return { ...reset, ...preset.edits, preset: preset.id };
}

export function isEdited(edits: PhotoEdits): boolean {
  return (
    edits.preset !== 'original' || edits.rotate !== 0 || edits.flipH || edits.flipV ||
    edits.crop.x !== 0 || edits.crop.y !== 0 || edits.crop.w !== 1 || edits.crop.h !== 1 ||
    edits.lutId !== '' || edits.overlayId !== '' || edits.overlayMode !== 'screen' ||
    PRESET_FIELDS.some((field) => (edits[field] as number) !== (DEFAULT_EDITS[field] as number))
  );
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clampCrop(rect: CropRect): CropRect {
  const w = clamp(rect.w, 0.05, 1);
  const h = clamp(rect.h, 0.05, 1);
  return {
    x: clamp(rect.x, 0, 1 - w),
    y: clamp(rect.y, 0, 1 - h),
    w,
    h,
  };
}

export type GeometryChange = 'rot90' | 'rot180' | 'rot270' | 'flipH' | 'flipV';

// Keeps the crop on the same visible content when the user rotates/flips.
export function remapCrop(crop: CropRect, change: GeometryChange): CropRect {
  const { x, y, w, h } = clampCrop(crop);
  switch (change) {
    case 'rot90':
      return { x: 1 - (y + h), y: x, w: h, h: w };
    case 'rot270':
      return { x: y, y: 1 - (x + w), w: h, h: w };
    case 'rot180':
      return { x: 1 - (x + w), y: 1 - (y + h), w, h };
    case 'flipH':
      return { x: 1 - (x + w), y, w, h };
    case 'flipV':
      return { x, y: 1 - (y + h), w, h };
  }
}

// Mặt nạ AI tách người — chuẩn hoá theo khung ảnh lúc phân tích. Hai kênh:
// "person" (người/đối tượng chính, ngược nền) và "skin" (da mặt + da thân).
export type PhotoMasks = {
  width: number;
  height: number;
  person: Uint8Array; // 0..255 mỗi pixel
  skin: Uint8Array; // 0..255 mỗi pixel
};

// Khóa khung ảnh lúc phân tích mặt nạ. Người dùng xoay/lật/cắt sau khi phân
// tích thì mặt nạ cũ lệch khung — so sánh khóa để buộc phân tích lại.
export function maskFrameKey(edits: PhotoEdits): string {
  const crop = clampCrop(edits.crop);
  return [
    edits.rotate,
    edits.flipH ? 1 : 0,
    edits.flipV ? 1 : 0,
    crop.x.toFixed(4),
    crop.y.toFixed(4),
    crop.w.toFixed(4),
    crop.h.toFixed(4),
  ].join('|');
}

let noiseTile: HTMLCanvasElement | null = null;

function getNoiseTile(): HTMLCanvasElement {
  if (noiseTile) return noiseTile;
  const tile = document.createElement('canvas');
  tile.width = 112;
  tile.height = 112;
  const tctx = tile.getContext('2d')!;
  const image = tctx.createImageData(tile.width, tile.height);
  for (let i = 0; i < image.data.length; i += 4) {
    const value = 96 + Math.floor(Math.random() * 64);
    image.data[i] = value;
    image.data[i + 1] = value;
    image.data[i + 2] = value;
    image.data[i + 3] = 255;
  }
  tctx.putImageData(image, 0, 0);
  noiseTile = tile;
  return tile;
}

type PhotoSource = ImageBitmap | HTMLImageElement | HTMLCanvasElement;

function sourceSize(source: PhotoSource): { width: number; height: number } {
  if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
    return { width: source.naturalWidth || source.width, height: source.naturalHeight || source.height };
  }
  return { width: source.width, height: source.height };
}

// Full pipeline: transform → crop → tone/color pixel loop → LUT .cube →
// enhance (Tăng cường) → sharpen → vignette → grain → overlay (Lớp phủ) →
// retouch strokes. `maxLongEdge` downscales the output (0 = keep full size).
export function renderPhoto(
  source: PhotoSource,
  edits: PhotoEdits,
  options: { maxLongEdge?: number; background?: string; strokes?: RetouchStroke[]; masks?: PhotoMasks; lut?: ParsedCubeLut; overlay?: OverlayLayer } = {},
): HTMLCanvasElement {
  const { width: sw, height: sh } = sourceSize(source);
  const swap = edits.rotate === 90 || edits.rotate === 270;
  const viewW = swap ? sh : sw;
  const viewH = swap ? sw : sh;
  const crop = clampCrop(edits.crop);
  const cx = Math.round(crop.x * viewW);
  const cy = Math.round(crop.y * viewH);
  const cw = Math.max(1, Math.round(crop.w * viewW));
  const ch = Math.max(1, Math.round(crop.h * viewH));
  const maxLongEdge = options.maxLongEdge ?? 0;
  const scale = maxLongEdge > 0 ? Math.min(1, maxLongEdge / Math.max(cw, ch)) : 1;
  const outW = Math.max(1, Math.round(cw * scale));
  const outH = Math.max(1, Math.round(ch * scale));

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const ctx = out.getContext('2d')!;
  if (options.background) {
    ctx.fillStyle = options.background;
    ctx.fillRect(0, 0, outW, outH);
  }

  const transformed = edits.rotate !== 0 || edits.flipH || edits.flipV;
  if (transformed) {
    const frame = document.createElement('canvas');
    frame.width = viewW;
    frame.height = viewH;
    const fctx = frame.getContext('2d')!;
    fctx.save();
    fctx.translate(viewW / 2, viewH / 2);
    fctx.rotate((edits.rotate * Math.PI) / 180);
    fctx.scale(edits.flipH ? -1 : 1, edits.flipV ? -1 : 1);
    fctx.drawImage(source, -sw / 2, -sh / 2);
    fctx.restore();
    ctx.drawImage(frame, cx, cy, cw, ch, 0, 0, outW, outH);
  } else {
    ctx.drawImage(source, cx, cy, cw, ch, 0, 0, outW, outH);
  }

  applyTone(ctx, outW, outH, edits);
  applySkinTone(ctx, outW, outH, edits.skinTone);
  applySkinSmoothing(ctx, outW, outH, edits.smoothSkin);
  if (options.masks && edits.bgBlur > 0) applyMaskedBlur(ctx, outW, outH, options.masks, edits.bgBlur, 'person');
  if (options.masks && edits.aiSkin > 0) applyMaskedBlur(ctx, outW, outH, options.masks, edits.aiSkin, 'skin');
  // LUT .cube áp lên ảnh đã phát triển, trước các bước hoàn thiện (nét/vignette/hạt) —
  // đúng thứ tự "LUT màu + chỉnh riêng" của Render LUT.
  if (options.lut && edits.lutIntensity > 0) {
    const imageData = ctx.getImageData(0, 0, outW, outH);
    mixLutPixels(imageData.data, options.lut, edits.lutIntensity);
    ctx.putImageData(imageData, 0, 0);
  }
  if (edits.sharpen > 0) applySharpen(ctx, outW, outH, edits.sharpen / 100 * 0.5);
  // "Tăng cường" của Render LUT: nổi chi tiết sau lớp màu, trước hoàn thiện.
  if (edits.enhance > 0) applyEnhance(ctx, outW, outH, edits.enhance, edits.enhanceSmooth);
  if (edits.vignette > 0) applyVignette(ctx, outW, outH, edits.vignette / 100);
  if (edits.grain > 0) applyGrain(ctx, outW, outH, edits.grain / 100);
  // Lớp phủ ảnh nằm trên toàn bộ lớp màu — đúng chất "Lớp phủ" của Render LUT.
  if (options.overlay && edits.overlayIntensity > 0) {
    applyOverlay(ctx, outW, outH, options.overlay, edits.overlayIntensity);
  }
  if (options.strokes && options.strokes.length > 0) applyRetouch(ctx, outW, outH, options.strokes);
  return out;
}

// Single pass over the pixels: exposure, brightness, contrast, saturation,
// temperature, tint, highlights and shadows. No ctx.filter dependency, so
// preview and export look identical on every browser.
function applyTone(ctx: CanvasRenderingContext2D, width: number, height: number, edits: PhotoEdits): void {
  const exposureGain = Math.pow(2, edits.exposure / 100);
  const brightnessGain = 1 + (edits.brightness / 100) * 0.5;
  const contrastGain = 1 + (edits.contrast / 100);
  const saturationGain = 1 + (edits.saturation / 100);
  const warmth = (edits.temperature / 100) * 0.22;
  const tintShift = (edits.tint / 100) * 0.18;
  const highlightShift = (edits.highlights / 100) * 0.55;
  const shadowShift = (edits.shadows / 100) * 0.55;
  const neutral = exposureGain === 1 && brightnessGain === 1 && contrastGain === 1 &&
    saturationGain === 1 && warmth === 0 && tintShift === 0 && highlightShift === 0 && shadowShift === 0;
  if (neutral) return;

  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  for (let i = 0; i < data.length; i += 4) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    r *= exposureGain; g *= exposureGain; b *= exposureGain;
    r *= brightnessGain; g *= brightnessGain; b *= brightnessGain;
    r = (r - 127.5) * contrastGain + 127.5;
    g = (g - 127.5) * contrastGain + 127.5;
    b = (b - 127.5) * contrastGain + 127.5;

    if (saturationGain !== 1) {
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = luma + (r - luma) * saturationGain;
      g = luma + (g - luma) * saturationGain;
      b = luma + (b - luma) * saturationGain;
    }

    r *= 1 + warmth; b *= 1 - warmth;
    g *= 1 - tintShift; r *= 1 + tintShift * 0.4; b *= 1 + tintShift * 0.4;

    if (highlightShift !== 0) {
      const weight = Math.pow(r / 255, 2) + Math.pow(g / 255, 2) + Math.pow(b / 255, 2);
      const delta = highlightShift * 85 * (weight / 3);
      r -= delta; g -= delta; b -= delta;
    }
    if (shadowShift !== 0) {
      const dark = (1 - r / 255) * (1 - g / 255) * (1 - b / 255);
      const delta = shadowShift * 85 * dark;
      r += delta; g += delta; b += delta;
    }

    data[i] = r < 0 ? 0 : r > 255 ? 255 : r;
    data[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
    data[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
  }
  ctx.putImageData(imageData, 0, 0);
}

// 3x3 unsharp mask (4-neighbour version) — enough punch without haloing.
function applySharpen(ctx: CanvasRenderingContext2D, width: number, height: number, amount: number): void {
  if (width < 3 || height < 3) return;
  const imageData = ctx.getImageData(0, 0, width, height);
  const src = new Uint8ClampedArray(imageData.data);
  const data = imageData.data;
  const center = 1 + 4 * amount;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = (y * width + x) * 4;
      const up = i - width * 4;
      const down = i + width * 4;
      for (let c = 0; c < 3; c++) {
        const value = center * src[i + c] - amount * (src[up + c] + src[down + c] + src[i - 4 + c] + src[i + 4 + c]);
        data[i + c] = value < 0 ? 0 : value > 255 ? 255 : value;
      }
    }
  }
  ctx.putImageData(imageData, 0, 0);
}

// ---- Tăng cường (Render LUT): nổi chi tiết có kiểm soát viền ----

// Lớp phủ ảnh: bitmap + kiểu hoà trộn. Bitmap do PhotoStudioApp đăng ký theo id.
export type OverlayLayer = {
  bitmap: PhotoSource;
  mode: OverlayMode;
};

// Kế hoạch "Tăng cường" — hàm thuần để test. Mức ≥85 là "Cực mạnh": chạy HAI
// lượt nét (đúng cơ chế Render LUT: nét hơn hẳn mà da vẫn mịn, viền không có
// quầng). "Mượt viền" đè quầng bằng cách giảm lực ở biên tương phản mạnh và
// chặn overshoot thấp dần khi tăng mức.
export function enhancePlan(amount: number, smooth: number): { passes: number; gain: number; smooth: number; cap: number; edgeThreshold: number } {
  const a = clamp(amount, 0, 100) / 100;
  const s = clamp(smooth, 0, 100) / 100;
  const passes = amount >= 85 ? 2 : 1;
  const gain = passes === 2 ? a * 0.85 : a * 1.15;
  return {
    passes,
    gain,
    smooth: s,
    cap: Math.round(46 - s * 24), // 46 → 22: chặn overshoot để không răng cưa
    edgeThreshold: Math.round(26 - s * 12), // 26 → 14: vùng đè quầng quanh biên mạnh
  };
}

function applyEnhance(ctx: CanvasRenderingContext2D, width: number, height: number, amount: number, smooth: number): void {
  if (amount <= 0 || width < 3 || height < 3) return;
  const plan = enhancePlan(amount, smooth);
  for (let pass = 0; pass < plan.passes; pass++) applyEnhancePass(ctx, width, height, plan);
}

// Một lượt unsharp-mask theo độ sáng (luma): delta lấy từ chênh luma với bản
// hoà mờ 3×3, áp đều cho 3 kênh màu để giữ cân bằng màu; viền mạnh bị đậm lực
// theo "Mượt viền" và delta bị chặn trần để không sinh quầng.
function applyEnhancePass(ctx: CanvasRenderingContext2D, width: number, height: number, plan: ReturnType<typeof enhancePlan>): void {
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const count = width * height;
  const luma = new Float32Array(count);
  for (let p = 0, i = 0; p < count; p++, i += 4) {
    luma[p] = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  }
  // Hoà mờ hộp 3×3 tách hai lượt (ngang rồi dọc) — nhẹ và ổn định.
  const horizontal = new Float32Array(count);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const i = row + x;
      const left = x > 0 ? luma[i - 1] : luma[i];
      const right = x < width - 1 ? luma[i + 1] : luma[i];
      horizontal[i] = (luma[i] + left + right) / 3;
    }
  }
  const blurred = new Float32Array(count);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const i = row + x;
      const up = y > 0 ? horizontal[i - width] : horizontal[i];
      const down = y < height - 1 ? horizontal[i + width] : horizontal[i];
      blurred[i] = (horizontal[i] + up + down) / 3;
    }
  }
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const p = row + x;
      const detail = luma[p] - blurred[p];
      const edgeDamp = 1 - plan.smooth * Math.min(1, Math.abs(detail) / Math.max(1, plan.edgeThreshold));
      let delta = detail * plan.gain * edgeDamp;
      if (delta > plan.cap) delta = plan.cap;
      else if (delta < -plan.cap) delta = -plan.cap;
      if (delta === 0) continue;
      const i = p * 4;
      data[i] += delta;
      data[i + 1] += delta;
      data[i + 2] += delta;
    }
  }
  ctx.putImageData(imageData, 0, 0);
}

// ---- Lớp phủ ảnh (Render LUT): lớp ảnh phủ trên cùng, cover-khít khung ----

function applyOverlay(ctx: CanvasRenderingContext2D, width: number, height: number, layer: OverlayLayer, intensity: number): void {
  const size = sourceSize(layer.bitmap);
  if (size.width < 1 || size.height < 1) return;
  const scale = Math.max(width / size.width, height / size.height);
  const drawW = size.width * scale;
  const drawH = size.height * scale;
  ctx.save();
  ctx.globalCompositeOperation = layer.mode;
  ctx.globalAlpha = clamp(intensity, 0, 100) / 100;
  ctx.drawImage(layer.bitmap as CanvasImageSource, (width - drawW) / 2, (height - drawH) / 2, drawW, drawH);
  ctx.restore();
}

function applyVignette(ctx: CanvasRenderingContext2D, width: number, height: number, strength: number): void {
  const radius = Math.sqrt(width * width + height * height) / 2;
  const gradient = ctx.createRadialGradient(width / 2, height / 2, radius * 0.42, width / 2, height / 2, radius);
  gradient.addColorStop(0, 'rgba(0,0,0,0)');
  gradient.addColorStop(1, `rgba(0,0,0,${(strength * 0.78).toFixed(3)})`);
  ctx.save();
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

function applyGrain(ctx: CanvasRenderingContext2D, width: number, height: number, strength: number): void {
  const pattern = ctx.createPattern(getNoiseTile(), 'repeat');
  if (!pattern) return;
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = strength * 0.5;
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

// ---- Làm đẹp: mịn da + tông màu da ----

// Tách tần suất đơn giản: hoà bản làm mờ vào bản gốc theo mức chọn. Ở mức
// nhỏ, chỉ vùng tần suất cao nhẹ bị làm mềm — da mịn còn mắt, miệng vẫn rõ.
function applySkinSmoothing(ctx: CanvasRenderingContext2D, width: number, height: number, strength: number): void {
  if (strength <= 0 || width < 4 || height < 4) return;
  if (!('filter' in ctx)) return;
  const blurRadius = Math.max(1.5, Math.min(width, height) * 0.0055 * (0.35 + strength / 100));
  const scratch = getScratchCanvas(width, height);
  if (!scratch) return;
  const sctx = scratch.getContext('2d')!;
  sctx.clearRect(0, 0, width, height);
  sctx.filter = `blur(${blurRadius.toFixed(2)}px)`;
  sctx.drawImage(ctx.canvas, 0, 0);
  sctx.filter = 'none';
  ctx.save();
  ctx.globalAlpha = 0.3 + (strength / 100) * 0.45;
  ctx.drawImage(scratch, 0, 0);
  ctx.restore();
}

// Hábbt hồng ấm cho vùng da (r > b) — lượng dương: ấm hồng; lượng âm: lạnh,
// giảm đỏ. Chỉ vùng giống tông da mới thay đổi rõ.
function applySkinTone(ctx: CanvasRenderingContext2D, width: number, height: number, amount: number): void {
  if (amount === 0 || width < 3 || height < 3) return;
  const shift = amount / 100;
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const midLuma = 1 - Math.abs((r + g + b) / 3 - 168) / 168; // ưu tiên tông trung bình
    const skinWeight = Math.min(1, Math.max(0, (r - b - 10) / 46)) * Math.min(1, Math.max(0, midLuma));
    if (skinWeight <= 0.02) continue;
    data[i] = clampByte(r + 26 * shift * skinWeight);
    data[i + 1] = clampByte(g + 7 * shift * skinWeight);
    data[i + 2] = clampByte(b - 13 * shift * skinWeight);
  }
  ctx.putImageData(imageData, 0, 0);
}

function clampByte(value: number): number {
  return value < 0 ? 0 : value > 255 ? 255 : value;
}

// ---- AI trên máy: làm mờ phông / mịn da theo mặt nạ tách người ----

// Hoà bản làm mờ vào bản gốc qua mặt nạ AI (person hoặc skin). Mặt nạ ở độ
// phân giải mô hình (256×256) được phóng lên kèm nội suy mềm nên mép chuyển
// tự nhiên, không cắt sắc. Chỉ dùng canvas + filter như phần mịn da thường.
function applyMaskedBlur(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  masks: PhotoMasks,
  strength: number,
  channel: 'person' | 'skin',
): void {
  if (width < 4 || height < 4 || strength <= 0) return;
  if (!('filter' in ctx) || typeof document === 'undefined') return;
  const values = channel === 'person' ? masks.person : masks.skin;
  if (values.length < masks.width * masks.height) return;
  const unit = Math.min(width, height);
  const blurRadius = channel === 'person'
    ? unit * 0.014 * (0.3 + strength / 100)
    : Math.max(1.5, unit * 0.0055 * (0.35 + strength / 100));
  // Độ mạnh đi vào kênh alpha của mặt nạ: person là làm mờ thật (mạnh gần đầy),
  // skin hoà nhẹ như mịn da thường.
  const maskAlpha = channel === 'person' ? 0.72 + (strength / 100) * 0.2 : 0.3 + (strength / 100) * 0.45;

  const blurred = document.createElement('canvas');
  blurred.width = width;
  blurred.height = height;
  const bctx = blurred.getContext('2d');
  if (!bctx) return;
  bctx.filter = `blur(${blurRadius.toFixed(2)}px)`;
  bctx.drawImage(ctx.canvas, 0, 0);
  bctx.filter = 'none';

  const maskTile = document.createElement('canvas');
  maskTile.width = Math.max(1, masks.width);
  maskTile.height = Math.max(1, masks.height);
  const mctx = maskTile.getContext('2d');
  if (!mctx) return;
  const image = mctx.createImageData(maskTile.width, maskTile.height);
  for (let index = 0; index < masks.width * masks.height; index++) {
    const offset = index * 4;
    image.data[offset] = 255;
    image.data[offset + 1] = 255;
    image.data[offset + 2] = 255;
    image.data[offset + 3] = Math.min(255, Math.round((values[index] / 255) * maskAlpha * 255));
  }
  mctx.putImageData(image, 0, 0);

  const layer = document.createElement('canvas');
  layer.width = width;
  layer.height = height;
  const lctx = layer.getContext('2d');
  if (!lctx) return;
  lctx.drawImage(blurred, 0, 0);
  lctx.globalCompositeOperation = 'destination-in';
  lctx.imageSmoothingEnabled = true;
  lctx.imageSmoothingQuality = 'high';
  lctx.drawImage(maskTile, 0, 0, width, height);
  ctx.drawImage(layer, 0, 0);
}

// ---- Tẩy mụn / màu môi / trắng răng: nét cọ lưu vector, vẽ lại khi render ----

export type RetouchTool = 'heal' | 'lip' | 'whiten' | 'erase';

export type RetouchPoint = { x: number; y: number }; // chuẩn hoá theo khung ảnh đã cắt

export type RetouchStroke = {
  id: string;
  tool: RetouchTool;
  radius: number; // chuẩn hoá theo min(w,h) của khung ảnh, 0.004..0.06
  shade?: string; // màu môi (hex), chỉ dùng cho tool 'lip'
  points: RetouchPoint[];
};

export type PhotoState = {
  edits: PhotoEdits;
  strokes: RetouchStroke[];
};

export const RETOUCH_RADIUS_MIN = 0.004;
export const RETOUCH_RADIUS_MAX = 0.06;

export const RETOUCH_LIP_SHADES: { id: string; label: string; hex: string }[] = [
  { id: 'do-tuoi', label: 'Đỏ tươi', hex: '#d43a4c' },
  { id: 'do-tram', label: 'Đỏ trầm', hex: '#b23a48' },
  { id: 'hong-dao', label: 'Hồng đào', hex: '#e8788a' },
  { id: 'cam-dat', label: 'Cam đất', hex: '#c96a4f' },
  { id: 'nau-go', label: 'Nâu gỗ', hex: '#8f5a54' },
  { id: 'nude', label: 'Nude hồng', hex: '#b8766f' },
];

let scratchCanvas: HTMLCanvasElement | null = null;

function getScratchCanvas(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (!scratchCanvas) scratchCanvas = document.createElement('canvas');
  if (scratchCanvas.width !== width || scratchCanvas.height !== height) {
    scratchCanvas.width = width;
    scratchCanvas.height = height;
  }
  return scratchCanvas;
}

// Mặt nạ tròn mềm (solid ở giữa, mờ dần ra mép) dùng chung cho mọi nét cọ.
function paintSoftMask(target: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  const gradient = target.createRadialGradient(x, y, radius * 0.18, x, y, radius);
  gradient.addColorStop(0, 'rgba(0,0,0,1)');
  gradient.addColorStop(0.62, 'rgba(0,0,0,.82)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  target.fillStyle = gradient;
  target.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function drawRetouchDab(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  tool: RetouchTool,
  shade: string,
): void {
  if (radius < 1) return;
  if (tool === 'heal') {
    // Lấy vùng quanh nốt mụn, làm mờ mạnh rồi đè lại bằng mặt nạ mềm —
    // nốt mụn hoà vào màu da quanh nó, giữ được sắc độ chung.
    const pad = radius * 1.35;
    const box = radius + pad;
    const sample = getScratchCanvas(Math.ceil(box * 2), Math.ceil(box * 2));
    if (!sample) return;
    const sctx = sample.getContext('2d')!;
    sctx.clearRect(0, 0, sample.width, sample.height);
    sctx.filter = `blur(${(radius * 0.42).toFixed(2)}px)`;
    sctx.drawImage(ctx.canvas, x - box, y - box, box * 2, box * 2, 0, 0, box * 2, box * 2);
    sctx.filter = 'none';
    sctx.globalCompositeOperation = 'destination-in';
    paintSoftMask(sctx, box, box, radius);
    sctx.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.drawImage(sample, x - box, y - box);
    ctx.restore();
    return;
  }
  if (tool === 'lip') {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = 0.42;
    paintSoftColor(ctx, x, y, radius, shade);
    ctx.globalCompositeOperation = 'soft-light';
    ctx.globalAlpha = 0.34;
    paintSoftColor(ctx, x, y, radius, shade);
    ctx.restore();
    return;
  }
  if (tool === 'erase') {
    // Xóa khối ảnh: lấy nền quanh vùng quét, hoà mạnh rồi đè kín — quét vài
    // lần để vật thể nhỏ (dây, rác, vết bẩn nền) tan dần vào nền xung quanh.
    const pad = radius * 1.6;
    const box = radius + pad;
    const sample = getScratchCanvas(Math.ceil(box * 2), Math.ceil(box * 2));
    if (!sample) return;
    const sctx = sample.getContext('2d')!;
    sctx.clearRect(0, 0, sample.width, sample.height);
    sctx.filter = `blur(${(radius * 0.62).toFixed(2)}px)`;
    sctx.drawImage(ctx.canvas, x - box, y - box, box * 2, box * 2, 0, 0, box * 2, box * 2);
    sctx.filter = 'none';
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.drawImage(sample, x - box, y - box);
    ctx.restore();
    return;
  }
  // whiten: khử màu + sáng nhẹ vùng chấm (răng, trắng mắt)
  const pad = radius * 1.3;
  const box = radius + pad;
  const sample = getScratchCanvas(Math.ceil(box * 2), Math.ceil(box * 2));
  if (!sample) return;
  const sctx = sample.getContext('2d')!;
  sctx.clearRect(0, 0, sample.width, sample.height);
  sctx.filter = 'saturate(0.12) brightness(1.32)';
  sctx.drawImage(ctx.canvas, x - box, y - box, box * 2, box * 2, 0, 0, box * 2, box * 2);
  sctx.filter = 'none';
  sctx.globalCompositeOperation = 'destination-in';
  paintSoftMask(sctx, box, box, radius);
  sctx.globalCompositeOperation = 'source-over';
  ctx.save();
  ctx.globalAlpha = 0.72;
  ctx.drawImage(sample, x - box, y - box);
  ctx.restore();
}

function paintSoftColor(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, shade: string): void {
  const gradient = ctx.createRadialGradient(x, y, radius * 0.1, x, y, radius);
  gradient.addColorStop(0, shade);
  gradient.addColorStop(1, hexToTransparent(shade));
  ctx.fillStyle = gradient;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function hexToTransparent(hex: string): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!match) return 'rgba(0,0,0,0)';
  const value = match[1];
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r},${g},${b},0)`;
}

// Vẽ toàn bộ nét retouch lên khung kết quả (preview hoặc bản xuất).
export function applyRetouch(ctx: CanvasRenderingContext2D, width: number, height: number, strokes: RetouchStroke[]): void {
  const unit = Math.min(width, height);
  for (const stroke of strokes) {
    const radius = Math.max(1, stroke.radius * unit);
    const shade = stroke.shade ?? RETOUCH_LIP_SHADES[0].hex;
    const points = stroke.points;
    if (points.length === 0) continue;
    if (points.length === 1) {
      drawRetouchDab(ctx, points[0].x * width, points[0].y * height, radius, stroke.tool, shade);
      continue;
    }
    for (let index = 1; index < points.length; index++) {
      const from = points[index - 1];
      const to = points[index];
      const x0 = from.x * width;
      const y0 = from.y * height;
      const x1 = to.x * width;
      const y1 = to.y * height;
      const dist = Math.hypot(x1 - x0, y1 - y0);
      const steps = Math.max(1, Math.ceil(dist / (radius * 0.4)));
      for (let step = 0; step <= steps; step++) {
        const t = steps === 0 ? 0 : step / steps;
        drawRetouchDab(ctx, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, radius, stroke.tool, shade);
      }
    }
  }
}

export const EXPORT_FORMATS = ['jpeg', 'png', 'webp'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export const EXPORT_FORMAT_META: Record<ExportFormat, { label: string; mime: string; ext: string; qualityAware: boolean }> = {
  jpeg: { label: 'JPG', mime: 'image/jpeg', ext: 'jpg', qualityAware: true },
  png: { label: 'PNG', mime: 'image/png', ext: 'png', qualityAware: false },
  webp: { label: 'WEBP', mime: 'image/webp', ext: 'webp', qualityAware: true },
};
