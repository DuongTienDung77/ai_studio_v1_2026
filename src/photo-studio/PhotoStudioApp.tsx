// HP Photo — trình chỉnh sửa ảnh chạy hoàn toàn trên thiết bị cho hệ sinh thái
// Hàn Phong AI. Luồng: 01 Tải ảnh lên → 02 Chỉnh sửa ảnh → 03 Xuất ảnh.
// Phiên làm việc tự lưu vào IndexedDB để "Tiếp tục chỉnh sửa" lần sau.

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Blend,
  Check,
  CircleAlert,
  Copy,
  Crop,
  Download,
  Eye,
  ImagePlus,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
  Redo2,
  Upload,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import {
  applyPreset,
  applyRetouch,
  clampCrop,
  DEFAULT_EDITS,
  EXPORT_FORMAT_META,
  isEdited,
  maskFrameKey,
  PhotoEdits,
  PhotoState,
  renderPhoto,
  remapCrop,
  RETOUCH_LIP_SHADES,
  type CropRect,
  type ExportFormat,
  type PhotoMasks,
  type RetouchStroke,
  type RetouchTool,
} from './pipeline';
import {
  decodeMasksFromBlob,
  encodeMasksToBlob,
  fetchAiModel,
  isAbortError,
  isAiModelCached,
  runAiAnalysis,
  type AiMasks,
} from './ai';
import { getRegisteredLut, parseCubeLut, registerLut, type ParsedCubeLut } from './lut';
import { brushFraction, centeredAspectRect, decodeImage, releaseBitmap, sanitizeStem, type PhotoBitmap } from './photo-utils';
import {
  ASPECT_OPTIONS,
  PhotoAdjustPanel,
  PhotoAIDialog,
  PhotoAIPanel,
  PhotoBeautyPanel,
  PhotoEnhancePanel,
  PhotoExportPanel,
  PhotoFiltersPanel,
  PhotoFramePanel,
  type ExportSizeChoice,
} from './photo-ui';
import { clearSession, loadSession, saveSession, type PhotoSession } from './session';
import { resizeCanvasTo } from '../image-export';
import { TIER_LONG_EDGE, targetExportSize, type ExportTier } from '../resolution-presets';

const MAX_PHOTOS = 12;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const PREVIEW_MAX = 1500;
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp', 'image/avif'];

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

type ToolId = 'filters' | 'enhance' | 'ai' | 'adjust' | 'beauty' | 'frame' | 'export';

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
  { id: 'enhance', label: 'Tăng cường', icon: Zap },
  { id: 'ai', label: 'AI', icon: Blend },
  { id: 'beauty', label: 'Làm đẹp', icon: Sparkles },
  { id: 'adjust', label: 'Điều chỉnh', icon: SlidersHorizontal },
  { id: 'frame', label: 'Khung hình', icon: Crop },
  { id: 'export', label: 'Xuất ảnh', icon: Download },
];

// Vòng % cạnh nút Dừng — đúng chất "vòng %" của Render LUT khi tác vụ chạy.
function BusyRing({ percent }: { percent: number }) {
  const radius = 8;
  const circumference = 2 * Math.PI * radius;
  const bounded = Math.min(1, Math.max(0, percent));
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true" className="photo-busy-ring">
      <circle cx="11" cy="11" r={radius} fill="none" stroke="rgba(255,255,255,.25)" strokeWidth="2.5" />
      <circle
        cx="11" cy="11" r={radius} fill="none" stroke="#7dd3fc" strokeWidth="2.5" strokeLinecap="round"
        strokeDasharray={circumference.toFixed(2)}
        strokeDashoffset={(circumference * (1 - bounded)).toFixed(2)}
        transform="rotate(-90 11 11)"
      />
      <text x="11" y="14.5" textAnchor="middle" fontSize="7.5" fill="#eef2f7" fontWeight="700">{Math.round(bounded * 100)}</text>
    </svg>
  );
}

