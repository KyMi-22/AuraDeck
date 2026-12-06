# ADR 0001 · 主机端与面板技术栈

- 状态：已采纳
- 日期：2026-12-05

## 背景

目标是 Windows 11 上的个人扩展屏工具箱：需要进程/媒体/系统采集、应用启动场景、快捷触发、可扩展卡片，以及一套高度定制的 UI，后续再加本地手势与语音。环境已有 .NET 10 SDK、Node 24 + pnpm，未安装 Rust/Go。

## 决策

1. **主机端：.NET 10（ASP.NET Core Minimal API）**，常驻后台，仅监听 `127.0.0.1:17860`。
2. **面板：Vite + React + TypeScript + Tailwind**，由 Agent 同源托管；开发时 Vite 代理。
3. **桌面壳：Edge `--app` 窗口起步**，M2 再评估 WebView2 托盘应用。
4. **手机：`adb reverse` + 浏览器**，零安装；后续再考虑 PWA 与配对 token。
5. **共享逻辑：`AuraDeck.Core` 纯类库**，配置归一化/场景匹配/规则可单测。

## 理由

- Windows 媒体会话（WinRT GSMTC）、进程、系统计数、窗口焦点等 API 在 .NET 上最成熟，PhoneBox 已用同一组合验证过；首里程碑风险最低。
- 面板与主机解耦：同一 Web 产物可同时服务桌面窗口和手机，避免维护两套 UI。
- 回环 + `adb reverse` 在 M1 就满足"手机副屏"且不暴露局域网；安全边界简单。
- 前端按预算选轻量组合：自绘 Canvas 粒子（不引入粒子引擎）、GSAP 只做标题入场、Motion 只做转场；首屏可控。
- 扩展用沙箱 iframe + postMessage，避免把第三方代码直接放进宿主上下文。

## 备选与放弃原因

| 方案 | 放弃原因 |
|---|---|
| Tauri 2 + Rust | 本机无 Rust；媒体会话/UI 自动化需自研绑定，M1 成本高。单 exe 体积优势在个人自用场景不足以抵消。 |
| Wails / Go | 同上，且 Windows API 生态不如 .NET 直接。 |
| Electron | 体积/内存与"轻量"目标冲突。 |
| 纯 Node Agent | 常驻内存与原生能力依赖不符合目标。 |
| 前端用旧式原生 ES modules（如 PhoneBox Deck） | 扩展与组件复用成本高；本项目需要更强的定制与场景编辑器。 |

## 后果

- 产物包含 .NET 运行时（框架依赖发布）；若需便携，`scripts/build.ps1 -Portable` 生成自包含版本。
- 手机浏览器方案没有原生通知/后台保活；M2 再评估装壳或 PWA。
- WinRT 仅在 Windows 目标框架编译；Core 保持跨平台可测。
- 面板依赖现代 Chromium（100+）；目标设备 WebView 为 157，满足。