# 本地语音命令

AuraDeck 使用 Windows 自带的 **System.Speech** 离线识别器；音频只在电脑本机处理，不上传、不保存。默认关闭，在工作台「语音命令（本地）」开关启用。

## 支持的命令

| 意图 | 中文示例 | 英文示例 |
|---|---|---|
| 播放 / 暂停 | 播放、暂停 | play、pause |
| 下一首 | 下一首、下一曲 | next track |
| 上一首 | 上一首、上一曲 | previous track |
| 翻页 | 主页、监控、音乐、场景、工作台 | home、monitor、media、scenes、studio |
| 静音 | 静音 / 取消静音 | mute / unmute |
| 音量 | 音量大 / 音量小 | volume up / down |
| 退出场景 | 退出场景 | leave scene |

未匹配的短语被忽略；面板通过 SSE `voice` 事件执行映射后的动作，不执行任意命令或文本。

## 状态

- `GET /api/voice`：`{enabled,running,available,culture,recognizers,lastText,error}`。
- `POST /api/voice/start` / `/stop`：开启/关闭并持久化 `voiceEnabled`。
- 工作台开关会实时显示识别器语言与错误；Agent 重启时若 `voiceEnabled=true` 会自动恢复监听。

## 环境与排错

- 本机实测识别器：`zh-CN · MS-2052-80-DESK`。
- 没有识别器时，状态返回 `available:false`；在 Windows 设置 → 时间和语言 → 语音 中安装对应语言包。
- 麦克风被其他程序独占时启动会失败，错误写入 `status.error` 并在工作台显示。
- 关闭开关会调用 `RecognizeAsyncCancel` 并释放引擎，麦克风立即停止。