// Mức xuất theo công thức độ phân giải chung: Gốc hoặc 2K/4K/8K
// (cạnh dài 2048/4096/8192 — đúng cặp px nếu ảnh đúng tỉ lệ chuẩn).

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
  // AI trên máy: mặt nạ theo từng ảnh + hộp thoại "Tải mô hình AI?" (như DarkRoom).
  const [aiMasks, setAiMasks] = useState<Record<string, AiMasks>>({});
  const [aiBusy, setAiBusy] = useState(false);
  const [aiDialog, setAiDialog] = useState<{ phase: 'ask' | 'download' | 'error'; progress: number } | null>(null);
  const aiModelBytesRef = useRef<Uint8Array | null>(null);
  // LUT .cube của phiên (tính năng lấy từ Render LUT): dữ liệu giữ trong bộ nhớ
  // tab, danh sách id + tên để hiện trong tab Bộ lọc.
  const [photoLuts, setPhotoLuts] = useState<{ id: string; title: string }[]>([]);
  // Lớp phủ ảnh (tính năng "Lớp phủ" của Render LUT): bitmap giữ trong bộ nhớ tab.
  const [photoOverlays, setPhotoOverlays] = useState<{ id: string; title: string }[]>([]);
  const overlayBitmapsRef = useRef<Record<string, PhotoBitmap>>({});
  // Nút Dừng (tính năng Render LUT): hủy tác vụ AI (tải mô hình/phân tích) và
  // vòng xuất nhiều ảnh bất cứ lúc nào, kể cả khi đang lưu ảnh.
  const [canStopTask, setCanStopTask] = useState(false);
  const [busyPercent, setBusyPercent] = useState<number | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);
  const stopExportRef = useRef(false);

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

  // Mặt nạ AI của ảnh đang mở — chỉ có hiệu lực khi khung ảnh (xoay/lật/cắt)
  // chưa đổi so với lúc phân tích.
  const activeMaskEntry = activeItem ? aiMasks[activeItem.id] : undefined;
  const masksValid = Boolean(activeItem && activeMaskEntry && activeMaskEntry.frameKey === maskFrameKey(activeItem.edits));
  const masksForRender: PhotoMasks | undefined = activeMaskEntry && masksValid && activeItem && (activeItem.edits.bgBlur > 0 || activeItem.edits.aiSkin > 0)
    ? { width: activeMaskEntry.width, height: activeMaskEntry.height, person: activeMaskEntry.person, skin: activeMaskEntry.skin }
    : undefined;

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

  // Tự lưu phiên: sau khi người dùng dừng thao tác ~1.2s. Mặt nạ AI đóng gói
  // thành PNG để lần mở lại giữ nguyên hiệu ứng AI.
  useEffect(() => {
    if (photos.length === 0) return;
    setSaveState('saving');
    const timer = window.setTimeout(() => {
      void (async () => {
        const entries = await Promise.all(photos.map(async (item) => {
          const masks = aiMasks[item.id];
          return {
            id: item.id,
            name: item.name,
            blob: item.blob,
            edits: item.edits,
            strokes: item.strokes,
            past: item.past,
            future: item.future,
            maskBlob: masks ? (await encodeMasksToBlob(masks)) ?? undefined : undefined,
          };
        }));
        saveSession({ savedAt: Date.now(), activeId, photos: entries })
          .then(() => setSaveState('saved'))
          .catch(() => setSaveState('idle'));
      })();
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [photos, activeId, aiMasks]);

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
      const masks = cropMode ? undefined : masksForRender;
      const lut = edits.lutId ? getRegisteredLut(edits.lutId) : undefined;
      const overlayBitmap = edits.overlayId ? overlayBitmapsRef.current[edits.overlayId] : undefined;
      const overlay = overlayBitmap ? { bitmap: overlayBitmap, mode: edits.overlayMode } : undefined;
      const base = renderPhoto(activeItem.bitmap, edits, { maxLongEdge: PREVIEW_MAX, masks, lut, overlay });
      baseRenderRef.current = base;
      canvas.width = base.width;
      canvas.height = base.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(base, 0, 0);
      if (strokes.length > 0) applyRetouch(ctx, base.width, base.height, strokes);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeItem, showOriginal, cropMode, cropDraft, masksForRender]);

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

  // ---- AI trên máy: tách người bằng mô hình tải về từ máy chủ một lần ----
  // Cơ chế giống DarkRoom: lần đầu mở hộp thoại "Tải mô hình AI?" (~16 MB),
  // mô hình lưu vào máy rồi luôn chạy cục bộ — ảnh không rời khỏi thiết bị.

  async function analyzeActivePhoto(): Promise<void> {
    if (!activeItem || !baseRenderRef.current || aiBusy) return;
    setAiBusy(true);
    setBusy('Đang phân tích AI trên máy…');
    setCanStopTask(true);
    setBusyPercent(null);
    const controller = new AbortController();
    aiAbortRef.current = controller;
    try {
      let bytes = aiModelBytesRef.current;
      if (!bytes) {
        bytes = await fetchAiModel(() => undefined, controller.signal);
        aiModelBytesRef.current = bytes;
      }
      const masks = await runAiAnalysis(baseRenderRef.current, maskFrameKey(activeItem.edits), bytes, controller.signal);
      setAiMasks((current) => ({ ...current, [activeItem.id]: masks }));
      flash('Đã phân tích ảnh bằng AI trên máy');
    } catch (error) {
      if (isAbortError(error)) {
        setNotice('Đã dừng tác vụ AI.');
      } else {
        setNotice('Không chạy được AI trên máy này — cần trình duyệt hiện đại (Chrome, Edge, Safari mới nhất).');
        setAiDialog({ phase: 'error', progress: 1 });
      }
    } finally {
      aiAbortRef.current = null;
      setAiBusy(false);
      setBusy('');
      setCanStopTask(false);
    }
  }

  async function startAiModelDownload(): Promise<void> {
    setAiDialog({ phase: 'download', progress: 0 });
    setBusy('Đang tải mô hình AI…');
    setCanStopTask(true);
    setBusyPercent(null);
    const controller = new AbortController();
    aiAbortRef.current = controller;
    try {
      const bytes = await fetchAiModel((fraction) => setAiDialog({ phase: 'download', progress: fraction }), controller.signal);
      aiModelBytesRef.current = bytes;
      setAiDialog(null);
      await analyzeActivePhoto();
    } catch (error) {
      if (isAbortError(error)) {
        setAiDialog(null);
        setNotice('Đã dừng tải mô hình AI.');
      } else {
        setAiDialog({ phase: 'error', progress: 1 });
      }
    } finally {
      aiAbortRef.current = null;
      setBusy('');
      setCanStopTask(false);
    }
  }

  // Nút Dừng — ngừng mọi tác vụ đang chạy (AI hoặc vòng xuất nhiều ảnh).
  function stopTask(): void {
    aiAbortRef.current?.abort();
    stopExportRef.current = true;
    flash('Đã dừng tác vụ');
  }

  async function requestAiAnalysis(): Promise<void> {
    if (!activeItem || aiBusy || busy) return;
    if (await isAiModelCached()) {
      await analyzeActivePhoto();
      return;
    }
    // Lần đầu dùng AI — hỏi trước khi tải mô hình, như DarkRoom.
    setAiDialog({ phase: 'ask', progress: 0 });
  }

  // ---- LUT .cube (tính năng lấy từ Render LUT): đọc tệp, đăng ký vào phiên
  // và áp ngay cho ảnh đang mở. Lỗi đọc file hiện ở dòng thông báo. ----
  async function addLutFiles(files: FileList | File[] | null): Promise<void> {
    const list = Array.from(files ?? []).filter((file) => /\.(cube|txt)$/i.test(file.name) || file.type === 'text/plain');
    if (!list.length) { setNotice('Chọn tệp .cube để thêm LUT.'); return; }
    const added: { id: string; title: string }[] = [];
    let lastError = '';
    for (const file of list) {
      try {
        const text = await file.text();
        const result = parseCubeLut(text, file.name.replace(/\.(cube|txt)$/i, ''));
        if (result.ok) {
          const id = registerLut(result.lut);
          added.push({ id, title: result.lut.title });
        } else {
          lastError = result.error;
        }
      } catch {
        lastError = `Không đọc được LUT “${file.name}”.`;
      }
    }
    if (added.length) {
      setPhotoLuts((current) => [...current.filter((lut) => !added.some((one) => one.id === lut.id)), ...added]);
      if (activeItem) {
        patchActiveEdits({ lutId: added[added.length - 1].id, lutIntensity: activeItem.edits.lutIntensity || 100 }, snapshotState(activeItem));
      }
      flash(`Đã thêm ${added.length} LUT`);
      if (tool !== 'filters') setTool('filters');
    }
    if (lastError) setNotice(lastError);
  }

  // ---- Lớp phủ ảnh (tính năng "Lớp phủ" của Render LUT): nạp ảnh phủ vào
  // phiên, giữ bitmap trong bộ nhớ tab như LUT; áp cho ảnh đang mở ngay. ----
  async function addOverlayFiles(files: FileList | File[] | null): Promise<void> {
    const list = Array.from(files ?? []).filter((file) => file.type.startsWith('image/'));
    if (!list.length) { setNotice('Chọn ảnh PNG/JPG/WEBP để thêm lớp phủ.'); return; }
    const added: { id: string; title: string }[] = [];
    let lastError = '';
    for (const file of list) {
      if (file.size > MAX_FILE_BYTES) { flash(`${file.name} quá lớn (tối đa 25 MB)`); continue; }
      try {
        const decoded = await decodeImage(file);
        const id = `ovl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
        overlayBitmapsRef.current[id] = decoded.bitmap;
        added.push({ id, title: sanitizeStem(file.name) || 'Lớp phủ' });
      } catch {
        lastError = `Không đọc được lớp phủ “${file.name}”.`;
      }
    }
    if (added.length) {
      setPhotoOverlays((current) => [...current.filter((overlay) => !added.some((one) => one.id === overlay.id)), ...added]);
      if (activeItem) {
        patchActiveEdits({ overlayId: added[added.length - 1].id, overlayIntensity: activeItem.edits.overlayIntensity || 100 }, snapshotState(activeItem));
      }
      flash(`Đã thêm ${added.length} lớp phủ`);
    }
    if (lastError) setNotice(lastError);
  }

  function removeOverlay(id: string): void {
    const bitmap = overlayBitmapsRef.current[id];
    if (bitmap) {
      releaseBitmap(bitmap);
      delete overlayBitmapsRef.current[id];
    }
    setPhotoOverlays((current) => current.filter((overlay) => overlay.id !== id));
    if (activeItem?.edits.overlayId === id) patchActiveEdits({ overlayId: '' });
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
    const restoredMasks: Record<string, AiMasks> = {};
    for (const record of restorable.photos) {
      try {
        const decoded = await decodeImage(record.blob);
        const edits: PhotoEdits = { ...DEFAULT_EDITS, ...record.edits, crop: clampCrop(record.edits?.crop ?? DEFAULT_EDITS.crop) };
        // Mặt nạ AI lưu kèm phiên — khôi phục đúng khung đã phân tích. Không có
        // mặt nạ thì tắt thông số AI để tránh slider "trở nên vô hiệu".
        let masks: AiMasks | null = null;
        if (record.maskBlob) {
          const decodedMasks = await decodeMasksFromBlob(record.maskBlob);
          if (decodedMasks) masks = { ...decodedMasks, frameKey: maskFrameKey(edits) };
        }
        if (masks) restoredMasks[record.id] = masks;
        else { edits.bgBlur = 0; edits.aiSkin = 0; }
        restored.push({
          id: record.id,
          name: record.name,
          blob: record.blob,
          bitmap: decoded.bitmap,
          width: decoded.width,
          height: decoded.height,
          thumbUrl: URL.createObjectURL(record.blob),
          edits,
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
    setAiMasks(restoredMasks);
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
    // Mặt nạ AI còn khớp khung ảnh thì áp hiệu ứng AI cho bản xuất như bản xem trước.
    const masks = aiMasks[item.id];
    const exportMasks: PhotoMasks | undefined = masks && masks.frameKey === maskFrameKey(item.edits) && (item.edits.bgBlur > 0 || item.edits.aiSkin > 0)
      ? { width: masks.width, height: masks.height, person: masks.person, skin: masks.skin }
      : undefined;
    // Đầu tiên render ở kích thước gốc hoặc thu về cạnh dài của mức (không phóng
    // to trong pipeline — chất lượng phóng to xử lý riêng bên dưới).
    const overlayBitmap = item.edits.overlayId ? overlayBitmapsRef.current[item.edits.overlayId] : undefined;
    const overlay = overlayBitmap ? { bitmap: overlayBitmap, mode: item.edits.overlayMode } : undefined;
    const canvas = renderPhoto(item.bitmap, item.edits, {
      maxLongEdge: tier ? Math.min(TIER_LONG_EDGE[tier], Math.max(size.width, size.height)) : 0,
      background: exportFormat === 'jpeg' ? '#ffffff' : undefined,
      strokes: item.strokes,
      masks: exportMasks,
      lut: item.edits.lutId ? getRegisteredLut(item.edits.lutId) : undefined,
      overlay,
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
    stopExportRef.current = false;
    setCanStopTask(true);
    setBusy(`Đang xuất 0/${photos.length} ảnh…`);
    setBusyPercent(0);
    let downloaded = 0;
    try {
      for (let index = 0; index < photos.length; index++) {
        if (stopExportRef.current) { flash(`Đã dừng — đã tải ${downloaded}/${photos.length} ảnh về thiết bị`); return; }
        setBusy(`Đang xuất ${index + 1}/${photos.length} ảnh…`);
        setBusyPercent((index + 1) / photos.length);
        const blob = await renderExportBlob(photos[index]);
        if (blob) {
          triggerDownload(blob, `hp-photo-${sanitizeStem(photos[index].name)}.${EXPORT_FORMAT_META[exportFormat].ext}`);
          downloaded += 1;
          await new Promise((resolve) => window.setTimeout(resolve, 350));
        }
      }
      flash(`Đã tải ${photos.length} ảnh về thiết bị`);
    } finally {
      stopExportRef.current = false;
      setCanStopTask(false);
      setBusy('');
      setBusyPercent(null);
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
                <PhotoFiltersPanel
                  edits={activeItem.edits}
                  bitmap={activeItem.bitmap}
                  luts={photoLuts}
                  onAddLut={(files) => void addLutFiles(files)}
                  onPickLut={(id) => {
                    patchActiveEdits({ lutId: id, lutIntensity: activeItem.edits.lutIntensity || 100 }, snapshotState(activeItem));
                  }}
                  onRemoveLut={(id) => {
                    setPhotoLuts((current) => current.filter((lut) => lut.id !== id));
                    if (activeItem.edits.lutId === id) patchActiveEdits({ lutId: '' });
                  }}
                  overlays={photoOverlays}
                  onAddOverlay={(files) => void addOverlayFiles(files)}
                  onPickOverlay={(id) => {
                    patchActiveEdits({ overlayId: id, overlayIntensity: activeItem.edits.overlayIntensity || 100 }, snapshotState(activeItem));
                  }}
                  onRemoveOverlay={removeOverlay}
                  onBegin={beginGesture}
                  onPatch={updateActive}
                  onEnd={endGesture}
                  onApplyPreset={(preset) => {
                    const next = applyPreset(activeItem.edits, preset);
                    patchActiveEdits({ ...next }, snapshotState(activeItem));
                  }}
                />
              )}

              {tool === 'enhance' && activeItem && (
                <PhotoEnhancePanel
                  edits={activeItem.edits}
                  onBegin={beginGesture}
                  onPatch={updateActive}
                  onEnd={endGesture}
                />
              )}

              {tool === 'ai' && activeItem && (
                <PhotoAIPanel
                  edits={activeItem.edits}
                  hasMasks={Boolean(activeMaskEntry)}
                  masksValid={masksValid}
                  aiBusy={aiBusy}
                  busy={Boolean(busy)}
                  onBegin={beginGesture}
                  onEnd={endGesture}
                  onPatch={updateActive}
                  onAnalyze={() => void requestAiAnalysis()}
                />
              )}

              {tool === 'beauty' && activeItem && (
                <PhotoBeautyPanel
                  edits={activeItem.edits}
                  strokesCount={activeItem.strokes.length}
                  retouchTool={retouchTool}
                  setRetouchTool={setRetouchTool}
                  brushSize={brushSize}
                  setBrushSize={setBrushSize}
                  lipShade={lipShade}
                  setLipShade={setLipShade}
                  onBegin={beginGesture}
                  onEnd={endGesture}
                  onPatch={updateActive}
                  onClearStrokes={clearStrokes}
                />
              )}

              {tool === 'adjust' && activeItem && (
                <PhotoAdjustPanel
                  edits={activeItem.edits}
                  onBegin={beginGesture}
                  onEnd={endGesture}
                  onPatch={updateActive}
                />
              )}

              {tool === 'frame' && activeItem && viewSize && (
                <PhotoFramePanel
                  edits={activeItem.edits}
                  viewSize={viewSize}
                  cropMode={cropMode}
                  cropDraft={cropDraft}
                  cropAspect={cropAspect}
                  onRotate={rotatePhoto}
                  onFlip={flipPhoto}
                  onToggleCrop={toggleCropMode}
                  onPickAspect={pickCropAspect}
                  onApplyCrop={applyCrop}
                />
              )}

              {tool === 'export' && activeItem && (
                <PhotoExportPanel
                  busy={busy}
                  photosCount={photos.length}
                  exportFormat={exportFormat}
                  onFormatChange={setExportFormat}
                  exportQuality={exportQuality}
                  onQualityChange={setExportQuality}
                  exportSize={exportSize}
                  onSizeChange={setExportSize}
                  dimsLabel={exportDimsLabel(activeItem)}
                  onExport={() => void exportActive()}
                  onExportAll={() => void exportAll()}
                />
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

      {busy && (
        <div className="photo-busy">
          {busyPercent != null ? <BusyRing percent={busyPercent} /> : <Loader2 className="spin" size={16} />}
          <span>{busy}</span>
          {canStopTask && (
            <button
              type="button"
              className="photo-busy-stop"
              style={{ minHeight: 30, padding: '0 14px', marginLeft: 4, borderRadius: 999, cursor: 'pointer', border: '1px solid rgba(255,141,130,.55)', background: 'rgba(255,141,130,.14)', color: '#ffb4a8', fontSize: 12, fontWeight: 700 }}
              onClick={stopTask}
              aria-label="Dừng tác vụ"
            >
              Dừng
            </button>
          )}
        </div>
      )}
      {toast && <div className="toast-message"><Check size={15} />{toast}</div>}

      {aiDialog && (
        <PhotoAIDialog
          phase={aiDialog.phase}
          progress={aiDialog.progress}
          onCancel={() => setAiDialog(null)}
          onConfirm={() => void startAiModelDownload()}
        />
      )}
    </main>
  );
}
