export const REFERENCE_ATLAS_BASE = 'https://hruiccc.github.io/RuiC-PoseAtlas/';
export const PORTRAIT_ATLAS_BASE = 'https://ai-portrait-gallery.pages.dev/';

export type OutfitPreset = {
  id: string;
  category: string;
  group: string;
  color: string;
  main: string;
  tags: string[];
  thumbUrl: string;
  imageUrl: string;
};

export type FacePreset = {
  id: string;
  section: 'face' | 'styling';
  hair: string;
  style: string;
  thumbUrl: string;
  imageUrl: string;
};

type OutfitManifest = {
  costumes?: Array<{
    id: string;
    cat: string;
    group: string;
    color: string;
    main: string;
    tags: string[];
    thumb: string;
    image: string;
  }>;
};

type FaceManifest = {
  images?: Array<{
    id: string;
    sec: string;
    hair: string;
    style: string;
    thumb_remote: string;
    full_remote: string;
    thumb?: string;
    full?: string;
  }>;
};

async function loadJson<T>(url: string, label: string): Promise<T> {
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`${label} returned ${response.status}`);
  return response.json() as Promise<T>;
}

export async function loadOutfitAtlas(): Promise<OutfitPreset[]> {
  const manifest = await loadJson<OutfitManifest>(new URL('data/costumes.json', REFERENCE_ATLAS_BASE).toString(), 'Costume Atlas');
  if (!Array.isArray(manifest.costumes)) throw new Error('Costume Atlas has no costume records.');
  return manifest.costumes.map((item) => ({
    id: item.id,
    category: item.cat,
    group: item.group,
    color: item.color,
    main: item.main,
    tags: item.tags ?? [],
    thumbUrl: new URL(item.thumb, REFERENCE_ATLAS_BASE).toString(),
    imageUrl: new URL(item.image, REFERENCE_ATLAS_BASE).toString(),
  }));
}

export async function loadFaceAtlas(): Promise<FacePreset[]> {
  const manifest = await loadJson<FaceManifest>(new URL('data/faces.json', REFERENCE_ATLAS_BASE).toString(), 'Portrait Atlas');
  if (!Array.isArray(manifest.images)) throw new Error('Portrait Atlas has no portrait records.');
  return manifest.images
    .filter((item) => item.sec === 'face' || item.sec === 'styling')
    .map((item) => ({
      id: item.id,
      section: item.sec as FacePreset['section'],
      hair: item.hair,
      style: item.style,
      thumbUrl: item.thumb_remote || (item.thumb ? new URL(item.thumb, PORTRAIT_ATLAS_BASE).toString() : ''),
      imageUrl: item.full_remote || (item.full ? new URL(item.full, PORTRAIT_ATLAS_BASE).toString() : ''),
    }));
}

export async function loadPresetImage(url: string): Promise<Blob> {
  const response = await fetch(url, { headers: { Accept: 'image/*' } });
  if (!response.ok) throw new Error(`Unable to load a selected reference image (${response.status}).`);
  return response.blob();
}
