using System.Buffers;
using System.Buffers.Binary;
using System.Buffers.Text;
using System.Security.Cryptography;

namespace Recall.Api.Pictures;

/// <summary>Sign a session id and deadline for picture reads only. A live session is still
/// required.</summary>
public sealed class PictureTicket(string jwtSecret)
{
    private readonly byte[] key = HKDF.DeriveKey(
        HashAlgorithmName.SHA256,
        Convert.FromBase64String(jwtSecret),
        32,
        info: "recall-picture-v1"u8.ToArray()
    );
    private const int Body = 16 + sizeof(long);
    private const int Size = Body + HMACSHA256.HashSizeInBytes;

    public string Create(Guid family, DateTimeOffset expires)
    {
        Span<byte> data = stackalloc byte[Size];
        family.TryWriteBytes(data);
        BinaryPrimitives.WriteInt64BigEndian(data[16..], expires.ToUnixTimeSeconds());
        HMACSHA256.HashData(key, data[..Body], data[Body..]);
        return Base64Url.EncodeToString(data);
    }

    public bool TryRead(string ticket, out Guid family)
    {
        family = default;
        Span<byte> data = stackalloc byte[Size];
        Span<byte> expected = stackalloc byte[HMACSHA256.HashSizeInBytes];
        if (
            ticket.Length != Base64Url.GetEncodedLength(Size)
            || Base64Url.DecodeFromChars(ticket, data, out _, out var length)
                != OperationStatus.Done
            || length != Size
        )
            return false;
        HMACSHA256.HashData(key, data[..Body], expected);
        if (
            !CryptographicOperations.FixedTimeEquals(expected, data[Body..])
            || BinaryPrimitives.ReadInt64BigEndian(data[16..])
                <= DateTimeOffset.UtcNow.ToUnixTimeSeconds()
        )
            return false;
        family = new Guid(data[..16]);
        return true;
    }
}
