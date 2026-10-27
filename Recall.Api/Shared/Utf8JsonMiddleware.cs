using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;

namespace Recall.Api;

/// <summary>
/// RFC 8259 section 8.1: JSON exchanged between systems must be UTF-8. A body that
/// declares another charset gets 415 before model binding, which would otherwise
/// throw on unknown names (500) or silently transcode utf-16 / latin-1.
/// </summary>
public static partial class Utf8JsonMiddleware
{
    [GeneratedRegex(
        @"(?:^|;)\s*charset\s*=\s*(?<value>""[^""]*""|[^;]*)",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant
    )]
    private static partial Regex CharsetParameter();

    public static IApplicationBuilder UseUtf8JsonBodies(this IApplicationBuilder app) =>
        app.Use(
            async (context, next) =>
            {
                var method = context.Request.Method;
                if (
                    (
                        HttpMethods.IsPost(method)
                        || HttpMethods.IsPut(method)
                        || HttpMethods.IsPatch(method)
                    ) && DeclaresNonUtf8Charset(context.Request.ContentType)
                )
                {
                    context.Response.StatusCode = StatusCodes.Status415UnsupportedMediaType;
                    await context.Response.WriteAsJsonAsync(
                        new ErrorResponse([
                            new ErrorDetail(
                                "UNSUPPORTED_MEDIA_TYPE",
                                "Request bodies must be UTF-8 encoded JSON."
                            ),
                        ])
                    );
                    return;
                }
                await next();
            }
        );

    /// <summary>
    /// True when the Content-Type names a charset other than plain <c>utf-8</c>.
    /// The JSON binder does not unquote charset values and also rejects aliases
    /// such as <c>utf8</c>, so those forms are unsupported here too.
    /// </summary>
    public static bool DeclaresNonUtf8Charset(string? contentType)
    {
        if (string.IsNullOrWhiteSpace(contentType))
            return false;
        var matches = CharsetParameter().Matches(contentType);
        if (matches.Count == 0)
            return false;
        return matches.Any(match =>
            !match.Groups["value"].Value.Trim().Equals("utf-8", StringComparison.OrdinalIgnoreCase)
        );
    }
}
