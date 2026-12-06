using System.Text.Json;
using AuraDeck.Core;

namespace AuraDeck.Agent;

public sealed class WeatherService(HttpClient http, ConfigStore config, ILogger<WeatherService> log)
{
    private WeatherSnapshot? _cached;
    private string _cacheKey = "";
    private long _fetchedAt;
    private readonly SemaphoreSlim _gate = new(1, 1);

    public WeatherSnapshot? Cached => _cached;

    public async Task<WeatherSnapshot?> GetAsync(CancellationToken ct)
    {
        var weather = config.Get().Weather;
        var key = $"{weather.Lat:F4},{weather.Lon:F4}";
        if (_cached is not null && key == _cacheKey && Environment.TickCount64 - _fetchedAt < 15 * 60_000)
            return _cached;

        await _gate.WaitAsync(ct);
        try
        {
            if (_cached is not null && key == _cacheKey && Environment.TickCount64 - _fetchedAt < 15 * 60_000)
                return _cached;

            var url = "https://api.open-meteo.com/v1/forecast" +
                      $"?latitude={weather.Lat.ToString(System.Globalization.CultureInfo.InvariantCulture)}" +
                      $"&longitude={weather.Lon.ToString(System.Globalization.CultureInfo.InvariantCulture)}" +
                      "&current=temperature_2m,weather_code,wind_speed_10m&timezone=auto&forecast_days=1";
            using var response = await http.GetAsync(url, ct);
            if (!response.IsSuccessStatusCode)
            {
                log.LogDebug("weather: HTTP {Status}", (int)response.StatusCode);
                return _cached;
            }
            using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
            var current = doc.RootElement.GetProperty("current");
            var snap = new WeatherSnapshot(
                current.GetProperty("temperature_2m").GetDouble(),
                current.GetProperty("weather_code").GetInt32(),
                current.TryGetProperty("wind_speed_10m", out var wind) ? wind.GetDouble() : 0,
                DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                weather.City);
            _cached = snap;
            _cacheKey = key;
            _fetchedAt = Environment.TickCount64;
            return snap;
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception ex)
        {
            log.LogDebug("weather: {Msg}", ex.Message);
            return _cached;
        }
        finally { _gate.Release(); }
    }
}