using System.Text;
using System.Text.Json.Serialization;
using System.Text.Json.Serialization.Metadata;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Formatters;
using Recall.Api.Courses;

namespace Recall.Api.Common;

public static class ControllerSetup
{
    /// <summary>MVC controllers, tuned so every bad request still gets the error
    /// envelope.</summary>
    public static IServiceCollection AddRecallControllers(this IServiceCollection services)
    {
        // Request bodies follow the OpenAPI schemas exactly: unknown properties and
        // numbers sent as strings are rejected (400), so `additionalProperties: false` holds.
        services.ConfigureHttpJsonOptions(options =>
        {
            var json = options.SerializerOptions;
            json.Converters.Add(new InputLimits.TextReader());
            json.UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow;
            json.NumberHandling = JsonNumberHandling.Strict;
            // One exception: older clients still send a course code. It is read and dropped.
            json.TypeInfoResolver = (
                json.TypeInfoResolver ?? new DefaultJsonTypeInfoResolver()
            ).WithAddedModifier(CourseCodes.IgnoreInRequests);
        });
        services
            .AddControllers(options =>
            {
                options.Conventions.Add(new JsonBodyRoutes());
                options.InputFormatters.Clear();
                options.InputFormatters.Add(new StrictJsonBody());
                // JSON is always sent as UTF-8, whatever Accept-Charset asks for.
                foreach (var output in options.OutputFormatters.OfType<TextOutputFormatter>())
                    output.SupportedEncodings.Remove(Encoding.Unicode);
                options.ModelBinderProviders.Insert(0, new StrictValueBinder.Provider());
                // Request records are checked by Validation, with one message per field.
                options.SuppressImplicitRequiredAttributeForNonNullableReferenceTypes = true;
            })
            // Explicit, so hosts with another entry assembly (test runner) still find the controllers.
            .AddApplicationPart(typeof(ControllerSetup).Assembly)
            .ConfigureApiBehaviorOptions(options =>
            {
                options.InvalidModelStateResponseFactory = context =>
                    context
                        .ModelState.Values.SelectMany(value => value.Errors)
                        .Select(error => error.Exception)
                        .OfType<BadHttpRequestException>()
                        .FirstOrDefault()
                        is { } refused
                        ? new StatusCodeResult(refused.StatusCode)
                        : ApiErrors.Create(400, "BAD_REQUEST", "The request is invalid.");
                // A 4xx without a body is filled in by the status-code pages.
                options.SuppressMapClientErrors = true;
            });
        return services;
    }

    /// <summary>Through a group, so that every route pattern starts with a slash like the
    /// others.</summary>
    public static void MapRecallControllers(this WebApplication app) =>
        app.MapGroup("/").MapControllers();
}
