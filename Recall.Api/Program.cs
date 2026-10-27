using System.Security.Claims;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using Npgsql;
using Recall.Api;
using Recall.Api.Auth;

var exportOpenApi = args.Length == 2 && args[0] == "--export-openapi";
if (args.Contains("--export-openapi") && !exportOpenApi)
    throw new ArgumentException("Usage: --export-openapi <output-directory>");
var builder = WebApplication.CreateBuilder(exportOpenApi ? [] : args);
builder.Services.AddDbContext<RecallDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("Default"))
);
builder.Services.AddSingleton<PasswordHasher>();

// JWT bearer authentication; Development without Jwt:Secret signs with a random per-run key.
var jwtSecret =
    (exportOpenApi ? Convert.ToBase64String(new byte[64]) : builder.Configuration["Jwt:Secret"])
    ?? (
        builder.Environment.IsDevelopment()
            ? Convert.ToBase64String(
                System.Security.Cryptography.RandomNumberGenerator.GetBytes(64)
            )
            : throw new InvalidOperationException("Jwt:Secret is not configured.")
    );
var jwtIssuer = builder.Configuration["Jwt:Issuer"] ?? "recall-api";

// SameSite=Lax is used for localhost and the planned same-origin Azure deployment.
var cookieSameSite = builder.Configuration.GetValue<bool>("Auth:CookieSameSiteNone")
    ? SameSiteMode.None
    : SameSiteMode.Lax;
var cookieSecure = builder.Configuration.GetValue<bool>("Auth:CookieSecure");

// Fail closed outside Development: an insecure refresh cookie would send the
// rotating token over plain HTTP (export mode never touches cookies).
if (!exportOpenApi && !builder.Environment.IsDevelopment() && !cookieSecure)
    throw new InvalidOperationException("Auth:CookieSecure must be enabled outside Development.");
var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
var rateLimitEnabled = builder.Configuration.GetValue("RateLimiting:Enabled", true);
var authPermitLimit = Math.Max(
    1,
    builder.Configuration.GetValue("RateLimiting:AuthPermitLimit", 30)
);
var authWindowSeconds = Math.Max(
    1,
    builder.Configuration.GetValue("RateLimiting:AuthWindowSeconds", 60)
);
builder.Services.AddCors(options =>
    options.AddPolicy(
        "spa",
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
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (context, token) =>
    {
        // Round up: a 0.4 s remainder must not tell the client to retry immediately.
        if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
            context.HttpContext.Response.Headers.RetryAfter = Math.Max(
                    1,
                    (int)Math.Ceiling(retryAfter.TotalSeconds)
                )
                .ToString();
        await context.HttpContext.Response.WriteAsJsonAsync(
            new ErrorResponse([
                new ErrorDetail("RATE_LIMITED", "Too many requests. Try again later."),
            ]),
            token
        );
    };
    options.AddPolicy(
        "auth",
        httpContext =>
            rateLimitEnabled
                ? RateLimitPartition.GetFixedWindowLimiter(
                    partitionKey: httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                    factory: _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = authPermitLimit,
                        Window = TimeSpan.FromSeconds(authWindowSeconds),
                        QueueLimit = 0,
                        AutoReplenishment = true,
                    }
                )
                : RateLimitPartition.GetNoLimiter("disabled")
    );
});
builder.Services.AddSingleton(new JwtTokenService(jwtSecret, jwtIssuer));
builder
    .Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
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
            ValidIssuer = jwtIssuer,
            ValidAudience = jwtIssuer,
            IssuerSigningKey = new SymmetricSecurityKey(Convert.FromBase64String(jwtSecret)),
        };
    });
