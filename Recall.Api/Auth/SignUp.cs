using Microsoft.AspNetCore.Mvc;
using Recall.Api.Common;

namespace Recall.Api.Auth;

/// <summary>Whether new accounts can be made (setting Auth:SignUpOpen). Closed: register answers 403,
/// people who have an account still sign in, and GET /library tells the web client to hide the form.</summary>
public sealed record SignUp(bool Open)
{
    public static ObjectResult Refused() =>
        ApiErrors.Create(
            StatusCodes.Status403Forbidden,
            "SIGN_UP_CLOSED",
            "New accounts are closed for now. You can still sign in with an existing one."
        );
}
