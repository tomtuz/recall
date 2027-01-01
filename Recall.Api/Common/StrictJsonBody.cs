using System.Text.Json;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc.ApiExplorer;
using Microsoft.AspNetCore.Mvc.Formatters;

namespace Recall.Api.Common;

/// <summary>
/// Reads every JSON body with the strict options of the API. A wrong body throws, so the
/// exception envelope answers with the JSON path and never with parser internals.
/// </summary>
public sealed class StrictJsonBody : IInputFormatter, IApiRequestFormatMetadataProvider
{
    public bool CanRead(InputFormatterContext context) => true;

    public async Task<InputFormatterResult> ReadAsync(InputFormatterContext context)
    {
        var http = context.HttpContext;
        object? body = null;
        if (http.Features.Get<IHttpRequestBodyDetectionFeature>()?.CanHaveBody == true)
        {
            if (!http.Request.HasJsonContentType())
                return Refuse(
                    context,
                    new("The body is not JSON.", StatusCodes.Status415UnsupportedMediaType)
                );
            try
            {
                body = await http.Request.ReadFromJsonAsync(context.ModelType, http.RequestAborted);
            }
            catch (BadHttpRequestException error)
            {
                return Refuse(context, error); // longer than its limit, found while reading
            }
            catch (JsonException error)
            {
                throw new BadHttpRequestException(
                    "The JSON body is invalid.",
                    StatusCodes.Status400BadRequest,
                    error
                );
            }
        }
        // Only an action that says so (EmptyBodyBehavior.Allow) works without a body.
        if (body is null && !context.TreatEmptyInputAsDefaultValue)
            throw new BadHttpRequestException("A JSON body is required.");
        return InputFormatterResult.Success(body);
    }

    // Leaves the bare status to the status-code pages, which name the fault.
    private static InputFormatterResult Refuse(
        InputFormatterContext context,
        BadHttpRequestException error
    )
    {
        context.ModelState.TryAddModelException(context.ModelName, error);
        return InputFormatterResult.Failure();
    }

    public IReadOnlyList<string>? GetSupportedContentTypes(string? contentType, Type objectType) =>
        ["application/json"];
}
