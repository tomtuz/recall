using Recall.Api.Cards;

namespace Recall.Api.Common;

public static class Validation
{
    public static string? CheckTitle(string? value, int maxLength, string fieldName)
    {
        if (string.IsNullOrWhiteSpace(value))
            return $"{fieldName} is required.";
        if (value.Trim().Length > maxLength)
            return $"{fieldName} must be at most {maxLength} characters.";
        return null;
    }

    public static string? CheckDifficulty(int? difficulty)
    {
        if (difficulty is null)
            return null;
        if (difficulty < 1 || difficulty > 5)
            return "Difficulty must be between 1 and 5.";
        return null;
    }

    /// <summary>PATCH semantics: validate only supplied fields, never accept empty values.</summary>
    public static string? CheckOptionalTitle(string? value, int maxLength, string fieldName)
    {
        if (value is null)
            return null;
        if (string.IsNullOrWhiteSpace(value))
            return $"{fieldName} cannot be empty.";
        if (value.Trim().Length > maxLength)
            return $"{fieldName} must be at most {maxLength} characters.";
        return null;
    }

    /// <summary>PATCH semantics: validate only supplied fields. Optional text allows empty values ("" = clear); length cap still applies.</summary>
    public static string? CheckOptionalText(string? value, int maxLength, string fieldName)
    {
        if (value is null)
            return null;
        if (value.Trim().Length > maxLength)
            return $"{fieldName} must be at most {maxLength} characters.";
        return null;
    }

    public static string? CheckVisibility(string? value)
    {
        if (value is null)
            return null;
        if (value != "Public" && value != "Private")
            return "Visibility must be 'Public' or 'Private'.";
        return null;
    }

    public const int MaxPasswordLength = 128;
    public const int MaxImportCards = 200;
    public static readonly string[] CourseSorts = ["title", "-title", "code"];

    /// <summary>Query filter: a defined card state name (case-insensitive); numbers and flag lists are rejected.</summary>
    public static string? CheckCardState(string? value, out CardState? state)
    {
        state = null;
        if (value is null)
            return null;
        // Enum.TryParse also accepts numbers and comma-separated flag lists
        // ("New,Review" = 3 = Relearning); only the four names are valid here.
        var name = Enum.GetNames<CardState>()
            .FirstOrDefault(n => string.Equals(n, value, StringComparison.OrdinalIgnoreCase));
        if (name is null)
            return $"State must be one of: {string.Join(", ", Enum.GetNames<CardState>())}.";
        state = Enum.Parse<CardState>(name);
        return null;
    }

    public static bool IsValidEmail(string value)
    {
        // Simple student-level check: exactly one @, non-empty local part and domain with a dot.
        var at = value.IndexOf('@');
        return at > 0
            && value.LastIndexOf('@') == at
            && value.Length - at > 3
            && value[(at + 1)..].Contains('.');
    }
}
