using System.Net;

namespace Recall.Api.Faults;

public static class VisitWatch
{
    /// <summary>After each answer, for the receiver's watch over automated traffic. It only
    /// watches: no budget changes.</summary>
    public static void UseVisitWatch(this WebApplication app)
    {
        var reports = app.Services.GetRequiredService<FaultReports>();
        if (!reports.On)
            return;
        app.Use(
            async (http, next) =>
            {
                http.Response.OnCompleted(() =>
                {
                    if (http.Connection.RemoteIpAddress is { } address)
                        reports.Watch(Seen(http, address));
                    return Task.CompletedTask;
                });
                await next();
            }
        );
    }

    private static FaultReports.Visit Seen(HttpContext http, IPAddress address)
    {
        var headers = http.Request.Headers;
        string? Hint(string name) =>
            headers[name].ToString() is { Length: > 0 and <= 40 } value ? value : null;
        var browser = headers.UserAgent.ToString();
        // A token that is not valid says nothing about who it is: unknown, never "a guest".
        bool? signedIn =
            http.User.Identity?.IsAuthenticated == true ? true
            : headers.ContainsKey("Authorization") || headers.ContainsKey("Cookie") ? null
            : false;
        return new(
            ShortAddress.Of(address),
            http.Response.StatusCode,
            Route(http.Request),
            browser[..Math.Min(browser.Length, 400)],
            headers.ContainsKey("Accept"),
            Hint("Sec-CH-UA-Platform"),
            Hint("Sec-Fetch-Mode"),
            Hint("Sec-Fetch-Dest"),
            signedIn
        );
    }

    private static string Route(HttpRequest request)
    {
        var path = request.Path;
        if (path.StartsWithSegments("/health"))
            return "health";
        if (!path.StartsWithSegments("/api"))
            return "static";
        if (path.StartsWithSegments("/api/v1/auth"))
            return "auth";
        if (path.StartsWithSegments("/api/v1/media"))
            return "media";
        if (path.Value!.EndsWith("/cards/import", StringComparison.OrdinalIgnoreCase))
            return "import";
        if (request.Query.ContainsKey("search"))
            return "search";
        return path.Value.Contains("/cards", StringComparison.OrdinalIgnoreCase)
            ? "cards"
            : "other";
    }
}
