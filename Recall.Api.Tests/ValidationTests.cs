using Recall.Api.Cards;
using Recall.Api.Common;
using Xunit;

namespace Recall.Api.Tests;

public class ValidationTests
{
    [Theory]
    [InlineData("New", CardState.New)]
    [InlineData("new", CardState.New)]
    [InlineData("Learning", CardState.Learning)]
    [InlineData("REVIEW", CardState.Review)]
    [InlineData("Relearning", CardState.Relearning)]
    public void Card_state_accepts_exact_names_case_insensitively(string value, CardState expected)
    {
        var error = Validation.CheckCardState(value, out var state);

        Assert.Null(error);
        Assert.Equal(expected, state);
    }

    [Theory]
    [InlineData("New,Review")]
    [InlineData("New, Learning")]
    [InlineData("0")]
    [InlineData("2")]
    [InlineData("-1")]
    [InlineData("+1")]
    [InlineData("  New")]
    [InlineData("New  ")]
    [InlineData("bogus")]
    public void Card_state_rejects_flag_lists_numbers_padding_and_unknown_values(string value)
    {
        var error = Validation.CheckCardState(value, out var state);

        Assert.NotNull(error);
        Assert.Null(state);
    }

    [Fact]
    public void Card_state_absent_is_no_filter()
    {
        var error = Validation.CheckCardState(null, out var state);

        Assert.Null(error);
        Assert.Null(state);
    }
}
