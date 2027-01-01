using Recall.Api.Cards;

namespace Recall.Api.Common;

public static class Validation
{
    /// <summary>Upper bound for one bulk import request (keeps one request's work
    /// bounded).</summary>
    public const int MaxImportCards = 500;

    public static string? CheckTitle(string? value, int maxLength, string fieldName)
    {
        if (value?.Length > maxLength)
            return $"{fieldName} must be at most {maxLength} characters.";
        if (InputLimits.Blank(value))
            return $"{fieldName} is required.";
        return CheckOptionalText(value, maxLength, fieldName);
    }

    public static string? CheckDifficulty(int? difficulty)
    {
        if (difficulty is null)
            return null;
        if (difficulty < 1 || difficulty > 5)
            return "Difficulty must be between 1 and 5.";
        return null;
    }

    /// <summary>PATCH semantics: validate only supplied fields, never accept empty
    /// values.</summary>
    public static string? CheckOptionalTitle(string? value, int maxLength, string fieldName)
    {
        if (value is null)
            return null;
        if (value.Length > maxLength)
            return $"{fieldName} must be at most {maxLength} characters.";
        if (InputLimits.Blank(value))
            return $"{fieldName} cannot be empty.";
        return CheckOptionalText(value, maxLength, fieldName);
    }

    /// <summary>PATCH semantics: validate only supplied fields. Optional text allows empty
    /// values ("" = clear); length cap still applies.</summary>
    public static string? CheckOptionalText(string? value, int maxLength, string fieldName)
    {
        if (value is null)
            return null;
        if (value.Length > maxLength)
            return $"{fieldName} must be at most {maxLength} characters.";
        if (
            InputLimits.Hidden(
                value,
                fieldName is "Question" or "Answer" or "Hint" or "Summary" or "Description"
            )
        )
            return $"{fieldName} contains an invisible control character.";
        return null;
    }

    /// <summary>Icon ids are short kebab-case names; "" clears the icon (PATCH), null leaves
    /// it.</summary>
    public static string? CheckIcon(string? value)
    {
        if (string.IsNullOrEmpty(value))
            return null;
        return
            value.Length <= 40
            && System.Text.RegularExpressions.Regex.IsMatch(value, @"^[a-z0-9][a-z0-9-]{0,39}\z")
            ? null
            : "Icon must be an icon id (lowercase letters, digits and hyphens, at most 40).";
    }

    public static string? CheckVisibility(string? value)
    {
        if (value is null)
            return null;
        if (value != "Public" && value != "Private")
            return "Visibility must be 'Public' or 'Private'.";
        return null;
    }

    /// <summary>Query filter: the name of a card state in any case; numbers and flag lists
    /// ("New,Review"), which Enum.TryParse would take, are refused.</summary>
    public static string? CheckCardState(string? value, out CardState? state)
    {
        state = null;
        if (value is null)
            return null;
        var name = Enum.GetNames<CardState>()
            .FirstOrDefault(n => string.Equals(n, value, StringComparison.OrdinalIgnoreCase));
        if (name is null)
            return $"Use one of: {string.Join(", ", Enum.GetNames<CardState>())}.";
        state = Enum.Parse<CardState>(name);
        return null;
    }

    public static bool IsValidEmail(string value)
    {
        // Simple student-level check: no whitespace, exactly one @, non-empty local
        // part, and a domain of at least two non-empty dot-separated labels.
        if (value.Any(char.IsWhiteSpace) || InputLimits.Hidden(value, joiners: false))
            return false;
        var at = value.IndexOf('@');
        if (at <= 0 || value.LastIndexOf('@') != at)
            return false;
        var labels = value[(at + 1)..].Split('.');
        return labels.Length >= 2 && labels.All(label => label.Length > 0);
    }
}
