using System.Buffers.Binary;
using System.Text;
using Recall.Api.Pictures;
using Xunit;
using Result = Recall.Api.Pictures.PictureCodec.Result;

namespace Recall.Api.Tests;

public class PictureCodecTests
{
    private static readonly byte[] Lossless = Convert.FromBase64String(
        "UklGRhwAAABXRUJQVlA4TA8AAAAvB8ABAAcQ0f/+ByKi/wEA"
    )[12..];
    private static readonly byte[] Lossy = Convert.FromBase64String(
        "UklGRj4AAABXRUJQVlA4IDIAAADwAQCdASoIAAgAAMASJaACdLoB+AAETAAA/v5mof/60c/XRP9aOf+tHP/lKotU24oAAA=="
    )[12..];

    private static byte[] Chunk(string name, byte[] payload)
    {
        var chunk = new byte[8 + payload.Length + (payload.Length % 2)];
        Encoding.ASCII.GetBytes(name).CopyTo(chunk, 0);
        BinaryPrimitives.WriteUInt32LittleEndian(chunk.AsSpan(4), (uint)payload.Length);
        payload.CopyTo(chunk, 8);
        return chunk;
    }

    private static byte[] FileOf(params byte[][] chunks) =>
        Chunk("RIFF", [.. "WEBP"u8, .. chunks.SelectMany(c => c)]);

    private static byte[] Extended(byte flags = 0) =>
        Chunk("VP8X", [flags, 0, 0, 0, 7, 0, 0, 7, 0, 0]);

    public static byte[] WithMetadata() =>
        FileOf(
            Extended(0x1c),
            Chunk("EXIF", [1, 2, 3]),
            Lossless,
            Chunk("XMP ", [4, 5]),
            Chunk("junk", [6])
        );

    private static void Reject(byte[] bytes, Result expected = Result.Invalid)
    {
        Assert.Equal(expected, PictureCodec.Clean(bytes, out var output));
        Assert.Empty(output);
    }

    [Fact]
    public void Strips_ancillary_chunks_and_corrects_flags_without_altering_pixels()
    {
        Assert.Equal(Result.Ok, PictureCodec.Clean(WithMetadata(), out var clean));
        Assert.Equal(FileOf(Extended(), Lossless), clean);
        var alpha = Chunk("ALPH", new byte[65]);
        Assert.Equal(Result.Ok, PictureCodec.Clean(FileOf(Extended(), alpha, Lossy), out clean));
        Assert.Equal(FileOf(Extended(0x10), alpha, Lossy), clean);
        Assert.Equal(Result.Ok, PictureCodec.Clean(FileOf(Lossy), out clean));
        Assert.Equal(FileOf(Lossy), clean);
    }

    [Fact]
    public void Rejects_truncation_overflow_trailing_garbage_and_nonzero_padding()
    {
        var bytes = WithMetadata();
        for (var n = 0; n < bytes.Length; n++)
            Reject(bytes[..n]);
        Reject([.. bytes, 0]);
        Reject(FileOf(Lossless, [1, 2]));
        var frame = Lossless.ToArray();
        frame[^1] = 1;
        Reject(FileOf(frame));
        foreach (var size in new uint[] { 0, 5, 14, 17, uint.MaxValue })
        {
            BinaryPrimitives.WriteUInt32LittleEndian(frame.AsSpan(4), size);
            Reject(FileOf(frame));
        }
        Reject(FileOf(Chunk("VP8L", Lossless[8..13])));
        Reject(FileOf(Chunk("VP8 ", Lossy[8..19])));
    }

    [Fact]
    public void Rejects_animation_duplicate_frames_wrong_order_and_invalid_headers()
    {
        Reject(FileOf(Extended(2), Lossy));
        foreach (var name in new[] { "ANIM", "ANMF" })
            Reject(FileOf(Lossy, Chunk(name, [])));
        Reject(FileOf(Lossy, Lossless));
        Reject(FileOf(Lossy, Extended()));
        Reject(FileOf(Extended(), Extended(), Lossless));
        Reject(FileOf(Extended(1), Lossless));
        Reject(FileOf(Extended()));
        var alpha = Chunk("ALPH", new byte[65]);
        Reject(FileOf(Extended(), alpha, Lossless));
        Reject(FileOf(Extended(), Lossy, alpha));
        Reject(FileOf(Extended(), alpha, alpha, Lossy));
        Reject(FileOf(Extended(), Chunk("ALPH", [0, 0]), Lossy));
        Reject(FileOf(Extended(), Chunk("ALPH", [2, 0]), Lossy));
        Reject(FileOf(Extended(), Chunk("ICCP", new byte[144]), Lossy));
        var frame = Lossy.ToArray();
        frame[8] |= 1;
        Reject(FileOf(frame));
        frame = Lossless.ToArray();
        frame[12] |= 0x20;
        Reject(FileOf(frame));
    }

    [Fact]
    public void Checks_both_canvas_and_frame_limits_and_matching_dimensions()
    {
        var canvas = Extended();
        canvas[12] = 8;
        Reject(FileOf(canvas, Lossless));
        canvas[14] = 1;
        Reject(FileOf(canvas, Lossy), Result.TooLarge);
        var frame = Lossy.ToArray();
        BinaryPrimitives.WriteUInt16LittleEndian(frame.AsSpan(14), 4097);
        Reject(FileOf(frame), Result.TooLarge);
        frame = Lossless.ToArray();
        BinaryPrimitives.WriteUInt32LittleEndian(frame.AsSpan(9), 2048 | (2048 << 14));
        Reject(FileOf(Extended(), frame), Result.TooLarge);
        Reject(
            FileOf(Extended(), Chunk("ICCP", new byte[PictureCodec.MaxProfileBytes + 1]), Lossy),
            Result.TooLarge
        );
        Reject(new byte[PictureCodec.MaxMediaBytes + 1], Result.TooLarge);
    }
}
