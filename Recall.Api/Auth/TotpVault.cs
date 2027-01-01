using System.Buffers.Binary;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;

namespace Recall.Api.Auth;

/// <summary>Protects the recoverable TOTP seed, including pending enrollment. The row id is
/// authenticated.</summary>
public sealed class TotpVault
{
    private const string Prefix = "totp:v1:";
    private const int Nonce = 12,
        Tag = 16,
        Seed = 32;
    private readonly byte[] key;
    private readonly TotpVault? previous;

    /// <summary>Development without any configured key: the key is new at every start, so
    /// two-step sign-in of an earlier run cannot be read and has to be set up again.</summary>
    private bool KeyOfThisRun { get; init; }

    public static TotpVault Configure(IConfiguration config, bool development, string signingKey)
    {
        var root = config["Auth:TotpKey"];
        if (string.IsNullOrWhiteSpace(root))
        {
            if (!development)
                throw new InvalidOperationException("Set Auth:TotpKey outside Development.");
            root = signingKey;
        }
        if (
            !development
            && CryptographicOperations.FixedTimeEquals(
                Convert.FromBase64String(root),
                Convert.FromBase64String(signingKey)
            )
        )
            throw new InvalidOperationException("Auth:TotpKey must be independent of Jwt:Secret.");
        var old = config["Auth:PreviousTotpKey"];
        return new TotpVault(root, string.IsNullOrWhiteSpace(old) ? null : new TotpVault(old))
        {
            KeyOfThisRun =
                development
                && string.IsNullOrWhiteSpace(config["Auth:TotpKey"])
                && string.IsNullOrWhiteSpace(config["Jwt:Secret"]),
        };
    }

    public TotpVault(string root, TotpVault? previous = null)
    {
        this.previous = previous;
        var material = Convert.FromBase64String(root);
        if (material.Length < 32)
            throw new InvalidOperationException("TOTP key material is too short.");
        key = HKDF.DeriveKey(
            HashAlgorithmName.SHA256,
            material,
            32,
            info: "Recall.Totp.v1"u8.ToArray()
        );
        CryptographicOperations.ZeroMemory(material);
    }

    private static byte[] Account(int id)
    {
        var data = new byte[4];
        BinaryPrimitives.WriteInt32BigEndian(data, id);
        return data;
    }

    public string Protect(int id, string secret)
    {
        if (
            secret.Length != Seed
            || secret.Any(c => c is not (>= 'A' and <= 'Z' or >= '2' and <= '7'))
        )
            throw new CryptographicException("Invalid TOTP enrollment.");
        var data = new byte[Nonce + Tag + Seed];
        var nonce = data.AsSpan(0, Nonce);
        RandomNumberGenerator.Fill(nonce);
        using var aes = new AesGcm(key, Tag);
        Span<byte> plain = stackalloc byte[Seed];
        Encoding.ASCII.GetBytes(secret, plain);
        aes.Encrypt(nonce, plain, data.AsSpan(Nonce + Tag), data.AsSpan(Nonce, Tag), Account(id));
        CryptographicOperations.ZeroMemory(plain);
        return Prefix + Convert.ToBase64String(data);
    }

    public string Read(int id, string stored)
    {
        Span<byte> data = stackalloc byte[Nonce + Tag + Seed];
        if (
            !stored.StartsWith(Prefix, StringComparison.Ordinal)
            || !Convert.TryFromBase64Chars(stored.AsSpan(Prefix.Length), data, out var length)
            || length != data.Length
        )
            throw new CryptographicException("Invalid protected TOTP enrollment.");
        using var aes = new AesGcm(key, Tag);
        Span<byte> plain = stackalloc byte[Seed];
        aes.Decrypt(
            data[..Nonce],
            data[(Nonce + Tag)..],
            data.Slice(Nonce, Tag),
            plain,
            Account(id)
        );
        var result = Encoding.ASCII.GetString(plain);
        CryptographicOperations.ZeroMemory(plain);
        return result;
    }

    // The only plaintext reader. Check protected rows too, so a wrong deployment key stops startup.
    public async Task UpgradeAsync(RecallDbContext db)
    {
        await using var tx = await db.Database.BeginTransactionAsync();
        var accounts = await db
            .Users.FromSqlRaw(
                """
                SELECT * FROM "Users" WHERE "TotpSecret" IS NOT NULL OR "TotpEnabled" ORDER BY "Id" FOR UPDATE
                """
            )
            .ToListAsync();
        foreach (var account in accounts)
        {
            var value =
                account.TotpSecret ?? throw new CryptographicException("Missing TOTP enrollment.");
            if (!value.StartsWith(Prefix, StringComparison.Ordinal))
                account.TotpSecret = Protect(account.Id, value);
            else
            {
                try
                {
                    Read(account.Id, value);
                }
                catch (AuthenticationTagMismatchException) when (previous != null)
                {
                    account.TotpSecret = Protect(account.Id, previous.Read(account.Id, value));
                }
                catch (AuthenticationTagMismatchException) when (KeyOfThisRun)
                {
                    account.TotpEnabled = false;
                    account.TotpSecret = null;
                    account.TotpLastStep = null;
                }
            }
        }
        await db.SaveChangesAsync();
        await tx.CommitAsync();
    }
}
