using System.Security.Cryptography;

namespace Recall.Api.Auth;

/// <summary>
/// PBKDF2-HMAC-SHA256 with a per-password salt, stored as "iterations.salt.key".
/// 600 000 iterations is the OWASP 2023+ minimum; the stored count versions each
/// hash, so older hashes still verify and are upgraded at the next login.
/// </summary>
public class PasswordHasher
{
    public const int Iterations = 600_000;
    public const int MaxPasswordLength = 128;

    public static string? CheckNew(string? password) =>
        string.IsNullOrWhiteSpace(password) || password.Length < 8
            ? "Password must be at least 8 characters."
        : password.Length > MaxPasswordLength
            ? $"Password must be at most {MaxPasswordLength} characters."
        : null;

    private const int SaltSize = 16;
    private const int KeySize = 32;

    public string Hash(string password)
    {
        var salt = RandomNumberGenerator.GetBytes(SaltSize);
        var key = Rfc2898DeriveBytes.Pbkdf2(
            password,
            salt,
            Iterations,
            HashAlgorithmName.SHA256,
            KeySize
        );
        return $"{Iterations}.{Convert.ToBase64String(salt)}.{Convert.ToBase64String(key)}";
    }

    // Hash of a random password: verifying against it costs the same as a real check.
    private readonly Lazy<string> missingUserHash = new(() =>
        new PasswordHasher().Hash(Guid.NewGuid().ToString())
    );

    /// <summary>Same work as <see cref="Verify"/> for an unknown account, so timing does not
    /// reveal it.</summary>
    public void VerifyMissingUser(string password) => Verify(password, missingUserHash.Value);

    public bool NeedsRehash(string stored) =>
        !int.TryParse(stored.Split('.', 2)[0], out var iterations) || iterations < Iterations;

    public bool Verify(string password, string stored)
    {
        var parts = stored.Split('.', 3);
        if (parts.Length != 3)
            return false;
        if (!int.TryParse(parts[0], out var iterations))
            return false;
        var salt = Convert.FromBase64String(parts[1]);
        var expected = Convert.FromBase64String(parts[2]);
        var actual = Rfc2898DeriveBytes.Pbkdf2(
            password,
            salt,
            iterations,
            HashAlgorithmName.SHA256,
            expected.Length
        );
        return CryptographicOperations.FixedTimeEquals(actual, expected);
    }
}
