using OtpNet;
using Recall.Api.Auth;
using Xunit;

namespace Recall.Api.Tests;

public class AuthSecurityTests
{
    private static readonly CsrfTokenService Csrf = CsrfTokenService.FromJwtSecret(
        Convert.ToBase64String(new byte[64])
    );

    [Fact]
    public void Csrf_token_validates_only_with_matching_cookie_and_session()
    {
        var session = Guid.NewGuid();
        var token = Csrf.Create(session);

        Assert.True(Csrf.Validate(token, token, session));
        Assert.False(Csrf.Validate(null, token, session)); // header missing (cross-site form)
        Assert.False(Csrf.Validate(token, null, session)); // cookie missing
        Assert.False(Csrf.Validate(token, Csrf.Create(session), session)); // header != cookie
        Assert.False(Csrf.Validate(token, token, Guid.NewGuid())); // token from another session
        var forged = token.Split('.')[0] + ".AAAA";
        Assert.False(Csrf.Validate(forged, forged, session)); // attacker-made signature
    }

    [Fact]
    public void Totp_accepts_current_code_once_and_rejects_others()
    {
        var secret = TotpService.NewSecret();
        var code = new Totp(Base32Encoding.ToBytes(secret)).ComputeTotp();

        Assert.True(TotpService.Verify(secret, code, null, out var step));
        Assert.False(TotpService.Verify(secret, code, step, out _)); // replay of the same step
        Assert.False(TotpService.Verify(secret, "12345", null, out _)); // wrong length
        Assert.False(TotpService.Verify(secret, "abcdef", null, out _));
        Assert.False(TotpService.Verify(secret, null, null, out _));
    }

    [Fact]
    public void Totp_matches_rfc6238_sha1_vector()
    {
        // RFC 6238 Appendix B: secret "12345678901234567890", T = 59 s -> 94287082 (8 digits).
        var key = "12345678901234567890"u8.ToArray();
        var totp = new Totp(key, totpSize: 8);
        Assert.Equal(
            "94287082",
            totp.ComputeTotp(DateTimeOffset.FromUnixTimeSeconds(59).UtcDateTime)
        );
    }

    [Fact]
    public void Otpauth_uri_and_qr_code_are_generated()
    {
        var secret = TotpService.NewSecret();
        var uri = TotpService.OtpAuthUri(secret, "learner@example.com");
        Assert.StartsWith("otpauth://totp/", uri);
        Assert.Contains($"secret={secret}", uri);
        Assert.StartsWith("data:image/png;base64,", TotpService.QrPngDataUri(uri));
    }
}
