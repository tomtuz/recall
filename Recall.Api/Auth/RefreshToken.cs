namespace Recall.Api.Auth;

public class RefreshToken
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public AppUser User { get; set; } = null!;
    public string TokenHash { get; set; } = "";
    public Guid FamilyId { get; set; } // one per login; rotation keeps the same family
    public DateTime ExpiresAt { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? RevokedAt { get; set; }
    public string? ReplacedByTokenHash { get; set; }

    /// <summary>"Chrome on Windows": the browser and system that logged in (Security
    /// page).</summary>
    public string? Device { get; set; }
}

/// <summary>A short, human device label from a User-Agent header; never the raw header.</summary>
public static class DeviceLabel
{
    public static string? From(string? ua)
    {
        if (string.IsNullOrWhiteSpace(ua))
            return null;
        string? browser =
            ua.Contains("Edg/") ? "Edge"
            : ua.Contains("OPR/") ? "Opera"
            : ua.Contains("Firefox/") ? "Firefox"
            : ua.Contains("Chrome/") ? "Chrome"
            : ua.Contains("Safari/") ? "Safari"
            : null;
        string? system =
            ua.Contains("Android") ? "Android"
            : ua.Contains("iPhone") ? "iPhone"
            : ua.Contains("iPad") ? "iPad"
            : ua.Contains("Windows") ? "Windows"
            : ua.Contains("Mac OS X") ? "Mac"
            : ua.Contains("Linux") ? "Linux"
            : null;
        if (ua.Contains("; wv)") && system == "Android")
            browser = "Recall app";
        return (browser, system) switch
        {
            (null, null) => null,
            (null, _) => system,
            (_, null) => browser,
            _ => $"{browser} on {system}",
        };
    }
}
