namespace Recall.Api.Common;

/// <summary>One requested page of a list: <c>?page=</c> (from 1) and <c>?pageSize=</c> (1-100, default 10).</summary>
public sealed record PageRequest(int Page, int Size)
{
    public const int MaxPageSize = 100;

    public int Offset => (Page - 1) * Size;

    public static PageRequest From(int? page, int? pageSize)
    {
        var size = Math.Clamp(pageSize ?? 10, 1, MaxPageSize);
        // Cap the page so the offset cannot overflow int (page near int.MaxValue).
        var number = Math.Min(Math.Max(1, page ?? 1), int.MaxValue / size);
        return new(number, size);
    }

    /// <summary>
    /// The list envelope: items, links (self, optional first and create, next and prev)
    /// and paging meta. <paramref name="filters"/> ("&amp;tag=x") is kept in every link.
    /// </summary>
    public ListResponse<T> ToResponse<T>(
        List<T> items,
        int totalItems,
        string path,
        string filters = "",
        bool withFirst = false,
        string? createHref = null
    )
    {
        string PageHref(int page) => $"{path}?page={page}&pageSize={Size}{filters}";

        var links = new Dictionary<string, Link> { ["self"] = Links.Self(PageHref(Page)) };
        if (withFirst)
            links["first"] = Links.Self(PageHref(1));
        if (createHref is not null)
            links["create"] = Links.Post(createHref);
        if ((long)Page * Size < totalItems)
            links["next"] = Links.Self(PageHref(Page + 1));
        if (Page > 1)
            links["prev"] = Links.Self(PageHref(Page - 1));

        var totalPages = (int)Math.Ceiling(totalItems / (double)Size);
        return new(items, links, new PagedMeta(Page, Size, totalItems, totalPages));
    }
}
