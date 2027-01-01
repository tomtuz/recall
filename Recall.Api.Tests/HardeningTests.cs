using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Infrastructure;
using Recall.Api.Common;
using Recall.Api.Courses;
using Xunit;

namespace Recall.Api.Tests;

public class HardeningTests
{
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

    [Theory]
    [InlineData(CourseVisibility.Public, StatusCodes.Status403Forbidden)]
    [InlineData(CourseVisibility.Private, StatusCodes.Status404NotFound)]
    public void Non_owner_refusal_hides_private_courses(CourseVisibility visibility, int expected)
    {
        var result = CourseAccess.Deny(new Course { Visibility = visibility }, "Course", 7);
        Assert.Equal(expected, Assert.IsAssignableFrom<IStatusCodeActionResult>(result).StatusCode);
    }

    [Theory]
    [InlineData("12", true)]
    [InlineData("abc", false)]
    [InlineData(null, false)]
    public void Admin_role_requires_a_numeric_subject(string? sub, bool expected)
    {
        var claims = new List<Claim> { new("role", "Administrator") };
        if (sub is not null)
            claims.Add(new Claim("sub", sub));
        Assert.Equal(expected, new ClaimsPrincipal(new ClaimsIdentity(claims, "test")).IsAdmin());
    }
}