builder.Services.Configure<Microsoft.AspNetCore.Routing.RouteHandlerOptions>(options =>
    options.ThrowOnBadRequest = true
);
builder.Services.AddAuthorization();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new() { Title = "Recall API", Version = "v1" });
    c.SchemaFilter<SwaggerExampleSchemaFilter>();
    c.OperationFilter<SwaggerExampleOperationFilter>();
    // JWT bearer scheme so Swagger UI can call protected endpoints.
    c.AddSecurityDefinition(
        "Bearer",
        new OpenApiSecurityScheme
        {
            Type = SecuritySchemeType.Http,
            Scheme = "bearer",
            BearerFormat = "JWT",
            Description =
                "Access token from /api/v1/auth/login (paste without the 'Bearer ' prefix).",
        }
    );
    c.AddSecurityDefinition(
        SwaggerSecurityOperationFilter.RefreshCookie,
        new OpenApiSecurityScheme
        {
            Type = SecuritySchemeType.ApiKey,
            In = ParameterLocation.Cookie,
            Name = "recall_refresh",
            Description =
                "HttpOnly refresh-token cookie set by login/register/refresh (path /api/v1/auth).",
        }
    );
    // Per-operation requirements: anonymous auth endpoints, required or optional bearer elsewhere.
    c.OperationFilter<SwaggerSecurityOperationFilter>();
});

if (exportOpenApi)
{
    builder.Services.AddDataProtection().UseEphemeralDataProtectionProvider();
    // Export never uses persistent keys, including the key-ring warmup service.
    var keyWarmup = builder.Services.FirstOrDefault(service =>
        service.ServiceType == typeof(IHostedService)
        && service.ImplementationType?.Name == "DataProtectionHostedService"
    );
    if (keyWarmup is not null)
        builder.Services.Remove(keyWarmup);
}

var app = builder.Build();

// Every response, errors included: browsers must never sniff JSON as HTML (OWASP REST).
app.Use(
    (context, next) =>
    {
        context.Response.OnStarting(() =>
        {
            context.Response.Headers.XContentTypeOptions = "nosniff";
            return Task.CompletedTask;
        });
        return next(context);
    }
);

// Sanitized error for unexpected failures: mapped exceptions become 4xx,
// everything else 500 with no stack trace.
app.UseExceptionHandler(errorApp =>
    errorApp.Run(async context =>
    {
        var exception = context.Features.Get<IExceptionHandlerFeature>()?.Error;
        var (status, code, message) = exception switch
        {
            // Malformed request bodies / query values: client error, not a server fault.
            BadHttpRequestException bad => (
                bad.StatusCode,
                "BAD_REQUEST",
                "The request is invalid."
            ),
            DbUpdateException { InnerException: PostgresException { SqlState: "23505" } } => (
                StatusCodes.Status409Conflict,
                "CONFLICT",
                "A record with the same unique value already exists."
            ),
            PostgresException { SqlState: "23505" } => (
                StatusCodes.Status409Conflict,
                "CONFLICT",
                "A record with the same unique value already exists."
            ),
            // A child row appeared between the parent-empty check and the delete.
            DbUpdateException { InnerException: PostgresException { SqlState: "23503" } } => (
                StatusCodes.Status409Conflict,
                "CONFLICT",
                "Related resources changed. Reload and try again."
            ),
            PostgresException { SqlState: "23503" } => (
                StatusCodes.Status409Conflict,
                "CONFLICT",
                "Related resources changed. Reload and try again."
            ),
            // The row was changed or deleted by someone else between load and save.
            DbUpdateConcurrencyException => (
                StatusCodes.Status409Conflict,
                "CONFLICT",
                "The resource changed or was deleted. Reload and try again."
            ),
            // Valid JSON containing NUL is rejected by PostgreSQL text columns.
            DbUpdateException { InnerException: PostgresException { SqlState: "22021" } } => (
                StatusCodes.Status400BadRequest,
                "VALIDATION_ERROR",
                "Text contains a character the database cannot accept."
            ),
            PostgresException { SqlState: "22021" } => (
                StatusCodes.Status400BadRequest,
                "VALIDATION_ERROR",
                "Text contains a character the database cannot accept."
            ),
            _ => (
                StatusCodes.Status500InternalServerError,
                "SERVER_ERROR",
                "An unexpected error occurred."
            ),
        };
        context.Response.StatusCode = status;
        context.Response.ContentType = "application/json";
        await context.Response.WriteAsJsonAsync(
            new ErrorResponse([new ErrorDetail(code, message)])
        );
    })
);

// Same error envelope for bodiless 405/415/404 answers; UTF-8-only JSON bodies.
app.UseBodilessErrorEnvelope();
app.UseCors("spa");
app.UseUtf8JsonBodies();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

