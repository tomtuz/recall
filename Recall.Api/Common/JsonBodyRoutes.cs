using Microsoft.AspNetCore.Http.Metadata;
using Microsoft.AspNetCore.Mvc.ApplicationModels;
using Microsoft.AspNetCore.Mvc.ModelBinding;

namespace Recall.Api.Common;

/// <summary>Tells the router which actions read JSON. Another Content-Type is then refused
/// with 415 while the route is chosen, before it can use up a sign-in try or an import, and
/// under the general body limit.</summary>
public sealed class JsonBodyRoutes : IApplicationModelConvention
{
    public void Apply(ApplicationModel application)
    {
        foreach (var action in application.Controllers.SelectMany(c => c.Actions))
        {
            var body = action.Parameters.FirstOrDefault(p =>
                p.BindingInfo?.BindingSource == BindingSource.Body
            );
            if (body is null)
                continue;
            var accepts = new AcceptsMetadata(["application/json"], body.ParameterType);
            foreach (var selector in action.Selectors)
                selector.EndpointMetadata.Add(accepts);
        }
    }
}
