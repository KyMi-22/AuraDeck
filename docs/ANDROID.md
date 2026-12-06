# AuraDeck Android 接收端

`apps/android` 是 AuraDeck 的 Android 原生壳（0.2.1，minSdk 24，compileSdk 35）。它不打包面板资源，而是用全屏 WebView 加载电脑端 Agent 的面板：桌面更新面板后，手机无需重新装 APK。

## 连接方式

| 方式 | 手机访问 | 电脑端准备 |
|---|---|---|
| USB | `http://127.0.0.1:17860` | 数据线 + USB 调试 + `adb reverse tcp:17860 tcp:17860` |
| Wi‑Fi | `https://<电脑IP>:17861/?token=…` | `scripts/run.ps1 -Lan`；HTTPS 自签证书，App 固定指纹 |

USB 回环免 token。Wi‑Fi 除 `/api/health` 外都要求 `networkToken`，并用 TLS。USB 回环专用的 `GET /api/network` 返回 token、HTTPS 端口、证书 SHA‑256 指纹与候选局域网地址。

App 的连接流程：

1. 默认 USB；`scripts/android.ps1` 自动建 reverse 并启动。
2. 返回键打开连接设置 → “从 USB 获取 Wi‑Fi 配对”，保存 token、`lanFingerprint` 与候选地址。
3. “通过 Wi‑Fi 连接”后按地址顺序逐个尝试；Wi‑Fi 网卡排在前面。
4. 之后可拔线冷启动；App 会自动连接已保存的 Wi‑Fi。
5. 自动回退：Wi‑Fi 失败时尝试 USB；USB 失败时尝试已配对的 Wi‑Fi，设置页会显示“已自动回退”。

## 构建与安装

需要 JDK 17+、Android SDK 35，`apps/android/local.properties` 指向本机 SDK。

```powershell
# 构建 APK + 安装 + 建立 USB reverse + 启动 App
powershell -ExecutionPolicy Bypass -File scripts/android.ps1 `
  -Serial <手机序列号> `
  -Adb "C:/Android/platform-tools/adb.exe"

# 只构建
cd apps/android
.\gradlew.bat assembleDebug
```

APK：`apps/android/app/build/outputs/apk/debug/app-debug.apk`；发布产物 `dist/AuraDeck-Android-0.2.1.apk`。

