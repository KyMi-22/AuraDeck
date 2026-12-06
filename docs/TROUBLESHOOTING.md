# 故障排查

先看两个入口：

```powershell
Invoke-RestMethod http://127.0.0.1:17860/api/health
Invoke-RestMethod http://127.0.0.1:17860/api/diagnostics
```

`/api/diagnostics` 返回工作集/私有内存、SSE 客户端数、扩展数、当前场景与媒体类型，能快速判断是 Agent 没起来、面板没连上，还是某项服务为空。

## 面板空白 / 打不开

1. 确认 Agent 在跑：`Get-NetTCPConnection -LocalPort 17860 -State Listen`。
2. 端口被旧进程占用：`Get-Process -Id (Get-NetTCPConnection -LocalPort 17860).OwningProcess`，确认后停止该进程再启动。
3. 发布版空白：确认 `wwwroot/index.html` 存在；开发版先执行 `pnpm --dir apps/panel build`，再重新发布/重启 Agent。
4. 改了前端但页面还是旧的：Agent 的开发内容根优先使用 `apps/agent/wwwroot`；重新 `scripts/build.ps1` 会重建该目录。浏览器可强刷或注销 Service Worker（DevTools → Application → Service Workers）。
5. 托盘壳打不开：确认已安装 WebView2 Runtime；缺少时用 Edge `--app` 回退，或安装 Evergreen Runtime。`AuraDeck.Shell.exe` 只在同目录启动 `AuraDeck.Agent.exe`，不要让两者指向不同版本。

## 手机打不开

- USB 调试已授权，`adb devices` 能看到设备。
- 执行 `powershell -ExecutionPolicy Bypass -File scripts/phone.ps1 -Serial <序列号>` 建立 `adb reverse tcp:17860 tcp:17860`；手机访问 `http://127.0.0.1:17860`。
- 手机浏览器后台会休眠 SSE；回到前台应自动刷新。横屏锁定由 manifest 的 `orientation: landscape` 提示，不是强制 API。
- PWA 已缓存但内容旧：在手机浏览器站点设置里清除该站点数据，或在桌面 DevTools 远程调试中注销 Service Worker。

## 媒体 / 歌词 / 音量

| 现象 | 检查 |
|---|---|
| 显示“未在播放” | 播放器需通过 Windows 系统媒体会话暴露 GSMTC；部分播放器延迟或不支持，可改用媒体键回退 |
| 封面不出现 | 播放器未提供缩略图；封面会重试，接口 404 属正常 |
| 歌词一直 `notfound` | 工作台“歌词查询”是否开启；网络是否可达 lrclib.net；曲名/艺人/时长是否匹配 |
| 歌词不滚动 | 音乐需有同步歌词（`synced:true`）；纯文本歌词只静态展示 |
| 音量条不动 | 默认输出设备需支持 Core Audio；切换设备后等下一次状态帧 |
| 频谱为空 | 频谱只在识别为视频且存在环回设备时采集；`/api/spectrum` 204 表示尚未捕获，面板显示占位 |
| 亮度动作失败 | 外接显示器/部分面板不支持 WMI 亮度；会发 `notice` 提示，不阻断后续动作 |

## 场景不触发

1. 进程名是否精确：`match` 自动补 `.exe` 并小写，但不要写完整路径。
2. 场景是否 `enabled`，是否仍在 `cooldownSec` 内。
3. 高级门槛：`fullscreenOnly` 需要目标窗口前台全屏；`timeStart/timeEnd` 是否覆盖当前时间；`power` 是否与电源状态一致。
4. 只看“新出现”的进程：场景启动前已运行的进程不会再次触发；先手动进入或重启目标应用。
5. 查看 `/api/scenes/history` 与场景页“触发记录”，确认是 enter/leave 还是根本没进入。
6. 全屏场景在手动进入后若当前不是全屏，会在 1.5 秒内自动离开，这是预期行为。

## 手势 / 摄像头

- 必须使用安全上下文：`http://127.0.0.1:17860` 或 localhost；局域网 HTTP 下浏览器可能拒绝摄像头。
- 首次开启需授权；拒绝后清站点权限再试。
- 确认 `apps/agent/wwwroot/mediapipe/wasm/` 与 `models/hand_landmarker.task` 存在（构建时从 `apps/panel/public` 复制）。
- 弱光、快速挥手、手离镜头太近会降低识别率；阈值在 `apps/panel/src/input/gesture-math.ts` 顶部。
- 握拳静音需要四指全部弯曲并保持约 700ms；张开手掌与握拳互斥，1–3 指不触发。
- 无摄像头环境可跑 `pnpm --dir apps/panel e2e:gesture` 的假摄像头用例验证链路。

## 扩展不显示 / 权限报错

