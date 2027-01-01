namespace Recall.Api.Common;

public static class BrowserSecurity
{
    public const string SpaCorsPolicy = "spa";

    /// <summary>The SPA's origins (Cors:AllowedOrigins) may call the API with cookies.</summary>
    public static IServiceCollection AddSpaCors(
        this IServiceCollection services,
        string[] allowedOrigins
    ) =>
        services.AddCors(options =>
            options.AddPolicy(
                SpaCorsPolicy,
                policy =>
                {
                    if (allowedOrigins.Length > 0)
                    {
                        policy
                            .WithOrigins(allowedOrigins)
                            .AllowAnyHeader()
                            .AllowAnyMethod()
                            .AllowCredentials();
                    }
                }
            )
        );
}
