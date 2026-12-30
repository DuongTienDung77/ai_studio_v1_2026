import { describe, expect, it } from 'vitest';
import {
  getRegisteredLut,
  mixLutPixels,
  parseCubeLut,
  registerLut,
  sample1D,
  sample3D,
  type CubeLut1D,
  type CubeLut3D,
} from './lut';

// LUT 3D kích thước 2 — mỗi góc là một màu biết trước, dễ kiểm tra nội suy.
const CUBE_2 = `# LUT thử nghiệm
TITLE "Test LUT"
LUT_3D_SIZE 2
0 0 0
0 0 1
0 1 0
0 1 1
1 0 0
1 0 1
1 1 0
1 1 1`;

describe('parseCubeLut', () => {
  it('đọc LUT 3D chuẩn với TITLE và ghi chú', () => {
    const result = parseCubeLut(CUBE_2, 'file-name');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.lut.title).toBe('Test LUT');
    expect(result.lut.lut.kind).toBe('3d');
    const lut = result.lut.lut as CubeLut3D;
    expect(lut.size).toBe(2);
    expect(lut.data.length).toBe(8 * 3);
    // Dòng đầu (0,0,0) → đen, dòng cuối (1,1,1) → trắng.
    expect(Array.from(lut.data.slice(0, 3))).toEqual([0, 0, 0]);
    expect(Array.from(lut.data.slice(-3))).toEqual([1, 1, 1]);
  });

  it('dùng tên tệp khi thiếu TITLE', () => {
    const withoutTitle = CUBE_2.split('\n').filter((line) => !line.startsWith('TITLE')).join('\n');
    const result = parseCubeLut(withoutTitle, 'tep-mau');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.lut.title).toBe('tep-mau');
  });

  it('lỗi khi thiếu bảng dữ liệu', () => {
    const result = parseCubeLut('# chỉ có ghi chú\n', 'rong');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain('Không đọc được LUT');
  });

  it('lỗi khi kích thước không hợp lệ', () => {
    const result = parseCubeLut('LUT_3D_SIZE 999\n1 2 3\n', 'to');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain('Kích thước LUT ở dòng 1');
  });

  it('lỗi khi thiếu dữ liệu màu', () => {
    const result = parseCubeLut('LUT_3D_SIZE 2\n0 0 0\n', 'thieu');
    expect(result.ok).toBe(false);
  });

  it('lỗi khi DOMAIN ngoài 0..1', () => {
    const rows = Array.from({ length: 8 }, () => '0.5 0.5 0.5').join('\n');
    const result = parseCubeLut(`LUT_3D_SIZE 2\nDOMAIN_MIN -0.1 -0.1 -0.1\nDOMAIN_MAX 1 1 1\n${rows}`, 'domain');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain('Khoảng màu');
  });

  it('đọc LUT 1D chuẩn', () => {
    const result = parseCubeLut('LUT_1D_SIZE 2\n0 0 0\n1 1 1', 'mot-chieu');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.lut.lut.kind).toBe('1d');
    const lut = result.lut.lut as CubeLut1D;
    expect(lut.size).toBe(2);
    expect(lut.data.length).toBe(6);
  });
});

describe('sample3D', () => {
  const parsed = parseCubeLut(CUBE_2, 'sample');
  if (!parsed.ok) throw new Error('LUT mẫu phải đọc được');

  it('trả đúng giá trị tại các góc', () => {
    const out: [number, number, number] = [0, 0, 0];
    sample3D(parsed.lut.lut as CubeLut3D, 0, 0, 0, out);
    expect(out).toEqual([0, 0, 0]);
    sample3D(parsed.lut.lut as CubeLut3D, 1, 1, 1, out);
    expect(out).toEqual([1, 1, 1]);
    sample3D(parsed.lut.lut as CubeLut3D, 1, 0, 0, out);
    expect(out).toEqual([1, 0, 0]);
  });

  it('nội suy giữa giữa các góc (0.5,0.5,0.5 → 0.5)', () => {
    const out: [number, number, number] = [0, 0, 0];
    sample3D(parsed.lut.lut as CubeLut3D, 0.5, 0.5, 0.5, out);
    for (const value of out) expect(value).toBeCloseTo(0.5, 5);
  });

  it('chặn giá trị ngoài 0..1', () => {
    const out: [number, number, number] = [0, 0, 0];
    sample3D(parsed.lut.lut as CubeLut3D, -5, 2, 0, out);
    expect(out).toEqual([0, 1, 0]);
  });
});

