const ACRONYM_SPEECH = [
  [/\\bCV\\b/gi, 'ce ve'],
  [/\\bPT\\b/gi, 'pe te'],
  [/\\bPO\\b/gi, 'pe o'],
  [/\\bSKU\\b/gi, 'es ka u'],
  [/\\bD1\\b/gi, 'de satu'],
  [/\\bAPI\\b/gi, 'a pe i'],
  [/\\bPWA\\b/gi, 'pe we a'],
  [/\\bWIB\\b/gi, 'we i be'],
  [/\\bAI\\b/gi, 'a i'],
  [/\\bGudangAI\\b/gi, 'Gudang AI'],
];

function expandStockCodes(text) {
  return text.replace(/\\b(CV|PT|WK|MM|BBCV|BBPT|BB)-(\\d{1,6})\\b/gi, (_match, prefix, digits) => {
    const spokenPrefix = ({
      CV: 'ce ve', PT: 'pe te', WK: 'we ka', MM: 'em em',
      BBCV: 'be be ce ve', BBPT: 'be be pe te', BB: 'be be',
    })[prefix.toUpperCase()] || prefix.toLowerCase();
    return `${spokenPrefix} ${digits.split('').map((digit) => ({
      '0': 'nol', '1': 'satu', '2': 'dua', '3': 'tiga', '4': 'empat',
      '5': 'lima', '6': 'enam', '7': 'tujuh', '8': 'delapan', '9': 'sembilan',
    })[digit]).join(' ')}`;
  });
}

function normalizeUppercaseWords(text) {
  return text.replace(/\\b[A-Z]{2,}\\b/g, (word) => word.toLocaleLowerCase('id-ID'));
}

export function sanitizeSpeechText(value) {
  let text = String(value || '')
    .replace(/\`\`\`[\\s\\S]*?\`\`\`/g, ' blok kode ')
    .replace(/\`([^\`]+)\`/g, '$1')
    .replace(/!?\\[([^\\]]+)\\]\\([^)]+\\)/g, '$1')
    .replace(/^\\s{0,3}#{1,6}\\s*/gm, '')
    .replace(/^\\s*(?:[-*+]\\s+|\\d+[.)]\\s+)/gm, '')
    .replace(/^\\s*\\|?\\s*:?-{3,}:?\\s*(?:\\|\\s*:?-{3,}:?\\s*)+\\|?\\s*$/gm, '')
    .replace(/^\\s*\\|/gm, '')
    .replace(/\\|\\s*$/gm, '')
    .replace(/\\|/g, ', ')
    .replace(/[*_~>#]/g, '')
    .replace(/\\s+,/g, ',')
    .replace(/\\s+/g, ' ')
    .trim();

  text = expandStockCodes(text);
  for (const [pattern, replacement] of ACRONYM_SPEECH) text = text.replace(pattern, replacement);
  return normalizeUppercaseWords(text).replace(/\\s+/g, ' ').trim();
}

export function buildSpeechSegments(value) {
  const text = sanitizeSpeechText(value);
  if (!text) return [];

  const segments = [];
  let current = '';
  const push = (punctuation = '') => {
    const segmentText = `${current.trim()}${punctuation}`.trim();
    if (!segmentText) return;
    const settings = {
      ',': { pauseMs: 180, pitch: 1 },
      ';': { pauseMs: 260, pitch: 1 },
      ':': { pauseMs: 220, pitch: 1 },
      '.': { pauseMs: 340, pitch: 0.98 },
      '?': { pauseMs: 420, pitch: 1.08 },
      '!': { pauseMs: 300, pitch: 1.03 },
      '': { pauseMs: 0, pitch: 1 },
    }[punctuation] || { pauseMs: 0, pitch: 1 };
    segments.push({ text: segmentText, ...settings });
    current = '';
  };

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (',;:!?'.includes(char)) {
      current += char;
      push();
      continue;
    }
    if (char === '.') {
      const previous = text[index - 1] || '';
      const next = text[index + 1] || '';
      if (/\\d/.test(previous) && /\\d/.test(next)) {
        current += char;
      } else {
        current += char;
        push();
      }
      continue;
    }
    current += char;
  }
  push();
  return segments;
}
