using Microsoft.AspNetCore.Mvc;

namespace Recall.Api.Auth;

/// <summary>Adds one response header to an error answer (Retry-After, WWW-Authenticate).</summary>
public sealed class HeaderResult : ObjectResult
{
    private readonly string name,
        header;

    public HeaderResult(ObjectResult inner, string name, string header)
        : base(inner.Value)
    {
        StatusCode = inner.StatusCode;
        this.name = name;
        this.header = header;
    }

    public override void OnFormatting(ActionContext context)
    {
        base.OnFormatting(context);
        context.HttpContext.Response.Headers[name] = header;
    }
}
