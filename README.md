<p align="center">
  <img src="apps/panel/public/icons/icon-192.png" width="88" alt="AuraDeck" />
</p>

<h1 align="center">AuraDeck</h1>

<p align="center">
把闲置的手机 / 平板变成余光可读的 Windows 主控面板<br/>
<sub>.NET 10 Agent · React 面板 · WebView2 托盘壳 · Android 接收端</sub>
</p>

## 简介

AuraDeck 是 Windows 11 的扩展屏工具箱：电脑端采集系统、媒体与场景状态，手机端用全屏 WebView 呈现，放在桌边随时扫一眼。

- **首页监测**：CPU / GPU / RAM / NET 实色块，显示处理器与显卡型号、内存容量、Wi‑Fi 代际；点击进入进程监控。
- **媒体面板**：封面、同步歌词、音频谱、时间轴与横向音量旋钮；点击整卡进入媒体覆盖层。
- **进程监控**：真实进程图标、CPU / RAM 排序；「活跃进程」右侧的 **Clear** 一键清理内存（参考 PCL 的备用列表清理，需要管理员授权）。
- **场景盒子**：进程启动 / 全屏 / 时间窗 / 电源组合触发；可编排跳转、提示、音量、亮度、媒体动作；进入前快照音量，退出恢复。
- **快捷按键**：每页 4 个（图标 + 文字），与页面分页同源的阻尼滑动切页；内置静音、截屏、终端、文件管理器、清理内存等。
- **本地语音**：Windows 离线语音识别，音频不出本机；默认关闭。
- **体感手势（实验）**：本机摄像头 + MediaPipe WASM，画面不出本机；默认关闭。
- **扩展系统**：沙箱 iframe + 权限白名单；扩展不展示标题，主题跟随宿主，关闭按钮由宿主悬浮提供。
- **双端同源**：桌面用 WebView2 托盘壳（静默启动、托盘退出即停）；手机用原生接收端走 USB 或 Wi‑Fi。插入 USB 时电脑端自动建立隧道并打开手机端。
- **主题**：日出日落自动、马卡龙奶油、极光渐变、高级灰、碳黑、纸白（默认）、霓虹。

## 展示

| 首页 | 监控 | 场景 |
|---|---|---|
| <img src="docs/shots/readme-home.png" alt="首页" /> | <img src="docs/shots/readme-monitor.png" alt="监控" /> | <img src="docs/shots/readme-scenes.png" alt="场景" /> |

| 工作台 | 扩展页面 |
|---|---|
| <img src="docs/shots/readme-studio.png" alt="工作台" /> | <img src="docs/shots/readme-extension.png" alt="扩展页面" /> |

## 安装指南

### 安装前准备

| 项目 | 要求 | 说明 |
|---|---|---|
| 系统 | Windows 11（10.0.19041+） | Agent 采集依赖 WinRT / GSMTC / WASAPI |
| .NET | .NET 10 **运行时** | 安装包为框架依赖发布，不带运行时 |
| WebView2 | Microsoft Edge WebView2 运行时 | 托盘壳 `AuraDeck.Shell.exe` 需要 |
| Node | Node 20+ 与 pnpm | 仅源码构建面板时需要 |
| adb | Android platform-tools | 可选；USB 自动打开手机端需要 |
| 手机（可选） | Android 7.0+（minSdk 24），开启 USB 调试 | 接收端 |

- 默认安装位置：`D:\AuraDeck`；安装器可改路径，并默认创建桌面快捷方式 `AuraDeck.lnk`。
- 端口：`17860` 回环 HTTP（桌面面板与 `adb reverse`）；`17861` 局域网 HTTPS（`scripts/run.ps1 -Lan`）。
- 数据目录：`%APPDATA%\AuraDeck`（`config.json`、`extensions/`、`lan-cert.pfx`）。删掉即恢复出厂。
- 权限：日常运行**不需要**管理员；只有「清理内存」需要——以管理员启动 Agent 时直接清理，否则点击时弹一次 UAC。
- adb 不在 PATH 时，可在 `config.json` 设置 `adbPath`，或设环境变量 `AURADECK_ADB`；`usbAutoLaunch` 默认开启。

### 安装

