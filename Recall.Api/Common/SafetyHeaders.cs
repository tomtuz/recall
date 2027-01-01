using Microsoft.AspNetCore.StaticFiles;

namespace Recall.Api.Common;

/// <summary>Headers that tell the browser what the page may do, and how long files may be kept.
/// The web server in front adds Strict-Transport-Security.</summary>
public static class SafetyHeaders
{
    // Styles set by scripts need 'unsafe-inline'; the spell checker needs WebAssembly and a worker;
    // card videos play in the frames of these two hosts only.
    private const string Page =
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; "
        + "img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' data: blob:; "
        + "connect-src 'self'; worker-src 'self' blob:; "
        + "frame-src 'self' https://www.youtube-nocookie.com https://player.vimeo.com; "
        + "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";

    /// <summary>Every response, errors included. OnStarting survives the exception handler's
    /// Response.Clear().</summary>
    public static void UseSafetyHeaders(this WebApplication app) =>
        app.Use(
            (context, next) =>
            {
                context.Response.OnStarting(() =>
                {
                    var headers = context.Response.Headers;
                    var path = context.Request.Path;
                    var logout =
                        HttpMethods.IsPost(context.Request.Method)
                        && path.StartsWithSegments("/api/v1/auth/logout");
                    // Evict old browser caches on logout, including pictures from builds before revalidation.
                    if (logout)
                    {
                        headers.CacheControl = "no-store";
                        headers["Clear-Site-Data"] = "\"cache\"";
                    }
                    headers.XContentTypeOptions = "nosniff"; // JSON is never read as HTML (OWASP REST)
                    headers.XFrameOptions = "SAMEORIGIN";
                    headers["Referrer-Policy"] = context
                        .GetEndpoint()
                        ?.Metadata.GetMetadata<Recovery.RecoveryPageAttribute>()
                        is null
                        ? "strict-origin-when-cross-origin"
                        : "no-referrer";
                    headers["Permissions-Policy"] =
                        "camera=(), geolocation=(), microphone=(), payment=(), usb=()";
                    // Swagger UI (Development only) runs inline scripts.
                    if (!context.Request.Path.StartsWithSegments("/swagger"))
                        headers.ContentSecurityPolicy = Page;
                    return Task.CompletedTask;
                });
                return next(context);
            }
        );

    /// <summary>Text files name their character set, else a browser may guess a wrong one.</summary>
    public static readonly FileExtensionContentTypeProvider FileTypes = new()
    {
        Mappings = { [".txt"] = "text/plain; charset=utf-8" },
    };

    /// <summary>Files under /assets carry a hash of their content in the name, so they never change.
    /// Everything else, the page first, is asked for again and answered 304 when it is the same.</summary>
    public static void CacheTime(StaticFileResponseContext file) =>
        file.Context.Response.Headers.CacheControl = file.Context.Request.Path.StartsWithSegments(
            "/assets"
        )
            ? "public, max-age=31536000, immutable"
            : "no-cache";
}