describe('sample1D', () => {
  it('nội suy theo từng kênh', () => {
    const lut: CubeLut1D = { kind: '1d', size: 2, data: new Float32Array([0, 0.5, 1, 1, 0.5, 0]) };
    const out: [number, number, number] = [0, 0, 0];
    sample1D(lut, 0, 0, 0, out);
    expect(out).toEqual([0, 0.5, 1]);
    sample1D(lut, 1, 1, 1, out);
    expect(out).toEqual([1, 0.5, 0]);
    sample1D(lut, 0.5, 0.5, 0.5, out);
    expect(out[0]).toBeCloseTo(0.5, 5);
  });
});

describe('mixLutPixels', () => {
  it('cường độ 0 giữ nguyên ảnh', () => {
    const parsed = parseCubeLut(CUBE_2, 'mix');
    if (!parsed.ok) throw new Error('unreachable');
    const data = new Uint8ClampedArray([10, 20, 30, 255]);
    mixLutPixels(data, parsed.lut, 0);
    expect(Array.from(data.slice(0, 4))).toEqual([10, 20, 30, 255]);
  });

  it('cường độ 100 áp đủ màu LUT', () => {
    const parsed = parseCubeLut(CUBE_2, 'mix');
    if (!parsed.ok) throw new Error('unreachable');
    const data = new Uint8ClampedArray([0, 0, 0, 255]);
    mixLutPixels(data, parsed.lut, 100);
    // Đầu vào đen → đầu ra LUT đen (0,0,0).
    expect(Array.from(data.slice(0, 3))).toEqual([0, 0, 0]);
    const white = new Uint8ClampedArray([255, 255, 255, 255]);
    mixLutPixels(white, parsed.lut, 100);
    expect(Array.from(white.slice(0, 3))).toEqual([255, 255, 255]);
  });

  it('cường độ 50 cho kết quả giữa ảnh gốc và LUT', () => {
    // LUT đẩy mọi màu về trắng: đầu vào 0.5 → đầu ra 1.0. Trộn 50% với gốc 127.5 ≈ 191.
    const rows = Array.from({ length: 8 }, () => '1 1 1');
    const parsed = parseCubeLut(`LUT_3D_SIZE 2\n${rows.join('\n')}`, 'trang');
    if (!parsed.ok) throw new Error('unreachable');
    const data = new Uint8ClampedArray([127.5, 0, 0, 255]);
    mixLutPixels(data, parsed.lut, 50);
    // Gốc 127.5 → LUT 255 → trộn 50% ≈ 191.
    expect(data[0]).toBeGreaterThanOrEqual(190);
    expect(data[0]).toBeLessThanOrEqual(192);
    expect(data[1]).toBeLessThanOrEqual(128);
  });
});

describe('registerLut / getRegisteredLut', () => {
  it('đăng ký và đọc lại đúng LUT', () => {
    const parsed = parseCubeLut(CUBE_2, 'kho');
    if (!parsed.ok) throw new Error('unreachable');
    const id = registerLut(parsed.lut, 'kho-1');
    expect(id).toBe('kho-1');
    const back = getRegisteredLut('kho-1');
    expect(back?.title).toBe('Test LUT');
    expect(getRegisteredLut('khong-co')).toBeUndefined();
  });
});
