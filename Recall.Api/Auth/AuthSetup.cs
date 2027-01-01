using System.Security.Cryptography;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;
using Recall.Api.Pictures;

namespace Recall.Api.Auth;

/// <summary>Auth settings read once at startup and shared by services, middleware and
/// endpoints.</summary>
public record AuthSettings(
    string JwtSecret,
    string JwtIssuer,
    bool CookieSecure,
    SameSiteMode CookieSameSite,
    string[] AllowedOrigins,
    bool RateLimited,
    SignUp SignUp
);

public static class AuthSetup
{
    public static AuthSettings ReadAuthSettings(
        this WebApplicationBuilder builder,
        bool exportOpenApi
    )
    {
        var config = builder.Configuration;
        // Development without Jwt:Secret signs with a random per-run key.
        var jwtSecret = exportOpenApi ? Convert.ToBase64String(new byte[64]) : config["Jwt:Secret"];
        if (string.IsNullOrWhiteSpace(jwtSecret))
            jwtSecret = builder.Environment.IsDevelopment()
                ? Convert.ToBase64String(RandomNumberGenerator.GetBytes(64))
                : throw new InvalidOperationException("Jwt:Secret is not configured.");
        else
            ValidateJwtSecret(jwtSecret);

        // Fail closed outside Development: an insecure refresh cookie would send the
        // rotating token over plain HTTP (export mode never touches cookies).
        var cookieSecure = config.GetValue<bool>("Auth:CookieSecure");
        if (!exportOpenApi && !builder.Environment.IsDevelopment() && !cookieSecure)
            throw new InvalidOperationException(
                "Auth:CookieSecure must be enabled outside Development."
            );

        // SameSite=Lax for localhost and the same-origin server.
        // A split-origin deployment (not used) would need SameSite=None + Secure via env.
        var cookieSameSite = config.GetValue<bool>("Auth:CookieSameSiteNone")
            ? SameSiteMode.None
            : SameSiteMode.Lax;

        // Closed unless a setting opens it; appsettings.Development.json does.
        var signUp = new SignUp(config.GetValue("Auth:SignUpOpen", false));
        return new AuthSettings(
            jwtSecret,
            config["Jwt:Issuer"] ?? "recall-api",
            cookieSecure,
            cookieSameSite,
            config.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [],
            config.GetValue("RateLimiting:Enabled", true),
            signUp
        );
    }

    /// <summary>Ensures Jwt:Secret is valid Base64 with at least 32 bytes (256 bits) for HS256.</summary>
    public static void ValidateJwtSecret(string secret)
    {
        byte[] key;
        try
        {
            key = Convert.FromBase64String(secret);
        }
        catch (FormatException ex)
        {
            throw new InvalidOperationException(
                "Jwt:Secret must be valid Base64 encoding at least 32 random bytes.",
                ex
            );
        }
        if (key.Length < 32)
            throw new InvalidOperationException(
                "Jwt:Secret must be at least 32 bytes (256 bits) of Base64-encoded random data."
            );
    }

    /// <summary>JWT bearer authentication plus the services the auth endpoints use.</summary>
    public static IServiceCollection AddRecallAuth(
        this IServiceCollection services,
        AuthSettings settings
    )
    {
        services.AddSingleton<PasswordHasher>();
        services.AddSingleton(new JwtTokenService(settings.JwtSecret, settings.JwtIssuer));
        services.AddSingleton(new AttemptThrottle(10, TimeSpan.FromMinutes(15)));
        services.AddSingleton(new PictureTicket(settings.JwtSecret));
        services.AddSingleton(settings.SignUp);
        services.AddSingleton(
            new SessionCookies(
                CsrfTokenService.FromJwtSecret(settings.JwtSecret),
                settings.CookieSecure,
                settings.CookieSameSite
            )
        );
        services.AddScoped<LoginSessions>();
        services.AddSingleton(sp =>
            TotpVault.Configure(
                sp.GetRequiredService<IConfiguration>(),
                sp.GetRequiredService<IHostEnvironment>().IsDevelopment(),
                settings.JwtSecret
            )
        );
        // Role and user id travel inside the signed token.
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
                    // Only the algorithm the API signs with; HS384/HS512 over the same key are refused.
                    ValidAlgorithms = [SecurityAlgorithms.HmacSha256],
                    ValidIssuer = settings.JwtIssuer,
                    ValidAudience = settings.JwtIssuer,
                    IssuerSigningKey = new SymmetricSecurityKey(
                        Convert.FromBase64String(settings.JwtSecret)
                    ),
                    // Explicit tolerance for clock drift (library default is 5 minutes).
                    ClockSkew = TimeSpan.FromSeconds(30),
                };
                // Revocation: a valid signature is not enough, the login session (sid) must still be live.
                options.Events = new JwtBearerEvents
                {
                    OnTokenValidated = async context =>
                    {
                        var db =
                            context.HttpContext.RequestServices.GetRequiredService<RecallDbContext>();
                        if (
                            !await SessionGuard.IsLiveAsync(
                                db,
                                context.Principal!,
                                context.HttpContext.RequestAborted
                            )
                        )
                            context.Fail("The session of this access token has ended.");
                    },
                };
            });
        services.AddAuthorization();
        return services;
    }
}
