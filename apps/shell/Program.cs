namespace AuraDeck.Shell;

internal static class Program
{
    private const string SingleInstanceMutexName = @"Local\AuraDeck.Shell.SingleInstance";

    [STAThread]
    private static void Main()
    {
        using var mutex = new Mutex(initiallyOwned: true, SingleInstanceMutexName, out var isFirstInstance);
        if (!isFirstInstance)
        {
            // Another shell instance already owns the tray icon; just leave.
            return;
        }

        ApplicationConfiguration.Initialize();

        try
        {
            Application.Run(new ShellForm());
        }
        finally
        {
            try
            {
                mutex.ReleaseMutex();
            }
            catch (ApplicationException)
            {
                // Ownership was lost; nothing to release.
            }
        }
    }
}