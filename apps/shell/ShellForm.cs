using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace AuraDeck.Shell;

/// <summary>
/// Single tray window hosting the AuraDeck panel. Closing hides to tray; only the
/// tray "退出" item really exits.
/// </summary>
internal sealed class ShellForm : Form
{
    private const string AppTitle = "AuraDeck";
    private const string PanelUrl = AgentController.BaseUrl + "/";
    private static readonly TimeSpan AgentStartTimeout = TimeSpan.FromSeconds(10);

    private readonly WebView2 _webView = new();
    private readonly NotifyIcon _tray = new();
    private readonly ContextMenuStrip _trayMenu = new();
    private readonly AgentController _agent = new();
    private readonly ToolStripMenuItem _openItem = new("打开面板");
    private readonly ToolStripMenuItem _reloadItem = new("重新加载");
    private readonly ToolStripMenuItem _startAgentItem = new("启动 Agent");
    private readonly ToolStripMenuItem _exitItem = new("退出");

    private bool _exitRequested;
    private bool _webViewReady;
    private bool _showingErrorPage;
    private bool _connecting;
    private bool _hideHintShown;
    private bool _resourcesDisposed;

    public ShellForm()
    {
        SuspendLayout();

        Text = AppTitle;
        Icon = SystemIcons.Application;
        MinimumSize = new Size(640, 480);
        RestoreSavedBounds();

        _webView.Dock = DockStyle.Fill;
        _webView.DefaultBackgroundColor = Color.White;
        _webView.AllowExternalDrop = false;
        Controls.Add(_webView);

        BuildTray();

        KeyPreview = true;
        KeyDown += OnFormKeyDown;
        Shown += OnShown;
        FormClosing += OnFormClosing;
        FormClosed += OnFormClosed;

        ResumeLayout(performLayout: true);
    }

