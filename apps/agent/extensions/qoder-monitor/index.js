/* Qoder Monitor — AuraDeck 沙箱扩展。
 * 仅通过 window.parent.postMessage 与宿主通信；不访问网络、存储或同源资源。
 * 所有动态文本一律写入 textContent（绝不使用 innerHTML）。 */
(function () {
  'use strict';

  const POLL_MS = 30000;
  const CALL_TIMEOUT_MS = 12000;
  const RETRY_MS = 1500;
  const MAX_RETRIES = 3;
  const DASH = '—';
  const RING_C = 2 * Math.PI * 42; // 与 style.css / index.html 中的 r=42 对应

  const $ = (id) => document.getElementById(id);
  const nf = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });

  const isNum = (v) => typeof v === 'number' && isFinite(v);
  const fmt = (v) => (isNum(v) ? nf.format(v) : DASH);
  const text = (v) => (typeof v === 'string' && v.trim() ? v.trim() : '');
  const unitLabel = (u) => (text(u) && text(u) !== 'credits' ? text(u) : '积分');
  const clear = (node) => {
    while (node.firstChild) node.removeChild(node.firstChild);
  };

  const pending = new Map();
  let callId = 0;
  let busy = false;
  let snapshot = null; // 最近一次成功快照
  let callError = '';
  let lastOkAt = 0;

  /* ── 宿主调用 ── */
  function call(method, params) {
    const id = ++callId;
    return new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        if (pending.delete(id)) resolve({ ok: false, error: '宿主无响应' });
      }, CALL_TIMEOUT_MS);
      pending.set(id, (message) => {
        window.clearTimeout(timer);
        resolve(message);
      });
      window.parent.postMessage({ type: 'auradeck:call', id: id, method: method, params: params || {} }, '*');
    });
  }

  /* ── 主题同步 ── */
  function applyTheme(message) {
    const root = document.documentElement;
    if (typeof message.theme === 'string') root.dataset.theme = message.theme;
    if (typeof message.mode === 'string') root.dataset.mode = message.mode;
    const tokens = message.tokens;
    if (!tokens || typeof tokens !== 'object') return;
    Object.keys(tokens).forEach((name) => {
      const value = tokens[name];
      if (name.indexOf('--') === 0 && typeof value === 'string' && value) {
        root.style.setProperty(name, value);
      }
    });
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window.parent) return;
    const message = event.data;
    if (!message || typeof message !== 'object') return;
    if (message.type === 'auradeck:theme') {
      applyTheme(message);
      return;
    }
    if (message.type !== 'auradeck:result') return;
    const done = pending.get(message.id);
    if (!done) return;
    pending.delete(message.id);
    done(message);
  });

  async function refresh() {
    if (busy) return;
    busy = true;
    try {
      let result = await call('qoder.read', {});
      // 宿主桥可能尚未挂载（首帧消息丢失），短时间内重试几次再判定失败
      for (let attempt = 0; attempt < MAX_RETRIES && !result.ok && result.error === '宿主无响应'; attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, RETRY_MS));
        result = await call('qoder.read', {});
      }
      if (result.ok && result.data && typeof result.data === 'object') {
        snapshot = result.data;
        callError = '';
        lastOkAt = Date.now();
      } else {
        // 失败时保留上一次成功快照，仅记录错误用于提示
        callError = result.ok ? '宿主返回空快照' : String(result.error || '未知错误');
      }
    } finally {
      busy = false;
      render();
    }
  }

  /* ── 渲染 ── */
  function clock(ts) {
    if (!isNum(ts)) return DASH;
    const d = new Date(ts);
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }

  function ago(ts) {
    if (!isNum(ts)) return '';
    const diff = Date.now() - ts;
    if (diff < 60000) return '刚刚';
    const min = Math.floor(diff / 60000);
    if (min < 60) return min + ' 分钟前';
    const hour = Math.floor(min / 60);
    if (hour < 24) return hour + ' 小时前';
    return Math.floor(hour / 24) + ' 天前';
  }

  function renderMeta(s) {
    const error = callError || (s && typeof s.error === 'string' ? s.error : '');
    $('banner').hidden = !error;
    $('banner').textContent = error ? '读取失败：' + error : '';
    $('stale').hidden = !(callError && s);
    $('updated').textContent = s
      ? (callError ? '数据滞后 · 更新于 ' : '更新于 ') + clock(isNum(s.updatedAt) ? s.updatedAt : lastOkAt)
      : (callError ? '尚无可用数据' : '等待首次读取…');
  }

  function renderAccount(s) {
    const account = (s && s.account) || {};
    const name = text(account.name) || '未登录';
    $('accountName').textContent = name;
    $('avatar').textContent = name.charAt(0).toUpperCase();
    $('accountPlan').textContent = text(account.plan) || DASH;
  }

  function renderGauge(suffix, part, title) {
    const src = part || {};
    const used = isNum(src.used) ? src.used : null;
    let total = isNum(src.total) ? src.total : null;
    let remaining = isNum(src.remaining) ? src.remaining : null;
    if (remaining === null && total !== null && used !== null) remaining = total - used;
    if (total === null && remaining !== null) total = remaining + (used || 0);

    const ratio = total !== null && total > 0 && remaining !== null
      ? Math.min(Math.max(remaining / total, 0), 1)
      : 0;
    $('arc' + suffix).style.strokeDasharray = String(RING_C);
    $('arc' + suffix).style.strokeDashoffset = String(RING_C * (1 - ratio));
    $('rem' + suffix).textContent = fmt(remaining);
    $('total' + suffix).textContent = total === null ? '' : '/ ' + fmt(total);
    $('used' + suffix).textContent = '已用 ' + fmt(used) + (used === null ? '' : ' ' + unitLabel(src.unit));
    $('donut' + suffix).setAttribute(
      'aria-label',
      title + '：剩余 ' + fmt(remaining) + '，共 ' + fmt(total) + '，已用 ' + fmt(used)
    );
  }

  function renderHeatmap(heat) {
    const grid = $('heatGrid');
    clear(grid);
    const items = heat && Array.isArray(heat.items) ? heat.items : [];
    const levels = heat && Array.isArray(heat.levels)
      ? heat.levels.filter(isNum).slice().sort((a, b) => a - b)
      : [];
    const unit = unitLabel(heat && heat.unit);

    if (!items.length) {
      const empty = document.createElement('p');
      empty.className = 'heat-empty';
      empty.textContent = '暂无数据';
      grid.appendChild(empty);
    }

    items.forEach((item) => {
      const value = item && isNum(item.value) ? item.value : 0;
      const level = Math.min(levels.filter((edge) => value >= edge).length, 4);
      const cell = document.createElement('i');
      cell.className = 'heat-cell lv' + level;
      cell.title = (text(item && item.date) ? item.date + ' · ' : '') + fmt(value) + ' ' + unit;
      grid.appendChild(cell);
    });

    $('heatTotal').textContent = heat && isNum(heat.total)
      ? '合计 ' + fmt(heat.total) + ' ' + unit
      : items.length + ' 天';
  }

  function renderToday(s) {
    const today = (s && s.today) || {};
    const tokens = isNum(today.tokens) ? today.tokens : null;
    $('todayTokens').textContent = tokens === null ? DASH : fmt(tokens);
    $('todayCredits').textContent = fmt(today.credits);
    $('todayTurns').textContent = isNum(today.turns) ? fmt(today.turns) : DASH;
    const note = $('todayNote');
    note.hidden = tokens !== null;
    note.textContent = tokens === null ? 'Qoder 未上报 Token 用量，仅提供积分' : '';
  }

  function setDot(id, value) {
    $(id).className = 'dot ' + (value === true ? 'ok' : value === false ? 'bad' : '');
  }

  function renderLink(s) {
    const online = s ? s.online : undefined;
    const chip = $('onlineChip');
    chip.className = 'chip ' + (online === true ? 'ok' : online === false ? 'bad' : '');
    chip.textContent = online === true ? '在线' : online === false ? '离线' : '未知';

    const process = s ? s.processRunning : undefined;
    const api = s ? s.apiReachable : undefined;
    setDot('dotProcess', process);
    $('txtProcess').textContent = process === true ? '运行中' : process === false ? '未运行' : '未知';
    setDot('dotApi', api);
    $('txtApi').textContent = api === true ? '可达' : api === false ? '不可达' : '未知';
  }

  function renderUsage(s) {
    let state = 'unknown';
    if (s) {
      if (s.online === false || (s.processRunning === false && s.apiReachable === false)) {
        state = 'offline';
      } else if (s.active === true || (isNum(s.activeTurns) && s.activeTurns > 0)) {
        state = 'active';
      } else if (s.online === true || s.processRunning === true || s.apiReachable === true) {
        state = 'idle';
      }
    }
    const labels = { active: '使用中', idle: '空闲', offline: '离线', unknown: '未知' };
    $('usageCard').className = 'card usage state-' + state;
    $('usageText').textContent = labels[state];
    $('usageTurns').textContent = s && isNum(s.activeTurns) ? '进行中回合 ' + s.activeTurns : '';
  }

  function renderWorkspaces(s) {
    const list = $('wsList');
    clear(list);
    const items = s && Array.isArray(s.workspaces) ? s.workspaces : [];
    $('wsCount').textContent = items.length + ' 个';

    if (!items.length) {
      const empty = document.createElement('li');
      empty.className = 'ws-empty';
      empty.textContent = '暂无工作区';
      list.appendChild(empty);
      return;
    }

    // 活动工作区置顶，其余保持原顺序
    const ordered = items.slice().sort((a, b) => (b && b.active ? 1 : 0) - (a && a.active ? 1 : 0));
    ordered.forEach((ws) => {
      const item = ws || {};
      const active = item.active === true;
      const name = text(item.name) || text(item.id) || '未命名工作区';
      const paths = Array.isArray(item.paths) ? item.paths : [];
      const path = text(paths[0]) || text(item.path);

      const li = document.createElement('li');
      li.className = 'ws-item' + (active ? ' is-active' : '');

      const mark = document.createElement('span');
      mark.className = 'ws-mark';

      const body = document.createElement('div');
      body.className = 'ws-body';

      const top = document.createElement('div');
      top.className = 'ws-top';
      const nameEl = document.createElement('span');
      nameEl.className = 'ws-name';
      nameEl.textContent = name;
      top.appendChild(nameEl);
      if (active) {
        const tag = document.createElement('span');
        tag.className = 'ws-tag';
        tag.textContent = '当前';
        top.appendChild(tag);
      }
      const time = document.createElement('span');
      time.className = 'ws-time';
      time.textContent = ago(item.updatedAt);
      top.appendChild(time);

      const pathEl = document.createElement('div');
      pathEl.className = 'ws-path';
      pathEl.textContent = path || DASH;
      if (path) pathEl.title = path;

      body.appendChild(top);
      body.appendChild(pathEl);
      li.appendChild(mark);
      li.appendChild(body);
      list.appendChild(li);
    });
  }

  function render() {
    const s = snapshot;
    renderMeta(s);
    renderAccount(s);
    renderGauge('Plan', s && s.credits && s.credits.plan, '套餐内积分');
    renderGauge('Pack', s && s.credits && s.credits.packages, '资源包积分');
    renderHeatmap(s && s.heatmap);
    renderToday(s);
    renderLink(s);
    renderUsage(s);
    renderWorkspaces(s);
  }

  /* ── 启动：握手 + 立即读取 + 30 秒轮询 ── */
  render();
  window.parent.postMessage({ type: 'auradeck:ready' }, '*');
  refresh();
  window.setInterval(refresh, POLL_MS);
})();