- 目录名必须等于 manifest 的 `id`，`entry` 指向存在的 HTML。
- 清单 `permissions` 必须声明调用的能力（`state.read`、`media.control`、`volume.control`、`scenes.activate`、`shortcuts.run`）。
- 热重载由 FileSystemWatcher + SSE 触发；保存后等 1–2 秒，工作台会刷新。若仍不出现，检查 Agent 日志中的 manifest 校验信息。
- 路径逃逸会被拒绝；扩展只能读取自己目录下的文件。
- 脚手架：`node tools/new-extension.mjs <id> --name "名称"`。

## 构建 / 测试

- `AuraDeck.Core.dll` 被占用：先停止正在运行的 Agent（端口 17860），再 `dotnet build/test`。
- 发布后仍显示旧版本：确认 `dist/AuraDeck/AuraDeck.Agent.exe` 文件版本为 0.4.0；`scripts/build.ps1` 会先清空并重建 `apps/agent/wwwroot`。
- Android 构建：`cd apps/android && .\gradlew.bat assembleDebug`；安装/隧道用 `scripts/android.ps1`。
- LAN 鉴权：Agent 以 `-Lan` 启动后运行 `scripts/smoke-lan.ps1`，会验证 HTTPS 401/200/403 与 cookie（脚本用 `-k`，不替代 App 的证书固定）。
- 17861 被占用：Agent 会只保留 USB 回环；释放端口或设置不同 `AURADECK_PORT` 后重启。
- 回环 403（loopback host/origin required）：用 `127.0.0.1:17860` 或 `localhost:17860` 打开，不要用局域网域名访问 USB 端口。
- 截图/e2e 需要 Agent 运行；默认连接 `http://127.0.0.1:17860`，可用 `AURADECK_URL` 覆盖。
- 视觉截图输出在 `docs/shots`；e2e 使用本机 Edge（`channel: "msedge"`）。

## 数据与隐私

- 配置、扩展、封面缓存都在本机 `%APPDATA%\AuraDeck`；没有遥测与账号。
- 出站只有 Open-Meteo（天气）与 LRCLIB（歌词，可关）；语音与手势推理完全在本机。
- 进程结束、摄像头、麦克风默认关闭；开机自启不是默认行为。

## Android 接收端 / 局域网

- USB 打不开：确认数据线支持数据、USB 调试已授权，然后执行 `adb reverse tcp:17860 tcp:17860`；App 设置页应显示“已连接 … USB”。
- Wi‑Fi 连接失败：电脑先 `scripts/run.ps1 -Lan`，确认已有 Agent 已退出；Windows 防火墙允许专用网络访问 17861。手机与电脑必须在可达的同一网络。LAN 使用 HTTPS + 证书固定，端口 17861。
- 配对失败：首次插 USB，App 返回键 → “从 USB 获取 Wi‑Fi 配对”。若提示未开启 LAN，先在电脑加 `-Lan`。LAN-only 时也可从 `%APPDATA%\AuraDeck\config.json` 的 `networkToken` 手动填入。
- 地址选错/连不上：App 会依次尝试配对时保存的多个地址（Wi‑Fi 网卡优先）。仍失败时在地址栏填电脑当前 IPv4，例如 `192.168.1.20:17861`。
- 401 / 配对被拒绝：token 已变化（清空 `networkToken` 后重启）或输入了旧值；重新 USB 配对。
- TLS 证书指纹拒绝：`lan-cert.pfx` 被删除/更换；重新 USB 配对获取新指纹。恢复原证书即可恢复旧配对。
- App 返回键：第一次回到连接设置，第二次退出；连接设置里可返回面板。
- 想恢复 USB：插线并重新执行 `scripts/phone.ps1` 或 `scripts/android.ps1 -NoBuild`；App 切回 USB 重连。

## 真机自动化（MIX 2 / Jelly）

Jelly 的 WebView 可通过 DevTools 协议检查：

```powershell
$adb = "D:\27508\program\Android\Sdk\platform-tools\adb.exe"
$serial = "e2a00c89"
& $adb -s $serial reverse tcp:17860 tcp:17860
$pid = (& $adb -s $serial shell pidof org.lineageos.jelly).Trim()
& $adb -s $serial forward tcp:9222 "localabstract:webview_devtools_remote_$pid"
node apps/panel/scripts/e2e-android.mjs
```

脚本会检查视口/安全区、横向溢出、Service Worker、场景页装饰、视频频谱、触控滑动与离线壳。结束后可移除本次转发：

```powershell
& $adb -s $serial reverse --remove tcp:17860
& $adb -s $serial forward --remove tcp:9222
```

注意：`adb reverse --list` 里可能还有 PhoneBox 使用的 `tcp:8765`，不要误删。Jelly 不暴露 PWA 安装/standalone，`orientation: landscape` 也不会被它强制；需要安装形态时改用 Chrome/Firefox。
