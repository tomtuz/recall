using Microsoft.AspNetCore.HttpOverrides;

namespace Recall.Api.Common;

/// <summary>
/// Client address and scheme behind one trusted reverse proxy.
/// Opt-in with Proxy:TrustForwardedHeaders: without a proxy in
/// front, a client could forge X-Forwarded-For and escape the per-IP limits.
/// </summary>
public static class ProxyHeaders
{
    public const string Setting = "Proxy:TrustForwardedHeaders";

    public static ForwardedHeadersOptions Options()
    {
        var options = new ForwardedHeadersOptions
        {
            ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto,
            // The proxy appends the real client address last; entries left of it are client input.
            ForwardLimit = 1,
        };
        // The proxy address is not fixed, and the container is reachable only through it.
        options.KnownIPNetworks.Clear();
        options.KnownProxies.Clear();
        return options;
    }

    public static void UseTrustedProxyHeaders(this WebApplication app)
    {
        if (app.Configuration.GetValue<bool>(Setting))
            app.UseForwardedHeaders(Options());
    }
}
