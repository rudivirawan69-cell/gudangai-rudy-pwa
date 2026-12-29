import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync('src/pages/AIAssistantPage.jsx', 'utf8');

describe('Task 8: Agent Rubee sticky composer and mobile visibility', () => {
  it('keeps rubee-composer sticky bottom-0, avoids clipping root section, and renders camera/file/send controls', () => {
    expect(source).toContain('data-testid="rubee-composer"');
    expect(source).toMatch(/ai-rubee-composer[^`"]*sticky bottom-0/);
    expect(source).toContain('overflow-x-hidden overflow-y-auto');
    expect(source).not.toContain('flex-col overflow-hidden');
    expect(source).toContain('paddingBottom: \'calc(env(safe-area-inset-bottom, 0px) + 0.75rem)\'');
    expect(source).toContain('capture="environment"');
    expect(source).toContain('accept="image/*,application/pdf"');
    expect(source).toContain('aria-label="Kirim ke Rubee"');
  });

  it('maintains min-h-11 on #rubee-message and size-11 on Camera, ImagePlus, and Send buttons', () => {
    expect(source).toMatch(/id="rubee-message"[\s\S]*?min-h-11/);
    expect(source).toMatch(/className="flex size-11[^"]*"[^>]*aria-label="Ambil foto dokumen atau barang"><Camera/);
    expect(source).toMatch(/className="flex size-11[^"]*"[^>]*aria-label="Lampirkan foto atau PDF"><ImagePlus/);
    expect(source).toMatch(/className="flex size-11[^"]*"[^>]*aria-label="Kirim ke Rubee">[\s\S]*?<Send/);
  });
});
