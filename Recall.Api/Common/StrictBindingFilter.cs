using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Mvc.ModelBinding;

namespace Recall.Api.Common;

/// <summary>
/// Binding rules MVC relaxes by default: a repeated query parameter ("?page=2&amp;page=9")
/// and a missing required body are bad requests (400), not "first value wins" or a 415.
/// </summary>
public sealed class StrictBindingFilter : IActionFilter, IOrderedFilter
{
    // Before MVC's UnsupportedContentTypeFilter (-3000), which would answer 415.
    public int Order => -3001;

    public void OnActionExecuting(ActionExecutingContext context)
    {
        var request = context.HttpContext.Request;
        var noBody =
            context.HttpContext.Features.Get<IHttpRequestBodyDetectionFeature>()?.CanHaveBody
            == false;
        foreach (var parameter in context.ActionDescriptor.Parameters)
        {
            var source = parameter.BindingInfo?.BindingSource;
            var key = parameter.BindingInfo?.BinderModelName ?? parameter.Name;
            var repeated = source == BindingSource.Query && request.Query[key].Count > 1;
            var missingBody =
                source == BindingSource.Body
                && noBody
                && parameter.BindingInfo?.EmptyBodyBehavior != EmptyBodyBehavior.Allow
                && context.ModelState.Values.Any(entry =>
                    entry.Errors.Any(e => e.Exception is UnsupportedContentTypeException)
                );
            if (repeated || missingBody)
            {
                context.Result = new BadRequestObjectResult(
                    new ErrorResponse([new ErrorDetail("BAD_REQUEST", "The request is invalid.")])
                );
                return;
            }
        }
    }

    public void OnActionExecuted(ActionExecutedContext context) { }
}
