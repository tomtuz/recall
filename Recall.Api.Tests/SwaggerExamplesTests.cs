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
                "TotpCodeRequest",
                "ProfileUpdateRequest",
                "DiagnosticsChoiceDto",
                "AccessSearch",
                "PasswordLinkCheckRequest",
                "PasswordResetRequest",
            };
            foreach (var name in expected)
                Assert.Equal(
                    JsonValueKind.Object,
                    schemas.GetProperty(name).GetProperty("example").ValueKind
                );

            var paths = root.GetProperty("paths");
            Assert.Equal(34, paths.EnumerateObject().Count());
            var requests = 0;
            foreach (var path in paths.EnumerateObject())
            foreach (var operation in path.Value.EnumerateObject())
            {
                if (!operation.Value.TryGetProperty("requestBody", out var body))
                    continue;
                // POST /media takes raw image/webp bytes: no JSON example to compare
                if (!body.GetProperty("content").TryGetProperty("application/json", out var media))
                    continue;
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
            Assert.Equal(19, requests);

            // Per-operation security, no global requirement inherited by anonymous endpoints.
            string Security(string path, string method) =>
                paths.GetProperty(path).GetProperty(method).TryGetProperty("security", out var s)
                    ? JsonSerializer.Serialize(s)
                    : "";
            Assert.False(root.TryGetProperty("security", out _));
            Assert.Equal("", Security("/api/v1/auth/login", "post"));
            Assert.Equal("", Security("/api/v1/auth/password-link", "post"));
            Assert.Equal("[{\"Bearer\":[]}]", Security("/api/v1/admin/access", "post"));
            Assert.Equal("", Security("/api/v1/auth/register", "post"));
            Assert.Equal("[{\"Bearer\":[]}]", Security("/api/v1/me/dashboard", "get"));
            Assert.Equal("[{\"Bearer\":[]}]", Security("/api/v1/courses/{id}/copy", "post"));
            Assert.Equal("[{},{\"Bearer\":[]}]", Security("/api/v1/courses", "get"));
            Assert.Equal(
                "[{},{\"RefreshCookie\":[],\"CsrfHeader\":[]}]",
                Security("/api/v1/auth/refresh", "post")
            );
            var schemes = root.GetProperty("components").GetProperty("securitySchemes");
            Assert.Equal(
                "cookie",
                schemes.GetProperty("RefreshCookie").GetProperty("in").GetString()
            );
            Assert.Equal(
                "X-CSRF-Token",
                schemes.GetProperty("CsrfHeader").GetProperty("name").GetString()
            );
            var responses = paths
                .GetProperty("/api/v1/courses")
                .GetProperty("post")
                .GetProperty("responses");
            // The server makes the course code: no request offers it and creating cannot conflict.
            Assert.False(responses.TryGetProperty("409", out _));
            foreach (var name in new[] { "CourseCreateRequest", "CourseUpdateRequest" })
                Assert.False(
                    schemas
                        .GetProperty(name)
                        .GetProperty("properties")
                        .TryGetProperty("code", out _)
                );
            var created = responses
                .GetProperty("201")
                .GetProperty("content")
                .GetProperty("application/json")
                .GetProperty("examples")
                .GetProperty("created")
                .GetProperty("value");
            Assert.Equal("K7M2QX9P", created.GetProperty("code").GetString());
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
            AssertEveryOperationIsDocumented(paths, schemas);
            var checked413 = 0;
            foreach (var path in paths.EnumerateObject())
            foreach (var operation in path.Value.EnumerateObject())
            {
                if (
                    !operation
                        .Value.GetProperty("responses")
                        .TryGetProperty("413", out var tooLarge)
                )
                    continue;
                var code = tooLarge
                    .GetProperty("content")
                    .GetProperty("application/json")
                    .GetProperty("examples")
                    .GetProperty("error")
                    .GetProperty("value")
                    .GetProperty("errors")[0]
                    .GetProperty("code")
                    .GetString();
                Assert.Equal("PAYLOAD_TOO_LARGE", code);
                checked413++;
            }
            Assert.True(checked413 > 0);
            Assert.False(schemas.GetProperty("ErrorResponse").TryGetProperty("example", out _));
            var yaml = await File.ReadAllTextAsync(Path.Combine(directory, "api-spec.yaml"));
            Assert.Contains("examples:", yaml);
            Assert.Contains("missingTitle:", yaml);
            Assert.Contains("K7M2QX9P", yaml);
        }
        finally
        {
            if (Directory.Exists(directory))
                Directory.Delete(directory, true);
        }
    }

    // Group, summary and an example with exactly the schema's properties for every JSON response.
    private static void AssertEveryOperationIsDocumented(JsonElement paths, JsonElement schemas)
    {
        var operations = paths
            .EnumerateObject()
            .SelectMany(path =>
                path.Value.EnumerateObject()
                    .Select(operation => (Name: $"{operation.Name} {path.Name}", operation.Value))
            )
            .ToList();
        Assert.Equal(44, operations.Count);
        foreach (var (name, operation) in operations)
        {
            Assert.NotEqual("Recall.Api", operation.GetProperty("tags")[0].GetString());
            Assert.False(
                string.IsNullOrWhiteSpace(operation.GetProperty("summary").GetString()),
                name
            );
            foreach (var response in operation.GetProperty("responses").EnumerateObject())
            {
                if (
                    !response.Value.TryGetProperty("content", out var content)
                    || !content.TryGetProperty("application/json", out var media)
                )
                    continue;
                Assert.True(
                    media.TryGetProperty("examples", out var examples),
                    $"{name} {response.Name} has no example"
                );
                var schema = media.GetProperty("schema");
                foreach (var example in examples.EnumerateObject())
                {
                    var value = example.Value.GetProperty("value");
                    if (!schema.TryGetProperty("$ref", out var reference))
                    {
                        value = value[0];
                        reference = schema.GetProperty("items").GetProperty("$ref");
                    }
                    var properties = schemas
                        .GetProperty(reference.GetString()!.Split('/')[^1])
                        .GetProperty("properties");
                    Assert.Equal(
                        properties.EnumerateObject().Select(p => p.Name).Order(),
                        value.EnumerateObject().Select(p => p.Name).Order()
                    );
                }
            }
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

            // These operations must reference the records their handlers return.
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
}
