using System.Security.Cryptography;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;

namespace Recall.Api.Auth;

/// <summary>Auth settings read once at startup and shared by services, middleware and endpoints.</summary>
public record AuthSettings(
    string JwtSecret,
    string JwtIssuer,
    bool CookieSecure,
    SameSiteMode CookieSameSite,
    string[] AllowedOrigins
);

public static class AuthSetup
{
    public static AuthSettings ReadAuthSettings(
        this WebApplicationBuilder builder,
        bool exportOpenApi
    )
    {
        var config = builder.Configuration;
        var isDevelopment = builder.Environment.IsDevelopment();

        // Development without Jwt:Secret signs with a random per-run key.
        var jwtSecret =
            (exportOpenApi ? Convert.ToBase64String(new byte[64]) : config["Jwt:Secret"])
            ?? (
                isDevelopment
                    ? Convert.ToBase64String(RandomNumberGenerator.GetBytes(64))
                    : throw new InvalidOperationException("Jwt:Secret is not configured.")
            );

        // Fail closed outside Development: an insecure refresh cookie would send the
        // rotating token over plain HTTP (export mode never touches cookies).
        var cookieSecure = config.GetValue<bool>("Auth:CookieSecure");
        if (!exportOpenApi && !isDevelopment && !cookieSecure)
            throw new InvalidOperationException(
                "Auth:CookieSecure must be enabled outside Development."
            );

        // SameSite=Lax is used for localhost and the planned same-origin Azure deployment.
        var cookieSameSite = config.GetValue<bool>("Auth:CookieSameSiteNone")
            ? SameSiteMode.None
            : SameSiteMode.Lax;

        return new AuthSettings(
            jwtSecret,
            config["Jwt:Issuer"] ?? "recall-api",
            cookieSecure,
            cookieSameSite,
            config.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? []
        );
    }

    /// <summary>JWT bearer authentication plus the services the auth endpoints use.</summary>
    public static IServiceCollection AddRecallAuth(
        this IServiceCollection services,
        AuthSettings settings
    )
    {
        services.AddSingleton(settings);
        services.AddSingleton<PasswordHasher>();
        services.AddSingleton(new JwtTokenService(settings.JwtSecret, settings.JwtIssuer));
        services
            .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddJwtBearer(options =>
            {
                // Keep raw claim names ("sub", "role") — no legacy URI mapping.
                options.MapInboundClaims = false;
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuer = true,
                    ValidateAudience = true,
                    ValidateLifetime = true,
                    ValidateIssuerSigningKey = true,
                    ValidAlgorithms = [SecurityAlgorithms.HmacSha256],
                    ValidIssuer = settings.JwtIssuer,
                    ValidAudience = settings.JwtIssuer,
                    IssuerSigningKey = new SymmetricSecurityKey(
                        Convert.FromBase64String(settings.JwtSecret)
                    ),
                };
            });
        services.AddAuthorization();
        return services;
    }
}
