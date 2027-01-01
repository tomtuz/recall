using System.Text.Json.Serialization;
using Recall.Api.Common;

namespace Recall.Api.Auth;

public record RegisterRequest(
    string Email,
    [property: JsonConverter(typeof(InputLimits.PasswordReader))] string Password,
    string DisplayName
);

public record LoginRequest(
    string Email,
    [property: JsonConverter(typeof(InputLimits.PasswordReader))] string Password,
    string? TotpCode = null
);

public record RefreshRequest(string RefreshToken);

public record UserDto(int Id, string Email, string DisplayName, string Role);

public record AuthResponse(string AccessToken, string RefreshToken, UserDto User, string CsrfToken);

public record SessionDto(
    Guid Id,
    DateTime StartedAt,
    DateTime LastRotatedAt,
    DateTime ExpiresAt,
    int Rotations,
    bool Active,
    bool Current,
    string? Device
);

public record TotpStatusDto(bool Enabled, bool Pending);

public record TotpSetupDto(string Secret, string OtpAuthUri, string QrCodeDataUri);

public record TotpCodeRequest(string Code);
