// HP Photo — bộ đọc file LUT .cube (định dạng Adobe/Autodesk .cube) và bộ áp
// LUT lên ảnh, lấy theo đúng tính năng cốt lõi của Render LUT: "Chạm Thêm LUT
// và chọn tệp .cube", có thanh "Cường độ LUT". Mọi thứ chạy 100% trên máy,
// không phụ thuộc thư viện ngoài. Hàm thuần (parse/sample/trộn) tách khỏi
// canvas để test được trong node.

export type CubeLut3D = { kind: '3d'; size: number; data: Float32Array };
export type CubeLut1D = { kind: '1d'; size: number; data: Float32Array };
export type ParsedCubeLut = { title: string; lut: CubeLut3D | CubeLut1D };

export type CubeParseResult =
  | { ok: true; lut: ParsedCubeLut }
  | { ok: false; error: string };

// Kích thước cho phép: 2..128 cho LUT 3D, 2..4096 cho LUT 1D — đủ rộng cho
// mọi file thực tế mà vẫn chặn số khổng lồ gây tràn bộ nhớ.
const MAX_3D = 128;
const MAX_1D = 4096;

function errBadSize(line: number): string {
  return `Kích thước LUT ở dòng ${line} không hợp lệ.`;
}

/** Đọc một file .cube dưới dạng văn bản. Trả về kết quả có lỗi tiếng Việt. */
export function parseCubeLut(text: string, fallbackTitle: string): CubeParseResult {
  const titleMatch = text.match(/^TITLE\s+(.+)$/m);
  const rawTitle = (titleMatch ? titleMatch[1] : fallbackTitle).trim() || fallbackTitle;
  // Bỏ cặp ngoặc kép bao quanh nếu có (TITLE "Tên LUT").
  const title = rawTitle.replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1').trim() || fallbackTitle;

  let size = 0;
  let kind: '3d' | '1d' | null = null;
  let domainMin = [0, 0, 0];
  let domainMax = [1, 1, 1];
  const values: number[] = [];

  const lines = text.split(/\r\n|\n|\r/);
  for (let li = 0; li < lines.length; li++) {
    const raw = lines[li].trim();
    if (!raw || raw.startsWith('#')) continue;

    let m: RegExpMatchArray | null;
    if ((m = raw.match(/^LUT_3D_SIZE\s+(\d+)\s*$/i))) {
      if (kind) return { ok: false, error: `Không đọc được LUT “${title}”.` };
      kind = '3d';
      size = Number(m[1]);
      if (size < 2 || size > MAX_3D) return { ok: false, error: errBadSize(li + 1) };
      continue;
    }
    if ((m = raw.match(/^LUT_1D_SIZE\s+(\d+)\s*$/i))) {
      if (kind) return { ok: false, error: `Không đọc được LUT “${title}”.` };
      kind = '1d';
      size = Number(m[1]);
      if (size < 2 || size > MAX_1D) return { ok: false, error: errBadSize(li + 1) };
      continue;
    }
    if ((m = raw.match(/^DOMAIN_MIN\s+([\d.eE+-]+)\s+([\d.eE+-]+)\s+([\d.eE+-]+)\s*$/i))) {
      domainMin = [Number(m[1]), Number(m[2]), Number(m[3])];
      continue;
    }
    if ((m = raw.match(/^DOMAIN_MAX\s+([\d.eE+-]+)\s+([\d.eE+-]+)\s+([\d.eE+-]+)\s*$/i))) {
      domainMax = [Number(m[1]), Number(m[2]), Number(m[3])];
      continue;
    }
    if (/^[A-Za-z_]/.test(raw)) continue; // từ khoá khác: bỏ qua

    const parts = raw.split(/[\s,]+/);
    if (parts.length !== 3) return { ok: false, error: `Không đọc được LUT “${title}”.` };
    const r = Number(parts[0]); const g = Number(parts[1]); const b = Number(parts[2]);
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
      return { ok: false, error: `Không đọc được LUT “${title}”.` };
    }
    values.push(r, g, b);
  }

  if (!kind) return { ok: false, error: `Không đọc được LUT “${title}”.` };

  // Khoảng màu đầu vào phải là 0..1 chuẩn.
  for (let c = 0; c < 3; c++) {
    if (!(domainMin[c] <= domainMax[c]) || domainMin[c] < 0 || domainMax[c] > 1 + 1e-6) {
      return { ok: false, error: 'Khoảng màu đầu vào của LUT không hợp lệ.' };
    }
    if (Math.abs(domainMin[c]) > 1e-6 || Math.abs(domainMax[c] - 1) > 1e-6) {
      return { ok: false, error: 'Khoảng màu đầu vào của LUT không hợp lệ.' };
    }
  }

  const needed = kind === '3d' ? size * size * size * 3 : size * 3;
  if (values.length < needed) return { ok: false, error: `Không đọc được LUT “${title}”.` };

  const data = new Float32Array(values.slice(0, needed));
  return {
    ok: true,
    lut: {
      title,
      lut: kind === '3d' ? { kind: '3d', size, data } : { kind: '1d', size, data },
    },
  };
}

