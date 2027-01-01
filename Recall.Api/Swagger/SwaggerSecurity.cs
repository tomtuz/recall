using Microsoft.OpenApi.Models;
using Swashbuckle.AspNetCore.SwaggerGen;

namespace Recall.Api.Swagger;

/// <summary>
/// Per-operation security (no global requirement): register/login are anonymous,
/// refresh/logout also accept the refresh cookie + CSRF header, public reads take
/// an optional bearer ({} = anonymous allowed), endpoints that answer 401 need one.
/// </summary>
public sealed class SwaggerSecurityOperationFilter : IOperationFilter
{
    public void Apply(OpenApiOperation operation, OperationFilterContext context)
    {
        operation.Security = context.ApiDescription.RelativePath switch
        {
            "api/v1/admin/access" or "api/v1/admin/access/{id}/password-link" =>
            [
                Requirement("Bearer"),
            ],
            "api/v1/auth/password-link" or "api/v1/auth/password-link/check" => [],
            "api/v1/auth/register" or "api/v1/auth/login" => [],
            "api/v1/media/{file}" =>
            [
                Requirement(),
                Requirement("Bearer"),
                Requirement("PictureCookie"),
            ],
            "api/v1/auth/refresh" => [Requirement(), Requirement("RefreshCookie", "CsrfHeader")],
            "api/v1/auth/logout" =>
            [
                Requirement("Bearer"),
                Requirement("RefreshCookie", "CsrfHeader"),
                Requirement(),
            ],
            _ when operation.Responses.ContainsKey("401") => [Requirement("Bearer")],
            _ => [Requirement(), Requirement("Bearer")],
        };
    }

    private static OpenApiSecurityRequirement Requirement(params string[] schemes)
    {
        var requirement = new OpenApiSecurityRequirement();
        foreach (var id in schemes)
            requirement[
                new OpenApiSecurityScheme
                {
                    Reference = new OpenApiReference
                    {
                        Type = ReferenceType.SecurityScheme,
                        Id = id,
                    },
                }
            ] = [];
        return requirement;
    }
}
