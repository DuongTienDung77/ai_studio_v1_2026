// HP Photo — trình chỉnh sửa ảnh chạy hoàn toàn trên thiết bị cho hệ sinh thái
// Hàn Phong AI. Luồng: 01 Tải ảnh lên → 02 Chỉnh sửa ảnh → 03 Xuất ảnh.
// Phiên làm việc tự lưu vào IndexedDB để "Tiếp tục chỉnh sửa" lần sau.

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Bandage,
  Check,
  CircleAlert,
  Copy,
  Crop,
  Download,
  Eraser,
  Eye,
  FlipHorizontal,
  FlipVertical,
  ImagePlus,
  Loader2,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Trash2,
  Undo2,
  Redo2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  applyPreset,
  applyRetouch,
  clampCrop,
  DEFAULT_EDITS,
  EXPORT_FORMAT_META,
  isEdited,
  PHOTO_PRESETS,
  PRESET_GROUPS,
  PhotoEdits,
  PhotoPreset,
  PhotoState,
  renderPhoto,
  remapCrop,
  RETOUCH_LIP_SHADES,
  RETOUCH_RADIUS_MAX,
  RETOUCH_RADIUS_MIN,
  type CropRect,
  type ExportFormat,
  type RetouchStroke,
  type RetouchTool,
} from './pipeline';
import { clearSession, loadSession, saveSession, type PhotoSession } from './session';
import { resizeCanvasTo } from '../image-export';
import { EXPORT_TIERS, TIER_LONG_EDGE, targetExportSize, type ExportTier } from '../resolution-presets';

const MAX_PHOTOS = 12;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const PREVIEW_MAX = 1500;
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp', 'image/avif'];

type PhotoBitmap = ImageBitmap | HTMLImageElement;

type PhotoItem = {
  id: string;
  name: string;
  blob: Blob;
  bitmap: PhotoBitmap;
  width: number;
  height: number;
  thumbUrl: string;
  edits: PhotoEdits;
  strokes: RetouchStroke[];
  past: PhotoState[];
  future: PhotoState[];
};

type ToolId = 'filters' | 'adjust' | 'beauty' | 'frame' | 'export';

type CropDrag = {
  mode: 'move' | 'nw' | 'ne' | 'se' | 'sw';
  startRect: CropRect;
  startX: number;
  startY: number;
  aspect: number | null;
  viewW: number;
  viewH: number;
};

const TOOLS: { id: ToolId; label: string; icon: typeof Wand2 }[] = [
  { id: 'filters', label: 'Bộ lọc', icon: Wand2 },
  { id: 'beauty', label: 'Làm đẹp', icon: Sparkles },
  { id: 'adjust', label: 'Điều chỉnh', icon: SlidersHorizontal },
  { id: 'frame', label: 'Khung hình', icon: Crop },
  { id: 'export', label: 'Xuất ảnh', icon: Download },
];

const RETOUCH_BRUSHES: { tool: RetouchTool; label: string; hint: string; icon: typeof Wand2 }[] = [
  { tool: 'heal', label: 'Tẩy mụn', hint: 'Chấm lên mụn, nốt đỏ để hoà vào da', icon: Bandage },
  { tool: 'lip', label: 'Màu môi', hint: 'Quét nhẹ lên môi để tô màu', icon: Palette },
  { tool: 'whiten', label: 'Trắng răng', hint: 'Quét lên răng để tẩy sáng', icon: Smile },
];

const ASPECT_OPTIONS: { id: string; label: string; ratio: number | null }[] = [
  { id: 'free', label: 'Tự do', ratio: null },
  { id: '1:1', label: '1 : 1', ratio: 1 },
  { id: '4:5', label: '4 : 5', ratio: 4 / 5 },
  { id: '3:4', label: '3 : 4', ratio: 3 / 4 },
  { id: '2:3', label: '2 : 3', ratio: 2 / 3 },
  { id: '16:9', label: '16 : 9', ratio: 16 / 9 },
];

// Mức xuất theo công thức độ phân giải chung: Gốc hoặc 2K/4K/8K
// (cạnh dài 2048/4096/8192 — đúng cặp px nếu ảnh đúng tỉ lệ chuẩn).
type ExportSizeChoice = 'full' | ExportTier;

const SIZE_OPTIONS: { value: ExportSizeChoice; label: string }[] = [
  { value: 'full', label: 'Gốc' },
  { value: '2K', label: '2K · 2048px' },
  { value: '4K', label: '4K · 4096px' },
  { value: '8K', label: '8K · 8192px' },
];

function decodeImage(blob: Blob): Promise<{ bitmap: PhotoBitmap; width: number; height: number }> {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(blob, { imageOrientation: 'from-image' })
      .then((bitmap) => ({ bitmap, width: bitmap.width, height: bitmap.height }))
      .catch(() => createImageBitmap(blob).then((bitmap) => ({ bitmap, width: bitmap.width, height: bitmap.height })));
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ bitmap: image, width: image.naturalWidth, height: image.naturalHeight });
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('decode-failed'));
    };
    image.src = url;
  });
}

function releaseBitmap(bitmap: PhotoBitmap): void {
  if (typeof ImageBitmap !== 'undefined' && bitmap instanceof ImageBitmap) bitmap.close();
}

function sanitizeStem(name: string): string {
  const stem = name.replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return stem || 'anh';
}

