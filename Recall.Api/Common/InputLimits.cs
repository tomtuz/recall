using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Http.Features;
using Recall.Api.Faults;
using Recall.Api.Pictures;

namespace Recall.Api.Common;

/// <summary>Bound work before JSON binding, including streams without a Content-Length.</summary>
public static class InputLimits
{
    public const int JsonBytes = 16 * 1024,
        ImportBytes = 7 * 1024 * 1024,
        FilterLength = 200;

    // A bulk request can contain many cards, but no single string needs more than 2,000 UTF-16 units.
    public class TextReader : JsonConverter<string>
    {
        protected virtual bool Refused(string value) => Hidden(value, multiline: true);

        public override string Read(
            ref Utf8JsonReader reader,
            Type typeToConvert,
            JsonSerializerOptions options
        )
        {
            if (reader.TokenType != JsonTokenType.String)
                throw new JsonException();
            if (
                (reader.HasValueSequence ? reader.ValueSequence.Length : reader.ValueSpan.Length)
                > 6 * 2000
            )
                throw new RefusedTextException();
            var value = reader.GetString()!;
            if (value.Length > 2000 || Refused(value))
                throw new RefusedTextException();
            return value;
        }

        public override void Write(
            Utf8JsonWriter writer,
            string value,
            JsonSerializerOptions options
        ) => writer.WriteStringValue(value);
    }

    /// <summary>Valid JSON whose text is not accepted: VALIDATION_ERROR, where broken JSON is
    /// BAD_REQUEST.</summary>
    public sealed class RefusedTextException : JsonException;

    /// <summary>A password is hashed and never shown: any character in it is right, only its
    /// size is bound.</summary>
    public sealed class PasswordReader : TextReader
    {
        protected override bool Refused(string value) => false;
    }

    /// <summary>Control and format characters, direction overrides among them. The two joiners (U+200C, U+200D)
    /// hold emoji of several parts together and are letters' neighbours in Persian and Indic writing.</summary>
    public static bool Hidden(string value, bool multiline = false, bool joiners = true)
    {
        foreach (var rune in value.EnumerateRunes())
        {
            if (multiline && rune.Value is '\r' or '\n' or '\t')
                continue;
            if (joiners && Joiner(rune))
                continue;
            if (Rune.GetUnicodeCategory(rune) is UnicodeCategory.Control or UnicodeCategory.Format)
                return true;
        }
        return false;
    }

    /// <summary>Nothing a person can see: spaces and joiners alone.</summary>
    public static bool Blank(string? value) =>
        value is null
        || value.EnumerateRunes().All(rune => Rune.IsWhiteSpace(rune) || Joiner(rune));

    private static bool Joiner(Rune rune) => rune.Value is 0x200C or 0x200D;

    public static async Task Check(HttpContext http, RequestDelegate next)
    {
        var request = http.Request;
        if (!request.Path.StartsWithSegments("/api"))
        {
            await next(http);
            return;
        }
        foreach (var (key, values) in request.Query)
        {
            if (
                key.Length > FilterLength
                || Hidden(key)
                || values.Any(v => v is not null && (v.Length > FilterLength || Hidden(v)))
            )
            {
                await ApiErrors.WriteAsync(
                    http,
                    StatusCodes.Status400BadRequest,
                    "VALIDATION_ERROR",
                    "Query: Use at most 200 characters without controls."
                );
                return;
            }
        }
        if (
            !HttpMethods.IsPost(request.Method)
            && !HttpMethods.IsPatch(request.Method)
            && !HttpMethods.IsPut(request.Method)
        )
        {
            await next(http);
            return;
        }
        var budget = http.GetEndpoint()?.Metadata.GetMetadata<AccountBudgetAttribute>();
        var limit = budget?.Kind switch
        {
            "Upload" => PictureCodec.MaxMediaBytes,
            "Import" => ImportBytes,
            "Fault" => FaultReports.Bytes,
            _ => JsonBytes,
        };
        if (request.ContentLength > limit)
            throw new BadHttpRequestException("Request too large.", 413);
        var feature = http.Features.Get<IHttpMaxRequestBodySizeFeature>();
        if (feature is { IsReadOnly: false })
        {
            feature.MaxRequestBodySize = Math.Min(feature.MaxRequestBodySize ?? limit, limit);
        }
        else if (request.ContentLength == null)
        {
            // TestServer and other hosts without a native limit. Never read more than limit + 1.
            var incoming = request.Body;
            using var bounded = new MemoryStream();
            var chunk = new byte[16384];
            while (true)
            {
                var size = Math.Min(chunk.Length, limit + 1 - (int)bounded.Length);
                var read = await incoming.ReadAsync(chunk.AsMemory(0, size), http.RequestAborted);
                if (read == 0)
                    break;
                if (bounded.Length + read > limit)
                    throw new BadHttpRequestException("Request too large.", 413);
                bounded.Write(chunk, 0, read);
            }
            bounded.Position = 0;
            request.Body = bounded;
            try
            {
                await next(http);
            }
            finally
            {
                request.Body = incoming;
            }
            return;
        }
        await next(http);
    }
}
