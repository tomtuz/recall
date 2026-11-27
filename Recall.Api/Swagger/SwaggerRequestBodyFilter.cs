using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.OpenApi.Models;
using Swashbuckle.AspNetCore.SwaggerGen;

namespace Recall.Api.Swagger;

/// <summary>
/// Request bodies as the API treats them: required unless the action allows an empty body
/// (refresh, logout), and documented as plain application/json.
/// </summary>
public sealed class SwaggerRequestBodyFilter : IRequestBodyFilter
{
    public void Apply(OpenApiRequestBody requestBody, RequestBodyFilterContext context)
    {
        var emptyBody = context.BodyParameterDescription?.BindingInfo?.EmptyBodyBehavior;
        requestBody.Required = emptyBody != EmptyBodyBehavior.Allow;
        requestBody.Content.Remove("application/*+json");
    }
}
