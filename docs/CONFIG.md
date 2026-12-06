# 配置参考

AuraDeck 的持久化配置在 `%APPDATA%\AuraDeck\config.json`，首次启动自动生成；目录可通过 `GET /api/config` 的 `configPath` 查看。修改保存后无需重启，场景引擎与状态帧会在下一轮读取时生效。

## 进程与环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `AURADECK_PORT` | `17860` | HTTP 回环端口；LAN HTTPS 使用 `port + 1`（17861） |
| `AURADECK_HOST` | `127.0.0.1` | 监听地址；`run.ps1 -Lan` 设为 `0.0.0.0`，此时 LAN 需要 token + 证书固定 |
| `AURADECK_REVERSE_PORT` | 同 `AURADECK_PORT` | USB reverse 映射到不同电脑端口时，允许的 Host 端口；仅回环请求生效 |

面板不需要配置；它始终请求同源 `/api/*`。开发模式下 Vite 把 `/api` 代理到 `127.0.0.1:17860`。

LAN 模式需 `run.ps1 -Lan`（等价于 `AURADECK_HOST=0.0.0.0`）；LAN 访问使用 HTTPS `端口+1`（默认 17861，自签证书），除 `/api/health` 外要求 `networkToken`。USB 仍可同时使用。

## 顶层字段

```jsonc
{
  "version": "0.4.0",
  "allowProcessKill": false,
  "lyricsEnabled": true,
  "voiceEnabled": false,
  "networkToken": "首次运行自动生成的 32 位十六进制串",
  "weather": { "city": "Shanghai", "lat": 31.2304, "lon": 121.4737, "unit": "celsius" },
  "shortcuts": [],
  "scenes": []
}
```

| 字段 | 默认 | 说明 |
|---|---|---|
| `allowProcessKill` | `false` | 允许面板结束进程；关闭时接口返回 403 |
| `lyricsEnabled` | `true` | 允许向 LRCLIB 查询歌词；关闭后 `/api/lyrics` 返回 `off` |
| `voiceEnabled` | `false` | 启动时自动开启本地语音识别；界面开关会同步写回 |
| `networkToken` | 自动生成 | LAN 配对 token；回环请求免验。清空后重启会重新生成，所有手机需重新配对。LAN HTTPS 证书独立，见 `lan-cert.pfx` |
| `weather` | 上海坐标 | Open-Meteo 请求参数；`unit` 为 `celsius` / `fahrenheit` |
| `shortcuts` | 内置媒体键 | 按 `id` 触发的固定动作；不改动系统快捷方式 |
| `scenes` | 音乐沉浸等示例 | 场景盒子配置，见下 |

归一化会清理空触发场景、重复 id、不存在的 app 路径、非 http(s) URL，并把音量/亮度裁剪到 0–100。

## 场景

```jsonc
{
  "id": "game-space",
  "name": "游戏空间",
  "icon": "gamepad",
  "accent": "#FF6B35",
  "enabled": true,
  "cooldownSec": 60,
  "restoreVolume": true,
  "trigger": {
    "type": "process",
    "match": ["game.exe"],
    "fullscreenOnly": false,
    "timeStart": "20:00",
    "timeEnd": "02:00",
    "power": "ac"
  },
  "actions": [
    { "type": "navigate", "target": "monitor" },
    { "type": "toast", "message": "游戏空间已就绪" },
    { "type": "volume", "value": 15 },
    { "type": "brightness", "value": 60 },
    { "type": "media", "target": "playpause" }
  ]
}
```

- `trigger.match`：进程名，不区分大小写，自动补 `.exe`；只匹配“新出现”的进程。
- `fullscreenOnly`：目标进程必须前台全屏；退出全屏后自动离开。全屏场景不会在进程启动时直接进入。
- `timeStart` / `timeEnd`：`HH:mm`，支持跨夜（如 20:00–02:00）。空字符串表示不限。
- `power`：`ac` / `battery` / 空字符串（不限）。
- `cooldownSec`：同一场景两次触发的最小间隔，5–3600。
- `restoreVolume`：进入前快照主音量，退出或切换场景时恢复；恢复失败会被忽略。
- 动作按顺序执行；`navigate` 目标为 `home` / `monitor` / `media` / `scenes` / `studio`，`media` 目标为 `playpause` / `next` / `prev`。

场景编辑器的“Scene 2.0 · 高级触发”会写入上述字段；手动进入不受时间/电源门槛限制，但全屏场景仍会在非全屏时自动离开。

## 快捷方式与白名单

`shortcuts` 只控制面板上可点按并传给 Agent 的 `id`：

```jsonc
{ "id": "media-playpause", "label": "播放 / 暂停", "icon": "play", "kind": "media", "action": "playpause" }
```

`kind` 支持 `media`（playpause/next/prev）、`builtin`（screenshot/lock）、`app`（绝对路径）、`url`（http/https）。首页“快捷按键”是另一套本地面板列表，保存在浏览器 `localStorage`（`auradeck.quick.v1`），只能从 Agent 固定白名单选择；它不会执行面板传来的命令或路径。

## 扩展

`%APPDATA%\AuraDeck\extensions\<id>\manifest.json`，目录名必须等于 `id`。清单字段、权限与消息格式见 [PROTOCOL.md](PROTOCOL.md)；开发指南见 [EXTENSIONS.md](EXTENSIONS.md)。目录变化由 Agent 监听并热重载，面板通过 SSE `extensions` 事件刷新。

## 备份与重置

- 备份：退出 AuraDeck，复制整个 `%APPDATA%/AuraDeck` 目录（含 `networkToken` 与 `lan-cert.pfx`）。
- 重置配置：删除 `config.json` 后重启 Agent，会重新生成默认场景与快捷键。
- 只重置扩展：删除 `extensions` 下对应 id 的目录；内置样本会在首次运行重新播种。
- 不建议在 Agent 运行时手改 JSON 并期待原子写入；先保存，等下一次状态帧（约 1 秒）再操作场景。
