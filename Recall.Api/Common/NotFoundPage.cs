namespace Recall.Api.Common;

/// <summary>A page for a person who opens an address that does not exist. Requests under /api get JSON,
/// scripts and missing files the bare status.</summary>
public static class NotFoundPage
{
    private static readonly string Html = Read();

    public static bool Fits(HttpContext http) =>
        http.Response.StatusCode == StatusCodes.Status404NotFound
        && (HttpMethods.IsGet(http.Request.Method) || HttpMethods.IsHead(http.Request.Method))
        && !http.Request.Path.StartsWithSegments("/api")
        && http.Request.Headers.Accept.ToString()
            .Contains("text/html", StringComparison.OrdinalIgnoreCase);

    public static Task WriteAsync(HttpContext http)
    {
        http.Response.Headers.CacheControl = "no-store";
        http.Response.ContentType = "text/html; charset=utf-8";
        return http.Response.WriteAsync(Html);
    }

    private static string Read()
    {
        using var file = typeof(NotFoundPage).Assembly.GetManifestResourceStream("not-found.html")!;
        using var reader = new StreamReader(file);
        return reader.ReadToEnd();
    }
}
