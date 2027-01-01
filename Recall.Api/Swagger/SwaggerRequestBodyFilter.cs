using System.Reflection;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Controllers;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.OpenApi.Models;
using Swashbuckle.AspNetCore.SwaggerGen;

namespace Recall.Api.Swagger;

/// <summary>
/// Request bodies as the API treats them: required unless the action allows an empty body
/// (refresh, logout).
/// </summary>
public sealed class SwaggerRequestBodyFilter : IRequestBodyFilter
{
    public void Apply(OpenApiRequestBody requestBody, RequestBodyFilterContext context)
    {
        if (
            context.BodyParameterDescription?.ParameterDescriptor
            is ControllerParameterDescriptor body
        )
            requestBody.Required = body.BindingInfo?.EmptyBodyBehavior != EmptyBodyBehavior.Allow;
    }
}

/// <summary>The action reads the body itself: any bytes of this media type. Another type is
/// refused with 415 while the route is chosen, before the action asks who is calling.</summary>
[AttributeUsage(AttributeTargets.Method)]
public sealed class RawBodyAttribute(string contentType) : ConsumesAttribute(contentType);

public sealed class SwaggerRawBodyFilter : IOperationFilter
{
    public void Apply(OpenApiOperation operation, OperationFilterContext context)
    {
        if (context.MethodInfo.GetCustomAttribute<RawBodyAttribute>() is not { } raw)
            return;
        operation.RequestBody = new OpenApiRequestBody
        {
            Required = true,
            Content =
            {
                [raw.ContentTypes[0]] = new OpenApiMediaType
                {
                    Schema = new OpenApiSchema { Type = "string", Format = "byte" },
                },
            },
        };
    }
}
