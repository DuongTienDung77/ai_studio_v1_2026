"""Sinh icon PWA cho Hàn Phong AI từ logo gốc.

- pwa-icon-{192,512}.png: icon thường (logo tràn viền, bo nhẹ góc trên trái
  theo brand).
- pwa-maskable-{192,512}.png: icon maskable — nền phủ kín (#0c0f16), logo chiếm
  ~72% giữa khung để các launcher cắt shape thoải mái.
"""
from PIL import Image, ImageOps

SOURCE = '/home/z/my-project/assets/han-phong-ai-logo.png'
OUT_DIR = '/home/z/my-project/public'
BRAND_BG = (12, 15, 22, 255)


def square(source: Image.Image) -> Image.Image:
    side = min(source.size)
    left = (source.width - side) // 2
    top = (source.height - side) // 2
    return source.crop((left, top, left + side, top + side))


def make_icon(size: int, maskable: bool) -> Image.Image:
    logo = square(Image.open(SOURCE).convert('RGBA'))
    canvas = Image.new('RGBA', (size, size), BRAND_BG)
    if maskable:
        # Logo nằm trong vùng an toàn ~66% của khung (safe zone maskable).
        inner = int(size * 0.66)
        scaled = logo.resize((inner, inner), Image.LANCZOS)
        offset = (size - inner) // 2
        canvas.alpha_composite(scaled, (offset, offset))
    else:
        scaled = ImageOps.contain(logo, (int(size * 0.92), int(size * 0.92)), Image.LANCZOS)
        offset = (size - scaled.width) // 2
        canvas.alpha_composite(scaled, (offset, offset))
    return canvas.convert('RGB')


def main() -> None:
    for size in (192, 512):
        make_icon(size, maskable=False).save(f'{OUT_DIR}/pwa-icon-{size}.png', 'PNG')
        make_icon(size, maskable=True).save(f'{OUT_DIR}/pwa-maskable-{size}.png', 'PNG')
    print('done: pwa-icon-192/512 + pwa-maskable-192/512')


if __name__ == '__main__':
    main()
