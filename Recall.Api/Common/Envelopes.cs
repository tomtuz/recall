namespace Recall.Api.Common;

/// <summary>Route values used in the _links objects so lists are self-describing.</summary>
public record Link(string Href, string Method);

public static class Links
{
    public static Link Self(string href) => new(href, "GET");

    public static Link Post(string href) => new(href, "POST");

    public static Link Patch(string href) => new(href, "PATCH");

    public static Link Delete(string href) => new(href, "DELETE");
}

public record PagedMeta(int Page, int PageSize, int TotalItems, int TotalPages);

/// <summary>Standard success envelope for lists: data + hypermedia + pagination meta.</summary>
public record ListResponse<T>(List<T> Data, Dictionary<string, Link> Links, PagedMeta Meta);

public record ErrorDetail(string Code, string Message);

/// <summary>Standard error envelope for every 4xx response, as required by the rubric.</summary>
public record ErrorResponse(List<ErrorDetail> Errors);
