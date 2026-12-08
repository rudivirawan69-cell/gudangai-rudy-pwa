import { writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const BASE =
  'https://raw.githubusercontent.com/rudivirawan69-cell/gudangai-rudy-pwa/34396efccbbf465568950b9ae4dfd3e3784c6bbb/src/App.jsx';

const here = dirname(fileURLToPath(import.meta.url));
const target = join(here, '..', 'src', 'App.jsx');

let source;
try {
  const existing = readFileSync(target, 'utf8');
  if (existing.includes('WarehouseGate') && existing.includes('export default function App')) {
    if (existing.includes('loadAIAssistantPage')) {
      console.log('src/App.jsx already complete with Agent preload');
      process.exit(0);
    }
    source = existing;
  }
} catch (_) {}

if (!source) {
  const response = await fetch(BASE);
  if (!response.ok) throw new Error('Failed to download App.jsx base: HTTP ' + response.status);
  source = await response.text();
}

if (!source.includes('loadAIAssistantPage')) {
  const from = "const AIAssistantPage = lazy(() => import('./pages/AIAssistantPage'));\nconst NotificationsPage = lazy(() => import('./pages/NotificationsPage'));";
  const to = "const loadAIAssistantPage = () => import('./pages/AIAssistantPage');\nconst AIAssistantPage = lazy(loadAIAssistantPage);\nconst NotificationsPage = lazy(() => import('./pages/NotificationsPage'));\n// Warm the Agent chunk early so Mini FAB / first navigation does not race Suspense.\nif (typeof window !== 'undefined') {\n  void loadAIAssistantPage();\n}";
  if (!source.includes(from)) throw new Error('App.jsx preload anchor not found');
  source = source.replace(from, to);
}

writeFileSync(target, source);
console.log('src/App.jsx restored (' + source.length + ' bytes)');
