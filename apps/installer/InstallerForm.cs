namespace AuraDeck.Installer;

/// <summary>Path, options and a log for the manual install.</summary>
internal sealed class InstallerForm : Form
{
    private readonly TextBox _path = new() { Text = Program.DefaultPath, Dock = DockStyle.Fill };
    private readonly CheckBox _shortcut = new() { Text = "创建桌面快捷方式", Checked = true, AutoSize = true };
    private readonly CheckBox _gesture = new() { Text = "安装手势识别模型（约 38 MB，可稍后重装）", AutoSize = true };
    private readonly CheckBox _launch = new() { Text = "安装完成后立即启动", Checked = true, AutoSize = true };
    private readonly Button _install = new() { Text = "安装", AutoSize = true, Padding = new Padding(18, 6, 18, 6) };
    private readonly TextBox _log = new()
    {
        Multiline = true,
        ReadOnly = true,
        ScrollBars = ScrollBars.Vertical,
        Dock = DockStyle.Fill,
        Height = 140,
    };

    public InstallerForm()
    {
        Text = "安装 AuraDeck";
        StartPosition = FormStartPosition.CenterScreen;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        MinimizeBox = false;
        ClientSize = new Size(560, 360);

        var layout = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            ColumnCount = 1,
            Padding = new Padding(16),
            RowCount = 5,
        };
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));

        var pathRow = new TableLayoutPanel { ColumnCount = 3, AutoSize = true, Dock = DockStyle.Fill };
        pathRow.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        pathRow.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        pathRow.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        var browse = new Button { Text = "浏览…", AutoSize = true };
        browse.Click += (_, _) => Browse();
        pathRow.Controls.Add(new Label { Text = "安装位置", AutoSize = true, Padding = new Padding(0, 6, 8, 0) }, 0, 0);
        pathRow.Controls.Add(_path, 1, 0);
        pathRow.Controls.Add(browse, 2, 0);

        var options = new FlowLayoutPanel { FlowDirection = FlowDirection.TopDown, AutoSize = true, Dock = DockStyle.Fill };
        options.Controls.Add(_shortcut);
        options.Controls.Add(_gesture);
        options.Controls.Add(_launch);

        _install.Click += async (_, _) => await InstallAsync();

        layout.Controls.Add(pathRow, 0, 0);
        layout.Controls.Add(options, 0, 1);
        layout.Controls.Add(_install, 0, 2);
        layout.Controls.Add(new Label { Text = "需要 .NET 10 运行时与 WebView2 运行时。", AutoSize = true, ForeColor = SystemColors.GrayText }, 0, 3);
        layout.Controls.Add(_log, 0, 4);
        Controls.Add(layout);
    }

    private void Browse()
    {
        using var dialog = new FolderBrowserDialog { SelectedPath = _path.Text, UseDescriptionForTitle = true, Description = "选择安装位置" };
        if (dialog.ShowDialog(this) == DialogResult.OK) _path.Text = dialog.SelectedPath;
    }

    private async Task InstallAsync()
    {
        var target = _path.Text.Trim();
        if (target.Length == 0)
        {
            Write("请先选择安装位置。");
            return;
        }

        _install.Enabled = false;
        try
        {
            Write($"安装到 {target} …");
            Directory.CreateDirectory(target);
            await Task.Run(() => Program.Extract("payload-core.zip", target, Write));
            if (_gesture.Checked) await Task.Run(() => Program.Extract("payload-gesture.zip", target, Write));

            var shell = Path.Combine(target, "AuraDeck.Shell.exe");
            if (!File.Exists(shell)) throw new InvalidOperationException("安装包内容不完整，缺少 AuraDeck.Shell.exe");

            if (_shortcut.Checked)
            {
                Program.CreateDesktopShortcut(shell, target, "AuraDeck 托盘壳：自动拉起 Agent 并打开面板");
                Write("已创建桌面快捷方式 AuraDeck.lnk");
            }

            Write("安装完成。");
            if (_launch.Checked) Program.Start(shell);
        }
        catch (Exception ex)
        {
            Write("安装失败：" + ex.Message);
        }
        finally
        {
            _install.Enabled = true;
        }
    }

    private void Write(string line) => _log.AppendText(line + Environment.NewLine);
}
