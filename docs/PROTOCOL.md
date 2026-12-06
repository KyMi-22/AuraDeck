# AuraDeck 协议（v0.4）

USB 使用 HTTP 回环 `http://127.0.0.1:17860`（`adb reverse`）；LAN 以 `run.ps1 -Lan` 启动后使用 HTTPS `https://<host>:17861`（自签证书，App 固定指纹），除 `/api/health` 外的请求必须携带 `networkToken`。JSON 使用 camelCase。

## 1. HTTP API

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | `{ok,version,time}`；LAN 唯一的免 token 接口 |
| GET | `/api/network` | **仅回环**：`{version,token,port,lanEnabled,tls,fingerprint,hosts[]}`；USB 配对读取 LAN token、HTTPS 端口与证书指纹 |
| GET | `/api/state` | 最新状态帧（与 SSE `state` 相同） |
| GET | `/api/stream` | SSE：`state` 每秒、`scene` 事件 |
| GET | `/api/config` | 公开配置：路径、allowKill、weather、shortcuts |
| POST | `/api/settings` | `{allowProcessKill?, weather?}`；归一化后保存 |
| GET | `/api/processes?top=20&sort=cpu\|ram` | `{processes[], total}` |
| GET | `/api/processes/icon?name=` | 进程真实图标（PNG，32×32）；取不到时返回首字母 SVG；非法名称 400 |
| POST | `/api/processes/kill?name=` | 需 `allowProcessKill`，否则 403；成功 `{killed}` |
| GET | `/api/media` | 媒体快照或 `null` |
| POST | `/api/media/{playpause\|next\|prev}` | 控制当前会话（无会话时发媒体键） |
| POST | `/api/media/seek?ms=` | 跳转（毫秒） |
| GET | `/api/art?rev=` | 封面字节；`rev` 用于缓存键，`ETag: "<rev>"` |
| GET | `/api/weather` | `{tempC,code,windKmh,updatedAt,city}` 或 204 |
| GET | `/api/lyrics` | 当前曲目的歌词：`{status,synced,plain,instrumental,title,artist}`；`status` 为 `ok/idle/off/notfound/error` |
| GET | `/api/scenes` | `{active, scenes[]}`；场景含 `fullscreenOnly/timeStart/timeEnd/power` |
| GET | `/api/scenes/history` | 最近的场景进入/退出记录（最多 100 条，最新在前） |
| POST | `/api/scenes` | 新建场景（body 为场景配置）；返回写入后的场景 |
| PUT | `/api/scenes/{id}` | 更新场景；若当前正在运行则重新应用效果 |
| DELETE | `/api/scenes/{id}` | 删除场景；若正在运行则先退出 |
| POST | `/api/scenes/{id}/activate` | 手动进入场景 |
| POST | `/api/scenes/leave` | 退出场景（恢复音量快照） |
| GET | `/api/volume` | `{level,muted}` |
| POST | `/api/volume?level=&muted=` | 设置主音量/静音，返回快照 |
| GET | `/api/voice` | `{enabled,running,available,culture,recognizers,lastText,error}` |
| POST | `/api/voice/start` · `/api/voice/stop` | 开启/关闭本地语音识别（会持久化 `voiceEnabled`） |
| GET | `/api/shortcuts` | `[{id,label,icon,kind,action}]` |
| POST | `/api/shortcuts/{id}/run` | 按 id 触发；同类 800ms 限速（429） |
| GET | `/api/quick` | 白名单快捷动作目录 `[{id,label,icon,description}]` |
| POST | `/api/quick/{id}` | 执行固定白名单动作（静音/截屏/终端/文件/浏览器/计算器/记事本/锁定/任务管理器/设置/下载/清理内存），800ms 限速；`clearmemory` 需要管理员授权，结果通过 `notice` 事件回报 |
| GET | `/api/spectrum` | 最新 32 段音频谱（204 表示尚未捕获） |
| GET | `/api/diagnostics` | 工作集/私有内存、SSE 客户端数、扩展数、当前场景与媒体类型 |
| GET | `/api/extensions` | 扩展清单 |
| GET | `/api/qoder` | Qoder 账号与用量快照（30 秒缓存）；只读，不返回任何凭证 |
| GET | `/extensions/{id}/{path}` | 扩展静态文件（路径逃逸拒绝） |

