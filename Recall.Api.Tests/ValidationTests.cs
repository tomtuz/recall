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

    [Theory]
    [InlineData(null)]
    [InlineData("application/json")]
    [InlineData("application/json; charset=utf-8")]
    [InlineData("application/json; charset=UTF-8")]
    [InlineData("not a media type")]
    public void Utf8_or_absent_charset_passes(string? contentType) =>
        Assert.False(Utf8JsonMiddleware.DeclaresNonUtf8Charset(contentType));

    [Theory]
    [InlineData("application/json; charset=bogus")]
    [InlineData("application/json; charset=utf-16")]
    [InlineData("application/json; charset=utf-7")]
    [InlineData("application/json; charset=iso-8859-1")]
    [InlineData("application/json; charset=\"\"")]
    [InlineData("application/json; charset=\"utf-8\"")]
    [InlineData("application/json; charset=utf8")]
    [InlineData("application/json; charset=utf-16; charset=utf-8")]
    public void Other_charsets_are_unsupported(string contentType) =>
        Assert.True(Utf8JsonMiddleware.DeclaresNonUtf8Charset(contentType));

    [Fact]
    public void Admin_role_requires_a_numeric_subject()
    {
        var malformed = new System.Security.Claims.ClaimsPrincipal(
            new System.Security.Claims.ClaimsIdentity([
                new("sub", "not-an-int"),
                new("role", "Administrator"),
            ])
        );

        Assert.False(malformed.IsAdmin());
    }

    [Fact]
    public void Admin_role_with_a_numeric_subject_is_admin()
    {
        var admin = new System.Security.Claims.ClaimsPrincipal(
            new System.Security.Claims.ClaimsIdentity([
                new("sub", "1"),
                new("role", "Administrator"),
            ])
        );

        Assert.True(admin.IsAdmin());
    }
}
