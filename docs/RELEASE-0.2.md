# AuraDeck 0.2.0 · 交付说明

日期：2026-12-05

## 本次交付

- **纯色 GSAP 风格 UI**：无玻璃拟态/粒子/光晕；Carbon / Paper / Neon 三套实色主题；Space Grotesk + JetBrains Mono；页面填满、场景编号装饰、移动端适配。
- **歌词**：LRCLIB 查询（可在工作台关闭）、LRC/增强 LRC 解析、逐字扫光、远近行层级、首页三行与沉浸页大字。
- **系统音量**：Core Audio 读写、媒体页滑杆与静音、状态帧广播、拖动 900ms 防回跳。
- **场景编辑器**：新建/编辑/删除场景，进程选择器、动作链（跳转/提示/音量/媒体）、冷却与启用开关。
- **游戏空间基线**：`restoreVolume` 进入前快照音量，退出/切换场景恢复（实测 22 → 20 → 22）。
- **本地语音**：Windows System.Speech（zh-CN 实测），命令映射到媒体/页面/音量/退出场景，默认关闭、音频不出本机。
- **体感手势（实验）**：MediaPipe WASM 本地推理，左右挥页、张开手掌播放/暂停；GPU 失败回退 CPU；假摄像头 e2e 验证加载/预览/关闭。
- **扩展权限代理**：`state.read / media.control / volume.control / scenes.activate / shortcuts.run` 清单 + 宿主逐项校验；示例扩展演示状态读取。
- **WebView2 托盘壳**：自动拉起 Agent、窗口位置记忆、单实例、托盘菜单；发布脚本把壳与 Agent 放在同一目录。

## 验证

| 项目 | 结果 |
|---|---|
| `dotnet test`（Core） | 20/20 |
| `pnpm test`（面板） | 20/20（含手势 11 项） |
| `pnpm e2e:scene` | 通过（新建→改名→删除） |
| `pnpm e2e:extension` | 通过（沙箱 iframe → 宿主权限调用） |
| `pnpm e2e:gesture` | 通过（假摄像头：模型加载、预览、关闭） |
| `scripts/smoke.ps1` | 13/13（开发版与发布版） |
| WebView2 壳 | 启动后自动拉起 Agent，健康检查通过 |
| 截图 | `docs/shots/` 共 17 张（桌面/手机/编辑/手势/扩展） |

## 运行

```powershell
powershell -ExecutionPolicy Bypass -File scripts/run.ps1       # 托盘壳（推荐）
powershell -ExecutionPolicy Bypass -File scripts/dev.ps1       # 开发模式
powershell -ExecutionPolicy Bypass -File scripts/smoke.ps1     # 健康检查
```

## 已知限制

- 体感手势尚未用真实手部在硬件摄像头上校准；当前验证的是资源加载、摄像头生命周期与纯逻辑单测。
- 游戏空间尚未做全屏独占/窗口焦点检测，勿扰/亮度联动待 M3 后续。
- 手机端仍为浏览器 + `adb reverse`，PWA/横屏锁定待 M2 后续。
- 便携发布目录约 300 MB（含 .NET 运行时、WebView2 壳、MediaPipe WASM 与模型）。
- 语音识别质量取决于 Windows 已安装的识别器与麦克风；默认关闭。
- 场景保存会触发整份配置归一化；不存在的 app 快捷方式会被清理（既有行为）。

## API 增量

`/api/volume`、`/api/voice[/start|stop]`、`/api/scenes` 的 POST/PUT/DELETE；场景动作新增 `volume` / `media` 与 `restoreVolume`；状态帧新增 `volume`；SSE 新增 `voice` 事件。详见 [PROTOCOL.md](PROTOCOL.md)。