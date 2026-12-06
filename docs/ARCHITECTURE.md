# AuraDeck 架构

## 1. 总览

```text
┌──────────────────────────── Windows 11 ────────────────────────────┐
│  AuraDeck.Agent (.NET 10, 仅监听 127.0.0.1:17860)                  │
│  ├─ SystemMonitor    CPU(GetSystemTimes) / RAM / NET / Disk        │
│  ├─ ProcessMonitor   进程分组采样、可选结束（默认关）               │
│  ├─ GpuService       nvidia-smi 3s 采样 + WMI 名称回退               │
│  ├─ MediaService     WinRT GSMTC 会话、封面缓存、播放控制           │
│  ├─ SpectrumService  WASAPI 环回 + FFT（视频时 ~15fps SSE）          │
│  ├─ VolumeService    Core Audio 主音量/静音 + 场景快照恢复           │
│  ├─ ForegroundService 前台窗口 / 全屏检测（1s）                       │
│  ├─ PowerService     GetSystemPowerStatus → AC/电池                  │
│  ├─ BrightnessService WMI 内置屏亮度（失败发 notice）                │
│  ├─ VoiceService     System.Speech 本地识别 → 安全意图               │
│  ├─ WeatherService   Open-Meteo 直连 + 15 分钟缓存                  │
│  ├─ SceneEngine      进程/全屏 + 时间/电源门槛 → 场景 + 历史         │
│  ├─ ShortcutService  id → 预配置动作（media/app/url/builtin）       │
│  ├─ ExtensionCatalog %APPDATA%\AuraDeck\extensions + 热重载 + 沙箱资源 │
│  ├─ TelemetryLoop    1s 采样 → StateCache → SSE "state"            │
│  └─ EventHub         有界 Channel fan-out（慢客户端丢旧帧）          │
│                                                                     │
│  面板（同一构建产物）                                                │
│  ├─ 桌面：Edge --app=http://127.0.0.1:17860 或任意浏览器             │
│  └─ Android：USB（adb reverse）或 Wi-Fi（token）→ 全屏 WebView      │
│      └─ 手机摄像头（M4）：MediaPipe 在 WebView 内本地推理            │
└─────────────────────────────────────────────────────────────────────┘
```

## 2. 进程与数据流

1. `TelemetryLoop` 每秒采样系统指标，每 1.5 秒刷新进程 Top 8；GPU 3 秒、前台窗口 1 秒，组装 `state` JSON。
2. `StateCache` 保存最新帧；`EventHub` 向所有 SSE 订阅者广播 `state`。
3. 面板 `useLiveState` 订阅 `/api/stream`；`error` 时回退 2 秒轮询 `/api/state`。
4. `SceneEngine` 每 1.5 秒读取进程集合与前台全屏状态，用 `SceneMatcher` 求"新出现"的应用，并检查时间窗/电源门槛；命中后广播 `scene` 事件、记录历史（最多 100 条）。全屏场景在退出全屏时自动离开。
5. 面板收到 `scene` 事件后执行 `navigate` / `toast`；当前场景 id 进入 `state.activeScene`。
6. 媒体面板通过 `/api/media/{action}` 控制 WinRT 会话；封面通过 `/api/art?rev=` 获取（`rev` 参与缓存键）。
7. 扩展由 `/api/extensions` 列出；面板以沙箱 iframe 加载 `/extensions/{id}/{entry}`，每秒 `postMessage({type:'auradeck:state', payload})`。目录变化由 FileSystemWatcher 去抖后广播 SSE `extensions`，列表与预览热刷新。

## 3. 分层与依赖方向

```
apps/panel (UI)  ──HTTP/SSE──▶  apps/agent (host)
      │                              │
      └────────── 共享形状（文档）────┘
                                     └──▶ packages/AuraDeck.Core（纯逻辑，可测试）
```

- `AuraDeck.Core` 不依赖 ASP.NET/WinRT，承载配置归一化、场景匹配、快捷键规则与快照记录，供 Agent 与测试共用。
- Agent 的所有 HTTP 边界都做参数校验；配置统一走 `AuraConfig.Normalize`，手改坏的 JSON 不会让服务崩溃。

## 4. 安全模型

| 面 | 当前措施 | 后续 |
|---|---|---|
| 网络 | 默认绑定 HTTP `127.0.0.1:17860`；LAN 需 `-Lan`，只开放 HTTPS 17861（自签证书固定），非健康请求要求 `networkToken`；回环/USB 免 token | 二维码配对、mDNS 发现 |
| 进程结束 | 配置开关默认关闭；服务端 403 | 单进程 PID 确认、保护名单可视化 |
| 快捷触发 | 面板只发 id；命令/路径只存在本机配置 | 每快捷方式速率限制（已有 800ms） |
| 语音 | 默认关；System.Speech 本地识别；只广播映射后的意图 | 唤醒词、麦克风占用提示 |
| 扩展 | `allow-scripts` 沙箱、无同源；调用宿主能力需清单权限并逐项校验 | 权限审计日志、签名 |
| 出站连接 | Open-Meteo（天气，每 15 分钟）；LRCLIB（歌词，可在 Studio 关闭）；无遥测 | 语音模型下载、扩展网络权限需显式开启并记录 |

## 5. 性能预算

- Agent 常驻：目标 < 60 MB 工作集（0.4 实测 85–97 MB，未达标）；采样不分配大对象，进程列表 1.5 秒一次。
- 面板：首屏 < 200 KB gzip（React + Tailwind 产出）；纯色卡面 + 少量 CSS 几何装饰，无粒子引擎、无背景滤镜。
- 动画：只动 `transform/opacity`；`prefers-reduced-motion` 下跳过入场与过渡。
- SSE：有界队列 8 帧；慢客户端丢旧帧，不阻塞采样。

## 6. 部署形态

- 开发：Agent `dotnet run` + Vite 5173（`/api` 代理）。
- 生产：`scripts/build.ps1` 把 `panel/dist` 复制到 `apps/agent/wwwroot`，`dotnet publish` 输出 `dist/AuraDeck`；Agent 同时托管静态面板与 API（同源，无 PWA 缓存范围外的 CORS）。`scripts/package.ps1` 生成自包含 zip + SHA256。
- 桌面窗口：`apps/shell`（WinForms + WebView2 托盘壳）读取 `/api/health`，未启动时拉起同目录的 `AuraDeck.Agent.exe`，关闭窗口缩到托盘并记忆位置；`scripts/run.ps1` 优先启动它，缺失时回退 Edge `--app`。
- 手机：Android 接收端（`apps/android`）用全屏 WebView 加载面板；USB 走 HTTP `adb reverse`，Wi‑Fi 走 HTTPS 17861 + token + 固定证书指纹；支持双向自动回退。仍可用浏览器 + PWA 作为无安装方案。

## 7. 关键决策

见 [ADR 0001](adr/0001-stack.md)。一句话：选择 .NET 10 + Web 面板，是因为本机工具链已就绪、Windows 媒体会话/进程 API 成熟，且 PhoneBox 已验证该组合；Tauri/Rust 的单 exe 体积优势不足以抵消首个里程碑的绑定成本。