#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const args = process.argv.slice(2);
const requested = args.find((arg) => !arg.startsWith('--')) ?? '';
const dirArg = args.find((arg) => arg.startsWith('--dir='));
const id = (requested || `my-ext-${Date.now().toString(36)}`).toLowerCase().replace(/[^a-z0-9-]/g, '-');
const name = args.filter((arg) => !arg.startsWith('--'))[1] || id;
const root = dirArg
  ? path.resolve(dirArg.slice(6))
  : process.env.APPDATA
    ? path.join(process.env.APPDATA, 'AuraDeck', 'extensions')
    : path.join(process.cwd(), 'extensions');

const target = path.join(root, id);
await mkdir(target, { recursive: true });

const manifest = {
  id,
  name,
  version: '0.1.0',
  description: 'AuraDeck 扩展，读取宿主状态并通过权限桥接调用能力。',
  icon: 'sparkles',
  entry: 'index.html',
  width: 320,
  height: 200,
  permissions: ['state.read'],
};
await writeFile(path.join(target, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  /* 跟随宿主主题：宿主通过 auradeck:theme 覆盖下列同名 token，这里只是兜底值。 */
  :root {
    color-scheme: dark;
    --bg:#0E100F; --surface:#171A18; --line:#2A302C; --ink:#FFFCE1; --subtle:#7A796D;
    --accent:#0AE448; --accent2:#00BAE2;
  }
  body { margin:0; padding:14px; background:var(--bg); color:var(--ink); font-family:Inter,sans-serif; }
  .grid { display:grid; grid-template-columns:repeat(2,1fr); gap:8px; }
  .cell { background:var(--surface); border:1px solid var(--line); border-radius:12px; padding:9px; }
  .label { font-size:9px; color:var(--subtle); letter-spacing:.1em; }
  .value { margin-top:4px; font-family:'JetBrains Mono',monospace; font-size:17px; font-weight:600; }
  .accent { color:var(--accent); } .cyan { color:var(--accent2); }
</style>
</head>
<body>
  <div class="grid">
    <div class="cell"><div class="label">CPU</div><div class="value accent" id="cpu">--</div></div>
    <div class="cell"><div class="label">RAM</div><div class="value cyan" id="ram">--</div></div>
  </div>
<script>
  const $ = (id) => document.getElementById(id);
  const applyTheme = (message) => {
    const root = document.documentElement;
    if (typeof message.theme === 'string') root.dataset.theme = message.theme;
    if (typeof message.mode === 'string') root.dataset.mode = message.mode;
    const tokens = message.tokens;
    if (!tokens || typeof tokens !== 'object') return;
    Object.keys(tokens).forEach((name) => {
      const value = tokens[name];
      if (name.indexOf('--') === 0 && typeof value === 'string' && value) root.style.setProperty(name, value);
    });
  };
  window.addEventListener('message', (event) => {
    const message = event.data;
    if (message?.type === 'auradeck:theme') { applyTheme(message); return; }
    if (message?.type !== 'auradeck:state' || !message.payload) return;
    const state = message.payload;
    $('cpu').textContent = Math.round(state.cpu ?? 0) + '%';
    const total = state.ramTotalGb || 0;
    $('ram').textContent = total > 0 ? Math.round((state.ramUsedGb / total) * 100) + '%' : '--';
  });
  window.parent.postMessage({ type: 'auradeck:ready' }, '*');
</script>
</body>
</html>
`;
await writeFile(path.join(target, 'index.html'), html, 'utf8');
console.log(`Created ${target}`);
console.log('Reloaded by the agent on save (hot reload); open Studio → 扩展模块 to preview.');