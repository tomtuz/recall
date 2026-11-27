using System.Text.Json;
using Microsoft.OpenApi.Any;
using Microsoft.OpenApi.Models;
using Recall.Api.Cards;
using Recall.Api.Common;
using Recall.Api.Courses;
using Recall.Api.Study;
using Recall.Api.Swagger;
using Swashbuckle.AspNetCore.SwaggerGen;
using Xunit;

namespace Recall.Api.Tests;

public class SwaggerExamplesTests
{
    [Fact]
    public void Schema_filter_sets_typed_values_and_leaves_unrelated_schemas_unchanged()
    {
        var filter = new SwaggerExampleSchemaFilter();
        var schema = new OpenApiSchema();
        filter.Apply(
            schema,
            new SchemaFilterContext(typeof(CardCreateRequest), null, new SchemaRepository())
        );
        var example = Assert.IsType<OpenApiObject>(schema.Example);
        Assert.Equal(2, Assert.IsType<OpenApiInteger>(example["difficulty"]).Value);
        Assert.Equal("201 Created", Assert.IsType<OpenApiString>(example["answer"]).Value);

        var original = new OpenApiString("keep this");
        foreach (var type in new[] { typeof(string), typeof(CourseDto), typeof(ErrorResponse) })
        {
            schema.Example = original;
            filter.Apply(schema, new SchemaFilterContext(type, null, new SchemaRepository()));
            Assert.Same(original, schema.Example);
        }
    }

    [Fact]
    public void Examples_are_fresh_objects()
    {
        var first = Assert.IsType<OpenApiObject>(SwaggerExamples.For(typeof(ReviewRequest)));
        first["rating"] = new OpenApiString("invalid");
        var second = Assert.IsType<OpenApiObject>(SwaggerExamples.For(typeof(ReviewRequest)));
        Assert.Equal("good", Assert.IsType<OpenApiString>(second["rating"]).Value);
    }

    [Fact]
    public async Task Real_application_exports_request_and_response_examples_without_a_database()
    {
        var directory = Path.Combine(Path.GetTempPath(), "recall-openapi-" + Guid.NewGuid());
        try
        {
            var entry = typeof(Program).Assembly.EntryPoint!;
            var result = entry.Invoke(null, [new[] { "--export-openapi", directory }]);
            if (result is Task task)
                await task;
            using var json = JsonDocument.Parse(
                await File.ReadAllTextAsync(Path.Combine(directory, "api-spec.json"))
            );
            var root = json.RootElement;
            var schemas = root.GetProperty("components").GetProperty("schemas");
            var expected = new[]
            {
                "CourseCreateRequest",
                "CourseUpdateRequest",
                "TopicCreateRequest",
                "TopicUpdateRequest",
                "CardCreateRequest",
                "CardUpdateRequest",
                "CardImportRequest",
                "CardImportItem",
                "ReviewRequest",
                "RegisterRequest",
                "LoginRequest",
                "RefreshRequest",
            };
            foreach (var name in expected)
                Assert.Equal(
                    JsonValueKind.Object,
                    schemas.GetProperty(name).GetProperty("example").ValueKind
                );

            var paths = root.GetProperty("paths");
            Assert.Equal(16, paths.EnumerateObject().Count());
            var requests = 0;
            foreach (var path in paths.EnumerateObject())
            foreach (var operation in path.Value.EnumerateObject())
            {
                if (!operation.Value.TryGetProperty("requestBody", out var body))
                    continue;
                var media = body.GetProperty("content").GetProperty("application/json");
                var schemaName = media
                    .GetProperty("schema")
                    .GetProperty("$ref")
                    .GetString()!
                    .Split('/')[^1];
                var example = media
                    .GetProperty("examples")
                    .GetProperty("request")
                    .GetProperty("value");
                Assert.True(
                    JsonElement.DeepEquals(
                        schemas.GetProperty(schemaName).GetProperty("example"),
                        example
                    )
                );
                Assert.False(media.TryGetProperty("example", out _));
                requests++;
            }
            Assert.Equal(12, requests);
            var responses = paths
                .GetProperty("/api/v1/courses")
                .GetProperty("post")
                .GetProperty("responses");
            var created = responses
                .GetProperty("201")
                .GetProperty("content")
                .GetProperty("application/json")
                .GetProperty("examples")
                .GetProperty("created")
                .GetProperty("value");
            Assert.Equal("WEB101", created.GetProperty("code").GetString());
            var error = responses
                .GetProperty("400")
                .GetProperty("content")
                .GetProperty("application/json")
                .GetProperty("examples")
                .GetProperty("missingTitle")
                .GetProperty("value");
            Assert.Equal(
                "VALIDATION_ERROR",
                error.GetProperty("errors")[0].GetProperty("code").GetString()
            );
            Assert.False(
                responses
                    .GetProperty("401")
                    .GetProperty("content")
                    .GetProperty("application/json")
                    .TryGetProperty("examples", out _)
            );
            Assert.False(schemas.GetProperty("ErrorResponse").TryGetProperty("example", out _));
            var yaml = await File.ReadAllTextAsync(Path.Combine(directory, "api-spec.yaml"));
            Assert.Contains("examples:", yaml);
            Assert.Contains("missingTitle:", yaml);
            Assert.Contains("WEB101", yaml);
        }
        finally
        {
            if (Directory.Exists(directory))
                Directory.Delete(directory, true);
        }
    }

