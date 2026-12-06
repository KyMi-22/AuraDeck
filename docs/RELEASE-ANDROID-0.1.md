# AuraDeck Android 0.1.0 · 接收端预览

日期：2026-12-05

首个 Android 接收端把手机面板从浏览器升级为原生全屏壳，并打通 USB 与 Wi-Fi 两条链路。

## 交付内容

- **原生壳**：Kotlin + WebView，全屏沉浸式，保持屏幕常亮，返回键切换连接设置；不打包面板资源，电脑更新后自动生效。
- **USB**：默认连接 `127.0.0.1:17860`，配合 `adb reverse`；安装脚本自动建立隧道并启动。
- **Wi‑Fi**：自动识别 Agent 的局域网地址；USB 回环配对接口返回 token 与候选地址，App 逐个尝试并保存；冷启动无需数据线。
- **安全**：LAN 非健康接口需要 32 字符 token；回环免 token；`/api/network` 仅回环；`allowBackup=false`。
- **地址排序**：Wi‑Fi 网卡优先于虚拟网卡；App 仍会逐个重试配对时保存的全部候选地址，避免选错网卡。
- **文档**：构建、配对、安全边界与故障排查见 [ANDROID.md](ANDROID.md)。

## 验证

| 项目 | 结果 |
|---|---|
| Mi MIX 2 / Android 15 / LineageOS | USB 自动连接、全屏面板 |
| 移除 USB reverse 后冷启动 | `已连接 0.4.0 · Wi‑Fi` |
| LAN 鉴权 | 无 token 401 / 带 token 200 / `/api/network` 403 |
| `scripts/smoke.ps1` | 21/21（新增 `/api/network`） |
| `scripts/smoke-lan.ps1` | 5/5 |
| Core xUnit | 59/59 |

截图：[USB 面板](shots/android-usb-home.png) · [连接设置](shots/android-setup.png) · [USB 配对](shots/android-pair-lan-enabled.png) · [Wi‑Fi 连接](shots/android-lan-live.png)

## 已知限制

- LAN 使用 HTTP + token，尚未启用 TLS/证书固定；适合可信家庭网络。
- 没有二维码配对、mDNS 发现、多电脑切换；LAN-only 用户需从 `config.json` 手动复制 token。
- 不自动在 USB/Wi‑Fi 间回退；连接断开后需返回设置页重试。
- 无前台服务/开机自启；App 关闭后不保持连接。
- APK 以 debug 签名提供，尚未建立正式更新通道。