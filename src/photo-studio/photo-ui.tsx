// HP Photo — các component UI dùng chung: slider chỉnh sửa, thumbnail preset
// và toàn bộ bảng chỉnh sửa bên phải (Bộ lọc · AI · Làm đẹp · Điều chỉnh ·
// Khung hình · Xuất ảnh). Tách khỏi PhotoStudioApp.tsx để giữ file chính gọn;
// hộp thoại "Tải mô hình AI?" cũng nằm đây (cơ chế tải mô hình một lần giống
// DarkRoom).

import { useEffect, useRef, useState } from 'react';
import {
  Bandage,
  Blend,
  Check,
  Crop,
  Cpu,
  Download,
  Eraser,
  FlipHorizontal,
  FlipVertical,
  Layers,
  Loader2,
  Palette,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Smile,
  Wand2,
  X,
} from 'lucide-react';
import {
  clampCrop,
  DEFAULT_EDITS,
  EXPORT_FORMAT_META,
  isEdited,
  OVERLAY_MODES,
  PHOTO_PRESETS,
  PRESET_GROUPS,
  renderPhoto,
  RETOUCH_LIP_SHADES,
  type CropRect,
  type ExportFormat,
  type OverlayMode,
  type PhotoEdits,
  type PhotoPreset,
  type PresetGroupId,
  type RetouchTool,
} from './pipeline';
import { AI_MODEL_BYTES } from './ai';
import { type PhotoBitmap } from './photo-utils';
import type { ExportTier } from '../resolution-presets';

