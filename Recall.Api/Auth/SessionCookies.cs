using Recall.Api.Pictures;

namespace Recall.Api.Auth;

/// <summary>Refresh-token and CSRF cookies: one place for their flags.</summary>
public sealed class SessionCookies(CsrfTokenService csrf, bool secure, SameSiteMode sameSite)
{
    // Sets the HttpOnly refresh cookie plus the readable CSRF cookie; returns the CSRF token.
    public string Set(HttpContext http, string refreshToken, Guid sessionId, JwtTokenService jwt)
    {
        var expires = DateTimeOffset.UtcNow.Add(jwt.RefreshTokenLifetime);
        PictureAccess.Set(http, sessionId, expires, secure);
        http.Response.Cookies.Append(
            "recall_refresh",
            refreshToken,
            new CookieOptions
            {
                HttpOnly = true,
                Secure = secure,
                SameSite = sameSite,
                Expires = expires,
                Path = "/api/v1/auth",
            }
        );
        var csrfToken = csrf.Create(sessionId);
        http.Response.Cookies.Append(
            CsrfTokenService.CookieName,
            csrfToken,
            new CookieOptions
            {
                HttpOnly = false, // the SPA may read it; a cross-site page cannot
                Secure = secure,
                SameSite = sameSite,
                Expires = expires,
                Path = "/",
            }
        );
        return csrfToken;
    }

    public void Delete(HttpContext http)
    {
        PictureAccess.Clear(http);
        http.Response.Cookies.Delete("recall_refresh", new CookieOptions { Path = "/api/v1/auth" });
        http.Response.Cookies.Delete(CsrfTokenService.CookieName, new CookieOptions { Path = "/" });
    }

    public bool CsrfValid(HttpContext http, Guid sessionId) =>
        csrf.Validate(
            http.Request.Headers[CsrfTokenService.HeaderName].ToString(),
            http.Request.Cookies[CsrfTokenService.CookieName],
            sessionId
        );
}
