import { describe, expect, it } from 'vitest';
import { buildSpeechSegments, sanitizeSpeechText } from './voiceText';

describe('sanitizeSpeechText', () => {
  it('removes markdown control characters while preserving spoken content', () => {
    expect(sanitizeSpeechText('# Ringkasan\n\n- **Stok**: 12\n| Item | Qty |\n| --- | --- |\n| Mie | 2 |\nLihat [detail](https://example.com) dan `kode SKU`.'))
      .toBe('Ringkasan Stok: 12 Item, Qty Mie, 2 Lihat detail dan kode SKU.');
  });

  it('handles empty content and fenced code blocks safely', () => {
    expect(sanitizeSpeechText('')).toBe('');
    expect(sanitizeSpeechText('Gunakan kode:\n```js\nalert(1)\n```')).toBe('Gunakan kode: blok kode');
  });
});
