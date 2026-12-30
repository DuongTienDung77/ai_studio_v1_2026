// HP Photo — AI chạy trên máy, lấy theo cơ chế của gói DarkRoom (công cụ chỉnh
// ảnh của đồng nghiệp): nhóm mô hình MediaPipe "Selfie Multiclass Segmenter" —
// chính là mô hình `person-parts` mà DarkRoom dùng để tách người/vùng da
// (Apache-2.0). Mô hình tải về máy MỘT lần, lưu vào Cache API rồi chạy cục bộ
// bằng WebAssembly: ảnh không được gửi lên bất kỳ máy chủ nào, kể cả máy chủ
// Hàn Phong AI. HP Photo không nối Gemini hay AI đám mây nào.

import { type PhotoMasks } from './pipeline';

export type AiMasks = PhotoMasks & { frameKey: string };

// Nguồn mô hình: thử tự host trước (khi file tflite đã nằm trên studio.hpai.online),
// hỏng thì tải từ máy chủ Google MediaPipe — đúng URL mà gói DarkRoom dùng trong
// tools/models/portrait.py. Bản wasm/ESM của MediaPipe Tasks Vision nạp trực tiếp
// từ CDN lúc người dùng bật AI, không thêm dependency vào bundle; một nguồn hỏng
// thì tự thử nguồn kế tiếp.
const AI_MODEL_SOURCES = [
  'models/selfie_multiclass_256x256.tflite',
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite',
];

const VISION_SOURCES = [
  {
    code: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21',
    wasm: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm',
  },
  {
    code: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0',
    wasm: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm',
  },
];

// Kích thước đúng của selfie_multiclass_256x256.tflite (float32) — dùng làm
// mốc tiến trình khi header content-length bị thiếu.
export const AI_MODEL_BYTES = 16371837;
export const AI_CACHE_NAME = 'hp-photo-ai-model';
const AI_FLAG_KEY = 'hp-photo-ai-model-ok';

type VisionModule = {
  FilesetResolver: { forVisionTasks: (path: string) => Promise<unknown> };
  ImageSegmenter: {
    createFromOptions: (fileset: unknown, options: Record<string, unknown>) => Promise<SegmenterLike>;
  };
};

type MaskLike = { width: number; height: number; getAsFloat32Array: () => Float32Array; close?: () => void };
type ResultLike = { confidenceMasks?: MaskLike[]; close?: () => void };
type SegmenterLike = { segment: (image: HTMLCanvasElement) => ResultLike; close?: () => void };

function modelSourceUrls(): string[] {
  return AI_MODEL_SOURCES.map((source) => new URL(source, document.baseURI).href);
}

