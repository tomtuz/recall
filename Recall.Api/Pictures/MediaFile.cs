namespace Recall.Api.Pictures;

/// <summary>An image used in card text, stored once per content hash ("media/{Id}.webp").</summary>
public class MediaFile
{
    public string Id { get; set; } = ""; // 12 hex chars: the first 6 bytes of the SHA-256
    public byte[]? SourceHash { get; set; } // hash of the submitted file, before metadata removal
    public int OwnerId { get; set; }
    public byte[] Bytes { get; set; } = [];
    public DateTime CreatedAt { get; set; }
}
