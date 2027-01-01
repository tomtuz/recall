namespace Recall.Api.Recovery;

/// <summary>Answers around a secret link: they send no Referer (SafetyHeaders).</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class RecoveryPageAttribute : Attribute;

internal static class AccountPage
{
    public static Microsoft.AspNetCore.Mvc.IActionResult Open(HttpContext http)
    {
        http.Response.Headers.CacheControl = "no-store";
        var web = http
            .RequestServices.GetRequiredService<IWebHostEnvironment>()
            .WebRootFileProvider;
        var index = web.GetFileInfo("index.html");
        if (index.Exists && http.Request.Headers.Accept.ToString().Contains("text/html"))
            return new Microsoft.AspNetCore.Mvc.FileStreamResult(
                index.CreateReadStream(),
                "text/html; charset=utf-8"
            );
        return new Microsoft.AspNetCore.Mvc.NoContentResult();
    }
}
