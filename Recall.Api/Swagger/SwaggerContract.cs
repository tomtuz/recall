using Microsoft.OpenApi.Any;
using Microsoft.OpenApi.Models;
using Recall.Api.Account;
using Recall.Api.Auth;
using Recall.Api.Cards;
using Recall.Api.Common;
using Recall.Api.Courses;
using Recall.Api.Recovery;
using Recall.Api.Study;
using Recall.Api.Topics;
using Swashbuckle.AspNetCore.SwaggerGen;

namespace Recall.Api.Swagger;

/// <summary>
/// Request-body constraints in the OpenAPI schemas. The endpoints validate the
/// same limits by hand (Validation.*); a request that breaks one gets 400.
/// Required = must be present and non-blank; the rest are optional.
/// </summary>
public sealed class SwaggerContractSchemaFilter : ISchemaFilter
{
    private sealed record Rule(
        bool Required = false,
        int? MinLength = null,
        int? MaxLength = null,
        int? Minimum = null,
        int? Maximum = null,
        string[]? Enum = null,
        int? MinItems = null,
        int? MaxItems = null
    );

    private static readonly string[] Visibility = ["Public", "Private"];
    private static readonly Rule Difficulty = new(Minimum: 1, Maximum: 5);

    private static readonly Dictionary<Type, Dictionary<string, Rule>> Rules = new()
    {
        [typeof(AccessSearch)] = new() { ["search"] = new(MaxLength: 200) },
        [typeof(PasswordLinkCheckRequest)] = new()
        {
            ["token"] = new(Required: true, MinLength: 64, MaxLength: 64),
        },
        [typeof(PasswordResetRequest)] = new()
        {
            ["token"] = new(Required: true, MinLength: 64, MaxLength: 64),
            ["newPassword"] = new(
                Required: true,
                MinLength: 8,
                MaxLength: PasswordHasher.MaxPasswordLength
            ),
            ["confirmPassword"] = new(
                Required: true,
                MinLength: 8,
                MaxLength: PasswordHasher.MaxPasswordLength
            ),
        },
        [typeof(CourseCreateRequest)] = new()
        {
            ["title"] = new(Required: true, MinLength: 1, MaxLength: 200),
            ["description"] = new(MaxLength: 2000),
            ["visibility"] = new(Enum: Visibility),
            ["icon"] = new(MaxLength: 40),
        },
        [typeof(CourseUpdateRequest)] = new()
        {
            ["title"] = new(MinLength: 1, MaxLength: 200),
            ["description"] = new(MaxLength: 2000),
            ["visibility"] = new(Enum: Visibility),
            ["icon"] = new(MaxLength: 40),
        },
        [typeof(TopicCreateRequest)] = new()
        {
            ["title"] = new(Required: true, MinLength: 1, MaxLength: 200),
            ["summary"] = new(MaxLength: 2000),
            ["position"] = new(Minimum: 1),
        },
        [typeof(TopicUpdateRequest)] = new()
        {
            ["title"] = new(MinLength: 1, MaxLength: 200),
            ["summary"] = new(MaxLength: 2000),
            ["position"] = new(Minimum: 1),
        },
        [typeof(CardCreateRequest)] = CardRules(required: true),
        [typeof(CardImportItem)] = CardRules(required: true),
        [typeof(CardUpdateRequest)] = new(CardRules(required: false))
        {
            ["topicId"] = new(Minimum: 1),
            ["fromTopicId"] = new(Minimum: 1),
        },
        [typeof(CardImportRequest)] = new()
        {
            ["cards"] = new(Required: true, MinItems: 1, MaxItems: Validation.MaxImportCards),
        },
        [typeof(ReviewRequest)] = new()
        {
            ["rating"] = new(Required: true, Enum: ["again", "hard", "good", "easy"]),
        },
        [typeof(RegisterRequest)] = new()
        {
            ["email"] = new(Required: true, MinLength: 1, MaxLength: 200),
            ["password"] = new(
                Required: true,
                MinLength: 8,
                MaxLength: PasswordHasher.MaxPasswordLength
            ),
            ["displayName"] = new(Required: true, MinLength: 1, MaxLength: 100),
        },
        [typeof(LoginRequest)] = new()
        {
            ["email"] = new(Required: true),
            ["password"] = new(Required: true),
        },
        [typeof(TotpCodeRequest)] = new() { ["code"] = new(Required: true) },
        [typeof(ProfileUpdateRequest)] = new()
        {
            ["displayName"] = new(MinLength: 1, MaxLength: 100),
            ["icon"] = new(MaxLength: 40),
        },
        [typeof(DiagnosticsChoiceDto)] = new() { ["share"] = new(Required: true) },
    };

