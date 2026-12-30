import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const scene = read('../src/warehouse/Warehouse3DScene.jsx');
const themeCss = read('../src/uiux-design-system-2026.css');
const importMap = read('../src/css-theme-imports.css');
const professionalCss = read('../src/uiux-professional-pages-2026.css');
const selectorCss = read('../src/warehouse/warehouse-selector.css');

describe('warehouse selector three-theme visual contract', () => {
  it('defines distinct, saturated semantic warehouse palettes for all three themes', () => {
    for (const theme of ['soft_light', 'deep_ocean', 'graphite_titanium']) {
      expect(themeCss).toContain(`html[data-theme="${theme}"]`);
    }
    expect(themeCss).toMatch(/--choice-front-cta:\s*#[0-9a-f]{6}/i);
    expect(themeCss).toMatch(/--choice-back-cta:\s*#[0-9a-f]{6}/i);
  });

  it('loads the final warehouse visual authority after the legacy theme cascade', () => {
    expect(importMap).toContain('@import "./uiux-professional-pages-2026.css";');
    expect(importMap.trim().endsWith('@import "./uiux-remediation-contrast-2026-12-31.css";')).toBe(true);
    expect(professionalCss.startsWith('@import "./uiux-warehouse-hd-2026.css";')).toBe(true);
  });

  it('rebuilds the WebGL warehouse scene when the selected theme changes', () => {
    expect(scene).toContain("import { useTheme } from '../hooks/useTheme';");
    expect(scene).toMatch(/const\s*\{\s*theme\s*\}\s*=\s*useTheme\(\)/);
    expect(scene).toMatch(/\},\s*\[type,\s*theme\]\)/);
    expect(scene).toContain('getWarehouseScenePalette');
  });

  it('keeps warehouse scene rendering adaptive and motion-safe', () => {
    expect(scene).toContain('prefers-reduced-motion: reduce');
    expect(scene).toContain('Math.min(window.devicePixelRatio || 1, 2)');
    expect(selectorCss).toContain('.warehouse-choice__action:focus-visible');
  });
});


describe('theme refinement contract', () => {
  it('gives Deep Ocean and Graphite distinct layered palettes without changing Soft Light', () => {
    expect(professionalCss).toContain('--bg-app:#10263D');
    expect(professionalCss).toContain('--accent:#67D5E7');
    expect(professionalCss).toContain('--bg-app:#202A35');
    expect(professionalCss).toContain('--accent:#D6A64C');
    expect(professionalCss).toContain('linear-gradient(145deg,#435463 0%,#303E4C 58%,#293744 100%)');
    expect(professionalCss).toContain('linear-gradient(145deg,#28516F 0%,#1D3D59 58%,#17344E 100%)');
  });
});
