# 手势控制（实验性 · 默认关闭）

AuraDeck 工作台 →「手势控制（实验）」使用本机摄像头 + MediaPipe Tasks Vision（本地 WASM）识别手部动作：挥手翻页、张开手掌播放/暂停、握拳静音。开关默认关闭，不写入配置；离开工作台或刷新后自动停止。

## 手势（按预览画面方向）

| 手势 | 判定（约） | 动作 |
|---|---|---|
| 左滑 | 食指尖在 500ms 内向画面左移动 ≥ 0.18 | 下一页，静默 |
| 右滑 | 食指尖在 500ms 内向画面右移动 ≥ 0.18 | 上一页，静默 |
| 张开手掌 | 4 指伸长保持 700ms | `POST /api/media/playpause` + 提示 |
| 握拳 | 4 指全部弯曲保持 700ms | 切换系统静音（`POST /api/volume?muted=`）+ 提示 |

预览是镜像的（自拍视角），判定使用摄像头原始坐标；轨迹逻辑已按镜像后的屏幕方向映射。

约束：滑动/手掌/握拳冷却 1200ms；挥手会清空手掌与握拳保持进度；600ms 无手则重置窗口，但保留冷却时间戳。握拳与手掌互斥，1–3 指的手型不触发任何保持动作。

参数集中在 `apps/panel/src/input/gesture-math.ts` 顶部：`SWIPE_WINDOW_MS`、`SWIPE_MIN_DELTA`、`SWIPE_COOLDOWN_MS`、`PALM_HOLD_MS`、`PALM_COOLDOWN_MS`、`FIST_HOLD_MS`、`FIST_COOLDOWN_MS`、`HAND_LOST_RESET_MS`、`PALM_MIN_EXTENDED`。

## 实现

- 入口：工作台语音命令下方的开关（`role="switch"`），运行中显示 160×120 镜像预览与「画面仅在本机处理」。
- `src/input/gesture.ts`：懒加载 `@mediapipe/tasks-vision`；`FilesetResolver.forVisionTasks('/mediapipe/wasm')`；`HandLandmarker` VIDEO 模式、单手、0.5 阈值；优先 GPU delegate，失败自动回退 CPU；`getUserMedia(640×480)`；每帧 `detectForVideo`。
- `src/input/gesture-math.ts`：纯函数式 `GestureTracker`，与 DOM/MediaPipe 解耦。
- 推理完全在浏览器进程内完成；视频帧不上传、不落盘、不经过 Agent。关闭开关立即停止摄像头轨道并释放模型。

## 本地资源

| 路径 | 内容 | 大小 |
|---|---|---|
| `apps/panel/public/mediapipe/wasm/` | MediaPipe WASM 运行时（internal / module，各含 .js + .wasm） | 约 30 MB |
| `apps/panel/public/models/hand_landmarker.task` | hand_landmarker float16 v1 | 约 7.8 MB |

`public/` 原样复制进 `dist/` 与 Agent 的 `wwwroot`；Agent 已为 `.task` / `.wasm` 添加 MIME 映射，离线可用。

## 错误提示

| 场景 | 提示 |
|---|---|
| 浏览器不支持 | 当前浏览器不支持摄像头手势，请使用 Edge 或 Chrome |
| 权限拒绝 | 摄像头权限被拒绝，请在浏览器允许后重试 |
| 无摄像头 | 未检测到可用摄像头 |
| 摄像头占用 | 摄像头被其他程序占用，请关闭后重试 |
| 模型/WASM 加载失败 | 手势模型或 WASM 运行时加载失败，请确认本地资源后重试 |

## 已知限制

- 需要安全上下文（`http://127.0.0.1:17860` / localhost）才能申请摄像头；首次开启需授权。
- 真实手部动作尚未在硬件摄像头上做端到端校准；已用 Chrome 假摄像头验证模型/WASM 加载、预览、状态与关闭清理（`pnpm e2e:gesture`），握拳/手掌/滑动识别由 13 条合成 landmarks 单测覆盖。
- 单手、单帧检测；弱光/快速挥手识别率下降，可在 `gesture-math.ts` 调整阈值。
- 不做唤醒、不保存录像、不在后台运行。