1. 运行 `AuraDeck-Setup.exe`，安装位置保持默认 `D:\AuraDeck`，勾选「创建桌面快捷方式」；手势模型为可选组件（约 38 MB）。
2. 双击桌面 `AuraDeck.lnk`：托盘壳静默启动并在后台拉起 Agent；托盘图标打开面板，或在浏览器访问 `http://127.0.0.1:17860`。
3. 手机端安装 `AuraDeck-Android.apk`，打开 USB 调试并插线：电脑端会自动建立 `adb reverse` 并打开手机端 App。
4. 托盘菜单「退出」会连同 Agent 一起停止。

### 手动安装

不运行 `AuraDeck-Setup.exe` 时，可以自己放置文件，效果等价：

1. 准备同样的运行时：.NET 10 运行时 + WebView2 运行时。
2. 准备程序目录（二选一）：
   - 从源码构建：`scripts/build.ps1` 会发布到 `dist/AuraDeck`（含 `AuraDeck.Shell.exe`、`AuraDeck.Agent.exe`、`wwwroot/`、`extensions/`）。
   - 或把已有的 `dist/AuraDeck` 整个复制到目标位置，例如 `D:\AuraDeck`。
3. 双击程序目录里的 `AuraDeck.Shell.exe` 即可启动（托盘壳会静默拉起 Agent，托盘图标打开面板）。需要快捷方式时手动创建：

```powershell
$target  = 'D:\AuraDeck\AuraDeck.Shell.exe'
$desktop = [Environment]::GetFolderPath('Desktop')
$ws      = New-Object -ComObject WScript.Shell
$lnk     = $ws.CreateShortcut((Join-Path $desktop 'AuraDeck.lnk'))
$lnk.TargetPath       = $target
$lnk.WorkingDirectory = Split-Path $target
$lnk.IconLocation     = "$target,0"
$lnk.Save()
```

4. 手势模型可选：把 `apps/panel/public/mediapipe` 与 `apps/panel/public/models` 复制到程序目录的 `wwwroot\` 下（等价于安装器里勾选「安装手势识别模型」）。
5. 手机端仍需单独安装 `AuraDeck-Android.apk`，其余与安装器方式相同。
6. 卸载：删除程序目录即可；`%APPDATA%\AuraDeck` 是数据目录（配置、扩展、证书），需要恢复出厂时一并删除。

### 用 AI 安装

> 你要在一台 Windows 11 机器上安装并验证 AuraDeck。默认安装路径 `D:/AuraDeck`。
> 1. 确认前置：.NET 10 运行时、WebView2 运行时；缺失就告诉我缺什么，不要自行安装系统级组件。adb 可选（USB 自动打开手机端需要）。
> 2. 下载 release 里的 `AuraDeck-Setup.exe` 与 `AuraDeck-Android.apk`（release 只包含这两个文件）。
> 3. 运行安装器，安装位置保持默认 `D:/AuraDeck`，勾选「创建桌面快捷方式」；手势模型默认不装（可选，约 38 MB）。
> 4. 安装完成后确认桌面出现 `AuraDeck.lnk`，双击应静默启动托盘壳并在后台拉起 Agent；访问 `http://127.0.0.1:17860` 应看到面板，默认主题为纸白、窗口为横屏。
> 5. 手机端：把 `AuraDeck-Android.apk` 装到**我指定的那一台设备**（`adb -s <序列号> install -r AuraDeck-Android.apk`），插上 USB 后电脑端会自动打开手机端 App。
> 约束：不要配置开机自启或后台服务；不要修改系统设置；不要触发需要管理员授权的功能（清理内存）——那一步交给我自己点；需要我确认的操作先停下来问我。

## 开发指南

### 环境与常用命令

前置：Windows 11、.NET 10 SDK、Node 20+ 与 pnpm。

```powershell
# 开发：Agent + 面板热更新（带控制台）
powershell -ExecutionPolicy Bypass -File scripts/dev.ps1

# 静默开发启动：无控制台，托盘图标，菜单「停止并退出」即停；日志在 logs/
wscript.exe scriptsura-deck-dev.vbs

# 构建可分发版本 / 打包
powershell -ExecutionPolicy Bypass -File scripts/build.ps1
powershell -ExecutionPolicy Bypass -File scripts/package.ps1

# 生成 release（仅 AuraDeck-Setup.exe + AuraDeck-Android.apk）
powershell -ExecutionPolicy Bypass -File scripts/release.ps1

# 手机端：构建 APK + 安装 + adb reverse + 启动
powershell -ExecutionPolicy Bypass -File scripts/android.ps1 -Serial <序列号> -Adb "<SDK>\platform-tools\adb.exe"

# 验证
dotnet test
pnpm --dir apps/panel test
pnpm --dir apps/panel build
powershell -ExecutionPolicy Bypass -File scripts/smoke.ps1
```

