# AuraDeck Android 0.2.0 · 安全 LAN 与自动回退

日期：2026-12-05

0.2 把局域网从 HTTP + token 升级为 HTTPS 自签证书 + 指纹固定，并补上 USB/Wi‑Fi 自动回退。

## 本次交付

- **HTTPS LAN**：Agent 在 LAN 模式额外监听 `0.0.0.0:17861`，使用持久化自签 ECDSA 证书 `%APPDATA%\AuraDeck\lan-cert.pfx`；USB 回环仍是 `127.0.0.1:17860`。
- **证书固定**：`/api/network` 通过 USB 回环返回证书 SHA‑256 指纹；App 原生探测使用只接受该证书的 TrustManager，WebView 仅在目标 host/port 与指纹匹配时继续 SSL 请求。
- **证书轮换保护**：更换 Agent 证书后，已配对的 App 拒绝连接；恢复原证书后无需重新配对即可恢复。指纹变化需要重新 USB 配对。
- **自动回退**：Wi‑Fi 不可用时尝试 USB；USB 不可用时尝试已配对的 Wi‑Fi，状态栏标明“已自动回退”。
- **横屏分页**：首页 / 监控 / 场景为 3 个全屏纵向 snap 页；上下滑切换，页面等高铺满；不显示页面名/副标题/品牌文案；媒体纯享与设置均为全屏覆盖层。
- **配对**：USB 读取 token、HTTPS 端口 17861、证书指纹与候选地址；App 逐个尝试地址，Wi‑Fi 网卡优先。
- **鉴权不变**：LAN 上除 `/api/health` 外仍要求 `networkToken`；`/api/network` 仅回环；HTTP LAN 端口不再开放。
- **加固**：Secure/HttpOnly cookie、token 不进入 URL；回环 Host/Origin 校验；证书原子写入、17861 被占用时不影响 USB；配置更新使用快照克隆。
- **默认横屏 + USB**：接收端默认 `sensorLandscape`，首次安装默认走 USB；横屏下首页使用可滚动的双列布局。
- **版本**：Android 0.2.0（versionCode 2），APK 仍为预览调试签名。

## 验证

| 项目 | 结果 |
|---|---|
| MIX 2 / Android 15 | USB 自动连接 |
| HTTPS LAN | `https://192.168.1.110:17861` 打开面板；无 USB reverse 冷启动通过 |
| 证书固定 | 更换证书 → App 拒绝；恢复证书 → 重新进入面板 |
| 自动回退 | LAN→USB、USB→Wi‑Fi 双向通过 |
| LAN 鉴权 | 无 token 401 / 带 token 200 / `/api/network` 403 / cookie 通过 |
| `scripts/smoke.ps1` | 21/21 |
| `scripts/smoke-lan.ps1` | 5/5（HTTPS） |
| `e2e:pager` | 3 页等高、上下滑、hash 精确对齐、媒体/设置覆盖层、首页歌词/频谱预留 |
| Core xUnit | 59/59 |
| 桌面回归 | 场景 / a11y / PWA / 热重载通过 |

截图：[分页首页](shots/android-pager-home.png) · [分页监控](shots/android-pager-monitor.png) · [分页场景](shots/android-pager-scenes.png) · [媒体覆盖层](shots/android-media-overlay.png) · [设置覆盖层](shots/android-settings-overlay.png) · [USB 面板](shots/android-tls-usb.png) · [HTTPS 配对](shots/android-tls-pair.png) · [HTTPS Wi‑Fi](shots/android-tls-wifi.png) · [证书拒绝](shots/android-tls-pin-reject.png) · [USB 回退](shots/android-fallback-usb.png) · [Wi‑Fi 回退](shots/android-fallback-wifi.png)

后续 0.2.1 见 [RELEASE-ANDROID-0.2.1.md](RELEASE-ANDROID-0.2.1.md)。

## 已知限制

- WebView 的 `SslCertificate.getX509Certificate()` 需要 Android 10+；LAN HTTPS 适用于 Android 10+，更低版本仍可用 USB。
- 证书固定通过自签证书 + USB 配对，尚无二维码；LAN-only 用户需从 `config.json` 复制 `networkToken`，证书指纹只能经 USB 获取。
- 尚未实现 mDNS 发现、多电脑切换、前台服务/开机自启、正式签名与更新通道。
- TLS 关闭了 HTTP LAN 兼容；旧 0.1 App 需升级到 0.2 才能连 LAN。