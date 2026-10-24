// 에셋 내려받기·출처 기록 공용 도구. 원본은 .assets-cache/(git 제외)에, 게임용 결과물은 public/assets/에 둔다.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CACHE = join(ROOT, '.assets-cache');
export const OUT = join(ROOT, 'public', 'assets');
const CREDITS = join(OUT, 'credits.json');

export function ensureDir(path) {
  mkdirSync(path, { recursive: true });
  return path;
}

/** URL을 캐시에 내려받는다(이미 있으면 그대로). 실패하면 3번까지 다시 시도. */
export async function download(url, file, headers = {}) {
  if (existsSync(file)) return file;
  ensureDir(dirname(file));
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      writeFileSync(file, Buffer.from(await res.arrayBuffer()));
      return file;
    } catch (e) {
      if (attempt >= 3) throw new Error(`download failed: ${url}: ${e.message}`);
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
}

export async function getJson(url, headers = {}) {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}: ${url}`);
  return res.json();
}

/** 크레딧 목록에 항목을 넣거나 갱신한다(key 기준). */
export function addCredit(entry) {
  ensureDir(OUT);
  const list = existsSync(CREDITS) ? JSON.parse(readFileSync(CREDITS, 'utf8')) : [];
  const i = list.findIndex((e) => e.key === entry.key);
  if (i >= 0) list[i] = entry;
  else list.push(entry);
  list.sort((a, b) => a.key.localeCompare(b.key));
  writeFileSync(CREDITS, JSON.stringify(list, null, 2) + '\n');
}

/** .env.local의 KEY=값을 읽는다(없으면 undefined). */
export function localEnv(key) {
  const file = join(ROOT, '.env.local');
  if (!existsSync(file)) return process.env[key];
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && m[1] === key) return m[2].replace(/^['"]|['"]$/g, '');
  }
  return process.env[key];
}

/** Poly Haven 에셋의 저자 이름들. */
export async function polyHavenAuthors(id) {
  const info = await getJson(`https://api.polyhaven.com/info/${id}`);
  return Object.keys(info.authors ?? {});
}