面板 e2e（需要 Agent 在运行；`AURADECK_URL` 默认 `http://127.0.0.1:17860`）：

```powershell
node apps/panel/scripts/e2e-pager.mjs      # 分页、阻尼、下页隐藏、音量旋钮
node apps/panel/scripts/e2e-quick.mjs      # 快捷按键 4 个/页、拖拽切页、Clear 绑定
node apps/panel/scripts/e2e-extension.mjs  # 扩展沙箱权限桥
node apps/panel/scripts/e2e-a11y.mjs       # axe 无障碍扫描
node apps/panel/scripts/e2e-scene.mjs      # 场景编辑器
node apps/panel/scripts/e2e-pwa.mjs        # manifest / Service Worker / 离线壳
node apps/panel/scripts/e2e-gesture.mjs    # 手势（假摄像头）
```

### 扩展开发

扩展放在 `%APPDATA%\AuraDeck\extensions\<id>\`（目录名等于 manifest 的 `id`），运行在 `sandbox="allow-scripts"` iframe 中，只能通过 `postMessage` 通信。细节见 [docs/EXTENSIONS.md](docs/EXTENSIONS.md)。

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

### 安全边界

- Agent 默认只监听 `127.0.0.1`；USB 走 `adb reverse`。LAN 需 `run.ps1 -Lan`，只开放 HTTPS 17861，除健康检查外的请求要求 `networkToken`，App 固定自签证书指纹。
- 进程结束默认关闭，必须在工作台显式开启；服务端二次校验。
- 语音识别默认关闭，使用 Windows 本地识别器，音频不离开本机；手势画面只在浏览器进程内交给本地 MediaPipe WASM。
- 快捷动作只接受 Agent 固定白名单，不执行面板传来的命令或路径。
- 扩展无同源权限，无法读取 `localStorage`、Cookie；调用宿主能力必须声明权限，宿主逐项校验。
- 出站连接只有 Open-Meteo（天气，每 15 分钟）与 LRCLIB（歌词，可关闭）；没有遥测与账号。

## 项目结构

```text
apps/
  agent/        .NET 10 Agent：Kestrel（17860 / LAN 17861）、WinRT 采集、SSE、扩展托管
  panel/        React + Vite 面板：分页、媒体、场景、快捷按键、扩展预览
  shell/        WinForms + WebView2 托盘壳：静默启动、托盘退出即停
  installer/    手动安装器：解压载荷、可选手势模型、桌面快捷方式
  android/      Android 接收端（Kotlin WebView 壳，USB / Wi‑Fi）
packages/
  AuraDeck.Core/  共享模型、配置、场景与动作白名单
tests/          xUnit 单元测试
docs/           协议、Android、配置、隐私、发布与 ADR
scripts/        dev / build / release / android / phone / smoke
tools/          扩展脚手架、zip 打包
assets/         应用图标
```

- 配置：`%APPDATA%\AuraDeck\config.json`（字段与备份见 [docs/CONFIG.md](docs/CONFIG.md)，常见问题见 [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md)）。
- 扩展：`%APPDATA%\AuraDeck\extensions\<id>\`；协议细节见 [docs/EXTENSIONS.md](docs/EXTENSIONS.md) 与 [docs/PROTOCOL.md](docs/PROTOCOL.md)。
- Android 构建 / 安装 / 配对见 [docs/ANDROID.md](docs/ANDROID.md)。

## 参考项目致谢

- [PhoneBox](https://github.com/ersinkoc/phonebox)（MIT）：Windows 采集与 USB 旁路思路、全屏分页 deck 的形态参考；AuraDeck 重写了前端与场景 / 扩展模型。
- [GSAP](https://gsap.com/)：入场与切页动效；[lucide-react](https://lucide.dev/)：图标。
- [Microsoft Edge WebView2](https://learn.microsoft.com/microsoft-edge/webview2/)：桌面外壳；[NAudio](https://github.com/naudio/NAudio)：音量与音频环回。
- [MediaPipe Tasks](https://ai.google.dev/edge/mediapipe/solutions/guide)：本地手势识别。
- [Microsoft.Data.Sqlite](https://learn.microsoft.com/dotnet/standard/data/sqlite/) 与 `System.Speech`：本地只读数据与离线语音。
