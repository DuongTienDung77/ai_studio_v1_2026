export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_OUTFIT_IMAGES = 6;
export const MAX_BATCH_POSES = 6;

export function remainingOutfitSlots(uploadCount: number, presetCount: number): number {
  return Math.max(0, MAX_OUTFIT_IMAGES - uploadCount - presetCount);
}

export type ImageValidationError = 'unsupported-format' | 'too-large';

export function validateImage(type: string, size: number): ImageValidationError | null {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(type)) return 'unsupported-format';
  if (size > MAX_IMAGE_BYTES) return 'too-large';
  return null;
}

export function toggleSelection(current: string[], id: string, limit = MAX_BATCH_POSES) {
  if (current.includes(id)) return { selected: current.filter((item) => item !== id), limitReached: false };
  if (current.length >= limit) return { selected: current, limitReached: true };
  return { selected: [...current, id], limitReached: false };
}

export function isFashionPoseSeries(series: string): boolean {
  return series === 'full_std' || series === 'upper';
}
