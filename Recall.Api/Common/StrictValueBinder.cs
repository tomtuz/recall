using System.Globalization;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.Extensions.Primitives;

namespace Recall.Api.Common;

/// <summary>
/// Query and header values as sent. MVC takes the first of a repeated value ("?page=2&amp;page=9"),
/// an empty one for none and "#1F" for a number; here each of these is a bad request (400),
/// and an empty text stays an empty text.
/// </summary>
public sealed class StrictValueBinder(Type type, bool header) : IModelBinder
{
    public Task BindModelAsync(ModelBindingContext bindingContext)
    {
        var request = bindingContext.HttpContext.Request;
        var name = bindingContext.FieldName;
        var values = header ? request.Headers[name] : request.Query[name];
        if (values.Count > 0)
            bindingContext.Result = ModelBindingResult.Success(Read(values));
        return Task.CompletedTask;
    }

    private object? Read(StringValues values)
    {
        var text = values.ToString();
        if (header)
            return text;
        if (values.Count == 1)
        {
            if (type == typeof(string))
                return text;
            if (type == typeof(bool) && bool.TryParse(text, out var flag))
                return flag;
            if (
                type == typeof(int)
                && int.TryParse(
                    text,
                    NumberStyles.Integer,
                    CultureInfo.InvariantCulture,
                    out var number
                )
            )
                return number;
        }
        throw new BadHttpRequestException("A query value is invalid or repeated.");
    }

    public sealed class Provider : IModelBinderProvider
    {
        public IModelBinder? GetBinder(ModelBinderProviderContext context)
        {
            var source = context.BindingInfo.BindingSource;
            var type = context.Metadata.UnderlyingOrModelType;
            var query = source == BindingSource.Query;
            if (!query && source != BindingSource.Header)
                return null;
            return
                type == typeof(string) || (query && (type == typeof(int) || type == typeof(bool)))
                ? new StrictValueBinder(type, header: !query)
                : null;
        }
    }
}
