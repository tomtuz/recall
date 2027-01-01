using Recall.Api.Common;
using Xunit;

namespace Recall.Api.Tests;

public class PagingTests
{
    [Theory]
    [InlineData(null, null)]
    [InlineData(1, 1)]
    [InlineData(int.MaxValue, 100)]
    public void Pages_in_range_are_taken(int? page, int? pageSize) =>
        Assert.Null(PageRequest.Validate(page, pageSize));

    [Theory]
    [InlineData(0, null, "page")]
    [InlineData(-1, 10, "page")]
    [InlineData(null, 0, "pageSize")]
    [InlineData(1, 101, "pageSize")]
    public void Pages_out_of_range_name_the_wrong_field(int? page, int? pageSize, string field) =>
        Assert.Equal(field, PageRequest.Validate(page, pageSize)?.Field);

    [Fact]
    public void The_last_possible_page_does_not_overflow()
    {
        var paging = PageRequest.From(int.MaxValue, 100);
        Assert.InRange(paging.Offset, 0, int.MaxValue);
        Assert.DoesNotContain("next", paging.ToResponse(new List<int>(), 5, "/x").Links.Keys);
    }

    [Fact]
    public void Every_link_keeps_the_filters()
    {
        var answer = new PageRequest(2, 10).ToResponse([1], 21, "/x", "&tag=a", true, "/x");
        Assert.Equal(["self", "first", "create", "next", "prev"], answer.Links.Keys);
        Assert.Equal("/x?page=3&pageSize=10&tag=a", answer.Links["next"].Href);
        Assert.Equal(3, answer.Meta.TotalPages);
    }
}