function formatSigned(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

function centeredAspectRect(ratio: number, viewW: number, viewH: number): CropRect {
  let w = 1;
  let h = (w * viewW) / (viewH * ratio);
  if (h > 1) {
    h = 1;
    w = (h * viewH * ratio) / viewW;
  }
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}

// Thanh "kích cỡ cọ" 6..100 → bán kính chuẩn hoá theo cạnh ngắn khung ảnh.
function brushFraction(size: number): number {
  return RETOUCH_RADIUS_MIN + (size / 100) * (RETOUCH_RADIUS_MAX - RETOUCH_RADIUS_MIN) * 0.62;
}

export default function PhotoStudioApp() {
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [activeId, setActiveId] = useState('');
  const [tool, setTool] = useState<ToolId>('filters');
  const [cropMode, setCropMode] = useState(false);
  const [cropDraft, setCropDraft] = useState<CropRect | null>(null);
  const [cropAspect, setCropAspect] = useState<string>('free');
  const [showOriginal, setShowOriginal] = useState(false);
  const [busy, setBusy] = useState('');
  const [exportFormat, setExportFormat] = useState<ExportFormat>('jpeg');
  const [exportQuality, setExportQuality] = useState(92);
  const [exportSize, setExportSize] = useState<ExportSizeChoice>('full');
  const [restorable, setRestorable] = useState<PhotoSession | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [toast, setToast] = useState('');
  const [notice, setNotice] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [retouchTool, setRetouchTool] = useState<RetouchTool | 'none'>('none');
  const [brushSize, setBrushSize] = useState(34);
  const [lipShade, setLipShade] = useState(RETOUCH_LIP_SHADES[0].hex);
  const [brushPos, setBrushPos] = useState<{ x: number; y: number } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageFrameRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stripInputRef = useRef<HTMLInputElement>(null);
  const gestureRef = useRef<{ id: string; state: PhotoState } | null>(null);
  const cropDragRef = useRef<CropDrag | null>(null);
  const baseRenderRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<RetouchStroke[]>([]);
  const paintStrokeRef = useRef<RetouchStroke | null>(null);
  const repaintFrameRef = useRef<number>(0);

  const activeItem = useMemo(() => photos.find((item) => item.id === activeId) ?? null, [photos, activeId]);
  const editedCount = useMemo(() => photos.filter((item) => isEdited(item.edits) || item.strokes.length > 0).length, [photos]);

  useEffect(() => {
    let active = true;
    loadSession().then((session) => { if (active) setRestorable(session); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Tự lưu phiên: sau khi người dùng dừng thao tác ~1.2s.
  useEffect(() => {
    if (photos.length === 0) return;
    setSaveState('saving');
    const timer = window.setTimeout(() => {
      const session: PhotoSession = {
        savedAt: Date.now(),
        activeId,
        photos: photos.map((item) => ({ id: item.id, name: item.name, blob: item.blob, edits: item.edits, strokes: item.strokes, past: item.past, future: item.future })),
      };
      saveSession(session)
        .then(() => setSaveState('saved'))
        .catch(() => setSaveState('idle'));
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [photos, activeId]);

  // Vẽ canvas: chỉnh sửa bản thường, bản gốc khi giữ nút so sánh, khung đầy
  // đủ khi đang cắt ảnh. Bản nền chưa có nét cọ được giữ lại (baseRenderRef)
  // để vẽ nét retouch mới nhanh trong lúc đang kéo cọ.
  useEffect(() => {
    if (!activeItem || !canvasRef.current) return;
    strokesRef.current = activeItem.strokes;
    const frame = window.requestAnimationFrame(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (showOriginal) {
        const plain = renderPhoto(activeItem.bitmap, { ...DEFAULT_EDITS }, { maxLongEdge: PREVIEW_MAX });
        canvas.width = plain.width;
        canvas.height = plain.height;
        canvas.getContext('2d')!.drawImage(plain, 0, 0);
        baseRenderRef.current = null;
        return;
      }
      const edits: PhotoEdits = cropMode && cropDraft
        ? { ...activeItem.edits, crop: { x: 0, y: 0, w: 1, h: 1 } }
        : activeItem.edits;
      // Nét retouch tính theo khung đã cắt — tạm ẩn khi đang xem khung cắt.
      const strokes: RetouchStroke[] = cropMode ? [] : activeItem.strokes;
      const base = renderPhoto(activeItem.bitmap, edits, { maxLongEdge: PREVIEW_MAX });
      baseRenderRef.current = base;
      canvas.width = base.width;
      canvas.height = base.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(base, 0, 0);
      if (strokes.length > 0) applyRetouch(ctx, base.width, base.height, strokes);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeItem, showOriginal, cropMode, cropDraft]);

  function flash(message: string) {
    setToast(message);
  }

  function snapshotState(item: PhotoItem): PhotoState {
    return { edits: item.edits, strokes: item.strokes };
  }

  function pushHistory(id: string, snapshot: PhotoState) {
    setPhotos((current) => current.map((item) => item.id === id
      ? { ...item, past: [...item.past.slice(-39), snapshot], future: [] }
      : item));
  }

  function patchActiveEdits(patch: Partial<PhotoEdits>, historySnapshot?: PhotoState) {
    if (!activeItem) return;
    if (historySnapshot) pushHistory(activeItem.id, historySnapshot);
    const id = activeItem.id;
    setPhotos((current) => current.map((item) => item.id === id
      ? { ...item, edits: { ...item.edits, ...patch } }
      : item));
  }

  function patchActiveStrokes(strokes: RetouchStroke[], historySnapshot?: PhotoState) {
    if (!activeItem) return;
    if (historySnapshot) pushHistory(activeItem.id, historySnapshot);
    const id = activeItem.id;
    setPhotos((current) => current.map((item) => item.id === id
      ? { ...item, strokes }
      : item));
  }

  function beginGesture() {
    if (!activeItem) return;
    gestureRef.current = { id: activeItem.id, state: snapshotState(activeItem) };
  }

  function endGesture() {
    const gesture = gestureRef.current;
    gestureRef.current = null;
    if (!gesture || !activeItem || gesture.id !== activeItem.id) return;
    if (JSON.stringify(gesture.state) === JSON.stringify(snapshotState(activeItem))) return;
    pushHistory(gesture.id, gesture.state);
  }

  function updateActive(patch: Partial<PhotoEdits>) {
    if (!activeItem) return;
    const id = activeItem.id;
    setPhotos((current) => current.map((item) => item.id === id
      ? { ...item, edits: { ...item.edits, ...patch } }
      : item));
  }

  function undo() {
    if (!activeItem || activeItem.past.length === 0) return;
    const id = activeItem.id;
    setPhotos((current) => current.map((item) => {
      if (item.id !== id || item.past.length === 0) return item;
      const previous = item.past[item.past.length - 1];
      return {
        ...item,
        past: item.past.slice(0, -1),
        future: [...item.future, snapshotState(item)],
        edits: previous.edits,
        strokes: previous.strokes,
      };
    }));
  }

  function redo() {
    if (!activeItem || activeItem.future.length === 0) return;
    const id = activeItem.id;
    setPhotos((current) => current.map((item) => {
      if (item.id !== id || item.future.length === 0) return item;
      const next = item.future[item.future.length - 1];
      return {
        ...item,
        past: [...item.past, snapshotState(item)],
        future: item.future.slice(0, -1),
        edits: next.edits,
        strokes: next.strokes,
      };
    }));
  }

  function resetEdits() {
    if (!activeItem) return;
    pushHistory(activeItem.id, snapshotState(activeItem));
    const id = activeItem.id;
    setPhotos((current) => current.map((item) => item.id === id
      ? { ...item, edits: { ...DEFAULT_EDITS, crop: { ...DEFAULT_EDITS.crop } }, strokes: [] }
      : item));
    setCropMode(false);
    setCropDraft(null);
    flash('Đã đặt lại toàn bộ chỉnh sửa');
  }

  function commitStroke(stroke: RetouchStroke) {
    if (!activeItem) return;
    patchActiveStrokes([...activeItem.strokes, stroke], snapshotState(activeItem));
  }

  function clearStrokes() {
    if (!activeItem || activeItem.strokes.length === 0) return;
    patchActiveStrokes([], snapshotState(activeItem));
    flash('Đã xoá các nét đã vẽ');
  }

  async function acceptFiles(files: FileList | File[] | null): Promise<void> {
    const list = Array.from(files ?? []);
    if (!list.length) return;
    const available = MAX_PHOTOS - photos.length;
    if (available <= 0) { flash(`Tối đa ${MAX_PHOTOS} ảnh trong một phiên`); return; }
    const accepted = list.slice(0, available);
    if (list.length > available) flash(`Chỉ thêm ${available} ảnh — tối đa ${MAX_PHOTOS} ảnh mỗi phiên`);
    setBusy('Đang đọc ảnh…');
    const created: PhotoItem[] = [];
    for (const file of accepted) {
      if (!ACCEPTED_TYPES.includes(file.type)) { flash(`${file.name}: định dạng chưa hỗ trợ (JPG · PNG · WEBP · GIF · BMP)`); continue; }
      if (file.size > MAX_FILE_BYTES) { flash(`${file.name}: quá 25 MB`); continue; }
      try {
        const decoded = await decodeImage(file);
        created.push({
          id: `${Date.now()}-${crypto.randomUUID()}`,
          name: file.name,
          blob: file,
          bitmap: decoded.bitmap,
          width: decoded.width,
          height: decoded.height,
          thumbUrl: URL.createObjectURL(file),
          edits: { ...DEFAULT_EDITS, crop: { ...DEFAULT_EDITS.crop } },
          strokes: [],
          past: [],
          future: [],
        });
      } catch {
        flash(`${file.name}: không đọc được ảnh này`);
      }
    }
    setBusy('');
    if (!created.length) return;
    setPhotos((current) => [...current, ...created]);
    setActiveId((current) => current || created[0].id);
    setNotice('');
    setTool((current) => (current === 'export' ? 'filters' : current));
  }

  function removePhoto(id: string) {
    const target = photos.find((item) => item.id === id);
    if (!target) return;
    URL.revokeObjectURL(target.thumbUrl);
    releaseBitmap(target.bitmap);
    const remaining = photos.filter((item) => item.id !== id);
    setPhotos(remaining);
    if (remaining.length === 0) {
      setActiveId('');
      setCropMode(false);
      setCropDraft(null);
      void clearSession();
      setRestorable(null);
    } else if (id === activeId) {
      setActiveId(remaining[0].id);
    }
  }

  async function restoreSession() {
    if (!restorable) return;
    setBusy('Đang khôi phục phiên…');
    // Phiên lưu từ bản cũ có thể thiếu strokes hoặc past/future dạng PhotoEdits
    // — chuẩn hoá về PhotoState, dữ liệu lỗi thì bỏ qua từng phần.
    const toState = (entry: unknown): PhotoState => {
      const value = (entry ?? {}) as Partial<PhotoState> & Partial<PhotoEdits>;
      if (value.edits) {
        return {
          edits: { ...DEFAULT_EDITS, ...value.edits, crop: clampCrop(value.edits.crop ?? DEFAULT_EDITS.crop) },
          strokes: Array.isArray(value.strokes) ? value.strokes : [],
        };
      }
      return {
        edits: { ...DEFAULT_EDITS, ...(value as PhotoEdits), crop: clampCrop((value as PhotoEdits).crop ?? DEFAULT_EDITS.crop) },
        strokes: [],
      };
    };
    const restored: PhotoItem[] = [];
    for (const record of restorable.photos) {
      try {
        const decoded = await decodeImage(record.blob);
        restored.push({
          id: record.id,
          name: record.name,
          blob: record.blob,
          bitmap: decoded.bitmap,
          width: decoded.width,
          height: decoded.height,
          thumbUrl: URL.createObjectURL(record.blob),
          edits: { ...DEFAULT_EDITS, ...record.edits, crop: clampCrop(record.edits?.crop ?? DEFAULT_EDITS.crop) },
          strokes: Array.isArray(record.strokes) ? record.strokes : [],
          past: Array.isArray(record.past) ? record.past.map(toState) : [],
          future: Array.isArray(record.future) ? record.future.map(toState) : [],
        });
      } catch {
        // Ảnh lỗi trong phiên cũ — bỏ qua.
      }
    }
    setBusy('');
    if (!restored.length) { flash('Phiên đã cũ, không khôi phục được ảnh nào'); void clearSession(); setRestorable(null); return; }
    setPhotos(restored);
    setActiveId(restorable.activeId && restored.some((item) => item.id === restorable.activeId) ? restorable.activeId : restored[0].id);
    setRestorable(null);
    flash('Đã khôi phục phiên chỉnh sửa');
  }

  function discardSession() {
    void clearSession();
    setRestorable(null);
    flash('Đã xoá phiên đã lưu');
  }

  // ---- Khung hình: xoay, lật, cắt ----

  function rotatePhoto(direction: 1 | -1) {
    if (!activeItem) return;
    const next = ((activeItem.edits.rotate + direction * 90 + 360) % 360) as PhotoEdits['rotate'];
    const change = direction === 1 ? (next === 90 ? 'rot90' : next === 180 ? 'rot180' : 'rot270') : (next === 0 ? 'rot90' : next === 90 ? 'rot270' : 'rot180');
    patchActiveEdits({ rotate: next, crop: remapCrop(activeItem.edits.crop, change) }, snapshotState(activeItem));
  }

  function flipPhoto(axis: 'h' | 'v') {
    if (!activeItem) return;
    const snapshot = snapshotState(activeItem);
    if (axis === 'h') {
      patchActiveEdits({ flipH: !activeItem.edits.flipH, crop: remapCrop(activeItem.edits.crop, 'flipH') }, snapshot);
    } else {
      patchActiveEdits({ flipV: !activeItem.edits.flipV, crop: remapCrop(activeItem.edits.crop, 'flipV') }, snapshot);
    }
  }

  function toggleCropMode() {
    if (!activeItem) return;
    if (cropMode) {
      setCropMode(false);
      setCropDraft(null);
      return;
    }
    setCropAspect('free');
    setCropDraft({ ...activeItem.edits.crop });
    setCropMode(true);
  }

  function pickCropAspect(optionId: string) {
    setCropAspect(optionId);
    if (!activeItem) return;
    const option = ASPECT_OPTIONS.find((entry) => entry.id === optionId);
    if (!option?.ratio) return;
    const swap = activeItem.edits.rotate === 90 || activeItem.edits.rotate === 270;
    const viewW = swap ? activeItem.height : activeItem.width;
    const viewH = swap ? activeItem.width : activeItem.height;
    setCropDraft(centeredAspectRect(option.ratio, viewW, viewH));
  }

  function applyCrop() {
    if (!activeItem || !cropDraft) return;
    patchActiveEdits({ crop: clampCrop(cropDraft) }, snapshotState(activeItem));
    setCropMode(false);
    setCropDraft(null);
    setTool('adjust');
    flash('Đã áp dụng khung cắt');
  }

  function onCropPointerDown(event: ReactPointerEvent, mode: CropDrag['mode']) {
    if (!cropDraft || !activeItem) return;
    event.preventDefault();
    event.stopPropagation();
    const frame = stageFrameRef.current;
    if (!frame) return;
    const swap = activeItem.edits.rotate === 90 || activeItem.edits.rotate === 270;
    const option = ASPECT_OPTIONS.find((entry) => entry.id === cropAspect);
    cropDragRef.current = {
      mode,
      startRect: { ...cropDraft },
      startX: event.clientX,
      startY: event.clientY,
      aspect: option?.ratio ?? null,
      viewW: swap ? activeItem.height : activeItem.width,
      viewH: swap ? activeItem.width : activeItem.height,
    };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  function onCropPointerMove(event: ReactPointerEvent) {
    const drag = cropDragRef.current;
    if (!drag || !cropDraft) return;
    const frame = stageFrameRef.current;
    if (!frame) return;
    const box = frame.getBoundingClientRect();
    const dx = (event.clientX - drag.startX) / box.width;
    const dy = (event.clientY - drag.startY) / box.height;
    const start = drag.startRect;

    if (drag.mode === 'move') {
      setCropDraft(clampCrop({ ...start, x: start.x + dx, y: start.y + dy }));
      return;
    }

    let x = start.x;
    let y = start.y;
    let w = start.w;
    let h = start.h;
    const right = start.x + start.w;
    const bottom = start.y + start.h;
    if (drag.mode === 'se') { w = start.w + dx; h = start.h + dy; }
    if (drag.mode === 'nw') { x = start.x + dx; y = start.y + dy; w = right - x; h = bottom - y; }
    if (drag.mode === 'ne') { w = start.w + dx; y = start.y + dy; h = bottom - y; }
    if (drag.mode === 'sw') { x = start.x + dx; w = right - x; h = start.h + dy; }

    if (drag.aspect) {
      if (drag.mode === 'nw' || drag.mode === 'ne') {
        h = (w * drag.viewW) / (drag.viewH * drag.aspect);
        if (drag.mode === 'nw') y = bottom - h;
      } else {
        h = (w * drag.viewW) / (drag.viewH * drag.aspect);
      }
      if (h > 1) { h = 1; w = (h * drag.viewH * drag.aspect) / drag.viewW; if (drag.mode === 'nw') y = bottom - h; }
    }
    setCropDraft(clampCrop({ x, y, w, h }));
  }

  function onCropPointerEnd(event: ReactPointerEvent) {
    if (!cropDragRef.current) return;
    cropDragRef.current = null;
    try { (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId); } catch { /* already released */ }
  }

  // ---- Làm đẹp: vẽ nét retouch trực tiếp trên khung ảnh ----

  const retouchPainting = Boolean(activeItem) && retouchTool !== 'none' && !cropMode && !showOriginal;

  function framePoint(event: ReactPointerEvent): { x: number; y: number } | null {
    const frame = stageFrameRef.current;
    if (!frame) return null;
    const box = frame.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return null;
    return {
      x: Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)),
      y: Math.min(1, Math.max(0, (event.clientY - box.top) / box.height)),
    };
  }

  function updateBrushCursor(point: { x: number; y: number }) {
    const frame = stageFrameRef.current;
    const canvas = canvasRef.current;
    if (!frame || !canvas || !canvas.width) { setBrushPos(point); return; }
    const box = frame.getBoundingClientRect();
    const scale = box.width / canvas.width;
    const diameter = Math.max(12, 2 * brushFraction(brushSize) * Math.min(canvas.width, canvas.height) * scale);
    frame.style.setProperty('--brush-diameter', `${diameter.toFixed(1)}px`);
    setBrushPos(point);
  }

  function repaintWithStrokes() {
    const canvas = canvasRef.current;
    const base = baseRenderRef.current;
    if (!canvas || !base) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(base, 0, 0);
    const strokes = paintStrokeRef.current
      ? strokesRef.current.concat([paintStrokeRef.current])
      : strokesRef.current;
    if (strokes.length > 0) applyRetouch(ctx, base.width, base.height, strokes);
  }

  function schedulePaintRepaint() {
    if (repaintFrameRef.current) return;
    repaintFrameRef.current = window.requestAnimationFrame(() => {
      repaintFrameRef.current = 0;
      repaintWithStrokes();
    });
  }

  function onStagePointerDown(event: ReactPointerEvent) {
    if (!retouchPainting || !activeItem) return;
    const point = framePoint(event);
    if (!point) return;
    event.preventDefault();
    paintStrokeRef.current = {
      id: `${Date.now()}-${crypto.randomUUID()}`,
      tool: retouchTool,
      radius: brushFraction(brushSize),
      shade: retouchTool === 'lip' ? lipShade : undefined,
      points: [point],
    };
    try { stageFrameRef.current?.setPointerCapture(event.pointerId); } catch { /* already released */ }
    schedulePaintRepaint();
  }

  function onStagePointerMove(event: ReactPointerEvent) {
    if (!retouchPainting) {
      if (brushPos) setBrushPos(null);
      return;
    }
    const point = framePoint(event);
    if (!point) return;
    const stroke = paintStrokeRef.current;
    if (!stroke) {
      updateBrushCursor(point);
      return;
    }
    const frame = stageFrameRef.current;
    const last = stroke.points[stroke.points.length - 1];
    if (frame) {
      const box = frame.getBoundingClientRect();
      const moved = Math.hypot((point.x - last.x) * box.width, (point.y - last.y) * box.height);
      const minMove = Math.max(1, stroke.radius * Math.min(box.width, box.height) * 0.45);
      if (moved < minMove) return;
    }
    stroke.points = [...stroke.points, point];
    updateBrushCursor(point);
    schedulePaintRepaint();
  }

  function onStagePointerEnd(event: ReactPointerEvent) {
    const stroke = paintStrokeRef.current;
    paintStrokeRef.current = null;
    try { stageFrameRef.current?.releasePointerCapture(event.pointerId); } catch { /* already released */ }
    if (brushPos) setBrushPos(null);
    if (!stroke || stroke.points.length === 0) return;
    commitStroke(stroke);
  }

  // ---- Xuất ảnh ----

  // Kích thước khung ảnh sau cắt/xoay — cơ sở tính công thức độ phân giải.
  function croppedSize(item: PhotoItem): { width: number; height: number } {
    const swap = item.edits.rotate === 90 || item.edits.rotate === 270;
    const viewW = swap ? item.height : item.width;
    const viewH = swap ? item.width : item.height;
    return {
      width: Math.max(1, Math.round(item.edits.crop.w * viewW)),
      height: Math.max(1, Math.round(item.edits.crop.h * viewH)),
    };
  }

  function exportDimsLabel(item: PhotoItem): string {
    if (exportSize === 'full') return `Bản xuất: nguyên gốc ${item.width} × ${item.height} px`;
    const size = croppedSize(item);
    const target = targetExportSize(size.width, size.height, exportSize);
    const ratio = target.ratio ? ` · ${target.ratio}` : ' · giữ tỉ lệ gốc';
    return `Bản xuất: ${target.width} × ${target.height} px${ratio}`;
  }

  async function renderExportBlob(item: PhotoItem): Promise<Blob | null> {
    const meta = EXPORT_FORMAT_META[exportFormat];
    const tier = exportSize === 'full' ? null : exportSize;
    const size = croppedSize(item);
    // Đầu tiên render ở kích thước gốc hoặc thu về cạnh dài của mức (không phóng
    // to trong pipeline — chất lượng phóng to xử lý riêng bên dưới).
    const canvas = renderPhoto(item.bitmap, item.edits, {
      maxLongEdge: tier ? Math.min(TIER_LONG_EDGE[tier], Math.max(size.width, size.height)) : 0,
      background: exportFormat === 'jpeg' ? '#ffffff' : undefined,
      strokes: item.strokes,
    });
    let out = canvas;
    if (tier) {
      // Đúng công thức: đúng cặp px nếu ảnh đúng tỉ lệ chuẩn, ngược lại giữ
      // tỉ lệ gốc với cạnh dài 2048/4096/8192. Ảnh nhỏ hơn mức chọn được phóng
      // to từng bước ×2; thiếu RAM (8K trên máy yếu) thì giữ kích thước gốc.
      const target = targetExportSize(size.width, size.height, tier);
      if (target.width !== out.width || target.height !== out.height) {
        try {
          out = resizeCanvasTo(out, target.width, target.height);
        } catch {
          out = canvas;
        }
      }
    }
    return new Promise((resolve) => {
      out.toBlob(
        (blob) => resolve(blob),
        meta.mime,
        meta.qualityAware ? exportQuality / 100 : undefined,
      );
    });
  }

  function triggerDownload(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function exportActive() {
    if (!activeItem || busy) return;
    setBusy('Đang xuất ảnh…');
    try {
      const blob = await renderExportBlob(activeItem);
      if (!blob) { setNotice('Không xuất được ảnh — thử định dạng khác.'); return; }
      triggerDownload(blob, `hp-photo-${sanitizeStem(activeItem.name)}.${EXPORT_FORMAT_META[exportFormat].ext}`);
      flash('Đã tải ảnh về thiết bị');
    } finally {
      setBusy('');
    }
  }

  async function exportAll() {
    if (!photos.length || busy) return;
    setBusy(`Đang xuất 0/${photos.length} ảnh…`);
    try {
      for (let index = 0; index < photos.length; index++) {
        setBusy(`Đang xuất ${index + 1}/${photos.length} ảnh…`);
        const blob = await renderExportBlob(photos[index]);
        if (blob) {
          triggerDownload(blob, `hp-photo-${sanitizeStem(photos[index].name)}.${EXPORT_FORMAT_META[exportFormat].ext}`);
          await new Promise((resolve) => window.setTimeout(resolve, 350));
        }
      }
      flash(`Đã tải ${photos.length} ảnh về thiết bị`);
    } finally {
      setBusy('');
    }
  }

  function copyBank() {
    navigator.clipboard?.writeText('0917939111')
      .then(() => flash('Đã sao chép số MB Bank 0917939111'))
      .catch(() => flash('MB Bank 0917939111'));
  }

  const viewSize = activeItem
    ? {
      width: (activeItem.edits.rotate === 90 || activeItem.edits.rotate === 270) ? activeItem.height : activeItem.width,
      height: (activeItem.edits.rotate === 90 || activeItem.edits.rotate === 270) ? activeItem.width : activeItem.height,
    }
    : null;

  const draftRect = cropMode ? clampCrop(cropDraft ?? activeItem?.edits.crop ?? { x: 0, y: 0, w: 1, h: 1 }) : null;

  return (
    <main className="studio-page photo-page">
      <section className="hero-row photo-hero">
        <div>
          <p className="eyebrow"><span>HP PHOTO · CÔNG CỤ CHỈNH ẢNH CỦA HÀN PHONG AI</span><span className="eyebrow-rule" /></p>
          <h1>Chỉnh ảnh chuyên nghiệp,<br /><em>ngay trên trình duyệt.</em></h1>
          <p className="hero-subtitle">Tải ảnh lên, tinh chỉnh ánh sáng và màu sắc, rồi xuất ảnh chất lượng cao. Toàn bộ xử lý diễn ra trên thiết bị của bạn — nhanh, riêng tư, không giới hạn lượt.</p>
        </div>
        <div className="hero-mark" aria-hidden="true"><span>HP</span><div className="hero-mark-line" /><small>PHOTO<br />EDIT LAB</small></div>
      </section>

      <div className="photo-grid">
        <div className={`photo-main ${photos.length > 0 ? 'pinned' : ''}`}>
          {photos.length === 0 ? (
            <section
              className={`step-card photo-empty ${dragOver ? 'drag-over' : ''}`}
              onDragOver={(event) => { event.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(event) => { event.preventDefault(); setDragOver(false); void acceptFiles(event.dataTransfer.files); }}
            >
              <div className="section-heading">
                <span className="step-number">01</span>
                <div className="section-copy"><h2>Tải ảnh lên</h2><p>Kéo thả ảnh vào khung bên dưới, hoặc bấm để chọn từ thiết bị. Hỗ trợ nhiều ảnh cùng lúc.</p></div>
              </div>
              <button type="button" className="photo-dropzone" onClick={() => fileInputRef.current?.click()}>
                <span className="upload-icon"><ImagePlus size={24} /></span>
                <strong>Kéo thả ảnh vào đây</strong>
                <span>hoặc bấm để chọn ảnh từ thiết bị</span>
                <small>JPG · PNG · WEBP · GIF · BMP · tối đa {MAX_PHOTOS} ảnh · mỗi ảnh ≤ 25 MB</small>
              </button>
              <input ref={fileInputRef} className="hidden-input" type="file" multiple accept={ACCEPTED_TYPES.join(',')} onChange={(event) => { void acceptFiles(event.target.files); event.currentTarget.value = ''; }} />

              {restorable && (
                <div className="photo-session-banner">
                  <span className="photo-session-dot" />
                  <div className="photo-session-copy">
                    <strong>Tiếp tục chỉnh sửa?</strong>
                    <span>{restorable.photos.length} ảnh · lưu {new Date(restorable.savedAt).toLocaleString('vi-VN')}</span>
                  </div>
                  <button className="outline-button" onClick={() => void restoreSession()}><Upload size={14} />Tiếp tục chỉnh sửa</button>
                  <button className="photo-session-discard" onClick={discardSession}><Trash2 size={14} />Xoá phiên</button>
                </div>
              )}

              <div className="photo-how">
                <div className="photo-how-item"><span className="photo-how-index">02</span><Wand2 size={17} /><div><strong>Chỉnh sửa ảnh</strong><span>Bộ lọc sẵn, tinh chỉnh sáng màu, xoay lật và cắt khung chính xác.</span></div></div>
                <div className="photo-how-item"><span className="photo-how-index">03</span><Download size={17} /><div><strong>Xuất ảnh</strong><span>JPG, PNG hoặc WEBP với chất lượng và kích thước tuỳ chọn.</span></div></div>
                <div className="photo-how-item"><span className="photo-how-index">✓</span><ShieldCheck size={17} /><div><strong>Riêng tư</strong><span>Ảnh chỉ xử lý trên thiết bị, không tải lên bất kỳ máy chủ nào.</span></div></div>
              </div>
            </section>
          ) : (
            <>
              <section className="step-card photo-stage-card">
                <div className="photo-stage-bar">
                  <div className="photo-stage-tools">
                    <button className="photo-tool-button" onClick={undo} disabled={!activeItem?.past.length} aria-label="Hoàn tác"><Undo2 size={15} /></button>
                    <button className="photo-tool-button" onClick={redo} disabled={!activeItem?.future.length} aria-label="Làm lại"><Redo2 size={15} /></button>
                    <button
                      className="photo-tool-button wide"
                      onPointerDown={() => setShowOriginal(true)}
                      onPointerUp={() => setShowOriginal(false)}
                      onPointerLeave={() => setShowOriginal(false)}
                      aria-label="Nhấn giữ để xem ảnh gốc"
                    ><Eye size={14} />Giữ xem gốc</button>
                    <button className="photo-tool-button wide" onClick={resetEdits} aria-label="Đặt lại toàn bộ chỉnh sửa"><RefreshCw size={14} />Đặt lại</button>
                  </div>
                  <span className={`photo-save-chip ${saveState}`}>
                    <span className="photo-save-dot" />
                    {saveState === 'saving' ? 'Đang tự lưu…' : saveState === 'saved' ? 'Đã tự lưu phiên' : 'Phiên làm việc'}
                  </span>
                </div>

                <div
                  className={`photo-stage ${dragOver ? 'drag-over' : ''}`}
                  onDragOver={(event) => { event.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(event) => { event.preventDefault(); setDragOver(false); void acceptFiles(event.dataTransfer.files); }}
                >
                  <div
                    className={`photo-stage-frame ${retouchPainting ? 'painting' : ''}`}
                    ref={stageFrameRef}
                    onPointerDown={onStagePointerDown}
                    onPointerMove={onStagePointerMove}
                    onPointerUp={onStagePointerEnd}
                    onPointerCancel={onStagePointerEnd}
                    onPointerLeave={() => { if (!paintStrokeRef.current) setBrushPos(null); }}
                  >
                    <canvas ref={canvasRef} aria-label="Bản xem trước ảnh đang chỉnh sửa" />
                    {retouchPainting && brushPos && (
                      <span className="brush-cursor" style={{ left: `${brushPos.x * 100}%`, top: `${brushPos.y * 100}%` }} />
                    )}
                    {cropMode && draftRect && (
                      <div className="crop-overlay">
                        <div
                          className="crop-rect"
                          style={{ left: `${draftRect.x * 100}%`, top: `${draftRect.y * 100}%`, width: `${draftRect.w * 100}%`, height: `${draftRect.h * 100}%` }}
                          onPointerDown={(event) => onCropPointerDown(event, 'move')}
                          onPointerMove={onCropPointerMove}
                          onPointerUp={onCropPointerEnd}
                        >
                          <span className="crop-grid" />
                          {(['nw', 'ne', 'se', 'sw'] as const).map((corner) => (
                            <button
                              type="button"
                              key={corner}
                              className={`crop-handle ${corner}`}
                              aria-label={`Kéo góc ${corner} để thay đổi khung cắt`}
                              onPointerDown={(event) => onCropPointerDown(event, corner)}
                              onPointerMove={onCropPointerMove}
                              onPointerUp={onCropPointerEnd}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                    {showOriginal && <span className="photo-original-tag">ẢNH GỐC</span>}
                  </div>
                  {activeItem && <span className="photo-stage-meta">{activeItem.name} · {activeItem.width}×{activeItem.height} px</span>}
                </div>

                <div className="photo-strip">
                  {photos.map((item, index) => (
                    <button
                      type="button"
                      key={item.id}
                      className={`photo-strip-tile ${item.id === activeId ? 'active' : ''}`}
                      onClick={() => { setActiveId(item.id); setCropMode(false); setCropDraft(null); setShowOriginal(false); }}
                      title={item.name}
                    >
                      <img src={item.thumbUrl} alt={`${item.name} trong danh sách ảnh`} />
                      <span className="photo-strip-index">{index + 1}</span>
                      {(isEdited(item.edits) || item.strokes.length > 0) && <span className="photo-strip-edited" />}
                    </button>
                  ))}
                  {photos.length < MAX_PHOTOS && (
                    <button type="button" className="photo-strip-add" onClick={() => stripInputRef.current?.click()} aria-label="Thêm ảnh khác">
                      <Plus size={18} />
                      <small>Thêm ảnh</small>
                    </button>
                  )}
                </div>
                <input ref={stripInputRef} className="hidden-input" type="file" multiple accept={ACCEPTED_TYPES.join(',')} onChange={(event) => { void acceptFiles(event.target.files); event.currentTarget.value = ''; }} />
              </section>
            </>
          )}
        </div>

        {photos.length > 0 && (
          <aside className="photo-side">
            <section className="photo-panel">
              <div className="output-topline"><span className="output-indicator" /><span>HP PHOTO · BẢNG CHỈNH SỬA</span><span className="output-index">{photos.length} ẢNH</span></div>

              <div className="photo-tabs" role="tablist" aria-label="Nhóm công cụ chỉnh sửa">
                {TOOLS.map((entry) => (
                  <button
                    key={entry.id}
                    role="tab"
                    aria-selected={tool === entry.id}
                    className={tool === entry.id ? 'active' : ''}
                    onClick={() => { setTool(entry.id); if (entry.id !== 'beauty') setRetouchTool('none'); }}
                  ><entry.icon size={14} />{entry.label}</button>
                ))}
              </div>

              {tool === 'filters' && activeItem && (
                <div className="photo-tabbody" role="tabpanel">
                  {PRESET_GROUPS.map((group) => (
                    <div className="photo-preset-group" key={group.id}>
                      <div className="photo-preset-group-head">
                        <strong>{group.label}</strong>
                        <span>{group.note}</span>
                      </div>
                      <div className="photo-preset-grid">
                        {PHOTO_PRESETS.filter((preset) => preset.group === group.id).map((preset) => (
                          <button
                            type="button"
                            key={preset.id}
                            className={`photo-preset ${activeItem.edits.preset === preset.id ? 'active' : ''}`}
                            onClick={() => {
                              const next = applyPreset(activeItem.edits, preset);
                              patchActiveEdits({ ...next }, snapshotState(activeItem));
                            }}
                          >
                            <PresetThumb bitmap={activeItem.bitmap} preset={preset} />
                            <strong>{preset.label}</strong>
                            <span>{preset.hint}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {tool === 'beauty' && activeItem && (
                <div className="photo-tabbody" role="tabpanel">
                  <div className="photo-beauty-block">
                    <EditSlider label="Mịn da" value={activeItem.edits.smoothSkin} min={0} max={100} onBegin={beginGesture} onChange={(value) => updateActive({ smoothSkin: value })} onCommit={endGesture} />
                    <EditSlider label="Tông màu da" value={activeItem.edits.skinTone} min={-100} max={100} format={formatSigned} onBegin={beginGesture} onChange={(value) => updateActive({ skinTone: value })} onCommit={endGesture} />
                    <button className="photo-reset-link" onClick={() => {
                      beginGesture();
                      updateActive({ smoothSkin: 0, skinTone: 0 });
                      endGesture();
                    }}><RefreshCw size={13} />Đưa hai thanh về mặc định</button>
                  </div>
                  <div className="photo-beauty-tools">
                    {RETOUCH_BRUSHES.map((entry) => (
                      <button
                        key={entry.tool}
                        type="button"
                        className={`photo-beauty-tool ${retouchTool === entry.tool ? 'active' : ''}`}
                        onClick={() => setRetouchTool((current) => (current === entry.tool ? 'none' : entry.tool))}
                      >
                        <entry.icon size={15} />
                        <strong>{entry.label}</strong>
                        <span>{entry.hint}</span>
                      </button>
                    ))}
                  </div>
                  {retouchTool !== 'none' && (
                    <div className="photo-beauty-block">
                      <EditSlider label="Kích cỡ cọ" value={brushSize} min={6} max={100} onBegin={() => undefined} onChange={(value) => setBrushSize(value)} onCommit={() => undefined} />
                      {retouchTool === 'lip' && (
                        <div className="photo-lip-shades" role="radiogroup" aria-label="Màu môi">
                          {RETOUCH_LIP_SHADES.map((shade) => (
                            <button
                              key={shade.id}
                              type="button"
                              className={`photo-lip-shade ${lipShade === shade.hex ? 'active' : ''}`}
                              style={{ background: shade.hex }}
                              onClick={() => setLipShade(shade.hex)}
                              aria-label={`Màu môi ${shade.label}`}
                              title={shade.label}
                            />
                          ))}
                        </div>
                      )}
                      <p className="photo-crop-hint">Chạm hoặc kéo trực tiếp trên ảnh. Mỗi đường kéo là một nét — bấm hoàn tác để xoá nét vừa vẽ.</p>
                    </div>
                  )}
                  {retouchTool === 'none' && (
                    <p className="photo-crop-hint">Chọn một dụng cụ bên trên để chấm mụn, tô môi hoặc làm trắng răng ngay trên ảnh. Thanh mịn da và tông màu da áp cho cả ảnh.</p>
                  )}
                  <button className="photo-ghost-button" onClick={clearStrokes} disabled={activeItem.strokes.length === 0}>
                    <Eraser size={15} />Xoá nét đã vẽ{activeItem.strokes.length > 0 ? ` (${activeItem.strokes.length})` : ''}
                  </button>
                </div>
              )}

              {tool === 'adjust' && activeItem && (
                <div className="photo-tabbody" role="tabpanel">
                  <EditSlider label="Độ phơi sáng" value={activeItem.edits.exposure} min={-100} max={100} format={formatSigned} onBegin={beginGesture} onChange={(value) => updateActive({ exposure: value })} onCommit={endGesture} />
                  <EditSlider label="Độ sáng" value={activeItem.edits.brightness} min={-100} max={100} format={formatSigned} onBegin={beginGesture} onChange={(value) => updateActive({ brightness: value })} onCommit={endGesture} />
                  <EditSlider label="Tương phản" value={activeItem.edits.contrast} min={-100} max={100} format={formatSigned} onBegin={beginGesture} onChange={(value) => updateActive({ contrast: value })} onCommit={endGesture} />
                  <EditSlider label="Bão hòa" value={activeItem.edits.saturation} min={-100} max={100} format={formatSigned} onBegin={beginGesture} onChange={(value) => updateActive({ saturation: value })} onCommit={endGesture} />
                  <EditSlider label="Nhiệt độ màu" value={activeItem.edits.temperature} min={-100} max={100} format={formatSigned} onBegin={beginGesture} onChange={(value) => updateActive({ temperature: value })} onCommit={endGesture} />
                  <EditSlider label="Sắc xanh — hồng" value={activeItem.edits.tint} min={-100} max={100} format={formatSigned} onBegin={beginGesture} onChange={(value) => updateActive({ tint: value })} onCommit={endGesture} />
                  <EditSlider label="Điểm sáng" value={activeItem.edits.highlights} min={-100} max={100} format={formatSigned} onBegin={beginGesture} onChange={(value) => updateActive({ highlights: value })} onCommit={endGesture} />
                  <EditSlider label="Khuôn tối" value={activeItem.edits.shadows} min={-100} max={100} format={formatSigned} onBegin={beginGesture} onChange={(value) => updateActive({ shadows: value })} onCommit={endGesture} />
                  <EditSlider label="Độ sắc nét" value={activeItem.edits.sharpen} min={0} max={100} onBegin={beginGesture} onChange={(value) => updateActive({ sharpen: value })} onCommit={endGesture} />
                  <EditSlider label="Vignette" value={activeItem.edits.vignette} min={0} max={100} onBegin={beginGesture} onChange={(value) => updateActive({ vignette: value })} onCommit={endGesture} />
                  <EditSlider label="Hạt phim" value={activeItem.edits.grain} min={0} max={100} onBegin={beginGesture} onChange={(value) => updateActive({ grain: value })} onCommit={endGesture} />
                  <button className="photo-reset-link" onClick={() => {
                    beginGesture();
                    updateActive({ exposure: 0, brightness: 0, contrast: 0, saturation: 0, temperature: 0, tint: 0, highlights: 0, shadows: 0, sharpen: 0, vignette: 0, grain: 0, smoothSkin: 0, skinTone: 0, preset: 'original' });
                    endGesture();
                  }}><RefreshCw size={13} />Đưa các thanh về mặc định</button>
                </div>
              )}

              {tool === 'frame' && activeItem && viewSize && (
                <div className="photo-tabbody" role="tabpanel">
                  <div className="photo-frame-row">
                    <button className="photo-frame-button" onClick={() => rotatePhoto(-1)}><RotateCcw size={15} />Xoay trái</button>
                    <button className="photo-frame-button" onClick={() => rotatePhoto(1)}><RotateCw size={15} />Xoay phải</button>
                    <button className={`photo-frame-button ${activeItem.edits.flipH ? 'active' : ''}`} onClick={() => flipPhoto('h')}><FlipHorizontal size={15} />Lật ngang</button>
                    <button className={`photo-frame-button ${activeItem.edits.flipV ? 'active' : ''}`} onClick={() => flipPhoto('v')}><FlipVertical size={15} />Lật dọc</button>
                  </div>
                  <div className="photo-crop-block">
                    <button className={`photo-crop-toggle ${cropMode ? 'active' : ''}`} onClick={toggleCropMode}><Crop size={15} />{cropMode ? 'Tắt chế độ cắt' : 'Cắt ảnh'}</button>
                    {cropMode && (
                      <>
                        <div className="photo-aspect-row">
                          {ASPECT_OPTIONS.map((option) => (
                            <button
                              key={option.id}
                              className={`photo-aspect ${cropAspect === option.id ? 'active' : ''}`}
                              onClick={() => pickCropAspect(option.id)}
                            >{option.label}</button>
                          ))}
                        </div>
                        <p className="photo-crop-hint">Kéo khung để chọn vùng giữ lại — {Math.round(clampCrop(cropDraft ?? activeItem.edits.crop).w * viewSize.width)}×{Math.round(clampCrop(cropDraft ?? activeItem.edits.crop).h * viewSize.height)} px.</p>
                        <div className="photo-crop-actions">
                          <button className="photo-primary-button" onClick={applyCrop}><Check size={15} />Áp dụng</button>
                          <button className="photo-ghost-button" onClick={toggleCropMode}><X size={15} />Huỷ</button>
                        </div>
                      </>
                    )}
                    {!cropMode && !isEdited({ ...DEFAULT_EDITS, rotate: activeItem.edits.rotate, flipH: activeItem.edits.flipH, flipV: activeItem.edits.flipV, crop: activeItem.edits.crop }) && (
                      <p className="photo-crop-hint">Khung hình đang nguyên bản — bấm “Cắt ảnh” hoặc xoay, lật theo ý muốn.</p>
                    )}
                  </div>
                </div>
              )}

              {tool === 'export' && activeItem && (
                <div className="photo-tabbody" role="tabpanel">
                  <label className="photo-field">
                    <span>Định dạng</span>
                    <div className="photo-field-options">
                      {(Object.keys(EXPORT_FORMAT_META) as ExportFormat[]).map((format) => (
                        <button
                          key={format}
                          className={`photo-aspect ${exportFormat === format ? 'active' : ''}`}
                          onClick={() => setExportFormat(format)}
                        >{EXPORT_FORMAT_META[format].label}</button>
                      ))}
                    </div>
                  </label>
                  {EXPORT_FORMAT_META[exportFormat].qualityAware && (
                    <EditSlider label="Chất lượng nén" value={exportQuality} min={50} max={100} onBegin={() => undefined} onChange={setExportQuality} onCommit={() => undefined} />
                  )}
                  <label className="photo-field">
                    <span>Độ phân giải xuất</span>
                    <div className="photo-field-options">
                      {SIZE_OPTIONS.map((option) => (
                        <button
                          key={option.value}
                          className={`photo-aspect ${exportSize === option.value ? 'active' : ''}`}
                          onClick={() => setExportSize(option.value)}
                        >{option.label}</button>
                      ))}
                    </div>
                  </label>
                  <p className="photo-export-note photo-export-dims">{exportDimsLabel(activeItem)}</p>
                  <div className="photo-export-actions">
                    <button className="photo-primary-button" onClick={() => void exportActive()} disabled={Boolean(busy)}>
                      {busy.startsWith('Đang xuất') ? <Loader2 className="spin" size={15} /> : <Download size={15} />}
                      Tải ảnh này
                    </button>
                    <button className="photo-ghost-button" onClick={() => void exportAll()} disabled={Boolean(busy) || photos.length < 2}>
                      <Download size={15} />Tải tất cả ({photos.length})
                    </button>
                  </div>
                  <p className="photo-export-note">Tên file bắt đầu bằng “hp-photo-”. Mức 8K cần máy mạnh — thiếu RAM sẽ tự xuất kích thước gốc.</p>
                </div>
              )}

              <div className="photo-side-footer">
                <span><ShieldCheck size={13} />Xử lý 100% trên thiết bị</span>
                <span><Sparkles size={13} />{editedCount}/{photos.length} ảnh đã chỉnh</span>
              </div>
            </section>

            <div className="photo-remove-row">
              <button className="photo-ghost-button danger" onClick={() => activeItem && removePhoto(activeItem.id)}><Trash2 size={15} />Xoá ảnh khỏi phiên</button>
            </div>
          </aside>
        )}
      </div>

      {notice && (
        <div className="notice-line photo-notice"><CircleAlert size={15} /><span>{notice}</span><button aria-label="Đóng" onClick={() => setNotice('')}><X size={14} /></button></div>
      )}

      <footer className="app-footer photo-footer">
        <div className="footer-brand"><span className="footer-mark">HP</span><span>HP Photo · Hàn Phong AI</span></div>
        <div className="footer-center"><span>Tạo bởi Dương Tiến Dũng</span><a href="tel:0917939111">0917 939 111</a><button onClick={copyBank}><Copy size={12} />Mời cà phê: MB Bank 0917939111</button></div>
        <span className="footer-note">HP Photo — công cụ chỉnh sửa ảnh thuộc hệ sinh thái Hàn Phong AI.</span>
      </footer>

      {busy && <div className="photo-busy"><Loader2 className="spin" size={16} /><span>{busy}</span></div>}
      {toast && <div className="toast-message"><Check size={15} />{toast}</div>}
    </main>
  );
}

// Thumbnail nhỏ cho từng preset — dựng thẳng từ ảnh đang chỉnh nên người
// dùng thấy trước kết quả màu trước khi bấm.
function PresetThumb({ bitmap, preset }: { bitmap: PhotoBitmap; preset: PhotoPreset }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let cancelled = false;
    const frame = window.requestAnimationFrame(() => {
      if (cancelled) return;
      try {
        const rendered = renderPhoto(bitmap, { ...DEFAULT_EDITS, ...preset.edits }, { maxLongEdge: 150 });
        canvas.width = rendered.width;
        canvas.height = rendered.height;
        canvas.getContext('2d')!.drawImage(rendered, 0, 0);
      } catch {
        // Ảnh nguồn chưa giải mã xong — bỏ qua khung này.
      }
    });
    return () => { cancelled = true; window.cancelAnimationFrame(frame); };
  }, [bitmap, preset]);
  return <canvas ref={ref} className="photo-preset-thumb" aria-hidden="true" />;
}

function EditSlider({
  label,
  value,
  min,
  max,
  format,
  onBegin,
  onChange,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  format?: (value: number) => string;
  onBegin: () => void;
  onChange: (value: number) => void;
  onCommit: () => void;
}) {
  return (
    <div className="edit-slider">
      <div className="edit-slider-top"><span>{label}</span><strong>{format ? format(value) : value}</strong></div>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        aria-label={label}
        onPointerDown={onBegin}
        onChange={(event) => onChange(Number(event.target.value))}
        onPointerUp={onCommit}
        onBlur={onCommit}
        onKeyUp={onCommit}
      />
    </div>
  );
}
