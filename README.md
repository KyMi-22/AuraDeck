# AuraDeck

![AuraDeck](docs/shots/desktop-home-music.png)

个性化 Windows 11 扩展屏工具箱：把闲置手机、平板或副显示器变成一块余光可读的主控面板——时间天气、媒体、硬件与进程、快捷宏，以及"应用一启动就进入场景"的自动收纳盒子。

AuraDeck 是独立项目，参考 [PhoneBox](https://github.com/ersinkoc/phonebox)（MIT）的 Windows 采集与 USB 旁路思路，但采用更轻的前端与可扩展的场景/插件模型。

## 现在能做什么（0.4）

- **呼吸主控**：大时钟、日期、城市天气、CPU / GPU / RAM / 网络硬件心跳、媒体迷你卡、快捷触发。
- **监控进程**：CPU / RAM / 网络 / 磁盘深度卡，进程 Top 20（CPU / RAM 排序、图标代字、可选结束进程）。
- **音乐沉浸**：媒体会话接管、系统音量/静音、LRCLIB 歌词；Apple Music/BetterLyrics 风格泛光、字体下沉、逐字扫光；左右分栏 + 右侧垂直音量。
- **智能媒体识别**：音乐显示歌词，视频显示实时音频谱；点击首页媒体面板进入纯享覆盖层。
- **首页监测**：CPU/GPU/RAM/NET 实色块，显示 AMD/Intel、GPU 型号、内存容量、Wi‑Fi 代际；点击进入进程监控。进程页「活跃进程」右侧的 **Clear** 与首页快捷按键的「清理」是同一个动作：清空备用列表、低优先级备用列表与已修改页列表（参考 PCL 工具箱的清理内存），非管理员时自动提权运行。
- **主题**：日出日落自动、马卡龙奶油、极光渐变、高级灰、碳黑、纸白、霓虹。
- **快捷按键**：每页 6 个方形按钮（图标 + 双字提示居中），与页面分页同源的阻尼滑动切页；内置静音/截屏/终端/文件/浏览器/计算器/记事本/清理内存等，可继续从白名单添加。
- **场景盒子 2.0**：进程启动 / 全屏 / 时间窗 / 电源组合触发；场景编辑器可编排导航、提示、音量、亮度、媒体动作；进入前快照音量、退出或切换时恢复；触发历史可查。默认网易云 / Spotify → 音乐沉浸，游戏空间可静音并在退出后恢复。
- **本地语音**：Windows 离线语音识别器（默认 zh-CN），支持"播放 / 暂停、下一首、上一首、主页 / 监控 / 音乐 / 场景 / 工作台、静音 / 取消静音、音量大 / 小、退出场景"；默认关闭，音频不出本机。
- **工作台**：开关「允许结束进程」「歌词查询」「本地语音」、天气坐标/单位、扩展列表与沙箱预览、配置与协议路径。
- **扩展权限**：清单声明 `state.read / media.control / volume.control / scenes.activate / shortcuts.run / qoder.read`，宿主逐项校验后代理执行。
- **内置扩展 Qoder Monitor**：侧栏拼图按钮全屏打开；左侧账号名、套餐内/资源包积分旋钮、用量热力图、今日用量（Token/积分/回合），右侧链接状态、呼吸灯使用状态、工作区列表。只读本机 Qoder 数据与官方接口，凭据不落盘、不出内存。见 [docs/EXTENSIONS.md](docs/EXTENSIONS.md) 与 [docs/PRIVACY.md](docs/PRIVACY.md)。
- **体感手势（实验）**：本机摄像头 + MediaPipe WASM，左右挥手翻页、张开手掌播放/暂停、握拳静音；默认关闭，画面不出本机。详见 [docs/GESTURE.md](docs/GESTURE.md)。
- **PWA 与离线壳**：manifest、Service Worker、安全区与横屏适配；断线显示离线提示，已缓存面板仍可打开。
- **Android 接收端**：原生全屏壳 + WebView；USB `adb reverse` 与 Wi‑Fi 双链路；LAN 使用 HTTPS 自签证书 + SHA‑256 指纹固定，支持 USB/Wi‑Fi 自动回退与冷启动重连；横屏采用首页 / 监控 / 场景 3 个独立分页、页间真实间距、滑动带阻尼且一次只走一页；媒体纯享与设置均为覆盖层；首页显示手机电量，进程页使用真实图标。见 [docs/ANDROID.md](docs/ANDROID.md)。
- **实时通道**：SSE（`/api/stream`）推送每秒状态、场景、频谱、扩展热重载事件；断线自动回退轮询。
- **扩展热重载**：扩展目录变化自动刷新列表与打开中的预览；`tools/new-extension.mjs` 可生成脚手架。
- **双端同源**：桌面用 WebView2 托盘壳（自动拉起 Agent、记忆窗口位置，缺失时回退 Edge `--app`）；手机用原生接收端走 USB 或 Wi‑Fi。

## 安装前准备

| 项目 | 要求 | 说明 |
|---|---|---|
| 系统 | Windows 11（10.0.19041+） | Agent 采集依赖 WinRT / GSMTC / WASAPI |
| .NET | .NET 10 **运行时**（自行构建需要 SDK） | 安装包为框架依赖发布，不带运行时 |
| WebView2 | Microsoft Edge WebView2 运行时 | 托盘壳 `AuraDeck.Shell.exe` 需要 |
| Node | Node 20+ 与 pnpm | 仅源码构建面板时需要 |
| adb | Android platform-tools | 可选；USB 自动打开手机端需要 |
| 手机（可选） | Android 7.0+（minSdk 24），开启 USB 调试 | 接收端 |

- 默认安装位置：`D:\AuraDeck`；安装器可改路径，并默认创建桌面快捷方式 `AuraDeck.lnk`。
- 端口：`17860` 回环 HTTP（桌面面板与 `adb reverse`）；`17861` 局域网 HTTPS（`scripts/run.ps1 -Lan`）。
- 数据目录：`%APPDATA%\AuraDeck`（`config.json`、`extensions/`、`lan-cert.pfx`）。删掉即恢复出厂。
- 权限：日常运行**不需要**管理员；只有「清理内存」需要——以管理员启动 Agent 时直接清理，否则点击时弹一次 UAC。
- adb 不在 PATH 时，可在 `config.json` 设置 `adbPath`，或设环境变量 `AURADECK_ADB`；`usbAutoLaunch` 默认开启。

## 快速开始

前置：Windows 11、.NET 10 SDK、Node 20+ 与 pnpm。

```powershell
# 终端 1：主机 Agent（http://127.0.0.1:17860）
dotnet run --project apps/agent/AuraDeck.Agent.csproj

# 终端 2：面板开发服务器（http://localhost:5173，/api 代理到 Agent）
pnpm --dir apps/panel install
pnpm --dir apps/panel dev
```

或一键：`powershell -ExecutionPolicy Bypass -File scripts/dev.ps1`

构建可分发版本：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build.ps1
powershell -ExecutionPolicy Bypass -File scripts/run.ps1
```

发布目录同时包含 `AuraDeck.Shell.exe`（WebView2 托盘壳，自动拉起 Agent、记忆窗口位置）与 `AuraDeck-Android.apk`（已构建时）。`scripts/run.ps1` 优先启动它；没有壳时回退到 Edge `--app` 窗口。生成可分发 zip：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/package.ps1
```

视觉回归截图（使用本机 Edge，输出到 `docs/shots`）：

```powershell
pnpm --dir apps/panel shots
```

验证：

```powershell
dotnet test tests/AuraDeck.Core.Tests/AuraDeck.Core.Tests.csproj
pnpm --dir apps/panel test
pnpm --dir apps/panel build
node apps/panel/scripts/e2e-scene.mjs        # 场景编辑器增改删（需 Agent 运行）
node apps/panel/scripts/e2e-extension.mjs    # 扩展权限桥接（需 Agent 运行）
node apps/panel/scripts/e2e-quick.mjs        # 快捷按键分页/添加与性能卡片跳转
node apps/panel/scripts/e2e-a11y.mjs         # axe 无障碍扫描（桌面/手机/横屏）
node apps/panel/scripts/e2e-pwa.mjs          # manifest / Service Worker / 离线壳
node apps/panel/scripts/e2e-hotreload.mjs    # 扩展热重载
node apps/panel/scripts/e2e-pager.mjs         # 横屏全屏分页/上下滑动/无页面标题
node apps/panel/scripts/e2e-qoder.mjs        # Qoder 扩展全屏面板与宿主权限桥
node apps/panel/scripts/e2e-android.mjs      # MIX 2 浏览器真机（需 ADB reverse + WebView CDP）
apps/android/gradlew.bat assembleDebug       # Android 接收端 APK
powershell -ExecutionPolicy Bypass -File scripts/smoke.ps1
powershell -ExecutionPolicy Bypass -File scripts/smoke-lan.ps1  # 需 Agent 以 -Lan 启动
```

手机（USB 调试已开启；MIX 2 已用 LineageOS Jelly 真机验证，Jelly 不支持 PWA 安装，Chrome/Firefox 可获得 standalone）：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/phone.ps1 -Serial <手机序列号>
# 手机上打开 http://127.0.0.1:17860
```

### Android 接收端

```powershell
# USB：构建 APK + 安装 + adb reverse + 启动
powershell -ExecutionPolicy Bypass -File scripts/android.ps1 `
  -Serial <序列号> -Adb "C:/Android/platform-tools/adb.exe"

# Wi‑Fi：电脑以 LAN 模式启动，手机首次用 USB 配对
powershell -ExecutionPolicy Bypass -File scripts/run.ps1 -Lan
```

Android 端安装后默认走 USB；返回键打开连接设置，可切到 Wi‑Fi 或“从 USB 获取 Wi‑Fi 配对”。Wi‑Fi 使用 HTTPS 17861 与固定证书指纹。详见 [docs/ANDROID.md](docs/ANDROID.md)。

## 目录

```text
apps/agent/             .NET 10 Windows 服务（最小 API + SSE + WinRT 媒体会话 + 本地语音）
apps/shell/             WebView2 托盘壳（自动拉起 Agent、记忆窗口位置）
apps/android/           Android 接收端（Kotlin 原生壳 + WebView，USB / Wi‑Fi）
apps/panel/             Vite + React + Tailwind 面板（桌面与手机同一套）
packages/AuraDeck.Core/ 共享契约：配置归一化、场景匹配、快照类型
tests/                  xUnit（Core）与 Vitest（面板工具函数）
apps/agent/extensions/  首次运行播种到 %APPDATA% 的扩展示例（沙箱 iframe + postMessage）
docs/                   架构、路线图、视觉规范、协议、ADR
scripts/                开发 / 构建 / 启动 / 手机连接 / 冒烟检查
```

## 配置与扩展

- 配置：`%APPDATA%\AuraDeck\config.json`（首次运行生成）。字段说明与备份方式见 [docs/CONFIG.md](docs/CONFIG.md)，常见问题见 [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md)。
- 扩展：`%APPDATA%\AuraDeck\extensions\<id>\manifest.json` + `index.html`。扩展在 `sandbox="allow-scripts"` iframe 中运行，只能通过 `postMessage` 接收宿主推送的状态。
- Android 构建/安装/配对见 [docs/ANDROID.md](docs/ANDROID.md)，协议细节见 [docs/PROTOCOL.md](docs/PROTOCOL.md)。
- 出站连接：Open-Meteo（天气，每 15 分钟）与 LRCLIB（歌词，可在工作台关闭；只发送当前曲名/艺人/专辑/时长）。没有遥测与账号。

## 用 AI 安装

把下面这段连同仓库地址交给 AI：

> 你要在一台 Windows 11 机器上安装并验证 AuraDeck。默认安装路径 `D:/AuraDeck`。
> 1. 确认前置：.NET 10 运行时、WebView2 运行时；缺失就告诉我缺什么，不要自行安装系统级组件。adb 可选（USB 自动打开手机端需要）。
> 2. 下载 release 里的 `AuraDeck-Setup.exe` 与 `AuraDeck-Android.apk`（release 只包含这两个文件）。
> 3. 运行安装器，安装位置保持默认 `D:/AuraDeck`，勾选「创建桌面快捷方式」；手势模型默认不装（可选，约 38 MB）。
> 4. 安装完成后确认桌面出现 `AuraDeck.lnk`，双击应静默启动托盘壳并在后台拉起 Agent；访问 `http://127.0.0.1:17860` 应看到面板，默认主题为纸白、窗口为横屏。
> 5. 手机端：把 `AuraDeck-Android.apk` 装到**我指定的那一台设备**（`adb -s <序列号> install -r AuraDeck-Android.apk`），插上 USB 后电脑端会自动打开手机端 App。
> 约束：不要配置开机自启或后台服务；不要修改系统设置；不要触发需要管理员授权的功能（清理内存）——那一步交给我自己点；需要我确认的操作先停下来问我。

## 用 AI 开发扩展

把下面这段交给 AI 即可开始：

> 你要为 AuraDeck 写一个扩展，目录放在 `%APPDATA%\AuraDeck\extensions\<id>\`（目录名必须等于 manifest 的 `id`）。先读仓库里的 `docs/EXTENSIONS.md`。
> 硬性规范：
> - **不展示标题**：不画品牌标题、副标题；宿主也不渲染标题栏，只在右上角悬浮一个返回按钮，右上角留约 `3.2rem` 空白。
> - **主题跟随宿主**：不要写死颜色；用同名 CSS 变量（`--bg --surface --surface2 --line --ink --muted --subtle --accent --accent-ink --accent2 --accent3 --warn --danger --ok`），并监听宿主推送的 `{ type: 'auradeck:theme', theme, mode, tokens }` 写入 `:root`。
> - **沙箱**：`sandbox="allow-scripts"`，无同源；不能访问 `localStorage`、Cookie、`/api/*`，一切经 `postMessage`。
> - 协议：加载后 `window.parent.postMessage({ type: 'auradeck:ready' }, '*')`；调用宿主用 `{ type: 'auradeck:call', id, method, params }`，结果在 `{ type: 'auradeck:result', id, ok, data | error }`。
> - 权限只能声明：`state.read`、`media.control`、`volume.control`、`scenes.activate`、`shortcuts.run`、`qoder.read`；未声明的调用会被宿主拒绝。
> - 动态文本一律 `textContent`，禁止 `innerHTML`。
> 交付：`manifest.json`（`id/name/version/description/icon/entry/width/height/permissions`）+ `index.html`（可内联样式脚本）。改完保存即热重载；自测用 `node apps/panel/scripts/e2e-extension.mjs`（需 Agent 在运行）。

## 安全边界（当前）

- Agent 默认只监听 `127.0.0.1`；USB 走 `adb reverse`。LAN 需 `run.ps1 -Lan`，只开放 HTTPS 17861，除健康检查外的请求要求 `networkToken`，App 固定自签证书指纹。
- 进程结束默认关闭，必须在工作台显式开启；服务端二次校验。
- 语音识别默认关闭，使用 Windows 本地识别器，音频不离开本机；开启时状态栏会显示监听中，命令列表见 [docs/VOICE.md](docs/VOICE.md)。
- 视频频谱使用本机音频环回（WASAPI）在本地计算，不落盘、不上传；无音频设备时显示低幅度占位。
- 快捷动作只接受 Agent 固定白名单，不执行面板传来的命令或路径。
- 面板只能按 `id` 触发配置里预先定义的快捷方式，不能下发命令或路径。
- 扩展无同源权限，无法读取 `localStorage`、Cookie；调用宿主能力必须声明权限，宿主逐项校验。

## 路线图与发布

0.4.0 交付说明见 [docs/RELEASE-0.4.md](docs/RELEASE-0.4.md)；Android 0.2.1 见 [docs/RELEASE-ANDROID-0.2.1.md](docs/RELEASE-ANDROID-0.2.1.md)；后续里程碑见 [docs/ROADMAP.md](docs/ROADMAP.md)。
