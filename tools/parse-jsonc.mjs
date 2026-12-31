/**
 * Parser JSONC minimal dan string-aware.
 *
 * JSONC = JSON + komentar `//` + komentar `/* *\\/` + trailing comma.
 * Modul ini membuang komentar dan trailing comma tanpa mengubah nilai.
 */

export function parseJsonc(src) {
  if (typeof src !== "string") {
    throw new TypeError("parseJsonc: input harus string");
  }

  const text = src.charCodeAt(0) === 0xfeff ? src.slice(1) : src;
  let stripped = "";

  // Pass 1: hapus komentar sambil mempertahankan string dan newline.
  for (let i = 0; i < text.length; ) {
    const c = text[i];
    const n = text[i + 1];

    if (c === '"') {
      let j = i + 1;
      while (j < text.length) {
        if (text[j] === "\\\\") {
          j += 2;
          continue;
        }
        if (text[j] === '"') {
          j++;
          break;
        }
        j++;
      }
      stripped += text.slice(i, j);
      i = j;
      continue;
    }

    if (c === "/" && n === "/") {
      while (i < text.length && text[i] !== "\\n" && text[i] !== "\\r") i++;
      continue;
    }

    if (c === "/" && n === "*") {
      const start = i;
      i += 2;
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++;
      if (i >= text.length) {
        throw new SyntaxError(`Unterminated block comment at position ${start}`);
      }
      i += 2;
      continue;
    }

    stripped += c;
    i++;
  }

  // Pass 2: hapus trailing comma sebelum } atau ], di luar string.
  let out = "";
  for (let i = 0; i < stripped.length; ) {
    const c = stripped[i];

    if (c === '"') {
      let j = i + 1;
      while (j < stripped.length) {
        if (stripped[j] === "\\\\") {
          j += 2;
          continue;
        }
        if (stripped[j] === '"') {
          j++;
          break;
        }
        j++;
      }
      out += stripped.slice(i, j);
      i = j;
      continue;
    }

    if (c === ",") {
      let k = i + 1;
      while (k < stripped.length && /\\s/.test(stripped[k])) k++;
      if (stripped[k] === "}" || stripped[k] === "]") {
        i++;
        continue;
      }
    }

    out += c;
    i++;
  }

  return JSON.parse(out);
}

export default parseJsonc;
