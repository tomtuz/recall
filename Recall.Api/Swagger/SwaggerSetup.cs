using Microsoft.OpenApi.Models;
using Recall.Api.Auth;

namespace Recall.Api.Swagger;

public static class SwaggerSetup
{
    /// <summary>OpenAPI document with examples, limits per field and the ways to sign in.</summary>
    public static IServiceCollection AddRecallSwagger(this IServiceCollection services)
    {
        services.AddEndpointsApiExplorer();
        return services.AddSwaggerGen(c =>
        {
            c.SwaggerDoc("v1", new() { Title = "Recall API", Version = "v1" });
            c.SchemaFilter<SwaggerExampleSchemaFilter>();
            c.OperationFilter<SwaggerRawBodyFilter>();
            c.OperationFilter<SwaggerExampleOperationFilter>();
            // Non-nullable reference types are documented as non-nullable; limits and enums per field.
            c.SupportNonNullableReferenceTypes();
            c.SchemaFilter<SwaggerContractSchemaFilter>();
            c.OperationFilter<SwaggerContractOperationFilter>();
            c.OperationFilter<SwaggerDocsOperationFilter>();
            c.RequestBodyFilter<SwaggerRequestBodyFilter>();
            c.OrderActionsBy(SwaggerDocsOperationFilter.OrderOf);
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
            // Browser session: HttpOnly refresh cookie, valid only together with the CSRF header.
            c.AddSecurityDefinition(
                "RefreshCookie",
                new OpenApiSecurityScheme
                {
                    Type = SecuritySchemeType.ApiKey,
                    In = ParameterLocation.Cookie,
                    Name = "recall_refresh",
                    Description =
                        "HttpOnly refresh token cookie (path /api/v1/auth), set by login/register/refresh.",
                }
            );
            c.AddSecurityDefinition(
                "PictureCookie",
                new OpenApiSecurityScheme
                {
                    Type = SecuritySchemeType.ApiKey,
                    In = ParameterLocation.Cookie,
                    Name = "recall_picture",
                    Description =
                        "HttpOnly image-read ticket for a live session. Does not authorize other operations.",
                }
            );
            c.AddSecurityDefinition(
                "CsrfHeader",
                new OpenApiSecurityScheme
                {
                    Type = SecuritySchemeType.ApiKey,
                    In = ParameterLocation.Header,
                    Name = CsrfTokenService.HeaderName,
                    Description =
                        "Signed double-submit token: must equal the recall_csrf cookie and match the session.",
                }
            );
            c.OperationFilter<SwaggerSecurityOperationFilter>();
        });
    }
}