export function EditSlider({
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

// Thumbnail nhỏ cho từng preset — dựng thẳng từ ảnh đang chỉnh nên người
// dùng thấy trước kết quả màu trước khi bấm.
export function PresetThumb({ bitmap, preset }: { bitmap: PhotoBitmap; preset: PhotoPreset }) {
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

// ---- Panel Bộ lọc ----

// Nhóm preset co giãn: nhóm gốc (Tết/Lightroom/Cơ bản) và nhóm đang có preset
// chọn luôn mở, nhóm màu máy ảnh mới port về mặc định gập cho panel gọn —
// bấm đầu nhóm để mở, thumbnail chỉ dựng khi nhóm mở cho đỡ nặng.
function groupDefaultOpen(id: PresetGroupId, activeGroup: PresetGroupId | undefined): boolean {
  return id === 'tet' || id === 'studio' || id === 'core' || id === activeGroup;
}

export type SessionLut = { id: string; title: string };
export type SessionOverlay = { id: string; title: string };

export function PhotoFiltersPanel({
  edits,
  bitmap,
  luts,
  onAddLut,
  onPickLut,
  onRemoveLut,
  overlays,
  onAddOverlay,
  onPickOverlay,
  onRemoveOverlay,
  onApplyPreset,
  onBegin,
  onPatch,
  onEnd,
}: {
  edits: PhotoEdits;
  bitmap: PhotoBitmap;
  luts: SessionLut[];
  onAddLut: (files: FileList | null) => void;
  onPickLut: (id: string) => void;
  onRemoveLut: (id: string) => void;
  overlays: SessionOverlay[];
  onAddOverlay: (files: FileList | null) => void;
  onPickOverlay: (id: string) => void;
  onRemoveOverlay: (id: string) => void;
  onApplyPreset: (preset: PhotoPreset) => void;
  onBegin: () => void;
  onPatch: (patch: Partial<PhotoEdits>) => void;
  onEnd: () => void;
}) {
  const activeGroup = PHOTO_PRESETS.find((preset) => preset.id === edits.preset)?.group;
  const [toggled, setToggled] = useState<Partial<Record<PresetGroupId, boolean>>>({});
  const isOpen = (id: PresetGroupId) => toggled[id] ?? groupDefaultOpen(id, activeGroup);
  const lutInputRef = useRef<HTMLInputElement>(null);
  const overlayInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="photo-tabbody" role="tabpanel">
      {/* LUT .cube riêng của người dùng — tính năng cốt lõi của Render LUT,
          chạy 100% trên thiết bị. Đặt đầu tiên để nổi bật. */}
      <div className="photo-lut-block">
        <div className="photo-lut-head">
          <strong>LUT riêng · .cube</strong>
          <span>Tệp LUT của bạn — áp cho mọi ảnh trong phiên</span>
        </div>
        <button type="button" className="photo-lut-add" onClick={() => lutInputRef.current?.click()}>
          <Palette size={15} />
          <span>Thêm LUT</span>
          <small>Chọn một hoặc nhiều tệp .cube</small>
        </button>
        <input
          ref={lutInputRef}
          className="hidden-input"
          type="file"
          accept=".cube,.txt"
          multiple
          onChange={(event) => { onAddLut(event.target.files); event.currentTarget.value = ''; }}
        />
        {luts.length > 0 && (
          <div className="photo-lut-chips">
            {luts.map((lut) => (
              <div key={lut.id} className={`photo-lut-chip ${edits.lutId === lut.id ? 'active' : ''}`}>
                <button type="button" onClick={() => onPickLut(lut.id)} title={`Dùng LUT ${lut.title}`}>
                  <Palette size={13} />
                  <span>{lut.title}</span>
                </button>
                <button
                  type="button"
                  className="photo-lut-remove"
                  aria-label={`Xoá LUT ${lut.title}`}
                  onClick={() => onRemoveLut(lut.id)}
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
        {edits.lutId && (
          <EditSlider
            label="Cường độ LUT"
            value={edits.lutIntensity}
            min={0}
            max={100}
            format={(value) => `${value}%`}
            onBegin={onBegin}
            onChange={(value) => onPatch({ lutIntensity: value })}
            onCommit={onEnd}
          />
        )}
      </div>
      {/* Lớp phủ ảnh — tính năng "Lớp phủ" của Render LUT: nạp ảnh phủ (ánh rò,
          texture, gradient...) chọn kiểu hoà trộn, chạy trên máy. */}
      <div className="photo-lut-block">
        <div className="photo-lut-head">
          <strong>Lớp phủ ảnh</strong>
          <span>Nạp ảnh phủ (ánh rò, texture, gradient) — áp cho mọi ảnh trong phiên</span>
        </div>
        <button type="button" className="photo-lut-add" onClick={() => overlayInputRef.current?.click()}>
          <Layers size={15} />
          <span>Thêm lớp phủ</span>
          <small>Chọn một hoặc nhiều ảnh PNG/JPG</small>
        </button>
        <input
          ref={overlayInputRef}
          className="hidden-input"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          onChange={(event) => { onAddOverlay(event.target.files); event.currentTarget.value = ''; }}
        />
        {overlays.length > 0 && (
          <div className="photo-lut-chips">
            {overlays.map((overlay) => (
              <div key={overlay.id} className={`photo-lut-chip ${edits.overlayId === overlay.id ? 'active' : ''}`}>
                <button type="button" onClick={() => onPickOverlay(overlay.id)} title={`Dùng lớp phủ ${overlay.title}`}>
                  <Layers size={13} />
                  <span>{overlay.title}</span>
                </button>
                <button
                  type="button"
                  className="photo-lut-remove"
                  aria-label={`Xoá lớp phủ ${overlay.title}`}
                  onClick={() => onRemoveOverlay(overlay.id)}
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
        {edits.overlayId && (
          <>
            <div className="photo-lut-chips" role="group" aria-label="Kiểu hoà trộn lớp phủ">
              {OVERLAY_MODES.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  className={`photo-tool-button ${edits.overlayMode === mode.id ? 'active-on' : ''}`}
                  onClick={() => onPatch({ overlayMode: mode.id as OverlayMode })}
                >
                  {mode.label}
                </button>
              ))}
            </div>
            <EditSlider
              label="Cường độ lớp phủ"
              value={edits.overlayIntensity}
              min={0}
              max={100}
              format={(value) => `${value}%`}
              onBegin={onBegin}
              onChange={(value) => onPatch({ overlayIntensity: value })}
              onCommit={onEnd}
            />
          </>
        )}
      </div>
      {PRESET_GROUPS.map((group) => {
        const presets = PHOTO_PRESETS.filter((preset) => preset.group === group.id);
        const open = isOpen(group.id);
        return (
          <div className="photo-preset-group" key={group.id}>
            <button
              type="button"
              className={`photo-preset-group-head ${open ? 'open' : ''}`}
              aria-expanded={open}
              onClick={() => setToggled((prev) => ({ ...prev, [group.id]: !open }))}
            >
              <strong>{group.label}</strong>
              <span>{presets.length} màu — {group.note}</span>
              <svg className="photo-preset-group-chev" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            {open && (
              <div className="photo-preset-grid">
                {presets.map((preset) => (
                  <button
                    type="button"
                    key={preset.id}
                    className={`photo-preset ${edits.preset === preset.id ? 'active' : ''}`}
                    onClick={() => onApplyPreset(preset)}
                  >
                    <PresetThumb bitmap={bitmap} preset={preset} />
                    <strong>{preset.label}</strong>
                    <span>{preset.hint}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
      <p className="photo-preset-source">
        Danh mục màu máy ảnh tham chiếu gói dữ liệu mở DarkRoom-app 0.21.4 (Nhatkhongbuon/DarkRoom-app, NOTICE.md); tham số dựng lại,
        chạy hoàn toàn trên máy. Tên hãng và tên màu chỉ dùng để gọi tên kiểu màu, không liên kết với hãng máy ảnh.
      </p>
    </div>
  );
}

// ---- Panel Tăng cường (tính năng "Tăng cường" của Render LUT) ----

const ENHANCE_LEVELS: { value: number; label: string }[] = [
  { value: 25, label: 'Nhẹ' },
  { value: 50, label: 'Vừa' },
  { value: 75, label: 'Mạnh' },
  { value: 100, label: 'Cực mạnh' },
];

export function PhotoEnhancePanel({
  edits,
  onBegin,
  onPatch,
  onEnd,
}: {
  edits: PhotoEdits;
  onBegin: () => void;
  onPatch: (patch: Partial<PhotoEdits>) => void;
  onEnd: () => void;
}) {
  const activeLevel = ENHANCE_LEVELS.find((level) => level.value === edits.enhance);
  return (
    <div className="photo-tabbody" role="tabpanel">
      <div className="photo-lut-block">
        <div className="photo-lut-head">
          <strong>Tăng cường</strong>
          <span>Làm nổi chi tiết, ảnh rõ hơn hẳn — chạy trên máy, không gửi đi đâu</span>
        </div>
        <div className="photo-lut-chips" role="group" aria-label="Mức tăng cường">
          {ENHANCE_LEVELS.map((level) => (
            <button
              key={level.value}
              type="button"
              className={`photo-tool-button ${edits.enhance === level.value ? 'active-on' : ''}`}
              onClick={() => onPatch({ enhance: level.value })}
            >
              {level.label}
            </button>
          ))}
        </div>
        {edits.enhance > 0 && (
          <>
            <EditSlider
              label="Mức tăng cường"
              value={edits.enhance}
              min={0}
              max={100}
              format={(value) => (activeLevel && value === activeLevel.value ? `${value}% · ${activeLevel.label}` : `${value}%`)}
              onBegin={onBegin}
              onChange={(value) => onPatch({ enhance: value })}
              onCommit={onEnd}
            />
            <EditSlider
              label="Mượt viền"
              value={edits.enhanceSmooth}
              min={0}
              max={100}
              format={(value) => `${value}%`}
              onBegin={onBegin}
              onChange={(value) => onPatch({ enhanceSmooth: value })}
              onCommit={onEnd}
            />
          </>
        )}
        <p className="photo-preset-source">
          Mức <strong>Cực mạnh</strong> chạy AI hai lượt: nét hơn hẳn mà da vẫn mịn, viền không có quầng. Thanh{' '}
          <strong>Mượt viền</strong> giúp đường viền liền mạch, không răng cưa. Nếu muốn da mịn riêng vùng da, dùng tiếp{' '}
          <strong>Da Người</strong> trong tab AI.
        </p>
      </div>
    </div>
  );
}

// ---- Panel AI (tách người chạy trên máy) ----

export function PhotoAIPanel({
  edits,
  hasMasks,
  masksValid,
  aiBusy,
  busy,
  onBegin,
  onEnd,
  onPatch,
  onAnalyze,
}: {
  edits: PhotoEdits;
  hasMasks: boolean;
  masksValid: boolean;
  aiBusy: boolean;
  busy: boolean;
  onBegin: () => void;
  onEnd: () => void;
  onPatch: (patch: Partial<PhotoEdits>) => void;
  onAnalyze: () => void;
}) {
  return (
    <div className="photo-tabbody" role="tabpanel">
      <div className="photo-ai-privacy"><ShieldCheck size={14} />AI chạy 100% trên thiết bị — ảnh không được tải lên bất kỳ đâu.</div>
      {masksValid && hasMasks ? (
        <div className="photo-beauty-block">
          <EditSlider label="Làm mờ phông" value={edits.bgBlur} min={0} max={100} onBegin={onBegin} onChange={(value) => onPatch({ bgBlur: value })} onCommit={onEnd} />
          <EditSlider label="Mịn da vùng da" value={edits.aiSkin} min={0} max={100} onBegin={onBegin} onChange={(value) => onPatch({ aiSkin: value })} onCommit={onEnd} />
          <button className="photo-reset-link" onClick={() => {
            onBegin();
            onPatch({ bgBlur: 0, aiSkin: 0 });
            onEnd();
          }}><RefreshCw size={13} />Đưa hai thanh về mặc định</button>
        </div>
      ) : (
        <div className="photo-ai-empty">
          <p>Phân tích ảnh để tách người khỏi phông — rồi làm mờ phông giữ người rõ nét, hoặc mịn da riêng vùng da, như công cụ “Chọn đối tượng” của DarkRoom.</p>
          {hasMasks && !masksValid && (
            <p className="photo-crop-hint">Khung ảnh đã đổi (xoay/lật/cắt) sau lần phân tích trước — phân tích lại để dùng tiếp.</p>
          )}
        </div>
      )}
      <button className="photo-ghost-button" onClick={onAnalyze} disabled={aiBusy || busy}>
        {aiBusy ? <Loader2 className="spin" size={15} /> : <Blend size={15} />}
        {hasMasks ? 'Phân tích lại ảnh' : 'Phân tích ảnh bằng AI'}
      </button>
      <p className="photo-crop-hint">Mô hình MediaPipe Selfie Multiclass (Apache-2.0) — tải về máy đúng một lần (khoảng 16 MB) rồi lưu lại, lần sau dùng ngay kể cả khi mất mạng.</p>
    </div>
  );
}

// ---- Panel Làm đẹp ----

export const RETOUCH_BRUSHES: { tool: RetouchTool; label: string; hint: string; icon: typeof Wand2 }[] = [
  { tool: 'heal', label: 'Tẩy mụn', hint: 'Chấm lên mụn, nốt đỏ để hoà vào da', icon: Bandage },
  { tool: 'lip', label: 'Màu môi', hint: 'Quét nhẹ lên môi để tô màu', icon: Palette },
  { tool: 'whiten', label: 'Trắng răng', hint: 'Quét lên răng để tẩy sáng', icon: Smile },
  { tool: 'erase', label: 'Xóa khối ảnh', hint: 'Quét lên vật thể nhỏ để lấp bằng nền xung quanh', icon: Eraser },
];

export function PhotoBeautyPanel({
  edits,
  strokesCount,
  retouchTool,
  setRetouchTool,
  brushSize,
  setBrushSize,
  lipShade,
  setLipShade,
  onBegin,
  onEnd,
  onPatch,
  onClearStrokes,
}: {
  edits: PhotoEdits;
  strokesCount: number;
  retouchTool: RetouchTool | 'none';
  setRetouchTool: (updater: (current: RetouchTool | 'none') => RetouchTool | 'none') => void;
  brushSize: number;
  setBrushSize: (value: number) => void;
  lipShade: string;
  setLipShade: (value: string) => void;
  onBegin: () => void;
  onEnd: () => void;
  onPatch: (patch: Partial<PhotoEdits>) => void;
  onClearStrokes: () => void;
}) {
  const signed = (value: number) => (value > 0 ? `+${value}` : String(value));
  return (
    <div className="photo-tabbody" role="tabpanel">
      <div className="photo-beauty-block">
        <EditSlider label="Mịn da" value={edits.smoothSkin} min={0} max={100} onBegin={onBegin} onChange={(value) => onPatch({ smoothSkin: value })} onCommit={onEnd} />
        <EditSlider label="Tông màu da" value={edits.skinTone} min={-100} max={100} format={signed} onBegin={onBegin} onChange={(value) => onPatch({ skinTone: value })} onCommit={onEnd} />
        <button className="photo-reset-link" onClick={() => {
          onBegin();
          onPatch({ smoothSkin: 0, skinTone: 0 });
          onEnd();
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
          <EditSlider label="Kích cỡ cọ" value={brushSize} min={6} max={100} onBegin={() => undefined} onChange={setBrushSize} onCommit={() => undefined} />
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
        <p className="photo-crop-hint">Chọn một dụng cụ bên trên để chấm mụn, tô môi, làm trắng răng hoặc xóa khối ảnh nhỏ ngay trên ảnh. Thanh mịn da và tông màu da áp cho cả ảnh; muốn chỉ áp vùng da hãy dùng tab AI.</p>
      )}
      <button className="photo-ghost-button" onClick={onClearStrokes} disabled={strokesCount === 0}>
        <Eraser size={15} />Xoá nét đã vẽ{strokesCount > 0 ? ` (${strokesCount})` : ''}
      </button>
    </div>
  );
}

// ---- Panel Điều chỉnh ----

export function PhotoAdjustPanel({
  edits,
  onBegin,
  onEnd,
  onPatch,
}: {
  edits: PhotoEdits;
  onBegin: () => void;
  onEnd: () => void;
  onPatch: (patch: Partial<PhotoEdits>) => void;
}) {
  const signed = (value: number) => (value > 0 ? `+${value}` : String(value));
  return (
    <div className="photo-tabbody" role="tabpanel">
      <EditSlider label="Độ phơi sáng" value={edits.exposure} min={-100} max={100} format={signed} onBegin={onBegin} onChange={(value) => onPatch({ exposure: value })} onCommit={onEnd} />
      <EditSlider label="Độ sáng" value={edits.brightness} min={-100} max={100} format={signed} onBegin={onBegin} onChange={(value) => onPatch({ brightness: value })} onCommit={onEnd} />
      <EditSlider label="Tương phản" value={edits.contrast} min={-100} max={100} format={signed} onBegin={onBegin} onChange={(value) => onPatch({ contrast: value })} onCommit={onEnd} />
      <EditSlider label="Bão hòa" value={edits.saturation} min={-100} max={100} format={signed} onBegin={onBegin} onChange={(value) => onPatch({ saturation: value })} onCommit={onEnd} />
      <EditSlider label="Nhiệt độ màu" value={edits.temperature} min={-100} max={100} format={signed} onBegin={onBegin} onChange={(value) => onPatch({ temperature: value })} onCommit={onEnd} />
      <EditSlider label="Sắc xanh — hồng" value={edits.tint} min={-100} max={100} format={signed} onBegin={onBegin} onChange={(value) => onPatch({ tint: value })} onCommit={onEnd} />
      <EditSlider label="Điểm sáng" value={edits.highlights} min={-100} max={100} format={signed} onBegin={onBegin} onChange={(value) => onPatch({ highlights: value })} onCommit={onEnd} />
      <EditSlider label="Khuôn tối" value={edits.shadows} min={-100} max={100} format={signed} onBegin={onBegin} onChange={(value) => onPatch({ shadows: value })} onCommit={onEnd} />
      <EditSlider label="Độ sắc nét" value={edits.sharpen} min={0} max={100} onBegin={onBegin} onChange={(value) => onPatch({ sharpen: value })} onCommit={onEnd} />
      <EditSlider label="Vignette" value={edits.vignette} min={0} max={100} onBegin={onBegin} onChange={(value) => onPatch({ vignette: value })} onCommit={onEnd} />
      <EditSlider label="Hạt phim" value={edits.grain} min={0} max={100} onBegin={onBegin} onChange={(value) => onPatch({ grain: value })} onCommit={onEnd} />
      <button className="photo-reset-link" onClick={() => {
        onBegin();
        onPatch({ exposure: 0, brightness: 0, contrast: 0, saturation: 0, temperature: 0, tint: 0, highlights: 0, shadows: 0, sharpen: 0, vignette: 0, grain: 0, smoothSkin: 0, skinTone: 0, bgBlur: 0, aiSkin: 0, preset: 'original' });
        onEnd();
      }}><RefreshCw size={13} />Đưa các thanh về mặc định</button>
    </div>
  );
}

// ---- Panel Khung hình ----

export const ASPECT_OPTIONS: { id: string; label: string; ratio: number | null }[] = [
  { id: 'free', label: 'Tự do', ratio: null },
  { id: '1:1', label: '1 : 1', ratio: 1 },
  { id: '4:5', label: '4 : 5', ratio: 4 / 5 },
  { id: '3:4', label: '3 : 4', ratio: 3 / 4 },
  { id: '2:3', label: '2 : 3', ratio: 2 / 3 },
  { id: '16:9', label: '16 : 9', ratio: 16 / 9 },
];

export function PhotoFramePanel({
  edits,
  viewSize,
  cropMode,
  cropDraft,
  cropAspect,
  onRotate,
  onFlip,
  onToggleCrop,
  onPickAspect,
  onApplyCrop,
}: {
  edits: PhotoEdits;
  viewSize: { width: number; height: number };
  cropMode: boolean;
  cropDraft: CropRect | null;
  cropAspect: string;
  onRotate: (direction: 1 | -1) => void;
  onFlip: (axis: 'h' | 'v') => void;
  onToggleCrop: () => void;
  onPickAspect: (optionId: string) => void;
  onApplyCrop: () => void;
}) {
  return (
    <div className="photo-tabbody" role="tabpanel">
      <div className="photo-frame-row">
        <button className="photo-frame-button" onClick={() => onRotate(-1)}><RotateCcw size={15} />Xoay trái</button>
        <button className="photo-frame-button" onClick={() => onRotate(1)}><RotateCw size={15} />Xoay phải</button>
        <button className={`photo-frame-button ${edits.flipH ? 'active' : ''}`} onClick={() => onFlip('h')}><FlipHorizontal size={15} />Lật ngang</button>
        <button className={`photo-frame-button ${edits.flipV ? 'active' : ''}`} onClick={() => onFlip('v')}><FlipVertical size={15} />Lật dọc</button>
      </div>
      <div className="photo-crop-block">
        <button className={`photo-crop-toggle ${cropMode ? 'active' : ''}`} onClick={onToggleCrop}><Crop size={15} />{cropMode ? 'Tắt chế độ cắt' : 'Cắt ảnh'}</button>
        {cropMode && (
          <>
            <div className="photo-aspect-row">
              {ASPECT_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  className={`photo-aspect ${cropAspect === option.id ? 'active' : ''}`}
                  onClick={() => onPickAspect(option.id)}
                >{option.label}</button>
              ))}
            </div>
            <p className="photo-crop-hint">Kéo khung để chọn vùng giữ lại — {Math.round(clampCrop(cropDraft ?? edits.crop).w * viewSize.width)}×{Math.round(clampCrop(cropDraft ?? edits.crop).h * viewSize.height)} px.</p>
            <div className="photo-crop-actions">
              <button className="photo-primary-button" onClick={onApplyCrop}><Check size={15} />Áp dụng</button>
              <button className="photo-ghost-button" onClick={onToggleCrop}><X size={15} />Huỷ</button>
            </div>
          </>
        )}
        {!cropMode && !isEdited({ ...DEFAULT_EDITS, rotate: edits.rotate, flipH: edits.flipH, flipV: edits.flipV, crop: edits.crop }) && (
          <p className="photo-crop-hint">Khung hình đang nguyên bản — bấm “Cắt ảnh” hoặc xoay, lật theo ý muốn.</p>
        )}
      </div>
    </div>
  );
}

// ---- Panel Xuất ảnh ----

export type ExportSizeChoice = 'full' | ExportTier;

const SIZE_OPTIONS: { value: ExportSizeChoice; label: string }[] = [
  { value: 'full', label: 'Gốc' },
  { value: '2K', label: '2K · 2048px' },
  { value: '4K', label: '4K · 4096px' },
  { value: '8K', label: '8K · 8192px' },
];

export function PhotoExportPanel({
  busy,
  photosCount,
  exportFormat,
  onFormatChange,
  exportQuality,
  onQualityChange,
  exportSize,
  onSizeChange,
  dimsLabel,
  onExport,
  onExportAll,
}: {
  busy: string;
  photosCount: number;
  exportFormat: ExportFormat;
  onFormatChange: (format: ExportFormat) => void;
  exportQuality: number;
  onQualityChange: (value: number) => void;
  exportSize: ExportSizeChoice;
  onSizeChange: (value: ExportSizeChoice) => void;
  dimsLabel: string;
  onExport: () => void;
  onExportAll: () => void;
}) {
  return (
    <div className="photo-tabbody" role="tabpanel">
      <label className="photo-field">
        <span>Định dạng</span>
        <div className="photo-field-options">
          {(Object.keys(EXPORT_FORMAT_META) as ExportFormat[]).map((format) => (
            <button
              key={format}
              className={`photo-aspect ${exportFormat === format ? 'active' : ''}`}
              onClick={() => onFormatChange(format)}
            >{EXPORT_FORMAT_META[format].label}</button>
          ))}
        </div>
      </label>
      {EXPORT_FORMAT_META[exportFormat].qualityAware && (
        <EditSlider label="Chất lượng nén" value={exportQuality} min={50} max={100} onBegin={() => undefined} onChange={onQualityChange} onCommit={() => undefined} />
      )}
      <label className="photo-field">
        <span>Độ phân giải xuất</span>
        <div className="photo-field-options">
          {SIZE_OPTIONS.map((option) => (
            <button
              key={option.value}
              className={`photo-aspect ${exportSize === option.value ? 'active' : ''}`}
              onClick={() => onSizeChange(option.value)}
            >{option.label}</button>
          ))}
        </div>
      </label>
      <p className="photo-export-note photo-export-dims">{dimsLabel}</p>
      <div className="photo-export-actions">
        <button className="photo-primary-button" onClick={onExport} disabled={Boolean(busy)}>
          {busy.startsWith('Đang xuất') ? <Loader2 className="spin" size={15} /> : <Download size={15} />}
          Tải ảnh này
        </button>
        <button className="photo-ghost-button" onClick={onExportAll} disabled={Boolean(busy) || photosCount < 2}>
          <Download size={15} />Tải tất cả ({photosCount})
        </button>
      </div>
      <p className="photo-export-note">Tên file bắt đầu bằng “hp-photo-”. Mức 8K cần máy mạnh — thiếu RAM sẽ tự xuất kích thước gốc.</p>
    </div>
  );
}

// ---- Hộp thoại "Tải mô hình AI?" ----

export function PhotoAIDialog({
  phase,
  progress,
  onCancel,
  onConfirm,
}: {
  phase: 'ask' | 'download' | 'error';
  progress: number;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="photo-ai-modal" role="dialog" aria-modal="true" aria-label="Tải mô hình AI">
      <div className="photo-ai-modal-card">
        <span className="photo-ai-modal-icon"><Cpu size={22} /></span>
        <h3>Tải mô hình AI?</h3>
        {phase === 'ask' && (
          <>
            <p>Để chọn và tách đối tượng trong ảnh, HP Photo cần tải mô hình AI (khoảng {Math.round(AI_MODEL_BYTES / (1024 * 1024))} MB) về máy một lần duy nhất. Mô hình chạy ngay trên thiết bị của bạn — ảnh không được tải lên bất kỳ đâu.</p>
            <div className="photo-ai-modal-actions">
              <button className="photo-ghost-button" onClick={onCancel}>Hủy</button>
              <button className="photo-primary-button" onClick={onConfirm}>Tải về</button>
            </div>
          </>
        )}
        {phase === 'download' && (
          <>
            <p>Đang tải mô hình về máy… {Math.round(progress * 100)}%</p>
            <div className="photo-ai-progress"><span style={{ width: `${Math.max(3, Math.round(progress * 100))}%` }} /></div>
          </>
        )}
        {phase === 'error' && (
          <>
            <p>Không tải được mô hình AI. Kiểm tra kết nối mạng rồi thử lại.</p>
            <div className="photo-ai-modal-actions">
              <button className="photo-ghost-button" onClick={onCancel}>Đóng</button>
              <button className="photo-primary-button" onClick={onConfirm}>Thử lại</button>
            </div>
          </>
        )}
        <small>MediaPipe Selfie Multiclass · Apache-2.0 · chạy cục bộ bằng WebAssembly, chỉ tải một lần rồi lưu trong máy</small>
      </div>
    </div>
  );
}
