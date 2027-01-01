using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text;

namespace Recall.Api.Auth;

/// <summary>
/// Signed double-submit CSRF token (OWASP): "nonce.HMAC(familyId.nonce)". The
/// same value is sent as a readable cookie and must be echoed in a header, and
/// the HMAC binds it to one login session (refresh-token family).
/// </summary>
public class CsrfTokenService(byte[] key)
{
    public const string CookieName = "recall_csrf";
    public const string HeaderName = "X-CSRF-Token";

    public static CsrfTokenService FromJwtSecret(string jwtSecret) =>
        new(
            HKDF.DeriveKey(
                HashAlgorithmName.SHA256,
                Convert.FromBase64String(jwtSecret),
                32,
                info: "recall-csrf-v1"u8.ToArray()
            )
        );

    public string Create(Guid familyId)
    {
        var nonce = Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(32));
        return $"{nonce}.{Sign(familyId, nonce)}";
    }

    /// <summary>Header equals cookie AND the signature matches this session's family.</summary>
    public bool Validate(string? header, string? cookie, Guid familyId)
    {
        if (string.IsNullOrEmpty(header) || string.IsNullOrEmpty(cookie))
            return false;
        if (!FixedEquals(header, cookie))
            return false;
        var parts = header.Split('.');
        return parts.Length == 2 && FixedEquals(Sign(familyId, parts[0]), parts[1]);
    }

    private string Sign(Guid familyId, string nonce) =>
        Base64Url.EncodeToString(
            HMACSHA256.HashData(key, Encoding.UTF8.GetBytes($"{familyId:N}.{nonce}"))
        );

    private static bool FixedEquals(string a, string b) =>
        CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(a),
            Encoding.UTF8.GetBytes(b)
        );
}
