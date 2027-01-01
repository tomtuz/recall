using OtpNet;
using QRCoder;

namespace Recall.Api.Auth;

/// <summary>TOTP two-factor codes (RFC 6238: HMAC-SHA1, 6 digits, 30 s steps).</summary>
public static class TotpService
{
    public const string Issuer = "Recall";

    public static string NewSecret() =>
        Base32Encoding.ToString(KeyGeneration.GenerateRandomKey(20));

    public static string OtpAuthUri(string secret, string accountEmail) =>
        new OtpUri(OtpType.Totp, secret, accountEmail, Issuer).ToString();

    public static string QrPngDataUri(string text)
    {
        using var generator = new QRCodeGenerator();
        using var data = generator.CreateQrCode(text, QRCodeGenerator.ECCLevel.Q);
        return "data:image/png;base64,"
            + Convert.ToBase64String(new PngByteQRCode(data).GetGraphic(6));
    }

    /// <summary>
    /// Accepts the current step ±1 (clock drift). A step at or before
    /// <paramref name="lastUsedStep"/> is rejected so a code cannot be replayed.
    /// </summary>
    public static bool Verify(string secret, string? code, long? lastUsedStep, out long matchedStep)
    {
        matchedStep = 0;
        code = code?.Replace(" ", "");
        if (code is not { Length: 6 } || !code.All(char.IsAsciiDigit))
            return false;
        var totp = new Totp(Base32Encoding.ToBytes(secret));
        if (!totp.VerifyTotp(code, out matchedStep, new VerificationWindow(previous: 1, future: 1)))
            return false;
        return lastUsedStep is null || matchedStep > lastUsedStep;
    }
}
