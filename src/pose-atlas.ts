import { isFashionPoseSeries } from './selection';

export const POSE_ATLAS_BASE = 'https://hruiccc.github.io/RuiC-PoseAtlas/';
const POSE_MANIFEST_URL = new URL('data/poses.json', POSE_ATLAS_BASE).toString();

export type PoseAtlasItem = {
  id: string;
  poseCode: string;
  series: 'full_std' | 'upper';
  angle: string;
  name: string;
  category: string;
  thumbUrl: string;
  fullUrl: string;
  isCustom?: boolean;
};

type PoseManifest = {
  poses: Array<{
    id: string;
    series: string;
    category: string;
    no: string;
    names: { en?: string };
    variants: Array<{ angle: string; thumb: string; full: string }>;
  }>;
};

export async function loadPoseAtlas(): Promise<PoseAtlasItem[]> {
  const response = await fetch(POSE_MANIFEST_URL, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`PoseAtlas manifest returned ${response.status}`);
  const manifest = (await response.json()) as PoseManifest;

  return manifest.poses
    .filter((pose) => isFashionPoseSeries(pose.series))
    .flatMap((pose) =>
      pose.variants.map((variant) => ({
        id: `${pose.id}_${variant.angle}`,
        poseCode: pose.no,
        series: pose.series as 'full_std' | 'upper',
        angle: variant.angle,
        name: pose.names.en ?? pose.no,
        category: pose.category,
        thumbUrl: new URL(variant.thumb, POSE_ATLAS_BASE).toString(),
        fullUrl: new URL(variant.full, POSE_ATLAS_BASE).toString(),
      })),
    );
}

export async function loadPoseReference(url: string): Promise<Blob> {
  const response = await fetch(url, {
    mode: 'cors',
    cache: 'force-cache',
    headers: { Accept: 'image/png,image/jpeg,image/webp' },
  });
  if (!response.ok) throw new Error(`Unable to load the pose reference (${response.status}).`);
  const blob = await response.blob();
  if (!blob.type.startsWith('image/')) throw new Error('The pose reference did not return an image.');
  return blob;
}
