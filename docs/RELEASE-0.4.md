# AuraDeck 0.4.0 · 交付说明

日期：2026-12-05

0.4 把场景盒子从“单进程触发”推进到可编排的 2.0，同时补齐手机 PWA、扩展热重载、无障碍与发布打包。

## 本次交付

- **场景 2.0 触发**：进程启动之外支持全屏独占、时间窗（支持跨夜）、电源状态（AC/电池）；全屏场景在退出全屏时自动离开；手动进入不受门槛限制。
- **场景历史**：Agent 记录进入/退出（最多 100 条，含原因与 manual 标记），`GET /api/scenes/history`；场景页每 10 秒刷新“触发记录”。
- **场景编辑器 2.0**：高级触发卡（仅全屏、电源、时间窗）、亮度动作滑块、音量快照恢复、动作链增删改；保存后写入 `config.json`。
- **亮度动作**：Agent 尽力通过 WMI 设置内置屏亮度；外接屏不支持时发 `notice`，不阻塞后续动作。
- **PWA / 手机**：manifest（landscape、图标、主题色）、Service Worker 离线壳、安全区、断线提示；`e2e:pwa` 验证离线重载仍能打开面板。
- **扩展热重载**：FileSystemWatcher + 去抖 + SSE `extensions`，面板自动刷新列表并重载打开中的预览；`e2e:hotreload` 覆盖创建/删除。
- **按需加载**：Monitor / Media / Scenes / Studio 页面 `React.lazy`；主包约 156 KB gzip，页面 chunk 按需加载。
- **无障碍**：焦点环、toast `aria-live`、触控目标与主题对比度调整；axe 在桌面/手机/横屏均 0 严重、0 违规。
- **体感手势**：新增握拳静音（四指弯曲保持约 700ms），与挥手翻页、张开播放/暂停并存；13 条合成 landmarks 单测。
- **Android 接收端预览**：原生全屏壳 + WebView，USB 与 Wi‑Fi token 配对；详见 [RELEASE-ANDROID-0.1.md](RELEASE-ANDROID-0.1.md)。
- **诊断与发布**：`GET /api/diagnostics`（工作集/私有内存、SSE 客户端、扩展数、场景、媒体类型）；`scripts/package.ps1` 生成自包含便携 zip + SHA256；新增 [CONFIG.md](CONFIG.md) / [TROUBLESHOOTING.md](TROUBLESHOOTING.md)。

## 验证

| 项目 | 结果 |
|---|---|
| Core xUnit | 59/59 |
| 面板 Vitest | 22/22（含握拳/手掌/滑动） |
| `scripts/smoke.ps1` | 21/21（真实 HTTP，含 `/api/network`） |
| `e2e:scene` | 通过（Scene 2.0 字段/徽标/历史） |
| `e2e:extension` | 通过（权限桥接） |
| `e2e:quick` | 通过（分页/添加/性能卡跳转） |
| `e2e:gesture` | 通过（假摄像头） |
| `e2e:a11y` | 通过（axe 0 严重/0 违规） |
| `e2e:pwa` | 通过（SW activated + 离线壳） |
| `e2e:hotreload` | 通过（扩展创建/删除） |
| `e2e:android`（MIX 2 浏览器真机） | 通过（场景/媒体/滑动/PWA 离线/无横向溢出） |
| Android APK（0.1.0） | USB / Wi‑Fi 双链路真机通过 |
| `scripts/smoke-lan.ps1` | 5/5 |

## 真机回归（Mi MIX 2）

设备 `e2a00c89`，LineageOS 15，默认浏览器 Jelly（WebView 157.0.8103.78）：

- 视口 432×748 CSS、DPR 2.5；5 个页面均无横向溢出，安全区左右 16/12px。
- 真实视频播放时媒体页显示实时环回频谱；场景页、工作台、监控页在真机点按可切换。
- 横向滑动切页 `#home → #monitor` 通过；Service Worker `activated`，离线重载仍能打开离线壳并显示顶部红色提示条。
- 横屏 2160×1080 渲染正常，但首页需要纵向滚动；Jelly 不执行 manifest 的横屏锁定。
- 真机发现并修复：窄屏场景卡装饰圆侵入动作区、离线提示遮挡标题、媒体页 VIDEO 徽标与 VOL 标签对比度不足。
- Jelly 不提供 `display-mode: standalone` / 安装提示，无法“添加到主屏”；需要独立应用形态时改用 Chrome/Firefox。离线壳本身可用。

## 运行

```powershell
powershell -ExecutionPolicy Bypass -File scripts/run.ps1       # 托盘壳（推荐）
powershell -ExecutionPolicy Bypass -File scripts/package.ps1   # 自包含便携 zip
```

## 已知限制

- 工作集约 85–97 MB（自包含发布实测 97.2 MB），尚未达到 60 MB 目标（.NET + WinRT + NAudio）；后续需拆分采集进程或降低采样。
- 勿扰（Focus Assist）联动、场景通知音效、输入事件总线、唤醒词/置信度调节、真机手部校准、可配置手势映射、扩展示例（GitHub/Docker/Claude）、场景动作提供者仍未实现。
- 歌词偏移校准与失败重试提示未做；LRCLIB 查询失败目前只显示状态。
- 视觉回归尚未建立基线对比；当前以 `docs/shots` 截图与 axe 为准。
- 手机横屏首页仍需纵向滚动；媒体沉浸页已完整适配。
- Android 接收端 0.1 使用 HTTP + LAN token，尚未 TLS/二维码配对；详见 [RELEASE-ANDROID-0.1.md](RELEASE-ANDROID-0.1.md)。
- LineageOS Jelly 不支持 PWA 安装为独立应用，且不强制 manifest 横屏；Chrome/Firefox 可获得安装与 standalone 体验。