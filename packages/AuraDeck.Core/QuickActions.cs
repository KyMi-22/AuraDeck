namespace AuraDeck.Core;

/// <summary>One quick action tile; the id is the allowlist key the agent executes.</summary>
public sealed record QuickAction(string Id, string Label, string Icon, string Description);

/// <summary>
/// The fixed allowlist of home-panel quick actions. Requests only ever name an id
/// from this catalog; no command or path is accepted from the client.
/// </summary>
public static class QuickActions
{
    public static readonly IReadOnlyList<QuickAction> Catalog =
    [
        new("mute", "静音切换", "volume-x", "切换系统主音量静音"),
        new("screenshot", "区域截图", "scan", "打开 Windows 截图工具"),
        new("terminal", "终端", "terminal", "打开 Windows Terminal 或 PowerShell"),
        new("explorer", "文件管理器", "folder", "打开文件资源管理器"),
        new("browser", "浏览器", "globe", "打开 Edge 或默认浏览器"),
        new("calculator", "计算器", "calculator", "打开计算器"),
        new("notepad", "记事本", "file-text", "打开记事本"),
        new("lock", "锁定", "lock", "锁定当前 Windows 会话"),
        new("taskmanager", "任务管理器", "activity", "打开任务管理器"),
        new("settings", "设置", "settings", "打开 Windows 设置"),
        new("downloads", "下载", "download", "打开下载文件夹"),
        new("clearmemory", "清理内存", "memory-stick", "清空备用列表与已修改页，回收可用内存（需要管理员授权）"),
    ];

    public static QuickAction? Find(string? id)
    {
        if (string.IsNullOrWhiteSpace(id)) return null;
        return Catalog.FirstOrDefault(action => action.Id.Equals(id.Trim(), StringComparison.OrdinalIgnoreCase));
    }
}