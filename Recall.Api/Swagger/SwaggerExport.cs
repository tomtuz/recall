using Microsoft.AspNetCore.DataProtection;
using Microsoft.OpenApi;
using Microsoft.OpenApi.Extensions;
using Swashbuckle.AspNetCore.Swagger;

namespace Recall.Api.Swagger;

/// <summary>`--export-openapi &lt;dir&gt;` writes api-spec.json/yaml and exits without a database.</summary>
public static class SwaggerExport
{
    public static bool IsRequested(string[] args)
    {
        var requested = args.Length == 2 && args[0] == "--export-openapi";
        if (args.Contains("--export-openapi") && !requested)
            throw new ArgumentException("Usage: --export-openapi <output-directory>");
        return requested;
    }

    /// <summary>Export never uses persistent keys, including the key-ring warmup service.</summary>
    public static void UseEphemeralDataProtection(this IServiceCollection services)
    {
        services.AddDataProtection().UseEphemeralDataProtectionProvider();
        var keyWarmup = services.FirstOrDefault(service =>
            service.ServiceType == typeof(IHostedService)
            && service.ImplementationType?.Name == "DataProtectionHostedService"
        );
        if (keyWarmup is not null)
            services.Remove(keyWarmup);
    }

    public static async Task WriteAsync(WebApplication app, string directory)
    {
        // Starting initializes endpoint discovery; no database work runs in export mode.
        app.Urls.Clear();
        app.Urls.Add("http://127.0.0.1:0");
        await app.StartAsync();
        try
        {
            var document = app.Services.GetRequiredService<ISwaggerProvider>().GetSwagger("v1");
            Directory.CreateDirectory(directory);
            await File.WriteAllTextAsync(
                Path.Combine(directory, "api-spec.json"),
                document.Serialize(OpenApiSpecVersion.OpenApi3_0, OpenApiFormat.Json)
            );
            await File.WriteAllTextAsync(
                Path.Combine(directory, "api-spec.yaml"),
                document.Serialize(OpenApiSpecVersion.OpenApi3_0, OpenApiFormat.Yaml)
            );
        }
        finally
        {
            await app.StopAsync();
            await app.DisposeAsync();
        }
    }
}