    [Fact]
    public async Task Composite_and_review_success_responses_reference_typed_schemas()
    {
        var directory = Path.Combine(Path.GetTempPath(), "recall-openapi-" + Guid.NewGuid());
        try
        {
            var entry = typeof(Program).Assembly.EntryPoint!;
            var invocation = entry.Invoke(null, [new[] { "--export-openapi", directory }]);
            if (invocation is Task pendingExport)
                await pendingExport;
            using var json = JsonDocument.Parse(
                await File.ReadAllTextAsync(Path.Combine(directory, "api-spec.json"))
            );
            var paths = json.RootElement.GetProperty("paths");

            // The five formerly-anonymous ops must reference the runtime
            // records the handlers now actually return.
            var contracts = new (string Path, string Method, string Status, string Schema)[]
            {
                ("/api/v1/courses/{id}/overview", "get", "200", "CourseOverviewDto"),
                ("/api/v1/me/dashboard", "get", "200", "DashboardDto"),
                ("/api/v1/review/queue", "get", "200", "ReviewQueueDto"),
                ("/api/v1/cards/{id}/review", "post", "200", "CardReviewDto"),
                ("/api/v1/topics/{id}/cards/import", "post", "201", "CardImportDto"),
            };
            foreach (var (path, method, status, schemaName) in contracts)
            {
                var response = paths
                    .GetProperty(path)
                    .GetProperty(method)
                    .GetProperty("responses")
                    .GetProperty(status)
                    .GetProperty("content")
                    .GetProperty("application/json");
                Assert.Equal(
                    $"#/components/schemas/{schemaName}",
                    response.GetProperty("schema").GetProperty("$ref").GetString()
                );
            }

            // Representative nested properties prove the schemas are real shapes.
            var schemas = json.RootElement.GetProperty("components").GetProperty("schemas");
            var overview = schemas.GetProperty("CourseOverviewDto").GetProperty("properties");
            Assert.True(overview.TryGetProperty("difficultyMix", out _));
            Assert.True(overview.TryGetProperty("topics", out _));
            var queue = schemas.GetProperty("ReviewQueueDto").GetProperty("properties");
            Assert.True(queue.TryGetProperty("data", out _));
            Assert.True(queue.TryGetProperty("count", out _));
            var review = schemas.GetProperty("CardReviewDto").GetProperty("properties");
            Assert.True(review.TryGetProperty("nextDueAt", out _));
            var import = schemas.GetProperty("CardImportDto").GetProperty("properties");
            Assert.True(import.TryGetProperty("cards", out _));
        }
        finally
        {
            if (Directory.Exists(directory))
                Directory.Delete(directory, true);
        }
    }

    [Fact]
    public async Task Each_operation_documents_the_credential_it_actually_needs()
    {
        var directory = Path.Combine(Path.GetTempPath(), "recall-openapi-" + Guid.NewGuid());
        try
        {
            var entry = typeof(Program).Assembly.EntryPoint!;
            var invocation = entry.Invoke(null, [new[] { "--export-openapi", directory }]);
            if (invocation is Task pendingExport)
                await pendingExport;
            using var json = JsonDocument.Parse(
                await File.ReadAllTextAsync(Path.Combine(directory, "api-spec.json"))
            );
            var root = json.RootElement;
            Assert.False(root.TryGetProperty("security", out _)); // no global requirement

            // Alternatives per operation, e.g. ["", "Bearer"] = anonymous or bearer.
            string[] Schemes(string path, string method)
            {
                var operation = root.GetProperty("paths").GetProperty(path).GetProperty(method);
                if (!operation.TryGetProperty("security", out var security))
                    return [];
                return
                [
                    .. security
                        .EnumerateArray()
                        .Select(r => string.Join("+", r.EnumerateObject().Select(p => p.Name))),
                ];
            }

            Assert.Empty(Schemes("/api/v1/auth/login", "post"));
            Assert.Empty(Schemes("/api/v1/auth/register", "post"));
            Assert.Equal(["RefreshCookie", ""], Schemes("/api/v1/auth/refresh", "post"));
            Assert.Equal(["Bearer"], Schemes("/api/v1/auth/logout", "post"));
            Assert.Equal(["Bearer"], Schemes("/api/v1/courses", "post"));
            Assert.Equal(["Bearer"], Schemes("/api/v1/me/dashboard", "get"));
            Assert.Equal(["", "Bearer"], Schemes("/api/v1/courses", "get"));
            Assert.Equal(["", "Bearer"], Schemes("/api/v1/courses/{id}", "get"));
            var cookie = root.GetProperty("components")
                .GetProperty("securitySchemes")
                .GetProperty("RefreshCookie");
            Assert.Equal("cookie", cookie.GetProperty("in").GetString());
            Assert.Equal("recall_refresh", cookie.GetProperty("name").GetString());
        }
        finally
        {
            if (Directory.Exists(directory))
                Directory.Delete(directory, true);
        }
    }
}
