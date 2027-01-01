using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Recall.Api.Common;

namespace Recall.Api.Faults;

/// <summary>Takes the page's reports of its own faults and hands them to the receiver.</summary>
[ApiExplorerSettings(IgnoreApi = true)]
public class FaultsController(RecallDbContext db, FaultReports reports) : ApiControllerBase
{
    private static readonly JsonDocumentOptions Strict = new()
    {
        MaxDepth = 16,
        AllowDuplicateProperties = false,
    };
    private static readonly JsonSerializerOptions Plain = new()
    {
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    [HttpPost(FaultReports.Path)]
    [AccountBudget("Fault", 12)]
    public async Task<IActionResult> Take(CancellationToken ct)
    {
        var headers = Request.Headers;
        // The page itself sends it: the same site, no query, not one of the browser tests' records.
        if (
            Request.QueryString.HasValue
            || headers.ContainsKey("X-Visit-Test")
            || (headers.TryGetValue("Sec-Fetch-Site", out var site) && site != "same-origin")
        )
            return StatusCode(StatusCodes.Status403Forbidden);
        if (!Request.HasJsonContentType())
            return StatusCode(StatusCodes.Status415UnsupportedMediaType);
        if (!reports.On || HttpContext.Connection.RemoteIpAddress is not { } address)
            return StatusCode(StatusCodes.Status503ServiceUnavailable);

        using var body = new MemoryStream();
        await Request.Body.CopyToAsync(body, ct);
        var bytes = body.ToArray();
        bool detailed;
        try
        {
            if (JsonNode.Parse(bytes, null, Strict) is not JsonObject json)
                return StatusCode(StatusCodes.Status400BadRequest);
            detailed = json.ContainsKey("diagnostics");
            if (json["release"] is JsonValue value && value.TryGetValue(out string? release))
                json["release"] = reports.Release(release);
            bytes = JsonSerializer.SerializeToUtf8Bytes(json, Plain);
        }
        catch (JsonException)
        {
            return StatusCode(StatusCodes.Status400BadRequest);
        }
        if (!detailed && bytes.Length > FaultReports.PlainBytes)
            return StatusCode(StatusCodes.Status413PayloadTooLarge);

        // Device details only by the choice kept with the account, whatever the page believes: after
        // switching off in one window, another that is still open must not go on sending them.
        int? account = null;
        if (detailed)
        {
            account = CurrentUserId;
            if (
                account is null
                || !await db.Users.AnyAsync(u => u.Id == account && u.ShareDiagnostics, ct)
            )
                return StatusCode(StatusCodes.Status403Forbidden);
        }
        return StatusCode(
            reports.Add(new(bytes, ShortAddress.Of(address), headers.UserAgent.ToString(), account))
                ? StatusCodes.Status202Accepted
                : StatusCodes.Status503ServiceUnavailable
        );
    }
}
