using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;

namespace AuraDeck.Agent;

/// <summary>
/// Self-signed TLS certificate for the LAN listener. The phone pins its SHA-256
/// fingerprint (received over USB), so a certificate from another machine is refused.
/// </summary>
internal static class LanCertificate
{
    public static X509Certificate2 LoadOrCreate(string dataDir)
    {
        Directory.CreateDirectory(dataDir);
        var path = Path.Combine(dataDir, "lan-cert.pfx");
        if (File.Exists(path))
        {
            try
            {
                return X509CertificateLoader.LoadPkcs12FromFile(
                    path, null, X509KeyStorageFlags.UserKeySet | X509KeyStorageFlags.Exportable);
            }
            catch
            {
                try { File.Move(path, path + ".bad-" + DateTime.Now.ToString("yyyyMMdd-HHmmss"), overwrite: true); }
                catch { try { File.Delete(path); } catch { /* recreate below */ } }
            }
        }

        using var key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var request = new CertificateRequest($"CN=AuraDeck ({Environment.MachineName})", key, HashAlgorithmName.SHA256);
        request.CertificateExtensions.Add(new X509BasicConstraintsExtension(false, false, 0, false));
        request.CertificateExtensions.Add(new X509KeyUsageExtension(X509KeyUsageFlags.DigitalSignature, false));
        request.CertificateExtensions.Add(new X509EnhancedKeyUsageExtension(
            [new Oid("1.3.6.1.5.5.7.3.1")], false));
        using var created = request.CreateSelfSigned(
            DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddYears(20));
        var temp = path + ".tmp";
        File.WriteAllBytes(temp, created.Export(X509ContentType.Pfx));
        File.Move(temp, path, overwrite: true);
        return X509CertificateLoader.LoadPkcs12FromFile(
            path, null, X509KeyStorageFlags.UserKeySet | X509KeyStorageFlags.Exportable);
    }

    public static string Fingerprint(X509Certificate2 certificate) =>
        Convert.ToHexString(SHA256.HashData(certificate.RawData)).ToLowerInvariant();

    public static bool PortAvailable(int port)
    {
        try
        {
            var probe = new TcpListener(IPAddress.Any, port);
            try { probe.Start(); }
            finally { probe.Stop(); }
            return true;
        }
        catch { return false; }
    }
}