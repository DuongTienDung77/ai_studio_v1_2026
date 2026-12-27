import { describe, expect, it } from 'vitest';
import { isFashionPoseSeries, MAX_BATCH_POSES, MAX_IMAGE_BYTES, toggleSelection, validateImage } from './selection';

describe('image reference validation', () => {
  it.each(['image/jpeg', 'image/png', 'image/webp'])('accepts %s under the size limit', (mimeType) => {
    expect(validateImage(mimeType, MAX_IMAGE_BYTES)).toBeNull();
  });

  it('rejects unsupported formats and oversized references', () => {
    expect(validateImage('image/gif', 1000)).toBe('unsupported-format');
    expect(validateImage('image/svg+xml', 1000)).toBe('unsupported-format');
    expect(validateImage('image/png', MAX_IMAGE_BYTES + 1)).toBe('too-large');
  });
});

describe('multi-pose selection', () => {
  it('adds unique references, toggles them off, and enforces the batch cap', () => {
    let selected: string[] = [];
    for (let index = 0; index < MAX_BATCH_POSES; index += 1) {
      const result = toggleSelection(selected, `pose-${index}`);
      expect(result.limitReached).toBe(false);
      selected = result.selected;
    }
    expect(selected).toHaveLength(MAX_BATCH_POSES);
    const blocked = toggleSelection(selected, 'seventh-pose');
    expect(blocked.limitReached).toBe(true);
    expect(blocked.selected).toEqual(selected);
    const removed = toggleSelection(selected, 'pose-2');
    expect(removed.selected).not.toContain('pose-2');
    expect(removed.selected).toHaveLength(MAX_BATCH_POSES - 1);
  });
});

describe('fashion pose curation', () => {
  it('keeps standard full-body and upper-body poses while excluding unrelated series', () => {
    expect(isFashionPoseSeries('full_std')).toBe(true);
    expect(isFashionPoseSeries('upper')).toBe(true);
    expect(isFashionPoseSeries('full_sexy')).toBe(false);
    expect(isFashionPoseSeries('duo')).toBe(false);
  });
});
