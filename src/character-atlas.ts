export const CHARACTER_ATLAS_BASE = 'https://cdn.jsdelivr.net/gh/anhao/ai-pose-gallery-zh@main/';
const CHARACTER_MANIFEST_URL = 'https://raw.githubusercontent.com/anhao/ai-pose-gallery-zh/main/data/character-zh.json';
export const CHARACTER_GALLERY_URL = 'https://ai-pose-gallery.anhao.app/characters';

export type CharacterAtlasItem = {
  id: string;
  name: string;
  gender: string;
  age: string;
  height: string;
  artStyle: string;
  category: string;
  hairstyle: string;
  outfitTitle: string;
  tags: string[];
  outfitSummary: string;
  palette: string[];
  thumbUrl: string;
  fullUrl: string;
};

type RawCharacterManifest = Array<Record<string, unknown>>;

function rawText(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === 'string' ? value : '';
}

function rawList(record: Record<string, unknown>, key: string): string[] {
  const value = record[key];
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

export const CHARACTER_CATEGORY_LABELS: Record<string, string> = {
  '纯欲辣妹': 'Quyến rũ gợi cảm',
  '泳装度假': 'Đồ bơi · nghỉ dưỡng',
  '甜美少女': 'Dịu dàng ngọt ngào',
  '礼服派对': 'Váy dạ hội · tiệc',
  '国风雅韵': 'Cổ điển Hoa phục',
  '都市职场': 'Công sở đô thị',
  '街头潮酷': 'Đường phố cá tính',
  '甜美哥特': 'Ngọt ngào gothic',
  '幻想立绘': 'Fantasy minh họa',
  '法式复古': 'Pháp cổ điển',
  '日韩日常': 'Hằng ngày J/K',
  '学院制服': 'Đồng phục học đường',
  '运动休闲': 'Thể thao năng động',
};

export const CHARACTER_ARTSTYLE_LABELS: Record<string, string> = {
  '写实': 'Thực tế',
  '二次元': 'Anime (2D)',
};

export const CHARACTER_GENDER_LABELS: Record<string, string> = {
  '女': 'Nữ',
  '男': 'Nam',
};

export function characterCategoryLabel(category: string): string {
  return CHARACTER_CATEGORY_LABELS[category] ?? category;
}

export async function loadCharacterAtlas(): Promise<CharacterAtlasItem[]> {
  const response = await fetch(CHARACTER_MANIFEST_URL, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Character Atlas manifest returned ${response.status}`);
  const manifest = (await response.json()) as RawCharacterManifest;
  if (!Array.isArray(manifest)) throw new Error('Character Atlas has no character records.');

  return manifest
    .map((record) => {
      const id = rawText(record, 'id');
      const thumb = rawText(record, '缩略图');
      const full = rawText(record, '原图');
      return {
        id,
        name: rawText(record, '姓名'),
        gender: rawText(record, '性别'),
        age: rawText(record, '年龄'),
        height: rawText(record, '身高'),
        artStyle: rawText(record, '画风'),
        category: rawText(record, '分类'),
        hairstyle: rawText(record, '发型'),
        outfitTitle: rawText(record, '标题'),
        tags: rawList(record, '标签'),
        outfitSummary: rawText(record, '穿搭摘要'),
        palette: rawList(record, '色卡'),
        thumbUrl: new URL(thumb, CHARACTER_ATLAS_BASE).toString(),
        fullUrl: new URL(full, CHARACTER_ATLAS_BASE).toString(),
      } satisfies CharacterAtlasItem;
    })
    .filter((item) => item.id && item.fullUrl);
}

export async function loadCharacterReference(url: string): Promise<Blob> {
  const response = await fetch(url, {
    mode: 'cors',
    cache: 'force-cache',
    headers: { Accept: 'image/webp,image/png,image/jpeg' },
  });
  if (!response.ok) throw new Error(`Unable to load the character reference (${response.status}).`);
  const blob = await response.blob();
  if (!blob.type.startsWith('image/')) throw new Error('The character reference did not return an image.');
  return blob;
}

export function buildCharacterStyleNote(character: CharacterAtlasItem): string {
  const parts = [
    `category: ${characterCategoryLabel(character.category)} (${character.category})`,
    `art style: ${character.artStyle}`,
    `hairstyle: ${character.hairstyle}`,
    `outfit: ${character.outfitTitle}`,
    `outfit detail: ${character.outfitSummary}`,
    `color palette: ${character.palette.join(', ')}`,
    `tags: ${character.tags.join(', ')}`,
  ];
  return parts.join(' · ');
}
