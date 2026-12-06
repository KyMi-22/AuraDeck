# AuraDeck 扩展开发

扩展是放在 `%APPDATA%\AuraDeck\extensions\<id>\` 的静态网页，运行在宿主面板的沙箱 iframe 中。目录名必须等于 `manifest.json` 的 `id`。

## 脚手架

```powershell
node tools/new-extension.mjs my-clock "我的时钟" --dir="%APPDATA%\AuraDeck\extensions"
```

命令会生成 `manifest.json` 与 `index.html`。修改文件保存后 Agent 会自动发现（FileSystemWatcher），工作台扩展列表随之刷新；预览 iframe 会重新加载。

## manifest

```json
{
  "id": "my-clock",
  "name": "我的时钟",
  "version": "0.1.0",
  "description": "…",
  "icon": "sparkles",
  "entry": "index.html",
  "width": 320,
  "height": 200,
  "permissions": ["state.read", "media.control"]
}
```

- `icon` 使用面板内置图标名：`sparkles / cpu / music / terminal / folder / globe / calculator / file-text / lock / list / settings / download / monitor / activity`。
- 权限：`state.read`、`media.control`、`volume.control`、`scenes.activate`、`shortcuts.run`、`qoder.read`。未声明的调用会被宿主拒绝。

## 展示规范（强制）

- **不展示标题**：宿主不渲染扩展名、id、版本号等任何标题栏；扩展自身也不要画品牌标题或副标题，直接进入内容。
- **返回按钮由宿主提供**：宿主在右上角悬浮一个圆形返回按钮，扩展不需要、也不应该自绘关闭按钮；右上角请留出约 `3.2rem` 的空白，避免被遮挡。
- **主题跟随宿主**：宿主把当前主题解析成 token 推给扩展（见下方 `auradeck:theme`），扩展用同名 CSS 变量取色即可，不要写死配色。

## 通信

扩展 → 宿主：

```js
window.parent.postMessage({ type: 'auradeck:ready' }, '*');

// 请求状态（需要 state.read）
window.parent.postMessage({ type: 'auradeck:call', id: 1, method: 'state.read' }, '*');

// 控制媒体（需要 media.control）
window.parent.postMessage({ type: 'auradeck:call', id: 2, method: 'media.control', params: { action: 'playpause' } }, '*');

// 读取 Qoder 账号与用量（需要 qoder.read）
window.parent.postMessage({ type: 'auradeck:call', id: 3, method: 'qoder.read' }, '*');
```

宿主 → 扩展：

```js
// 每秒推送（仅 state.read 权限）
{ type: 'auradeck:state', payload: { cpu, ramUsedGb, media, … } }

// 主题同步：握手时与主题变化后推送，无需声明权限
{ type: 'auradeck:theme', theme: 'solar', mode: 'day', tokens: { '--bg': '#fff8ee', '--accent': '#ff8a3d', … } }

// 请求结果
{ type: 'auradeck:result', id: 2, ok: true, data: { ok: true } }
{ type: 'auradeck:result', id: 2, ok: false, error: 'permission media.control is required' }
```

`auradeck:theme.tokens` 包含宿主已解析的 CSS 变量：`--bg --surface --surface2 --line --ink --muted --subtle --accent --accent-ink --accent2 --accent3 --warn --danger --ok`。扩展把同名变量写到自己的 `:root` 上即可跟随主题：

```js
const applyTheme = (message) => {
  const root = document.documentElement;
  if (typeof message.theme === 'string') root.dataset.theme = message.theme;
  if (typeof message.mode === 'string') root.dataset.mode = message.mode;
  Object.entries(message.tokens ?? {}).forEach(([name, value]) => {
    if (name.startsWith('--') && value) root.style.setProperty(name, value);
  });
};
```

## 限制

- iframe 为 `sandbox="allow-scripts"`，无同源权限；不能读取 localStorage、Cookie 或直接访问 `/api/*`。
- 扩展不能接收任意命令或路径；所有宿主能力均为白名单方法。
- 扩展文件仅从扩展目录读取，路径逃逸会被拒绝。
- 面板秒级推送状态只在扩展声明 `state.read` 时发送。

## 示例

- 内置示例：`extensions/sample-sys`（系统样本卡 + 权限按钮；无标题、主题跟随宿主）。
- 内置扩展：`extensions/qoder-monitor`（Qoder 账号、积分旋钮、用量热力图、今日用量、链接状态、工作区列表；只声明 `qoder.read`）。
  - `qoder.read` 返回 `{updatedAt, online, processRunning, apiReachable, active, activeTurns, account{name,plan}, credits{plan,packages}, today{tokens,credits,turns}, heatmap{unit,levels,total,items[]}, workspaces[], error}`。
  - Qoder 只上报积分，不上报 token 用量：`today.tokens` 通常为 `null`；热力图按积分统计，接口滞后时用本机 SQLite 的当日积分补齐。
- 新扩展模板：`node tools/new-extension.mjs`。
- 调试：Edge DevTools 中 `iframe` 的控制台仍可见；宿主错误会作为 `auradeck:result.error` 返回。
- 回归：`node apps/panel/scripts/e2e-qoder.mjs` 会校验无标题、悬浮返回按钮与主题同步。