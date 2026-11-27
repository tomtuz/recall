using Microsoft.OpenApi.Models;

namespace Recall.Api.Swagger;

public static class SwaggerSetup
{
    private static readonly string[] ControllerOrder =
    [
        "Courses",
        "Topics",
        "Cards",
        "Study",
        "Auth",
    ];

    /// <summary>OpenAPI document with examples and the two auth schemes (bearer, refresh cookie).</summary>
    public static IServiceCollection AddRecallSwagger(this IServiceCollection services)
    {
        services.AddEndpointsApiExplorer();
        return services.AddSwaggerGen(c =>
        {
            c.SwaggerDoc("v1", new() { Title = "Recall API", Version = "v1" });
            // Operations follow the resource hierarchy instead of alphabetical controller names.
            c.OrderActionsBy(api =>
                Array
                    .IndexOf(ControllerOrder, api.ActionDescriptor.RouteValues["controller"])
                    .ToString("D2")
            );
            c.RequestBodyFilter<SwaggerRequestBodyFilter>();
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
    }
}
