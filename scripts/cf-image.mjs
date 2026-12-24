#!/usr/bin/env node
// Generate one image with Cloudflare Workers AI and save it to art-src/raw/ (git-ignored).
//
// Credentials come from .env.local (git-ignored by *.local), else from the file named by CF_ENV_FILE.
// They are never printed or copied:
//   CLOUDFLARE_ACCOUNT_ID=...
//   CLOUDFLARE_API_TOKEN=...   (token scoped to "Workers AI" only)
//
// Usage:
//   node scripts/cf-image.mjs --name trophy --prompt "..." [--model klein4b(default)|schnell|klein9b|dev|lucid|phoenix]
//        [--width 1024] [--height 1024] [--steps 4] [--seed 42] [--ref path/to/ref.png ...] [--master] [--green]
// --master prepends the Master Style. --green asks for a flat green background, for cutting out.
// --ref (flux-2 models only) sends reference images for style consistency.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = resolve(ROOT, 'art-src/raw');

export const MASTER_STYLE =
  'isekai fantasy anime, clean sharp ink lines, vivid cel shading, medieval fantasy town, ' +
  'warm forge firelight, original character design, no text, no watermark';
const GREEN = 'isolated on a solid flat pure green (#00FF00) background, generous empty margin';

const MODELS = {
  schnell: { id: '@cf/black-forest-labs/flux-1-schnell', kind: 'json', maxSteps: 8 },
  klein4b: { id: '@cf/black-forest-labs/flux-2-klein-4b', kind: 'multipart' },
  klein9b: { id: '@cf/black-forest-labs/flux-2-klein-9b', kind: 'multipart' },
  dev: { id: '@cf/black-forest-labs/flux-2-dev', kind: 'multipart' },
  lucid: { id: '@cf/leonardo/lucid-origin', kind: 'json' },
  phoenix: { id: '@cf/leonardo/phoenix-1.0', kind: 'json' },
};

function loadEnv() {
  for (const p of [resolve(ROOT, '.env.local'), process.env.CF_ENV_FILE].filter(Boolean)) {
    if (!existsSync(p)) continue;
    for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
}

function parseArgs(argv) {
  const a = { model: 'klein4b', width: 1024, height: 1024, refs: [], master: false, green: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = () => argv[++i];
    if (k === '--prompt') a.prompt = v();
    else if (k === '--name') a.name = v();
    else if (k === '--model') a.model = v();
    else if (k === '--width') a.width = Number(v());
    else if (k === '--height') a.height = Number(v());
    else if (k === '--steps') a.steps = Number(v());
    else if (k === '--seed') a.seed = Number(v());
    else if (k === '--ref') a.refs.push(v());
    else if (k === '--master') a.master = true;
    else if (k === '--green') a.green = true;
    else throw new Error(`unknown arg ${k}`);
  }
  if (!a.prompt || !a.name) throw new Error('--prompt and --name are required');
  if (!MODELS[a.model]) throw new Error(`model must be one of ${Object.keys(MODELS).join(', ')}`);
  return a;
}

async function run(a) {
  const acct = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!acct || !token) throw new Error('Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in .env.local');
  const model = MODELS[a.model];
  const prompt = [a.master && MASTER_STYLE, a.prompt, a.green && GREEN].filter(Boolean).join('. ');
  const url = `https://api.cloudflare.com/client/v4/accounts/${acct}/ai/run/${model.id}`;
  const headers = { Authorization: `Bearer ${token}` };
  let body;
  if (model.kind === 'multipart') {
    const fd = new FormData();
    fd.append('prompt', prompt);
    fd.append('width', String(a.width));
    fd.append('height', String(a.height));
    if (a.steps) fd.append('steps', String(a.steps));
    if (a.seed !== undefined) fd.append('seed', String(a.seed));
    a.refs.forEach((r, i) => {
      const type = extname(r).toLowerCase() === '.png' ? 'image/png' : extname(r).toLowerCase() === '.webp' ? 'image/webp' : 'image/jpeg';
      fd.append(`input_image_${i}`, new Blob([readFileSync(resolve(ROOT, r))], { type }), `ref${i}${extname(r)}`);
    });
    body = fd;
  } else {
    if (a.refs.length) throw new Error('--ref works only with flux-2 models (klein4b, klein9b, dev)');
    const j = { prompt };
    if (a.model !== 'schnell') Object.assign(j, { width: a.width, height: a.height });
    if (a.steps) j.steps = Math.min(a.steps, model.maxSteps ?? 50);
    if (a.seed !== undefined && a.model !== 'schnell') j.seed = a.seed;
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(j);
  }
  const t0 = Date.now();
  const res = await fetch(url, { method: 'POST', headers, body });
  const ct = res.headers.get('content-type') || '';
  let bytes;
  if (ct.startsWith('image/')) {
    bytes = Buffer.from(await res.arrayBuffer());
  } else {
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { throw new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`); }
    if (!res.ok || data.success === false) throw new Error(`HTTP ${res.status}: ${JSON.stringify(data.errors ?? data).slice(0, 500)}`);
    const img = data.result?.image ?? data.image;
    if (!img) throw new Error(`no image in response: ${text.slice(0, 300)}`);
    bytes = Buffer.from(img, 'base64');
  }
  const ext = bytes[0] === 0x89 ? '.png' : bytes[0] === 0xff ? '.jpg' : '.webp';
  mkdirSync(OUT_DIR, { recursive: true });
  const out = resolve(OUT_DIR, `${a.name}-${a.model}${ext}`);
  writeFileSync(out, bytes);
  console.log(`${out}  (${(bytes.length / 1024).toFixed(0)} KB, ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}

loadEnv();
run(parseArgs(process.argv.slice(2))).catch((e) => {
  console.error(String(e.message || e));
  process.exit(1);
});