错误统一 `{error:"..."}`；状态码 400/401/403/409/429。

## 1.1 局域网配对

Agent 默认只监听回环。以 LAN 模式启动后，LAN 只开放 HTTPS 17861：

- 回环请求（桌面面板、`adb reverse`）直接放行。
- `/api/health` 公开，供 App 探测主机。
- 其他请求必须携带 `networkToken`，并接受固定指纹的 TLS：
  - 原生 App 探测时用请求头 `X-AuraDeck-Token: <token>`。
  - App 在 HTTPS 下直接设置 `auradeck_token`（HttpOnly + Secure）cookie，URL 不携带 token。
  - 浏览器首次加载 `GET /?token=<token>`，Agent 设置 HttpOnly cookie 并 302 到无 token 的路径；query token 只作为首次导航的兜底。
- 回环请求额外要求 Host 为回环地址/本机端口；若带 Origin，则 Origin 也必须是回环同端口，避免公网页面对本机 API 的 CSRF/DNS rebinding。
- `/api/network` 仅接受回环 IP；LAN 请求即使带 token 也返回 403。App 从这里取得 `tlsFingerprint`，原生 HTTPS 与 WebView SSL 只接受该 SHA-256 指纹。
- HTTP LAN 端口不开放；USB/USB reverse 仍使用 HTTP 回环。
- token 位于 `config.json` 的 `networkToken`，首次运行生成 32 字符；清空后重启会重新生成，旧设备需重新配对。
- TLS 证书位于 `%APPDATA%/AuraDeck/lan-cert.pfx`；删除/更换后指纹变化，需要重新 USB 配对。

## 2. SSE

```text
event: state
data: { ...state... }

event: scene
data: {kind:"enter",sceneId,name,icon,accent,actions,reason,manual}

event: voice
data: {text,intent,target,confidence}

event: spectrum
data: {ts,bands:[0.0, ... 32 values]}

event: notice
data: {level:"warn",text:"亮度调节失败：…"}

event: extensions
data: {ts:1760000000000}
```

`voice.intent` ∈ `media.playpause|media.next|media.prev|volume.mute|volume.step|page|scene.leave`；识别完全在本机完成，音频不出电脑。

`state`：

```jsonc
{
  "ts": 1767225600000,
  "host": "DESKTOP",
  "os": "Windows 11",
  "uptimeSec": 12345,
  "cpu": 12.3,
  "cpuName": "AMD Ryzen ...",
  "ramUsedGb": 12.4,
  "ramTotalGb": 32.0,
  "netDownBps": 12000,
  "netUpBps": 800,
  "disks": [{"name":"C:","totalGb":931.5,"usedGb":500.2}],
  "media": {
    "title":"...","artist":"...","album":"...","app":"Spotify.exe",
    "playing":true,"posMs":123000,"durMs":215000,"artRev":7,"rate":1.0,
    "kind":"music"
  },
  "volume": {"level":22,"muted":false},
  "cpuVendor": "AMD",
  "netLabel": "Wi-Fi 6",
  "gpu": {"name":"NVIDIA GeForce RTX 3050 Laptop GPU","util":37,"memUsedMb":1346,"memTotalMb":4096},
  "foreground": {"process":"Game.exe","title":"Game","fullscreen":true},
  "processes": [{"name":"chrome","title":"chrome","count":14,"cpu":8.2,"memMb":1520.4,"locked":false}],
  "totalProcesses": 214,
  "activeScene": "music-immersion",
  "allowProcessKill": false,
  "version": "0.4.0"
}
```

## 3. 配置 `config.json`

