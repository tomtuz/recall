using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Formatters;
using Microsoft.AspNetCore.Mvc.ModelBinding.Metadata;

namespace Recall.Api.Common;

public static class ControllerSetup
{
    /// <summary>MVC controllers, tuned so every bad request still gets the error envelope.</summary>
    public static IServiceCollection AddRecallControllers(this IServiceCollection services)
    {
        services
            .AddControllers(options =>
            {
                // JSON is application/json or a +json type (RFC 8259); text/json gets 415.
                options
                    .InputFormatters.OfType<SystemTextJsonInputFormatter>()
                    .Single()
                    .SupportedMediaTypes.Remove("text/json");
                // Request records are checked by Validation, with one message per field.
                options.SuppressImplicitRequiredAttributeForNonNullableReferenceTypes = true;
                options.ModelMetadataDetailsProviders.Add(new KeepEmptyQueryStrings());
                options.Filters.Add(new StrictBindingFilter());
            })
            // Explicit, so hosts with another entry assembly (test runner) still find the controllers.
            .AddApplicationPart(typeof(ControllerSetup).Assembly)
            .ConfigureApiBehaviorOptions(options =>
            {
                // Unbindable input (malformed JSON, "?page=abc") answers like any other 400.
                // The message names the bad parameter ("page") or "body", never the parser internals.
                options.InvalidModelStateResponseFactory = context =>
                {
                    var fields = context
                        .ModelState.Where(e => e.Value?.Errors.Count > 0)
                        .Select(e => e.Key.StartsWith('$') || e.Key is "" or "req" ? "body" : e.Key)
                        .Distinct()
                        .ToList();
                    var message =
                        fields.Count == 0
                            ? "The request is invalid."
                            : $"Invalid value for: {string.Join(", ", fields)}.";
                    return new BadRequestObjectResult(
                        new ErrorResponse([new ErrorDetail("BAD_REQUEST", message)])
                    );
                };
                // Bodiless 4xx (415, 404) are filled in by UseBodilessErrorEnvelope.
                options.SuppressMapClientErrors = true;
            });
        return services;
    }

    /// <summary>"?visibility=" stays "" (a validation error) instead of MVC's default null.</summary>
    private sealed class KeepEmptyQueryStrings : IDisplayMetadataProvider
    {
        public void CreateDisplayMetadata(DisplayMetadataProviderContext context) =>
            context.DisplayMetadata.ConvertEmptyStringToNull = false;
    }
}
