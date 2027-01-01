using System.Text.Json.Serialization;

namespace Recall.Api.Account;

public record ProfileDto(
    int Id,
    string Email,
    string DisplayName,
    string Role,
    DateTime CreatedAt,
    int CourseCount,
    bool TwoFactorEnabled,
    string? Icon
);

public record ProfileUpdateRequest(string? DisplayName, string? Icon = null);

/// <summary>A body without the field is refused: silence is never a permission, nor a
/// refusal.</summary>
public record DiagnosticsChoiceDto([property: JsonRequired] bool Share);