// ---- Kho LUT của phiên làm việc: dữ liệu nhị phân giữ trong bộ nhớ tab,
// chỉ id + cường độ được lưu trong edits (nhẹ, an toàn cho IndexedDB). ----
const lutStore = new Map<string, ParsedCubeLut>();
let lutCounter = 0;

export function registerLut(parsed: ParsedCubeLut, id?: string): string {
  const key = id || `lut-${Date.now().toString(36)}-${(lutCounter++).toString(36)}`;
  lutStore.set(key, parsed);
  return key;
}

export function getRegisteredLut(id: string): ParsedCubeLut | undefined {
  return lutStore.get(id);
}

// ---- Lấy mẫu ----

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Nội suy tam tuyến trên LUT 3D. Thứ tự file .cube: đỏ chậm nhất, xanh dương nhanh nhất. */
export function sample3D(lut: CubeLut3D, r: number, g: number, b: number, out: [number, number, number]): void {
  const s = lut.size;
  const p = [clamp01(r) * (s - 1), clamp01(g) * (s - 1), clamp01(b) * (s - 1)];
  const i0 = [Math.min(Math.floor(p[0]), s - 2), Math.min(Math.floor(p[1]), s - 2), Math.min(Math.floor(p[2]), s - 2)];
  const f = [p[0] - i0[0], p[1] - i0[1], p[2] - i0[2]];
  const at = (x: number, y: number, z: number): [number, number, number] => {
    const idx = ((x * s + y) * s + z) * 3;
    return [lut.data[idx], lut.data[idx + 1], lut.data[idx + 2]];
  };
  for (let c = 0; c < 3; c++) {
    const c000 = at(i0[0], i0[1], i0[2])[c];
    const c100 = at(i0[0] + 1, i0[1], i0[2])[c];
    const c010 = at(i0[0], i0[1] + 1, i0[2])[c];
    const c110 = at(i0[0] + 1, i0[1] + 1, i0[2])[c];
    const c001 = at(i0[0], i0[1], i0[2] + 1)[c];
    const c101 = at(i0[0] + 1, i0[1], i0[2] + 1)[c];
    const c011 = at(i0[0], i0[1] + 1, i0[2] + 1)[c];
    const c111 = at(i0[0] + 1, i0[1] + 1, i0[2] + 1)[c];
    const c00 = c000 + (c100 - c000) * f[0];
    const c10 = c010 + (c110 - c010) * f[0];
    const c01 = c001 + (c101 - c001) * f[0];
    const c11 = c011 + (c111 - c011) * f[0];
    const c0 = c00 + (c10 - c00) * f[1];
    const c1 = c01 + (c11 - c01) * f[1];
    out[c] = c0 + (c1 - c0) * f[2];
  }
}

/** Lấy mẫu LUT 1D theo đặc tả .cube: N dòng, mỗi dòng là RGB đầu ra của cùng
 * một chỉ số — lấy theo chỉ số đó cho từng kênh. */
export function sample1D(lut: CubeLut1D, r: number, g: number, b: number, out: [number, number, number]): void {
  const s = lut.size;
  const channels = [r, g, b];
  for (let c = 0; c < 3; c++) {
    const p = clamp01(channels[c]) * (s - 1);
    const i0 = Math.min(Math.floor(p), s - 2);
    const f = p - i0;
    const idx0 = i0 * 3 + c;
    const idx1 = (i0 + 1) * 3 + c;
    out[c] = lut.data[idx0] + (lut.data[idx1] - lut.data[idx0]) * f;
  }
}

export function sampleLut(parsed: ParsedCubeLut, r: number, g: number, b: number, out: [number, number, number]): void {
  if (parsed.lut.kind === '3d') sample3D(parsed.lut, r, g, b, out);
  else sample1D(parsed.lut, r, g, b, out);
}

/**
 * Trộn kết quả LUT với ảnh gốc theo cường độ 0..100 (thanh "Cường độ LUT"
 * của Render LUT). 0 = nguyên bản, 100 = màu LUT đầy đủ.
 */
export function mixLutPixels(
  data: Uint8ClampedArray,
  parsed: ParsedCubeLut,
  intensity: number,
): void {
  const k = Math.max(0, Math.min(100, intensity)) / 100;
  if (k === 0) return;
  const out: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    sampleLut(parsed, r, g, b, out);
    data[i] = data[i] + (out[0] * 255 - data[i]) * k;
    data[i + 1] = data[i + 1] + (out[1] * 255 - data[i + 1]) * k;
    data[i + 2] = data[i + 2] + (out[2] * 255 - data[i + 2]) * k;
  }
}