// RFC 9110: every 401 carries a WWW-Authenticate challenge. Handlers return the
// JSON error envelope themselves, so the header is added on the way out.
app.Use(
    async (context, next) =>
    {
        context.Response.OnStarting(() =>
        {
            if (
                context.Response.StatusCode == StatusCodes.Status401Unauthorized
                && !context.Response.Headers.ContainsKey("WWW-Authenticate")
            )
            {
                var presentedToken = context
                    .Request.Headers.Authorization.ToString()
                    .StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase);
                context.Response.Headers.WWWAuthenticate =
                    presentedToken && context.User.UserId() is null
                        ? "Bearer error=\"invalid_token\""
                        : "Bearer";
            }
            return Task.CompletedTask;
        });
        await next();
    }
);

// Auth-mutation origin gate: CORS restricts response *reading*, it cannot stop
// a simple cross-site POST from executing. Refresh rotation is a bodyless
// cookie POST, so reject browser-originated auth requests from untrusted
// origins. Originless clients (Postman, curl, the Python smoke suite), requests
// whose Origin matches the public Host, and explicitly allowed fallback SPA
// origins pass. A same-origin reverse proxy preserves the original Host when
// proxying to the API.
app.Use(
    async (context, next) =>
    {
        var path = context.Request.Path;
        // Method + prefix match (case-insensitive, trailing-slash tolerant): route
        // matching accepts variants like /auth/REFRESH/ that a suffix check misses.
        if (
            HttpMethods.IsPost(context.Request.Method)
            && path.StartsWithSegments("/api/v1/auth", StringComparison.OrdinalIgnoreCase)
        )
        {
            context.Response.Headers.CacheControl = "no-store";
            var origin = context.Request.Headers.Origin.ToString();
            var forwardedProto = context.Request.Headers["X-Forwarded-Proto"].ToString();
            var publicScheme =
                forwardedProto.Length > 0
                    ? forwardedProto.Split(',')[0].Trim()
                    : context.Request.Scheme;
            var isSameOrigin =
                Uri.TryCreate(origin, UriKind.Absolute, out var originUri)
                && string.Equals(originUri.Scheme, publicScheme, StringComparison.OrdinalIgnoreCase)
                && string.Equals(
                    originUri.Authority,
                    context.Request.Host.Value,
                    StringComparison.OrdinalIgnoreCase
                );
            if (
                origin.Length > 0
                && !isSameOrigin
                && !allowedOrigins.Contains(origin, StringComparer.Ordinal)
            )
            {
                context.Response.StatusCode = StatusCodes.Status403Forbidden;
                context.Response.ContentType = "application/json";
                await context.Response.WriteAsJsonAsync(
                    new ErrorResponse([
                        new ErrorDetail(
                            "FORBIDDEN_ORIGIN",
                            "Cross-site request origin is not allowed."
                        ),
                    ])
                );
                return;
            }
        }
        await next();
    }
);

// Apply migrations and seed demo data on startup (dev convenience).
// Demo accounts are only seeded in Development — never with a production DB.
if (!exportOpenApi)
{
    using var scope = app.Services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<RecallDbContext>();
    db.Database.Migrate();
    if (app.Environment.IsDevelopment())
        DbSeed.EnsureSeeded(db);
}

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

var api = app.MapGroup("/api/v1");
api.MapCoursesApi();
api.MapTopicsApi();
api.MapCardsApi();
api.MapStudyApi();
api.MapAuthApi(cookieSecure, cookieSameSite);

// Liveness + database check for the cloud host and deploy scripts; not part of the REST contract.
app.MapGet(
        "/health",
        async (RecallDbContext db) =>
            await db.Database.CanConnectAsync()
                ? Results.Ok(new { status = "ok" })
                : Results.Json(
                    new { status = "database unavailable" },
                    statusCode: StatusCodes.Status503ServiceUnavailable
                )
    )
    .ExcludeFromDescription();

if (exportOpenApi)
    await SwaggerExport.WriteAsync(app, args[1]);
else
    app.Run();

public partial class Program { }
