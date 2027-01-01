using System.Text.Json;
using Xunit;

namespace Recall.Api.Tests;

/// <summary>Two answers are the same when their JSON is: records compare their link lists by
/// reference, so Assert.Equal cannot see it.</summary>
internal static class SameAnswer
{
    public static void Check<T>(T expected, T actual) =>
        Assert.Equal(JsonSerializer.Serialize(expected), JsonSerializer.Serialize(actual));
}
