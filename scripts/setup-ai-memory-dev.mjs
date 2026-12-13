import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const dataDir = resolve(root, "dev/ai-memory/data");
const expectedVersion = "3.7.5";

const version = spawnSync("ai-memory", ["--version"], { cwd: root, encoding: "utf8" });
if (version.error || version.status !== 0) {
  console.error("ai-memory CLI tidak ditemukan. Pasang dan verifikasi versi pinned 3.7.5 terlebih dahulu.");
  process.exit(2);
}
const versionText = (version.stdout || "") + " " + (version.stderr || "");
if (!versionText.includes(expectedVersion)) {
  console.error("Versi ai-memory tidak cocok. Wajib " + expectedVersion + "; terdeteksi: " + versionText.trim());
  process.exit(3);
}
if (existsSync(resolve(dataDir, "config.toml"))) {
  console.log("Workspace sudah diinisialisasi; konfigurasi tidak disentuh: " + dataDir);
  process.exit(0);
}
const result = spawnSync("ai-memory", ["init"], {
  cwd: root, encoding: "utf8", stdio: "inherit",
  env: { ...process.env, AI_MEMORY_DATA_DIR: dataDir },
});
if (result.error || result.status !== 0) {
  console.error("Inisialisasi gagal. Tidak ada fallback ke data directory global.");
  process.exit(result.status || 4);
}
console.log("Workspace development berhasil diinisialisasi: " + dataDir);
console.log("Tidak ada server, lifecycle hook, MCP client, atau integrasi Rubee yang diaktifkan.");
