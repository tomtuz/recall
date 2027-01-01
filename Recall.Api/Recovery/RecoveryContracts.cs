namespace Recall.Api.Recovery;

// Classes, not records: a record would print passwords and tokens in diagnostics.

public sealed class PasswordResetRequest
{
    public string? Token { get; init; }
    public string? NewPassword { get; init; }
    public string? ConfirmPassword { get; init; }
    public string? TotpCode { get; init; }
}

public sealed class PasswordLinkCheckRequest
{
    public string? Token { get; init; }
}
