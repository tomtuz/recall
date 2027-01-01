using System.Security.Cryptography;
using System.Text;

namespace Recall.Api.Recovery;

public static class PasswordLinkToken
{
    public static string Create() => Convert.ToHexString(RandomNumberGenerator.GetBytes(32));

    internal static bool IsWellFormed(string? token) =>
        token is { Length: 64 } && token.All(char.IsAsciiHexDigitUpper);

    public static byte[] Hash(string token)
    {
        if (!IsWellFormed(token))
            throw new ArgumentException("Invalid password link.");
        return SHA256.HashData(Encoding.ASCII.GetBytes($"Recall:AdministratorReset:{token}"));
    }
}
