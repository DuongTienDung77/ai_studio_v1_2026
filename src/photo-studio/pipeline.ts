// HP Photo — editing pipeline. Pure math helpers live here so they can be unit
// tested in node; renderPhoto() applies the full chain on a canvas. All edits
// are deterministic: preview and export share this exact code path.

export type CropRect = { x: number; y: number; w: number; h: number };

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
  rotate: 0,
  flipH: false,
  flipV: false,
  crop: { ...FULL_CROP },
};

export type PhotoPreset = {
  id: string;
  label: string;
  hint: string;
  edits: Partial<Omit<PhotoEdits, 'rotate' | 'flipH' | 'flipV' | 'crop'>>;
};

// Presets only touch tone/color fields — geometry (rotate/flip/crop) survives.
export const PHOTO_PRESETS: PhotoPreset[] = [
  { id: 'original', label: 'Gốc', hint: 'Không áp dụng bộ lọc', edits: {} },
  { id: 'crisp', label: 'Sáng nét', hint: 'Phơi sáng cân bằng, ảnh sạch', edits: { exposure: 12, contrast: 14, sharpen: 28 } },
  { id: 'warm', label: 'Ánh vàng', hint: 'Tông ấm cho ảnh ngoài trời', edits: { temperature: 32, saturation: 8, brightness: 6, shadows: 10 } },
  { id: 'cool', label: 'Trầm lạnh', hint: 'Tông lạnh, tối giản', edits: { temperature: -28, contrast: 10, saturation: -6 } },
  { id: 'film', label: 'Phim retro', hint: 'Hạt film, viền tối nhẹ', edits: { temperature: 16, contrast: 12, saturation: -14, grain: 26, vignette: 20 } },
  { id: 'mono', label: 'Đen trắng', hint: 'Tương phản đen trắng cổ điển', edits: { saturation: -100, contrast: 20, sharpen: 18 } },
  { id: 'vivid', label: 'Rực rỡ', hint: 'Màu đậm cho ảnh sản phẩm', edits: { saturation: 30, contrast: 16, sharpen: 22, exposure: 6 } },
  { id: 'soft', label: 'Mềm mại', hint: 'Tông sáng dịu, nền sáng bung', edits: { brightness: 10, contrast: -10, shadows: 24, highlights: -8 } },
  { id: 'portrait', label: 'Chân dung', hint: 'Da sáng mịn, tông ấm nhẹ', edits: { temperature: 12, exposure: 8, shadows: 16, sharpen: 26, vignette: 14 } },
];

const PRESET_FIELDS: (keyof PhotoEdits)[] = [
  'exposure', 'brightness', 'contrast', 'saturation', 'temperature', 'tint',
  'highlights', 'shadows', 'sharpen', 'vignette', 'grain',
];

export function applyPreset(current: PhotoEdits, preset: PhotoPreset): PhotoEdits {
  // Tone/color reset to the preset's values; geometry (rotate/flip/crop) stays.
  const reset: PhotoEdits = {
    ...DEFAULT_EDITS,
    rotate: current.rotate,
    flipH: current.flipH,
    flipV: current.flipV,
    crop: { ...current.crop },
  };
  return { ...reset, ...preset.edits, preset: preset.id };
}

export function isEdited(edits: PhotoEdits): boolean {
  return (
    edits.preset !== 'original' || edits.rotate !== 0 || edits.flipH || edits.flipV ||
    edits.crop.x !== 0 || edits.crop.y !== 0 || edits.crop.w !== 1 || edits.crop.h !== 1 ||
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

// Full pipeline: transform → crop → tone/color pixel loop → sharpen →
// vignette → grain. `maxLongEdge` downscales the output (0 = keep full size).
export function renderPhoto(
  source: PhotoSource,
  edits: PhotoEdits,
  options: { maxLongEdge?: number; background?: string } = {},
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
  if (edits.sharpen > 0) applySharpen(ctx, outW, outH, edits.sharpen / 100 * 0.5);
  if (edits.vignette > 0) applyVignette(ctx, outW, outH, edits.vignette / 100);
  if (edits.grain > 0) applyGrain(ctx, outW, outH, edits.grain / 100);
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

export const EXPORT_FORMATS = ['jpeg', 'png', 'webp'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export const EXPORT_FORMAT_META: Record<ExportFormat, { label: string; mime: string; ext: string; qualityAware: boolean }> = {
  jpeg: { label: 'JPG', mime: 'image/jpeg', ext: 'jpg', qualityAware: true },
  png: { label: 'PNG', mime: 'image/png', ext: 'png', qualityAware: false },
  webp: { label: 'WEBP', mime: 'image/webp', ext: 'webp', qualityAware: true },
};
