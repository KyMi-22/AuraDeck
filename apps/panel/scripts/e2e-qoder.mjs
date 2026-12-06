import { chromium } from 'playwright-core';

const base = process.env.AURADECK_URL ?? 'http://127.0.0.1:17860';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
page.on('pageerror', (error) => errors.push(error.message));

const failures = [];
const check = (name, ok, detail) => { if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ''}`); };

try {
  await page.goto(`${base}/#home`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);

  const trigger = page.locator('button[aria-label="扩展组件"]');
  check('rail 扩展按钮存在', (await trigger.count()) === 1);
  await trigger.click();

  const frame = page.frameLocator('iframe[title="Qoder Monitor"]');
  await frame.locator('#accountName').waitFor({ timeout: 8000 });
  await page.waitForFunction(() => {
    const el = document.querySelector('iframe[title="Qoder Monitor"]')?.contentDocument?.getElementById('accountName');
    return el && el.textContent && el.textContent !== '未登录';
  }, null, { timeout: 15000 }).catch(() => {});

  const read = async (selector) => (await frame.locator(selector).first().innerText()).trim();
  const host = await page.evaluate(() => {
    const root = document.documentElement;
    const overlay = document.querySelector('iframe[title="Qoder Monitor"]')?.parentElement;
    const back = document.querySelector('button[aria-label="返回"]');
    return {
      theme: root.dataset.theme ?? '',
      mode: root.dataset.mode ?? '',
      bg: getComputedStyle(root).getPropertyValue('--bg').trim(),
      overlayText: overlay?.textContent?.trim() ?? '',
      backPosition: back ? getComputedStyle(back).position : '',
    };
  });
  const extensionTheme = await frame.locator('html').evaluate((node) => ({
    theme: node.dataset.theme ?? '',
    mode: node.dataset.mode ?? '',
    bg: getComputedStyle(node).getPropertyValue('--bg').trim(),
    bodyBg: getComputedStyle(document.body).backgroundColor,
    brand: node.querySelector('.brand-name') ? node.querySelector('.brand-name').textContent : '',
  }));
  const snapshot = {
    account: await read('#accountName'),
    plan: await read('#accountPlan'),
    remPlan: await read('#remPlan'),
    usedPlan: await read('#usedPlan'),
    remPack: await read('#remPack'),
    usedPack: await read('#usedPack'),
    heatTotal: await read('#heatTotal'),
    heatCells: await frame.locator('#heatGrid .heat-cell').count(),
    todayTokens: await read('#todayTokens'),
    todayCredits: await read('#todayCredits'),
    todayTurns: await read('#todayTurns'),
    todayNote: (await frame.locator('#todayNote').isVisible()) ? await read('#todayNote') : '',
    online: await read('#onlineChip'),
    process: await read('#txtProcess'),
    api: await read('#txtApi'),
    usage: await read('#usageText'),
    wsCount: await read('#wsCount'),
    wsItems: await frame.locator('#wsList .ws-item').count(),
    banner: (await frame.locator('#banner').isVisible()) ? await read('#banner') : '',
    arcPlanOffset: await frame.locator('#arcPlan').evaluate((node) => node.style.strokeDashoffset),
    arcPackOffset: await frame.locator('#arcPack').evaluate((node) => node.style.strokeDashoffset),
  };

  check('账号名非空', snapshot.account !== '' && snapshot.account !== '未登录', snapshot.account);
  check('套餐标签存在', snapshot.plan !== '' && snapshot.plan !== '—', snapshot.plan);
  check('套餐积分剩余为数字', /[\d]/.test(snapshot.remPlan), snapshot.remPlan);
  check('资源包积分剩余为数字', /[\d]/.test(snapshot.remPack), snapshot.remPack);
  check('热力图有单元格', snapshot.heatCells > 0, String(snapshot.heatCells));
  check('热力图合计有值', snapshot.heatTotal !== '—', snapshot.heatTotal);
  check('今日积分有值', /[\d]/.test(snapshot.todayCredits), snapshot.todayCredits);
  check('今日回合有值', /[\d]/.test(snapshot.todayTurns), snapshot.todayTurns);
  check('Token 缺省时有说明', snapshot.todayTokens !== '—' || snapshot.todayNote !== '', snapshot.todayNote);
  check('链接状态已判定', snapshot.online === '在线' || snapshot.online === '离线', snapshot.online);
  check('使用状态已判定', ['使用中', '空闲', '离线'].includes(snapshot.usage), snapshot.usage);
  check('工作区列表非空', snapshot.wsItems > 0, String(snapshot.wsItems));
  check('旋钮弧线已绘制', snapshot.arcPlanOffset !== '' && snapshot.arcPackOffset !== '', `${snapshot.arcPlanOffset}/${snapshot.arcPackOffset}`);
  check('无错误横幅', snapshot.banner === '', snapshot.banner);
  check('宿主不渲染扩展标题', host.overlayText === '', host.overlayText);
  check('返回按钮为悬浮按钮', host.backPosition === 'fixed', host.backPosition);
  check('扩展自身不展示标题', extensionTheme.brand === '', extensionTheme.brand);
  check('主题已同步到扩展', extensionTheme.theme === host.theme && extensionTheme.mode === host.mode, `${extensionTheme.theme}/${extensionTheme.mode} vs ${host.theme}/${host.mode}`);
  check('扩展背景取宿主 token', extensionTheme.bg === host.bg, `${extensionTheme.bg} vs ${host.bg}`);

  await page.screenshot({ path: process.env.AURADECK_SHOT ?? 'qoder-extension.png' });

  await page.locator('button[aria-label="返回"]').click();
  await page.waitForTimeout(400);
  check('关闭后 iframe 消失', (await page.locator('iframe[title="Qoder Monitor"]').count()) === 0);

  check('无控制台错误', errors.length === 0, errors.join(' | '));

  console.log(JSON.stringify({ ok: failures.length === 0, failures, snapshot, host, extensionTheme, errors }, null, 2));
  if (failures.length) process.exitCode = 1;
} catch (error) {
  console.log(JSON.stringify({ ok: false, failures, errors, failure: String(error) }, null, 2));
  process.exitCode = 1;
} finally {
  await browser.close();
}
