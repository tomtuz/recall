using System.Security.Claims;

namespace Recall.Api.Common;

/// <summary>The caller's identity from the claims of the access token ("sub" = user id,
/// "role").</summary>
public static class ClaimsPrincipalExtensions
{
    public static int? UserId(this ClaimsPrincipal user) =>
        int.TryParse(user.FindFirstValue("sub"), out var id) ? id : null;

    public static bool IsAdmin(this ClaimsPrincipal user) =>
        user.UserId() is not null && user.FindFirstValue("role") == "Administrator";
}
