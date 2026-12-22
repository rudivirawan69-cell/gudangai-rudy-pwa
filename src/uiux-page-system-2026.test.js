import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const cssPath = resolve(process.cwd(), 'src/uiux-page-system-2026.css');
const appPath = resolve(process.cwd(), 'src/App.jsx');
const themePath = resolve(process.cwd(), 'src/hooks/useTheme.jsx');
const stockPagePath = resolve(process.cwd(), 'src/pages/StokPage.jsx');
const stockCssPath = resolve(process.cwd(), 'src/pages/stok.css');

describe('GudangAI Metode C UI contract', () => {
  it('includes a dedicated page-scoped visual stylesheet', () => {
    expect(existsSync(cssPath)).toBe(true);
    if (!existsSync(cssPath)) return;
    const css = readFileSync(cssPath, 'utf8');
    for (const page of ['dashboard', 'stok', 'input', 'po', 'riwayat', 'ai', 'settings', 'sync']) {
      expect(css).toContain(`[data-ui-page="${page}"]`);
    }
  });

  it('defines all three official themes', () => {
    if (!existsSync(cssPath)) return;
    const css = readFileSync(cssPath, 'utf8');
    for (const theme of ['soft_light', 'deep_ocean', 'graphite_titanium']) {
      expect(css).toContain(`html[data-theme="${theme}"]`);
    }
  });

  it('keeps Black and Gold on its approved graphite and metallic-gold palette', () => {
    if (!existsSync(cssPath)) return;
    const css = readFileSync(cssPath, 'utf8');
    const graphite = css.match(/html\[data-theme="graphite_titanium"\]\s*\{([^}]+)\}/)?.[1] || '';
    expect(graphite).toMatch(/--ux-accent:\s*#d6a64c/i);
    expect(graphite).toMatch(/--ux-accent-secondary:\s*#f0c477/i);
    expect(graphite).toMatch(/--ux-glow:\s*rgba\(214,166,76/i);
  });

  it('loads the visual stylesheet from the consolidated CSS manifest', () => {
    const manifest = readFileSync(resolve(process.cwd(), 'src/css-theme-imports.css'), 'utf8');
    expect(manifest).toContain('@import "./uiux-page-system-2026.css";');
  });

  it('marks the active tab on the main page container without changing routing', () => {
    const app = readFileSync(appPath, 'utf8');
    expect(app).toContain('<main data-ui-page={tab}');
    for (const tab of ["'dashboard'", "'stok'", "'input'", "'po'", "'ai'", "'riwayat'", "'settings'", "'sync'"]) {
      expect(app).toContain(`case ${tab}`);
    }
  });
  it('uses the approved Black and Gold palette in runtime tokens and metadata', () => {
    const css = readFileSync(cssPath, 'utf8');
    const theme = readFileSync(themePath, 'utf8');
    const graphite = css.split('html[data-theme="graphite_titanium"]')[1]?.split('}')[0] || '';
    expect(graphite).toContain('--accent: #D6A64C');
    expect(graphite).toContain('--brand-teal: #D6A64C');
    expect(graphite).toContain('--brand-orange: #F0C477');
    expect(theme).toContain("description: 'Hitam grafit · Emas — industrial premium dan elegan'");
    expect(theme).toContain("graphite_titanium: '#D6A64C'");
  });

  it('provides dark, readable surfaces for Agent chat and Dashboard chart', () => {
    const css = readFileSync(cssPath, 'utf8');
    expect(css).toContain('[data-ui-page="ai"] .max-w-4xl > :is(header,div.relative,form)');
    expect(css).toContain('[data-ui-page="ai"] .max-w-4xl .bg-white');
    expect(css).toContain('html[data-theme] [data-ui-page="ai"] .max-w-4xl > .relative {\n  width: 100%; max-width: 100%; min-width: 0;');
    expect(css).toContain('html[data-theme] [data-ui-page="ai"] [role="log"] > .m-auto {\n  width: 100%');
    expect(css).toContain('html[data-theme="graphite_titanium"] .home-agent-card');
    const navCss = readFileSync(resolve(process.cwd(), 'src/ui-nav-layout.css'), 'utf8');
    expect(navCss).toContain('background: transparent;');
    expect(navCss).toContain('box-shadow: none;');
    expect(navCss).toContain('filter: none;');
    expect(css).toContain('[data-ui-page="dashboard"] .dashboard-chart-wrap > .relative.h-36');
  });

  it('enforces the GUDANG69_PRODIS sticky header brand contract', () => {
    const app = readFileSync(appPath, 'utf8');
    expect(app).toContain('GUDANG69_PRODIS');
    expect(app).not.toContain('GUDANG-69 RUDI');
  });

  it('renders entity-filtered inventory as compact status-coded item cards', () => {
    const page = readFileSync(stockPagePath, 'utf8');
    const css = readFileSync(stockCssPath, 'utf8');
    expect(page).toContain('className="sk-item-list"');
    expect(page).toContain('className="sk-item-metrics"');
    expect(page).toContain('Sisa stok');
    expect(page).toContain('Stok aman');
    expect(page).toContain('{tabs.map((e) => (');
    expect(page).toContain('TIDAK_TERKLASIFIKASI');
    expect(page).toContain('terfilter.slice(0, limit).map((it) => (');
    expect(page).not.toContain('className="sk-desktop-table-wrap"');
    expect(css).toContain('grid-template-columns:repeat(3,minmax(0,1fr))');
    expect(css).toContain('content-visibility:auto; contain-intrinsic-size:0 96px;');
    expect(css).toContain('border-left:4px solid var(--sk-mut)');
    expect(css).toContain('var(--stok-kritis)');
    expect(css).toContain('var(--stok-waspada)');
    expect(css).toContain('var(--stok-aman)');
  });

  it('uses the draggable curved nine-destination menu with safe-area spacing', () => {
    const nav = readFileSync(resolve(process.cwd(), 'src/components/CurvedMenu.jsx'), 'utf8');
    const navCss = readFileSync(resolve(process.cwd(), 'src/components/curved-menu.css'), 'utf8');
    const app = readFileSync(appPath, 'utf8');
    expect(nav).toContain("id: 'dashboard'");
    expect(nav).toContain("id: 'notifications'");
    expect(nav).toContain("id: 'settings'");
    expect(nav).toContain("import { FloatingBouncyButton } from './TriangleStatusStage';");
    expect(nav).toContain('<FloatingBouncyButton');
    expect(nav).toContain('onPositionChange={(x) => setLauncherX(x)}');
    const physics = readFileSync(resolve(process.cwd(), 'src/components/TriangleStatusStage.jsx'), 'utf8');
    expect(physics).toContain('onPointerDown={(event)');
    expect(physics).toContain('--floating-safe-top');
    expect(physics).toContain('onPositionChange?.(s.x, s.y)');
    expect(nav).toContain('onOpenChange?.(nextOpen)');
    expect(nav).toContain('open: controlledOpen');
    expect(navCss).toContain('.curved-menu__launcher');
    expect(navCss).toContain('.curved-menu__panel');
    expect(navCss).toContain('env(safe-area-inset-bottom, 0px)');
    expect(app).toContain('<CurvedMenu');
    expect(app).not.toContain('nav-bar');
  });

  it('removes duplicate dashboard and page helper headings while keeping the primary titles', () => {
    const dashboard = readFileSync(resolve(process.cwd(), 'src/pages/DashboardPage.jsx'), 'utf8');
    const stock = readFileSync(stockPagePath, 'utf8');
    const po = readFileSync(resolve(process.cwd(), 'src/pages/POPage.jsx'), 'utf8');
    expect(dashboard).not.toContain('Status Stok · per Divisi');
    expect(dashboard).not.toContain('Status PO · Purchase Order');
    expect(dashboard).toContain('Status per Divisi');
    expect(dashboard).toContain('Status PO</span>');
    expect(dashboard).toContain("target: 'input'");
    expect(dashboard).toContain("target: 'sync'");
    expect(dashboard).toContain("title: 'PO Aktif'");
    expect(dashboard).toContain("onNavigate?.('po', { hub: 'current' })");

    expect(stock).toContain('>Stok Barang</h1>');
    expect(stock).not.toContain('sk-head-subtitle');
    expect(po).toContain('Purchase order</h1>');
    expect(po).not.toContain("'Generate, pantau, dan konfirmasi PO'");
  });

  it('uses a single shared surface for settings menu rows instead of nested cards', () => {
    const settings = readFileSync(resolve(process.cwd(), 'src/pages/SettingsPage.jsx'), 'utf8');
    const css = readFileSync(cssPath, 'utf8');
    expect(settings).toContain('className="settings-menu-list"');
    expect(settings).toContain('title="Keluar" onClick={() => setShowLogout(true)} danger');
    expect(settings.match(/className="settings-menu-list"/g)?.length).toBe(1);
    expect(settings).toContain('settings-theme-options grid grid-cols-3');
    expect(settings).not.toContain('<div className="card overflow-hidden">');
    expect(css).toContain('.settings-menu-list .settings-menu-row + .settings-menu-row');
    expect(css).toContain('min-height:46px; padding-block:6px !important;');
  });

  it('keeps PO recommendation cards flat, caption-light, and theme-aware', () => {
    const po = readFileSync(resolve(process.cwd(), 'src/pages/POPage.jsx'), 'utf8');
    const css = readFileSync(resolve(process.cwd(), 'src/ui-human-operator-refinement.css'), 'utf8');
    const authority = readFileSync(resolve(process.cwd(), 'src/uiux-theme-authority-2026.css'), 'utf8');
    const status = readFileSync(resolve(process.cwd(), 'src/components/StatusPOHub.jsx'), 'utf8');
    expect(po).toContain('po-recommendation-panel');
    expect(po).toContain('po-recommendation-item-card');
    expect(authority).toContain('.po-recommendation-item-card');
    expect(po).toContain('po-generator-tab-cs');
    expect(po).toContain('po-generator-tab-produksi');
    expect(po).not.toContain('hub-sub');
    expect(po).not.toContain('po-overview-summary');
    expect(po).not.toContain('2 jalur:');
    expect(po).not.toContain('Cold Storage</p>');
    expect(po).not.toContain('Prioritas dapur');
    expect(po).not.toContain('>Kedatangan:');
    expect(po).not.toContain('item.kode} · {item.size');
    expect(po).not.toContain('>Tgl</span>');
    expect(po).toContain('aria-label="Tanggal kedatangan PO"');
    expect(po).toContain('Item kritis');
    expect(po).toContain('Total kurang');
    expect(po).toContain('po-recommendation-metrics"');
    expect(status).toContain('Belum selesai:');
    expect(status).toContain('Sisa {formatNumber(sisa)} · PO {formatNumber(it.qtyPO)}');
    expect(status).toContain('Qty PO: {formatNumber(it.qtyPO)}');
    expect(status).toContain('Sudah datang: {formatNumber(it.qtyDatang)}');
    expect(status).toContain('selectedItem.qtyPO');
    expect(status).toContain('selectedItem.qtyDatang');
    expect(css).toContain('.po-operational-context');
    expect(css).toContain('.po-metric-label');
    expect(status).not.toContain('className="card section-card rounded-2xl p-4 space-y-3"');
    expect(status).toContain('po-status-inline');
    expect(status).not.toContain('Ketuk untuk edit qty');
    expect(status).not.toContain('Hanya untuk melihat status.');
    expect(status).not.toContain('Pilih periode yang akan dikonfirmasi');
    expect(status).not.toContain('Periode berjalan · Belum selesai:');
    expect(status).toContain('Qty PO: {formatNumber(it.qtyPO)}');
    expect(status).toContain('Sudah datang: {formatNumber(it.qtyDatang)}');
    expect(css).toContain('.po-status-panel');
    expect(css).toContain('.po-status-inline span');
    expect(css).toContain('.po-selected-item');
    expect(css).toContain('.po-entity-choice');
    expect(css).toContain('.po-recommendation-icon');
    expect(css).toContain('.po-recommendation-metrics > div');
    expect(css).toContain('.po-recommendation-panel :is(.card,.surface,.section-card,.stock-card)');
    expect(css).toContain('background: transparent !important;');
    expect(css).toContain('box-shadow: none !important;');
    for (const theme of ['soft_light', 'deep_ocean', 'graphite_titanium']) {
      expect(css).toContain(`html[data-theme="${theme}"]`);
    }
    expect(css).toContain('--po-cs-bg:');
    expect(css).toContain('--po-prod-bg:');
  });

  it('keeps page labels concise and removes redundant copy', () => {
    const app = readFileSync(appPath, 'utf8');
    const dashboard = readFileSync(resolve(process.cwd(), 'src/pages/DashboardPage.jsx'), 'utf8');
    const stock = readFileSync(stockPagePath, 'utf8');
    const input = readFileSync(resolve(process.cwd(), 'src/pages/InputPage.jsx'), 'utf8');
    const history = readFileSync(resolve(process.cwd(), 'src/pages/RiwayatPage.jsx'), 'utf8');
    const settings = readFileSync(resolve(process.cwd(), 'src/pages/SettingsPage.jsx'), 'utf8');
    const nav = readFileSync(resolve(process.cwd(), 'src/components/CurvedMenu.jsx'), 'utf8');

    expect(app).not.toContain('TAB_SUBTITLE');
    expect(app).toContain('poInitialHub');
    expect(app).toContain('initialHub={poInitialHub}');

    expect(app).not.toContain('Ringkasan operasional gudang');
    expect(nav).toContain("label: 'Riwayat'");
    expect(nav).toContain("label: 'Sinkronisasi'");
    expect(nav).toContain("label: 'Pengaturan'");
    expect(dashboard).not.toContain('po-shortcut-subtitle');
    expect(dashboard).not.toContain('Angka = persentase dari total');
    expect(dashboard).not.toContain('Outlet terlayani');
    expect(dashboard).not.toContain('MASTER</span>');
    expect(dashboard).not.toContain('JARINGAN</span>');
    expect(dashboard).not.toContain('SKU aktif · Dashboard Live');
    expect(dashboard).not.toContain('po-shortcut-count">Buka');
    expect(stock).toContain('>Stok Barang</h1>');
    expect(stock).not.toContain('sk-section-label">Divisi');
    expect(stock).not.toContain('sk-section-label">Kondisi stok');
    expect(history).not.toContain('className="rw-filters"');
    expect((history.match(/className={`rw-filter-group rw-filter-(?:type|entity|status)\$\{/g) || []).length).toBe(3);
    expect(history).toContain('aria-label="Filter jenis transaksi"');
    expect(history).toContain('aria-label="Filter entitas"');
    expect(history).toContain('aria-label="Filter status pengiriman"');
    expect(history).toContain('className="rw-day-summary"');
    expect(history).toContain('className="rw-day-details"');
    expect(history).toContain('openDayKey === h.key');
    expect(history).not.toContain('rw-audit-table-wrap');
    const historyCss = readFileSync(resolve(process.cwd(), 'src/pages/riwayat.css'), 'utf8');
    expect(historyCss).toContain('grid-template-columns:repeat(3,minmax(0,1fr))');
    expect(historyCss).toContain('.rw-filter-group.is-open { grid-column:1 / -1; }');
    expect(historyCss).toContain('grid-template-rows:28px auto!important;');
    expect(historyCss).toContain('white-space:nowrap!important;word-break:keep-all!important;');
    expect(historyCss).toContain('min-height:82px!important;');
    expect(historyCss).toContain('flex-direction:column!important;');
    expect(historyCss).toContain('align-items:center!important;');
    expect(historyCss).toContain('position:absolute!important;');
    expect(historyCss).toContain('white-space:nowrap!important;');
    expect(historyCss).toContain('overflow-wrap:normal!important;');
    expect(historyCss).toContain('min-height:78px!important;');
    expect(history).not.toContain('Transaksi berhasil akan muncul di sini.');
    expect(history).toContain('className="rw-btn-ghost rw-btn-export"');
    expect(input).not.toContain('input-methods-note');
    expect(input).not.toContain('Metode input otomatis terkunci');
    expect(history).not.toContain('<small>Aktivitas persediaan</small>');
    expect(settings).not.toContain('t.description');
  });


  it('uses the active theme accent for every primary page title icon', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    const tokens = readFileSync(resolve(process.cwd(), 'src/theme-tokens.css'), 'utf8');
    const iconRule = css.match(/\.page-title-icon\s*\{([^}]+)\}/)?.[1] || '';
    expect(iconRule).toMatch(/color:\s*var\(--accent/);

    for (const theme of ['soft_light', 'deep_ocean', 'graphite_titanium']) {
      const themePattern = 'html\\[data-theme="' + theme + '"\\][^{]*\\{([^}]+)\\}';
      const themeBlock = tokens.match(new RegExp(themePattern))?.[1] || '';
      expect(themeBlock).toMatch(/--accent:\s*#[0-9a-f]{6}/i);
    }

    for (const file of [
      'AIAssistantPage.jsx', 'InputPage.jsx', 'NotificationsPage.jsx',
      'POPage.jsx', 'RiwayatPage.jsx', 'SettingsPage.jsx', 'StokPage.jsx', 'SyncQueuePage.jsx',
    ]) {
      const source = readFileSync(resolve(process.cwd(), 'src/pages', file), 'utf8');
      expect(source, file + ' must render the shared page-title icon').toContain('page-title-icon');
    }
  });

});



describe('Independent card surface contract', () => {
  it('keeps Dashboard PO summary, shortcuts, and detail list as independent sibling surfaces', () => {
    const dashboard = readFileSync(resolve(process.cwd(), 'src/pages/DashboardPage.jsx'), 'utf8');
    const css = readFileSync(cssPath, 'utf8');
    expect(dashboard).toContain('<div className="dashboard-po-layout space-y-4">');
    expect(dashboard).toContain('<section className="dashboard-po-summary rounded-2xl');
    expect(dashboard).toContain('<POQuickActions');
    expect(dashboard).toContain('<section id="po-detail-list" className="dashboard-po-details rounded-2xl');
    expect(dashboard).not.toContain('dashboard-po-card');
    expect(css).toContain('.dashboard-po-summary,.dashboard-po-details');
  });

  it('uses layout-only wrappers where individual Settings and Input cards already exist', () => {
    const settings = readFileSync(resolve(process.cwd(), 'src/pages/SettingsPage.jsx'), 'utf8');
    const input = readFileSync(resolve(process.cwd(), 'src/pages/InputPage.jsx'), 'utf8');
    const connection = settings.slice(settings.indexOf("{panel === 'koneksi'"), settings.indexOf("{panel === 'pin'"));
    const review = input.slice(input.indexOf('{pdfReview.length > 0 && ('), input.indexOf('{cart.length > 0 && ('));
    expect(connection).toContain('settings-connection-layout space-y-3');
    expect(connection).not.toContain('section-card');
    expect(review).toContain('<div className="space-y-3">');
    expect(review).toContain('<PdfReviewRow');
    expect(review).not.toContain('rounded-2xl bg-white border border-amber-200');
  });

  it('keeps collapsible Dashboard groups as layout wrappers when they contain independent cards', () => {
    const dashboard = readFileSync(resolve(process.cwd(), 'src/pages/DashboardPage.jsx'), 'utf8');
    const css = readFileSync(cssPath, 'utf8');
    expect(dashboard).toContain('className="dashboard-status-detail dashboard-greeting-layout group"');
    expect(dashboard).toContain('className="dashboard-status-detail dashboard-greeting-layout group scroll-mt-4"');
    expect(dashboard).not.toContain("import HomeAgentAssistant from '../components/HomeAgentAssistant';");
    expect(dashboard).not.toContain('<HomeAgentAssistant');
    expect(css).toContain('.dashboard-greeting-layout {');
  });

  it('keeps the Sync empty state free of an enclosing card around status alerts', () => {
    const sync = readFileSync(resolve(process.cwd(), 'src/pages/SyncQueuePage.jsx'), 'utf8');
    const emptyState = sync.slice(sync.indexOf('{total === 0 ? ('), sync.indexOf(') : (', sync.indexOf('{total === 0 ? (')));
    expect(emptyState).toContain('<div className="py-6 text-center space-y-2">');
    expect(emptyState).not.toContain('rounded-2xl bg-white border');
  });
});


describe('Cross-page independent card design system', () => {
  it('loads the canonical card authority last and flattens only nested parent surfaces', () => {
    const imports = readFileSync(resolve(process.cwd(), 'src/css-theme-imports.css'), 'utf8');
    const authority = readFileSync(resolve(process.cwd(), 'src/uiux-theme-authority-2026.css'), 'utf8');
    expect(imports.trim().endsWith('@import "./uiux-theme-authority-2026.css";')).toBe(true);
    expect(authority).toContain('Independent card system — final shared authority');
    expect(authority).toContain(':has(:where(');
    expect(authority).toContain('background: transparent !important;');
    expect(authority).toContain('border-style: none !important;');
  });

  it('uses the same semantic surface and readable text tokens in all official themes', () => {
    const authority = readFileSync(resolve(process.cwd(), 'src/uiux-theme-authority-2026.css'), 'utf8');
    for (const theme of ['soft_light', 'deep_ocean', 'graphite_titanium']) {
      expect(authority).toContain(`html[data-theme="${theme}"]`);
    }
    expect(authority).toContain('background: var(--bg-elevated) !important;');
    expect(authority).toContain('border-color: var(--border) !important;');
    expect(authority).toContain('color: var(--text-main) !important;');
    expect(authority).toContain('color: var(--text-muted) !important;');
    expect(authority).toContain('outline: 3px solid var(--focus-visible) !important;');
  });

  it('keeps PO status panels as layout regions and preserves independent PO cards', () => {
    const dashboard = readFileSync(resolve(process.cwd(), 'src/pages/DashboardPage.jsx'), 'utf8');
    const hub = readFileSync(resolve(process.cwd(), 'src/components/StatusPOHub.jsx'), 'utf8');
    const authority = readFileSync(resolve(process.cwd(), 'src/uiux-theme-authority-2026.css'), 'utf8');
    expect(dashboard).toContain('className="dashboard-po-layout space-y-4"');
    expect(dashboard).toContain('className="dashboard-po-summary rounded-2xl');
    expect(dashboard).toContain('className="dashboard-po-details rounded-2xl');
    expect(hub).toContain('className="po-status-panel space-y-3"');
    expect(authority).toContain('.dashboard-po-layout,.dashboard-po-summary,.dashboard-po-details,.po-status-panel');
    expect(authority).toContain('.po-shortcut,.po-hub-card');
  });

  it('keeps the new shared layer strictly presentational', () => {
    const authority = readFileSync(resolve(process.cwd(), 'src/uiux-theme-authority-2026.css'), 'utf8');
    const sharedLayer = authority.slice(authority.indexOf('/* Independent card system — final shared authority'));
    expect(sharedLayer).not.toMatch(/fetch\s*\(|localStorage|sessionStorage|addEventListener|onClick|onSubmit/);
    expect(sharedLayer).not.toMatch(/--api-|--auth-|worker\s*\{/i);
  });
});
