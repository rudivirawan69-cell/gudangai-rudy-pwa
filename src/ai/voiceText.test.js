import { describe, expect, it } from 'vitest';
import { buildSpeechSegments, sanitizeSpeechText } from './voiceText';

describe('sanitizeSpeechText', () => {
  it('removes markdown control characters while preserving spoken content', () => {
    expect(sanitizeSpeechText('# Ringkasan\n\n- **Stok**: 12\n| Item | Qty |\n| --- | --- |\n| Mie | 2 |\nLihat [detail](https://example.com) dan `kode SKU`.'))
      .toBe('Ringkasan Stok: 12 Item, Qty Mie, 2 Lihat detail dan kode es ka u.');
  });

  it('handles empty content and fenced code blocks safely', () => {
    expect(sanitizeSpeechText('')).toBe('');
    expect(sanitizeSpeechText('Gunakan kode:\n```js\nalert(1)\n```')).toBe('Gunakan kode: blok kode');
  });

  it('expands operational abbreviations and prevents ordinary uppercase words from being spelled letter by letter', () => {
    expect(sanitizeSpeechText('CV Selera Bogatama, PT Nasgor, PO aktif, SKU CV-0001, API, D1, GudangAI. STOK AMAN.'))
      .toBe('ce ve Selera Bogatama, pe te Nasgor, pe o aktif, es ka u ce ve nol nol nol satu, a pe i, de satu, Gudang AI. stok aman.');
  });

  it('creates speech segments with distinct punctuation pauses and question intonation', () => {
    expect(buildSpeechSegments('Stok aman, tetapi PO belum datang. Apakah perlu tindakan?')).toEqual([
      { text: 'Stok aman,', pauseMs: 180, pitch: 1 },
      { text: 'tetapi pe o belum datang.', pauseMs: 340, pitch: 0.98 },
      { text: 'Apakah perlu tindakan?', pauseMs: 420, pitch: 1.08 },
    ]);
  });

});