    private static string SettingsFilePath => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
        "AuraDeck",
        "shell.json");

    private static string WebViewUserDataFolder => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "AuraDeck",
        "WebView2");

    #region tray

    private void BuildTray()
    {
        _trayMenu.Items.AddRange(new ToolStripItem[]
        {
            _openItem,
            _reloadItem,
            _startAgentItem,
            new ToolStripSeparator(),
            _exitItem,
        });

        _openItem.Click += (_, _) => ShowPanel();
        _reloadItem.Click += async (_, _) => await ReloadAsync();
        _startAgentItem.Click += async (_, _) => await StartAgentAsync();
        _exitItem.Click += (_, _) => ExitApplication();

        _tray.Text = AppTitle;
        _tray.Icon = SystemIcons.Application;
        _tray.ContextMenuStrip = _trayMenu;
        _tray.DoubleClick += (_, _) => ShowPanel();
        _tray.Visible = true;
    }

    private void ShowPanel()
    {
        if (_resourcesDisposed)
        {
            return;
        }

        if (WindowState == FormWindowState.Minimized)
        {
            WindowState = FormWindowState.Normal;
        }

        Show();
        Activate();
        BringToFront();
    }

    private void ShowTrayBalloon(string title, string text)
    {
        if (_resourcesDisposed || !_tray.Visible)
        {
            return;
        }

        _tray.BalloonTipTitle = title;
        _tray.BalloonTipText = text;
        _tray.ShowBalloonTip(3000);
    }

    #endregion

    #region lifecycle

    private async void OnShown(object? sender, EventArgs e)
    {
        // Shown fires again after Hide/Show; only initialize the browser once.
        Shown -= OnShown;

        try
        {
            await EnsureWebViewAsync();
            if (_webViewReady)
            {
                await ConnectAsync();
            }
        }
        catch (Exception ex)
        {
            ShowWebViewFailure(ex.Message);
        }
    }

    private async Task EnsureWebViewAsync()
    {
        if (_webViewReady || _webView.IsDisposed)
        {
            return;
        }

        Directory.CreateDirectory(WebViewUserDataFolder);
        var environment = await CoreWebView2Environment.CreateAsync(
            browserExecutableFolder: null,
            userDataFolder: WebViewUserDataFolder);
        await _webView.EnsureCoreWebView2Async(environment);

        var core = _webView.CoreWebView2;
        core.Settings.AreDefaultContextMenusEnabled = false;
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.AreBrowserAcceleratorKeysEnabled = true;
        core.WebMessageReceived += OnWebMessageReceived;

        _webViewReady = true;
    }

    private void ShowWebViewFailure(string message)
    {
        _webViewReady = false;
        if (IsDisposed || _resourcesDisposed)
        {
            return;
        }

        var label = new Label
        {
            Dock = DockStyle.Fill,
            TextAlign = ContentAlignment.MiddleCenter,
            BackColor = Color.FromArgb(11, 13, 18),
            ForeColor = Color.Gainsboro,
            Font = new Font("Segoe UI", 10F),
            Text = "内置浏览器（WebView2）初始化失败：\r\n" + message +
                   "\r\n\r\n请安装 Microsoft Edge WebView2 Runtime 后重启 AuraDeck。",
        };

        // WebView2 is an airspace-limited control; hide it so the label is visible.
        _webView.Visible = false;
        Controls.Add(label);
        label.BringToFront();
        ShowTrayBalloon(AppTitle, "WebView2 初始化失败，请安装 Microsoft Edge WebView2 Runtime。");
    }

    private void OnFormClosing(object? sender, FormClosingEventArgs e)
    {
        var forced = e.CloseReason is CloseReason.WindowsShutDown
            or CloseReason.TaskManagerClosing
            or CloseReason.ApplicationExitCall;

        if (_exitRequested || forced)
        {
            SaveBounds();
            return;
        }

        // Plain close (X / Alt+F4) hides to the tray instead of quitting.
        e.Cancel = true;
        SaveBounds();
        Hide();

        if (!_hideHintShown)
        {
            _hideHintShown = true;
            ShowTrayBalloon(AppTitle, "已隐藏到系统托盘，双击图标可重新打开面板。");
        }
    }

    private void OnFormClosed(object? sender, FormClosedEventArgs e)
    {
        DisposeResources();
        base.OnFormClosed(e);
    }

    private void ExitApplication()
    {
        _exitRequested = true;
        SaveBounds();
        Close();
    }

    private void DisposeResources()
    {
        if (_resourcesDisposed)
        {
            return;
        }

        _resourcesDisposed = true;

        _tray.Visible = false;
        _tray.ContextMenuStrip = null;
        _tray.Dispose();
        _trayMenu.Dispose();

        try
        {
            _webView.CoreWebView2?.Stop();
        }
        catch (Exception)
        {
            // The browser process may already be gone.
        }

        _webView.Dispose();
        _agent.Dispose();
    }

    #endregion

    #region panel navigation

    private async Task ConnectAsync()
    {
        if (_connecting || _resourcesDisposed)
        {
            return;
        }

        _connecting = true;
        try
        {
            var healthy = await _agent.EnsureRunningAsync(AgentStartTimeout);
            if (IsDisposed || _resourcesDisposed)
            {
                return;
            }

            if (healthy)
            {
                _showingErrorPage = false;
                _webView.CoreWebView2?.Navigate(PanelUrl);
            }
            else
            {
                ShowErrorPage();
            }
        }
        catch (Exception)
        {
            ShowErrorPage();
        }
        finally
        {
            _connecting = false;
        }
    }

    private void ShowErrorPage()
    {
        if (!_webViewReady || _webView.CoreWebView2 is null || _resourcesDisposed)
        {
            return;
        }

        _showingErrorPage = true;
        try
        {
            var html = ErrorPage.Build(
                AgentController.BaseUrl,
                _agent.LastStatus,
                _agent.ResolveAgentPath());
            _webView.CoreWebView2.NavigateToString(html);
        }
        catch (Exception)
        {
            // WebView2 is shutting down; the tray menu still works.
        }
    }

    private async Task ReloadAsync()
    {
        if (_resourcesDisposed || !_webViewReady)
        {
            return;
        }

        try
        {
            if (!_showingErrorPage && await _agent.IsHealthyAsync())
            {
                _webView.CoreWebView2?.Reload();
                return;
            }

            await ConnectAsync();
        }
        catch (Exception)
        {
            ShowErrorPage();
        }
    }

    private async Task StartAgentAsync()
    {
        if (_resourcesDisposed)
        {
            return;
        }

        try
        {
            if (await _agent.IsHealthyAsync())
            {
                ShowPanel();
                await ReloadAsync();
                return;
            }

            if (!_agent.TryStartAgent(out var detail))
            {
                ShowPanel();
                ShowErrorPage();
                ShowTrayBalloon(AppTitle, detail);
                return;
            }

            ShowTrayBalloon(AppTitle, detail);
            await ConnectAsync();
        }
        catch (Exception ex)
        {
            ShowTrayBalloon(AppTitle, "启动 Agent 失败：" + ex.Message);
        }
    }

    private async void OnWebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        try
        {
            var message = e.TryGetWebMessageAsString();
            if (!string.Equals(message, "retry", StringComparison.OrdinalIgnoreCase))
            {
                return;
            }

            // The error page disables its button until this method navigates away
            // or re-renders the page, so a duplicate message can be ignored safely.
            if (!_connecting)
            {
                await ConnectAsync();
            }
        }
        catch (Exception)
        {
            // Non-string messages and disposal races are irrelevant here.
        }
    }

    private async void OnFormKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode != Keys.F5)
        {
            return;
        }

        e.Handled = true;
        e.SuppressKeyPress = true;
        await ReloadAsync();
    }

    #endregion

    #region window placement

    private void RestoreSavedBounds()
    {
        var settings = ShellSettings.Load(SettingsFilePath);
        if (settings is null || settings.Width < 200 || settings.Height < 200)
        {
            var primary = Screen.PrimaryScreen;
            var area = primary is null ? new Rectangle(0, 0, 1280, 800) : primary.WorkingArea;
            StartPosition = FormStartPosition.CenterScreen;
            Size = new Size(Math.Min(1280, area.Width), Math.Min(800, area.Height));
            return;
        }

        StartPosition = FormStartPosition.Manual;
        Bounds = ClampToWorkingArea(settings.ToBounds());

        if (settings.Maximized)
        {
            WindowState = FormWindowState.Maximized;
        }
    }

    private void SaveBounds()
    {
        try
        {
            var bounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            if (bounds.Width < 200 || bounds.Height < 200)
            {
                return;
            }

            var settings = new ShellSettings
            {
                X = bounds.X,
                Y = bounds.Y,
                Width = bounds.Width,
                Height = bounds.Height,
                Maximized = WindowState == FormWindowState.Maximized,
            };
            settings.Save(SettingsFilePath);
        }
        catch (Exception)
        {
            // Placement persistence must never break shutdown/hide.
        }
    }

    /// <summary>Keeps the restored window fully inside a visible monitor's working area.</summary>
    private static Rectangle ClampToWorkingArea(Rectangle bounds)
    {
        var width = Math.Max(bounds.Width, 640);
        var height = Math.Max(bounds.Height, 480);

        // FromRectangle never picks nothing: off-screen points snap to the nearest screen.
        var area = Screen.FromRectangle(new Rectangle(bounds.X, bounds.Y, width, height)).WorkingArea;

        width = Math.Min(width, area.Width);
        height = Math.Min(height, area.Height);
        var x = Math.Clamp(bounds.X, area.Left, area.Right - width);
        var y = Math.Clamp(bounds.Y, area.Top, area.Bottom - height);
        return new Rectangle(x, y, width, height);
    }

    #endregion
}