LAN：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/run.ps1 -Lan
# 手机首次：USB 接一次 → App 返回键 → 从 USB 获取 Wi-Fi 配对 → 通过 Wi-Fi 连接
```

Windows 防火墙需允许专用网络访问 17861。若已有回环模式的 Agent 在运行，先退出它，`-Lan` 才会生效。

## TLS 与证书固定

- Agent 首次 LAN 启动生成 `%APPDATA%/AuraDeck/lan-cert.pfx`（ECDSA P-256、自签、20 年有效）。
- 证书指纹通过 USB 回环的 `/api/network` 交给 App；LAN 上不暴露该接口。
- App 原生探测只信任这个指纹；WebView 的 SSL 错误仅在 URL host/port 匹配且证书指纹匹配时继续。App 直接写 Secure/HttpOnly cookie，token 不出现在 URL 或历史中。
- token 比较为固定时间；回环请求校验 Host 与 Origin，防止公网页面 CSRF/rebinding。
- 更换/删除证书会改变指纹，App 会拒绝连接，需要重新 USB 配对；Token 清空只影响 API 鉴权，证书指纹独立。
- WebView 的 `SslCertificate.getX509Certificate()` 需要 Android 10+；更低版本仍可用 USB。当前已在 Android 15 的 MIX 2 上验证。

## App 行为

- 全屏沉浸式 WebView，隐藏系统栏；首页 / 监控 / 场景是 3 个独立分页，页间保留真实间距，上/下滑切换；媒体纯享不占分页。
- 滑动带阻尼：拖动位移衰减、一次手势只走一页，拖动途中不显示下一页内容。
- 每页按横屏视口等高铺满；不显示页面名称、副标题、品牌口号或路线图，右侧导航只保留图标。
- 设置与媒体纯享都是独立全屏覆盖层：媒体通过点击首页媒体面板进入，设置通过右侧图标进入；关闭后回到原分页。
- 首页媒体区固定保留歌词 / 频谱位置，空闲时也显示占位，不因横屏压缩而消失。
- “面板打开时保持屏幕常亮”默认开启，可在设置页关闭。
- 原生壳只读桥接手机电量与充电状态，首页时钟卡右下角显示；桥接不暴露通讯录、定位、文件或其他设备数据。
- 外部链接交给系统浏览器，WebView 只停留在已配对的 Agent origin。
- 连接设置显示当前传输方式与版本，例如 `已连接 0.4.0 · Wi-Fi · 已自动回退`。
- 自动回退只发生在一次连接尝试中；如果两边都不可用，显示错误并回到设置页，不会无限重试。

## 安全边界

- Agent 默认只监听 `127.0.0.1`；LAN 必须显式 `-Lan`。
- LAN 上 HTTP 端口不开放；只有 HTTPS 17861，且要求 token。
- `/api/network` 只接受回环；LAN 访问返回 403。
- token 位于 `config.json` 的 `networkToken`；证书/私钥在 `lan-cert.pfx`，当前仅靠 Windows 用户目录权限保护，PFX 无密码。
- LAN-only 用户需要从 `config.json` 复制 token，并通过 USB 获取证书指纹；二维码配对尚未实现。
- USB 回环无 token，依赖本机 ADB 通道；能访问回环的恶意应用仍可能读取配对信息，后续用应用专属密钥解决。
- WebView 固定是“SSL 错误驱动”：若系统/企业根已信任该证书，正常握手不会触发指纹检查；家庭自签场景不受影响，后续原生代理可改为无条件 pin。
- 当前只保存一个电脑的证书指纹，不支持多电脑切换。
- `scripts/smoke-lan.ps1` 使用 `curl -k` 只验证 HTTPS/鉴权，不替代 App 的证书固定测试。

## 已验证

Mi MIX 2（`e2a00c89`，Android 15 / LineageOS）：

- USB：APK 安装后自动连上 `127.0.0.1:17860`。
- HTTPS Wi‑Fi：`https://192.168.1.110:17861` 加载面板；移除 USB reverse 冷启动仍为 Wi‑Fi。
- 证书固定：更换证书后 App 拒绝进入面板；恢复证书后重新连接成功，无需重新配对。
- 自动回退：LAN→USB、USB→Wi‑Fi 双向通过。
- LAN 鉴权：无 token 401 / 带 token 200 / LAN `/api/network` 403 / cookie 200。
- `scripts/smoke-lan.ps1` 5/5（HTTPS）；`scripts/smoke.ps1` 23/23（含 `/api/network` 与进程图标）。

相关截图：[分页首页](shots/android-pager-home.png) · [分页监控](shots/android-pager-monitor.png) · [分页场景](shots/android-pager-scenes.png) · [媒体覆盖层](shots/android-media-overlay.png) · [设置覆盖层](shots/android-settings-overlay.png) · [USB 面板](shots/android-tls-usb.png) · [HTTPS 配对](shots/android-tls-pair.png) · [HTTPS Wi‑Fi](shots/android-tls-wifi.png) · [证书拒绝](shots/android-tls-pin-reject.png) · [Wi‑Fi 回退](shots/android-fallback-wifi.png)。

## 下一阶段

- 二维码配对 + 证书指纹一体链接，避免 LAN-only 手动复制 token。
- mDNS/子网发现、多电脑列表。
- USB/Wi‑Fi 持续健康监控、前台服务、充电常亮策略。
- 正式签名、更新通道；如需支持 Android 9 及以下的 HTTPS WebView，改用原生 pinned 代理或应用专属证书方案。