// Lỗi hủy việc — đúng tên "AbortError" để PhotoStudioApp nhận biết bấm Dừng.
function createAbortError(): Error {
  const error = new Error('Đã dừng tác vụ AI');
  error.name = 'AbortError';
  return error;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

// Mô hình đã nằm trong máy chưa? (đã tải một lần nào đó trước đây)
export async function isAiModelCached(): Promise<boolean> {
  try {
    if (typeof caches !== 'undefined') {
      const cache = await caches.open(AI_CACHE_NAME);
      for (const url of modelSourceUrls()) {
        if (await cache.match(url).catch(() => undefined)) return true;
      }
    }
  } catch {
    // Cache API không khả dụng — kiểm tra tiếp bằng cờ localStorage.
  }
  try {
    return localStorage.getItem(AI_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

// Tải mô hình về máy (một lần), lưu vào Cache API để lần sau dùng offline.
// onProgress báo 0..1 cho thanh tiến trình trong hộp thoại "Tải mô hình AI?".
// signal cho phép người dùng bấm "Dừng" để hủy giữa đường (tính năng Render LUT).
export async function fetchAiModel(onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<Uint8Array> {
  let cache: Cache | null = null;
  try {
    if (typeof caches !== 'undefined') cache = await caches.open(AI_CACHE_NAME);
  } catch {
    cache = null;
  }
  let lastError: unknown = null;
  for (const url of modelSourceUrls()) {
    if (signal?.aborted) throw createAbortError();
    try {
      if (cache) {
        const hit = await cache.match(url).catch(() => undefined);
        if (hit) {
          onProgress(1);
          return new Uint8Array(await hit.arrayBuffer());
        }
      }
      return await downloadModel(url, cache, onProgress, signal);
    } catch (error) {
      if (isAbortError(error)) throw error;
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('không tải được mô hình AI');
}

async function downloadModel(url: string, cache: Cache | null, onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<Uint8Array> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('không tải được mô hình AI');
  const total = Number(response.headers.get('content-length')) || AI_MODEL_BYTES;

  if (!response.body) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    onProgress(1);
    if (cache) await putModelInCache(cache, url, bytes);
    return bytes;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    if (signal?.aborted) {
      await reader.cancel().catch(() => undefined);
      throw createAbortError();
    }
    const step = await reader.read();
    if (step.done) break;
    if (step.value) {
      chunks.push(step.value);
      received += step.value.length;
      onProgress(Math.min(0.99, received / Math.max(1, total)));
    }
  }
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  onProgress(1);
  if (cache) await putModelInCache(cache, url, bytes);
  return bytes;
}

async function putModelInCache(cache: Cache, url: string, bytes: Uint8Array): Promise<void> {
  try {
    const body = bytes.slice().buffer as ArrayBuffer;
    await cache.put(url, new Response(body, {
      headers: { 'content-type': 'application/octet-stream', 'content-length': String(bytes.length) },
    }));
    try {
      localStorage.setItem(AI_FLAG_KEY, '1');
    } catch {
      // Cờ chỉ để đỡ kiểm tra cache — lỗi thì bỏ qua.
    }
  } catch {
    // Không lưu được (duyệt riêng tư…) — phiên này vẫn dùng được.
  }
}

let segmenterPromise: Promise<SegmenterLike> | null = null;

async function createSegmenter(bytes: Uint8Array): Promise<SegmenterLike> {
  let lastError: unknown = null;
  for (const source of VISION_SOURCES) {
    for (const delegate of ['GPU', 'CPU'] as const) {
      try {
        const vision = await import(/* @vite-ignore */ `${source.code}/vision_bundle.mjs`) as unknown as VisionModule;
        if (!vision?.FilesetResolver?.forVisionTasks || !vision?.ImageSegmenter?.createFromOptions) {
          throw new Error('tasks-vision thiếu API cần dùng');
        }
        const fileset = await vision.FilesetResolver.forVisionTasks(source.wasm);
        return await vision.ImageSegmenter.createFromOptions(fileset, {
          baseOptions: { modelAssetBuffer: new Uint8Array(bytes), delegate },
          runningMode: 'IMAGE',
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        });
      } catch (error) {
        lastError = error;
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('không khởi chạy được mô hình AI');
}

function getSegmenter(bytes: Uint8Array): Promise<SegmenterLike> {
  if (!segmenterPromise) {
    segmenterPromise = createSegmenter(bytes).catch((error) => {
      segmenterPromise = null;
      throw error;
    });
  }
  return segmenterPromise;
}

// Chạy phân tích trên bản nền hiện tại (không có nét cọ). Kết quả là mặt nạ
// "người" và "da" ở độ phân giải mô hình 256×256 — phóng lên kèm nội suy mềm
// khi áp dụng nên mép tách tự nhiên. signal cho phép dừng giữa đường.
export async function runAiAnalysis(source: HTMLCanvasElement, frameKey: string, bytes: Uint8Array, signal?: AbortSignal): Promise<AiMasks> {
  if (signal?.aborted) throw createAbortError();
  const segmenter = await getSegmenter(bytes);
  if (signal?.aborted) throw createAbortError();
  const result = segmenter.segment(source);
  const masks = result.confidenceMasks ?? [];
  if (masks.length < 4) {
    masks.forEach((mask) => mask.close?.());
    result.close?.();
    throw new Error('mô hình trả kết quả không đúng dạng');
  }
  const width = masks[0].width;
  const height = masks[0].height;
  const count = width * height;
  // Thứ tự lớp của selfie_multiclass_256x256:
  // 0 background · 1 hair · 2 body-skin · 3 face-skin · 4 clothes · 5 others
  const background = masks[0].getAsFloat32Array();
  const bodySkin = masks[2].getAsFloat32Array();
  const faceSkin = masks[3].getAsFloat32Array();
  const person = new Uint8Array(count);
  const skin = new Uint8Array(count);
  for (let index = 0; index < count; index++) {
    person[index] = Math.round(Math.min(1, Math.max(0, 1 - background[index])) * 255);
    const share = Math.max(bodySkin[index] ?? 0, faceSkin[index] ?? 0);
    skin[index] = Math.round(Math.min(1, Math.max(0, share)) * 255);
  }
  masks.forEach((mask) => mask.close?.());
  result.close?.();
  return { width, height, person, skin, frameKey };
}

// Đóng gói mặt nạ thành ảnh PNG (kênh R = da, G = người) để đưa vào phiên tự
// lưu IndexedDB — mở lại app vẫn giữ hiệu ứng AI mà không cần phân tích lại.
export async function encodeMasksToBlob(masks: PhotoMasks): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = masks.width;
  canvas.height = masks.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const image = ctx.createImageData(masks.width, masks.height);
  for (let index = 0; index < masks.width * masks.height; index++) {
    const offset = index * 4;
    image.data[offset] = masks.skin[index] ?? 0;
    image.data[offset + 1] = masks.person[index] ?? 0;
    image.data[offset + 2] = 0;
    image.data[offset + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
}

export async function decodeMasksFromBlob(blob: Blob): Promise<PhotoMasks | null> {
  try {
    if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return null;
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const count = canvas.width * canvas.height;
    const person = new Uint8Array(count);
    const skin = new Uint8Array(count);
    for (let index = 0; index < count; index++) {
      skin[index] = image.data[index * 4];
      person[index] = image.data[index * 4 + 1];
    }
    return { width: canvas.width, height: canvas.height, person, skin };
  } catch {
    return null;
  }
}
