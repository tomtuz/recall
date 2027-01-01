namespace Recall.Api.Auth;

public class AppUser
{
    public int Id { get; set; }
    public string Email { get; set; } = "";
    public string DisplayName { get; set; } = "";
    public string Role { get; set; } = "Contributor"; // Guest is unauthenticated, never stored
    public string PasswordHash { get; set; } = "";
    public DateTime CreatedAt { get; set; }

    // Protected TOTP enrollment, pending until enabled.
    public string? TotpSecret { get; set; }
    public bool TotpEnabled { get; set; }
    public long? TotpLastStep { get; set; } // last accepted 30 s step: a code works only once

    /// <summary>Painted picture id (the SPA's icon set); null = the default bust.</summary>
    public string? Icon { get; set; }

    /// <summary>"Share diagnostics": the person's own choice, off until they switch it
    /// on.</summary>
    public bool ShareDiagnostics { get; set; }
}
