using System.Text;
using Microsoft.AspNetCore.Mvc;
using Recall.Api.Common;

namespace Recall.Api.Account;

/// <summary>Names a person may not take, because they read as the site itself. Only the whole name
/// counts: "Adminas Petraitis" is fine. Accounts that have such a name already keep it.</summary>
public static class DisplayNames
{
    private static readonly HashSet<string> Taken =
    [
        "admin",
        "administrator",
        "administratorius",
        "recall",
        "moderator",
        "support",
    ];

    // Each letter, then what looks like it: accents, Cyrillic, Greek, small capitals. Capitals stand
    // here only where they look different from their small letter. A table, because the server runs
    // without the system's language data and so must not count on string.Normalize.
    private static readonly Dictionary<int, char> LookAlikes = Table(
        "aàáâãäåāăąǎаαɑᴀΑА",
        "cçćĉċčсϲᴄСϹ",
        "dďđԁɗᴅ",
        "eèéêëēĕėęěеёєεᴇΕЕЁ",
        "iìíîïĩīĭįıіїιɪΙІЇİ",
        "lĺļľŀłӏʟӀ",
        "mмᴍΜМ",
        "nñńņňŉпηոɴΝ",
        "oòóôõöøōŏőоοօᴏΟОՕ",
        "pрρᴘΡР",
        "rŕŗřгʀ",
        "sśŝşšșſѕꜱЅ",
        "tţťŧțтτᴛΤТ",
        "uùúûüũūŭůűųυսᴜ"
    );

    public static ObjectResult Refusal() =>
        ApiErrors.Create(
            StatusCodes.Status400BadRequest,
            "VALIDATION_ERROR",
            "Please choose another name."
        );

    /// <summary>Compared without capitals, spaces and signs, with look-alike letters read as
    /// Latin.</summary>
    public static bool Reserved(string name)
    {
        var plain = new StringBuilder();
        foreach (var rune in name.EnumerateRunes())
        {
            if (Latin(rune) is { } letter)
                plain.Append(letter);
            else if (Rune.IsLetterOrDigit(rune))
                plain.Append(rune);
        }
        return Taken.Contains(plain.ToString());
    }

    private static char? Latin(Rune rune) =>
        rune.Value switch
        {
            >= 0xFF21 and <= 0xFF3A => (char)('a' + rune.Value - 0xFF21), // full width
            >= 0xFF41 and <= 0xFF5A => (char)('a' + rune.Value - 0xFF41),
            >= 0x24B6 and <= 0x24E9 => (char)('a' + (rune.Value - 0x24B6) % 26), // in circles
            >= 0x1D400 and <= 0x1D6A3 => (char)('a' + (rune.Value - 0x1D400) % 26), // mathematical
            _ when LookAlikes.TryGetValue(rune.Value, out var same) => same,
            _ => LookAlikes.TryGetValue(Rune.ToLowerInvariant(rune).Value, out var small) ? small
            : Rune.ToLowerInvariant(rune) is { IsAscii: true } ascii && Rune.IsLetterOrDigit(ascii)
                ? (char)ascii.Value
            : null,
        };

    private static Dictionary<int, char> Table(params string[] rows) =>
        rows.SelectMany(row => row.Select(c => ((int)c, row[0]))).ToDictionary();
}