    private static Dictionary<string, Rule> CardRules(bool required) =>
        new()
        {
            ["question"] = new(Required: required, MinLength: 1, MaxLength: 500),
            ["answer"] = new(Required: required, MinLength: 1, MaxLength: 1000),
            ["hint"] = new(MaxLength: 500),
            ["tags"] = new(MaxLength: 200),
            ["difficulty"] = Difficulty,
        };

    public void Apply(OpenApiSchema schema, SchemaFilterContext context)
    {
        if (!Rules.TryGetValue(context.Type, out var rules))
            return;
        foreach (var (name, rule) in rules)
        {
            if (!schema.Properties.TryGetValue(name, out var property))
                throw new InvalidOperationException(
                    $"{context.Type.Name} has no property '{name}'."
                );
            if (rule.Required)
                schema.Required.Add(name);
            property.MinLength = rule.MinLength;
            property.MaxLength = rule.MaxLength;
            property.Minimum = rule.Minimum;
            property.Maximum = rule.Maximum;
            property.MinItems = rule.MinItems;
            property.MaxItems = rule.MaxItems;
            if (rule.Enum is not null)
                property.Enum = rule.Enum.Select(v => (IOpenApiAny)new OpenApiString(v)).ToList();
        }
    }
}

/// <summary>
/// Framework-level client errors the endpoints do not declare themselves:
/// malformed query values or JSON bodies (400), a non-JSON body (415) and a spent
/// request budget (429), plus the accepted values of enum-like query parameters.
/// </summary>
public sealed class SwaggerContractOperationFilter : IOperationFilter
{
    private static readonly Dictionary<string, string[]> QueryEnums = new()
    {
        ["visibility"] = ["public", "private"],
        ["sort"] = ["title", "-title", "code"],
        ["state"] = ["New", "Learning", "Review", "Relearning"],
    };

    public void Apply(OpenApiOperation operation, OperationFilterContext context)
    {
        foreach (var parameter in operation.Parameters.Where(p => p.In == ParameterLocation.Query))
        {
            if (parameter.Schema.Type == "string")
                parameter.Schema.MaxLength = InputLimits.FilterLength;
            if (QueryEnums.TryGetValue(parameter.Name, out var values))
                parameter.Schema.Enum = values
                    .Select(v => (IOpenApiAny)new OpenApiString(v))
                    .ToList();
        }

        var hasQuery = operation.Parameters.Any(p => p.In == ParameterLocation.Query);
        if (hasQuery || operation.RequestBody is not null)
            AddError(
                operation,
                context,
                "400",
                "Malformed query value or JSON body, or a failed validation rule."
            );
        if (operation.RequestBody is not null)
        {
            AddError(operation, context, "413", "The request exceeds its byte limit.");
            AddError(operation, context, "415", "The body is not sent as application/json.");
        }
        // Every address has a budget for the whole API (Common/RequestLimits.cs).
        if (context.ApiDescription.RelativePath!.StartsWith("api/"))
            AddError(operation, context, "429", "Too many requests. See Retry-After.");
    }

    private static void AddError(
        OpenApiOperation operation,
        OperationFilterContext context,
        string status,
        string description
    )
    {
        if (operation.Responses.ContainsKey(status))
            return;
        var schema = context.SchemaGenerator.GenerateSchema(
            typeof(ErrorResponse),
            context.SchemaRepository
        );
        operation.Responses[status] = new OpenApiResponse
        {
            Description = description,
            Content = { ["application/json"] = new OpenApiMediaType { Schema = schema } },
        };
    }
}