```jsonc
{
  "version": "0.4.0",
  "allowProcessKill": false,
  "lyricsEnabled": true,
  "networkToken": "32 hex chars, generated on first run",
  "weather": { "city":"Shanghai", "lat":31.2304, "lon":121.4737, "unit":"celsius" },
  "shortcuts": [
    { "id":"media-playpause", "label":"播放 / 暂停", "icon":"play", "kind":"media", "action":"playpause" }
  ],
  "scenes": [
    {
      "id":"music-immersion", "name":"音乐沉浸", "icon":"music", "accent":"#00D2FF",
      "enabled":true, "restoreVolume":false, "cooldownSec":60,
      "trigger": { "type":"process", "match":["cloudmusic.exe","Spotify.exe"] },
      "actions": [
        { "type":"navigate", "target":"media" },
        { "type":"toast", "message":"音乐已启动 · 进入沉浸模式" },
        { "type":"volume", "value":25 },
        { "type":"media", "target":"playpause" }
      ]
    }
  ]
}
```

规则：

- `shortcuts.kind`：`media`（playpause/next/prev）、`builtin`（screenshot/lock）、`app`（绝对路径）、`url`（http/https）。
- 场景动作：`navigate`（面板跳页）、`toast`（提示）、`volume`（0–100，Agent 执行）、`brightness`（0–100，尽力通过 WMI 设置内置屏亮度）、`media`（playpause/next/prev，Agent 执行）。
- 场景触发条件：进程启动；可选 `fullscreenOnly`（仅全屏前台时进入，退出全屏自动离开）、`timeStart`/`timeEnd`（HH:mm，支持跨夜）、`power`（`ac` / `battery`）。
- `restoreVolume: true` 会在进入场景前快照主音量，退出/切换场景时恢复（游戏空间用）。
- 场景只匹配"新出现"的进程；`match` 自动补 `.exe` 并小写；禁用场景不触发。
- 归一化会丢弃不存在的 app 路径、非 http(s) URL、重复 id、空触发场景。
- `media.kind` 由 Agent 根据播放器 App、标题关键词、专辑与时长判定：`music` 显示歌词/纯享，`video` 显示音频谱且不显示纯享。
- `lyricsEnabled` 控制是否向 lrclib.net 查询歌词（发送曲名/艺人/专辑/时长，不发送任何设备信息）；关闭后 `/api/lyrics` 返回 `status:"off"`。

## 4. 扩展

`%APPDATA%\AuraDeck\extensions\<id>\manifest.json`（目录名必须与 `id` 一致）：

```json
{
  "id": "sample-sys",
  "name": "系统样本卡",
  "version": "0.4.0",
  "description": "…",
  "icon": "cpu",
  "entry": "index.html",
  "width": 320,
  "height": 210,
  "permissions": ["state.read"]
}
```

宿主 → 扩展（每秒）：

```js
window.parent.postMessage({ type: 'auradeck:state', payload: state }, '*')
```

扩展 → 宿主：

```js
window.parent.postMessage({ type: 'auradeck:ready' }, '*')
```

调用宿主能力（需清单声明对应权限）：

```js
// iframe → 宿主
window.parent.postMessage({
  type: 'auradeck:call', id: 1, method: 'media.control', params: { action: 'playpause' }
}, '*');

// 宿主 → iframe
{ type: 'auradeck:result', id: 1, ok: true, data: { ok: true } }
{ type: 'auradeck:result', id: 1, ok: false, error: 'permission media.control is required' }
```

权限：`state.read`（每秒状态推送）、`media.control`、`volume.control`、`scenes.activate`、`shortcuts.run`。宿主逐项校验，未声明的调用返回错误；iframe 始终 `sandbox="allow-scripts"`，无同源能力。

扩展目录变化由 Agent 的 FileSystemWatcher 检测并广播 SSE `extensions`；面板会刷新列表并重载打开的预览 iframe。

## 5. 兼容性

- 浏览器基线：Chromium 100+（桌面 Edge / 手机 WebView）。
- USB/回环面板不依赖 cookie；LAN HTTPS 使用 `auradeck_token` cookie 完成 token 鉴权（App 还会固定证书）。