import { chromium } from 'playwright-core';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const axePath = require.resolve('axe-core/axe.min.js');
const base = process.env.AURADECK_URL ?? 'http://127.0.0.1:17860';
const pages = ['home', 'monitor', 'media', 'scenes', 'studio'];

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const violations = [];

for (const name of pages) {
  await page.goto(`${base}/#${name}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(name === 'home' ? 1600 : 900);
  await page.addScriptTag({ path: axePath });
  const result = await page.evaluate(async () => {
    const run = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] },
    });
    return run.violations.map((item) => ({
      id: item.id,
      impact: item.impact,
      help: item.help,
      nodes: item.nodes.slice(0, 3).map((node) => node.target.join(' ')),
    }));
  });
  for (const item of result) violations.push({ page: name, ...item });
}

await browser.close();
const serious = violations.filter((item) => item.impact === 'serious' || item.impact === 'critical');
console.log(JSON.stringify({ ok: serious.length === 0, serious, all: violations }, null, 2));
if (serious.length) process.exitCode = 1;