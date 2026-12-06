using System.Net;
using System.Text;

namespace AuraDeck.Shell;

/// <summary>
/// Offline error page rendered inside WebView2 when the agent cannot be reached.
/// Self-contained (no external URLs) with a retry button that posts back to the shell.
/// </summary>
internal static class ErrorPage
{
    private const string Template = """
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AuraDeck · 等待 Agent</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  html, body { height: 100%; }
  body {
    margin: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: radial-gradient(circle at 20% 10%, #1b2130 0%, #0b0d12 55%, #07080b 100%);
    color: #e8ecf4;
    font-family: "Segoe UI", "Microsoft YaHei UI", system-ui, sans-serif;
  }
  .card {
    width: min(580px, calc(100% - 48px));
    padding: 36px 36px 28px;
    border-radius: 18px;
    background: rgba(20, 24, 34, 0.88);
    border: 1px solid rgba(120, 150, 255, 0.16);
    box-shadow: 0 24px 70px rgba(0, 0, 0, 0.55);
  }
  .badge {
    display: inline-block;
    padding: 4px 10px;
    border-radius: 999px;
    background: rgba(94, 129, 255, 0.16);
    color: #9db4ff;
    font-size: 12px;
    letter-spacing: .12em;
  }
  h1 { margin: 18px 0 10px; font-size: 22px; font-weight: 600; }
  p { margin: 0 0 10px; color: #aab4c8; font-size: 14px; line-height: 1.7; }
  ul {
    margin: 16px 0 22px;
    padding: 14px 16px;
    list-style: none;
    border-radius: 12px;
    background: rgba(8, 10, 16, 0.65);
    border: 1px solid rgba(255, 255, 255, 0.06);
  }
  li { color: #93a0b8; font-size: 13px; line-height: 1.8; }
  code {
    font-family: "Cascadia Mono", Consolas, monospace;
    color: #cfe0ff;
    word-break: break-all;
  }
  .actions { display: flex; align-items: center; gap: 14px; }
  button {
    appearance: none;
    border: 0;
    cursor: pointer;
    padding: 11px 22px;
    border-radius: 10px;
    background: linear-gradient(180deg, #5e81ff, #4667e6);
    color: #ffffff;
    font-size: 14px;
    font-weight: 600;
    box-shadow: 0 8px 24px rgba(70, 103, 230, 0.35);
  }
  button:hover { filter: brightness(1.08); }
  button:disabled { opacity: .6; cursor: default; }
  .hint { color: #7f8aa1; font-size: 13px; }
  kbd {
    padding: 2px 7px;
    border-radius: 6px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    background: rgba(255, 255, 255, 0.06);
    font-family: inherit;
    font-size: 12px;
  }
  .foot { margin-top: 22px; color: #66718a; font-size: 12px; line-height: 1.7; }
</style>
</head>
<body>
  <main class="card">
    <span class="badge">AURADECK</span>
    <h1>面板暂时连不上</h1>
    <p>没有在 <code>__BASE_URL__</code> 收到 Agent 的响应。托盘 Shell 会尝试启动同目录的
      <code>AuraDeck.Agent.exe</code>（也可用环境变量 <code>AURADECK_AGENT</code> 指定），并最多等待 10 秒。</p>
    <ul>
      <li>Agent 路径：<code>__AGENT_PATH__</code></li>
      <li>当前状态：__STATUS__</li>
    </ul>
    <div class="actions">
      <button id="retry" type="button">重新连接</button>
      <span class="hint">或按 <kbd>F5</kbd> 重新尝试</span>
    </div>
    <p class="foot">如果 Agent 未安装或端口被占用，请检查 AuraDeck 的启动脚本。
      关闭窗口后会留在系统托盘，可从托盘菜单重新打开或退出。</p>
  </main>
<script>
  (function () {
    var button = document.getElementById('retry');

    function sendRetry() {
      try {
        if (window.chrome && window.chrome.webview) {
          window.chrome.webview.postMessage('retry');
          return true;
        }
      } catch (error) { }
      return false;
    }

    function retry() {
      if (button.disabled) {
        return;
      }
      if (!sendRetry()) {
        window.location.reload();
        return;
      }
      button.disabled = true;
      button.textContent = '正在连接…';
    }

    button.addEventListener('click', retry);
    document.addEventListener('keydown', function (event) {
      if (event.key === 'F5' || event.keyCode === 116) {
        event.preventDefault();
        retry();
      }
    });
  })();
</script>
</body>
</html>
""";

    public static string Build(string baseUrl, string status, string? agentPath)
    {
        var builder = new StringBuilder(Template.Length + 128);
        builder.Append(Template);
        builder.Replace("__BASE_URL__", Escape(baseUrl));
        builder.Replace("__AGENT_PATH__", Escape(agentPath ?? "（未找到 AuraDeck.Agent.exe）"));
        builder.Replace("__STATUS__", Escape(status));
        return builder.ToString();
    }

    private static string Escape(string value) => WebUtility.HtmlEncode(value);
}