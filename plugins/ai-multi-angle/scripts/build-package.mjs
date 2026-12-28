// 把 dist + plugin.json + workflows + icon + README 打成 zip，并回填两处 catalog 的 sha256/size
//
// 为什么自己写 zip：宿主后端 `_check_zip` 要求包根目录直接是 plugin.json，
// 且条目名必须是正斜杠。Compress-Archive / CreateFromDirectory 在 Windows 上会写
// 反斜杠条目名，Python zipfile 读到 "plugin.json" 之前会先拿到 "dir\\file" 这种
// 无法当目录处理的路径，容易判成「找不到 plugin.json」。这里手写最小 zip
// （deflate + crc32）可以完全控制条目名，也避免为了打包引入第三方依赖。
import { readFile, writeFile, mkdir, rm, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { deflateRawSync } from "node:zlib";

const pluginDir = path.resolve(import.meta.dirname, "..");
const repoRoot = path.resolve(pluginDir, "..", "..");
const RAW_BASE = "https://raw.githubusercontent.com/Myyuluo/Infinite-Canvas-Plugin/main";
// 主仓库的内置快照：默认指向本机源码仓，可用 --main-catalog 覆盖
const mainCatalogDefault = "E:/SourceCode/ComfyUI-Infinite-Canvas/builtin_plugins/catalog.json";

function argValue(flag, fallback) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const mainCatalogPath = path.resolve(argValue("--main-catalog", mainCatalogDefault));

/* ------------------------------ zip 写入 ------------------------------ */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// 所有条目用同一个时间戳，包内容相同则 zip 字节也相同，便于比对 sha256
function dosTime(date) {
  const time = ((date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1)) & 0xffff;
  const day = (((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()) & 0xffff;
  return { time, day };
}

function makeZip(files, stamp) {
  const { time, day } = dosTime(stamp);
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, "utf8");
    const raw = file.data;
    const deflated = deflateRawSync(raw, { level: 9 });
    const useDeflate = deflated.length < raw.length;
    const payload = useDeflate ? deflated : raw;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(raw);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // 解压所需版本
    local.writeUInt16LE(0x0800, 6); // bit 11：文件名 UTF-8
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(day, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28); // extra 长度
    locals.push(local, nameBuf, payload);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4); // 打包版本
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(day, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30); // extra
    central.writeUInt16LE(0, 32); // comment
    central.writeUInt16LE(0, 34); // 磁盘号
    central.writeUInt16LE(0, 36); // 内部属性
    central.writeUInt32LE(0, 38); // 外部属性
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);

    offset += local.length + nameBuf.length + payload.length;
  }

  const localBuf = Buffer.concat(locals);
  const centralBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(localBuf.length, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([localBuf, centralBuf, eocd]);
}

/* ------------------------------ 收集文件 ------------------------------ */

async function collect(dir, prefix, out) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    const name = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) await collect(abs, name, out);
    else out.push({ name, data: await readFile(abs) });
  }
}

function fail(message) {
  console.error(`[package] ${message}`);
  process.exit(1);
}

/* ------------------------------ catalog ------------------------------ */

async function patchCatalog(file, entry, label) {
  let doc = { schema: 1, plugins: [] };
  if (existsSync(file)) {
    doc = JSON.parse(await readFile(file, "utf8"));
    if (!Array.isArray(doc.plugins)) doc.plugins = [];
  }
  const index = doc.plugins.findIndex((item) => item.id === entry.id);
  if (index >= 0) doc.plugins[index] = { ...doc.plugins[index], ...entry };
  else doc.plugins.push(entry);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(doc, null, 2)}\n`, "utf8");
  console.log(`[package] ${label} 已更新：${file}`);
}

/* ------------------------------ 主流程 ------------------------------ */

const manifest = JSON.parse(await readFile(path.join(pluginDir, "plugin.json"), "utf8"));
const { id, version } = manifest;
const distDir = path.join(pluginDir, "dist");
if (!existsSync(path.join(distDir, "client.js"))) fail("dist/client.js 不存在，先执行 npm run build");

if (manifest.client?.entry !== "client.js") fail("plugin.json 的 client.entry 必须是 client.js");
const styles = manifest.client?.styles || [];
if (styles.length !== 1 || styles[0] !== "client.css") fail("plugin.json 的 client.styles 必须恰好是 [\"client.css\"]");

const files = [];
// plugin.json 放第一个，方便排查时一眼看到包结构
files.push({ name: "plugin.json", data: await readFile(path.join(pluginDir, "plugin.json")) });
if (existsSync(path.join(pluginDir, "icon.png"))) {
  files.push({ name: "icon.png", data: await readFile(path.join(pluginDir, "icon.png")) });
} else {
  fail("icon.png 不存在（plugin.json 与 catalog 都引用它）");
}
if (existsSync(path.join(pluginDir, "README.md"))) {
  files.push({ name: "README.md", data: await readFile(path.join(pluginDir, "README.md")) });
}
for (const sub of ["workflows", "dist"]) {
  const abs = path.join(pluginDir, sub);
  if (!existsSync(abs)) fail(`${sub}/ 不存在`);
  const bag = [];
  await collect(abs, "", bag);
  // dist 里的文件直接落到包根，workflows 保留子目录
  for (const file of bag) files.push({ name: sub === "dist" ? file.name : `${sub}/${file.name}`, data: file.data });
}

const zipBuf = makeZip(files, new Date());
const zipDir = path.join(repoRoot, "packages", id);
const zipPath = path.join(zipDir, `${version}.zip`);
await mkdir(zipDir, { recursive: true });
await rm(zipPath, { force: true }); // 只删自己的同名产物
await writeFile(zipPath, zipBuf);

const sha256 = createHash("sha256").update(zipBuf).digest("hex");
const size = zipBuf.length;
console.log(`[package] ${files.length} 个文件 -> ${zipPath}`);
console.log(`[package] size=${size} sha256=${sha256}`);
console.log(`[package] 条目：${files.map((f) => f.name).join(", ")}`);

const entry = {
  id,
  name: manifest.name,
  version,
  description: manifest.description || "",
  icon: `${RAW_BASE}/plugins/${id}/icon.png`,
  package: `${RAW_BASE}/packages/${id}/${version}.zip`,
  sha256,
  size
};

await patchCatalog(path.join(repoRoot, "catalog.json"), entry, "插件仓库 catalog");
if (existsSync(mainCatalogPath)) await patchCatalog(mainCatalogPath, entry, "主仓库内置快照");
else console.warn(`[package] 跳过主仓库快照（不存在）：${mainCatalogPath}`);
