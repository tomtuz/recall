using System.Buffers.Binary;

namespace Recall.Api.Pictures;

/// <summary>Rebuild a still WebP with only the frame, alpha and a bounded RGB profile.
/// The compressed pixel streams are copied, not decoded.</summary>
public static class PictureCodec
{
    public const int MaxMediaBytes = 4 * 1024 * 1024;
    public const int MaxEdge = 4096,
        MaxPixels = 4_194_304;
    public const int MaxProfileBytes = 64 * 1024;

    public enum Result
    {
        Ok,
        Invalid,
        TooLarge,
    }

    private static int UInt24(ReadOnlySpan<byte> data) => data[0] | data[1] << 8 | data[2] << 16;

    private static bool TooLarge(int w, int h) => w > MaxEdge || h > MaxEdge || w * h > MaxPixels;

    // Stripping a Display P3 profile changes the rendered colours. Check its header and tag bounds.
    private static bool RgbProfile(ReadOnlySpan<byte> data)
    {
        if (
            data.Length < 132
            || BinaryPrimitives.ReadUInt32BigEndian(data) != data.Length
            || !data[16..20].SequenceEqual("RGB "u8)
            || !data[36..40].SequenceEqual("acsp"u8)
        )
            return false;
        var count = BinaryPrimitives.ReadUInt32BigEndian(data[128..]);
        if (count == 0 || count > (data.Length - 132) / 12)
            return false;
        for (var i = 0; i < count; i++)
        {
            var entry = data[(132 + 12 * i)..];
            var offset = BinaryPrimitives.ReadUInt32BigEndian(entry[4..]);
            var length = BinaryPrimitives.ReadUInt32BigEndian(entry[8..]);
            if (
                offset < 132 + count * 12
                || offset % 4 != 0
                || length < 8
                || length > data.Length - offset
            )
                return false;
        }
        return true;
    }

    public static Result Clean(ReadOnlySpan<byte> file, out byte[] output)
    {
        output = [];
        if (file.Length > MaxMediaBytes)
            return Result.TooLarge;
        if (
            file.Length < 20
            || !file[..4].SequenceEqual("RIFF"u8)
            || !file[8..12].SequenceEqual("WEBP"u8)
            || BinaryPrimitives.ReadUInt32LittleEndian(file[4..]) != file.Length - 8
        )
            return Result.Invalid;

        ReadOnlySpan<byte> extended = default,
            profile = default,
            alpha = default,
            frame = default;
        var (width, height) = (0, 0);
        var hasAlpha = false;
        var remaining = file[12..];
        while (!remaining.IsEmpty)
        {
            if (remaining.Length < 8)
                return Result.Invalid;
            var size = BinaryPrimitives.ReadUInt32LittleEndian(remaining[4..]);
            if (size > remaining.Length - 8)
                return Result.Invalid;
            var end = 8 + (int)(size + (size & 1));
            if (end > remaining.Length || ((size & 1) != 0 && remaining[end - 1] != 0))
                return Result.Invalid;
            var first = remaining.Length == file.Length - 12;
            var chunk = remaining[..end];
            var type = chunk[..4];
            var data = chunk.Slice(8, (int)size);
            remaining = remaining[end..];

            if (type.SequenceEqual("ANIM"u8) || type.SequenceEqual("ANMF"u8))
                return Result.Invalid;
            if (type.SequenceEqual("VP8X"u8))
            {
                if (!first || size != 10 || (data[0] & 0xc3) != 0 || UInt24(data[1..]) != 0)
                    return Result.Invalid;
                extended = chunk;
                width = 1 + UInt24(data[4..]);
                height = 1 + UInt24(data[7..]);
                if (TooLarge(width, height))
                    return Result.TooLarge;
                continue;
            }
            if (type.SequenceEqual("ICCP"u8))
            {
                if (size > MaxProfileBytes)
                    return Result.TooLarge;
                if (
                    extended.IsEmpty
                    || !profile.IsEmpty
                    || !frame.IsEmpty
                    || !alpha.IsEmpty
                    || !RgbProfile(data)
                )
                    return Result.Invalid;
                profile = chunk;
                continue;
            }
            if (type.SequenceEqual("ALPH"u8))
            {
                if (
                    extended.IsEmpty
                    || !frame.IsEmpty
                    || !alpha.IsEmpty
                    || size < 2
                    || (data[0] & 0xe2) != 0
                    || ((data[0] & 1) == 0 && size != width * height + 1)
                )
                    return Result.Invalid;
                alpha = chunk;
                hasAlpha = true;
                continue;
            }

            int w,
                h;
            if (type.SequenceEqual("VP8L"u8))
            {
                if (
                    !alpha.IsEmpty
                    || size <= 5
                    || data[0] != 0x2f
                    || (data[4] & 0xe0) != 0
                    || data[5..].IndexOfAnyExcept((byte)0) < 0
                )
                    return Result.Invalid;
                var bits = BinaryPrimitives.ReadUInt32LittleEndian(data[1..]);
                w = 1 + (int)(bits & 0x3fff);
                h = 1 + (int)((bits >> 14) & 0x3fff);
                hasAlpha = (bits & (1u << 28)) != 0;
            }
            else if (type.SequenceEqual("VP8 "u8))
            {
                // Visible key frame, supported version, start code, bounded first partition, no scaling.
                if (size <= 10 || (data[0] & 0x19) != 0x10 || UInt24(data[3..]) != 0x2a019d)
                    return Result.Invalid;
                var partition = UInt24(data) >> 5;
                if (partition == 0 || partition >= size - 10)
                    return Result.Invalid;
                w = BinaryPrimitives.ReadUInt16LittleEndian(data[6..]);
                h = BinaryPrimitives.ReadUInt16LittleEndian(data[8..]);
                if (w is 0 or > 0x3fff || h is 0 or > 0x3fff)
                    return Result.Invalid;
            }
            else
                continue;

            if (!frame.IsEmpty)
                return Result.Invalid;
            if (TooLarge(w, h))
                return Result.TooLarge;
            if (!extended.IsEmpty && (w != width || h != height))
                return Result.Invalid;
            frame = chunk;
        }
        if (frame.IsEmpty)
            return Result.Invalid;

        output = new byte[12 + extended.Length + profile.Length + alpha.Length + frame.Length];
        file[..12].CopyTo(output);
        BinaryPrimitives.WriteUInt32LittleEndian(output.AsSpan(4), (uint)output.Length - 8);
        if (!extended.IsEmpty)
        {
            extended.CopyTo(output.AsSpan(12));
            output[20] = (byte)((hasAlpha ? 0x10 : 0) | (profile.IsEmpty ? 0 : 0x20));
        }
        profile.CopyTo(output.AsSpan(12 + extended.Length));
        alpha.CopyTo(output.AsSpan(12 + extended.Length + profile.Length));
        frame.CopyTo(output.AsSpan(12 + extended.Length + profile.Length + alpha.Length));
        return Result.Ok;
    }
}
