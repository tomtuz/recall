using System.Net;

namespace Recall.Api.Faults;

/// <summary>A visitor's address without its last part: 203.0.113.0 for IPv4, the first 48 bits for IPv6.
/// The receiver of fault reports never learns the whole one.</summary>
public static class ShortAddress
{
    public static string Of(IPAddress address)
    {
        if (address.IsIPv4MappedToIPv6)
            address = address.MapToIPv4();
        var bytes = address.GetAddressBytes();
        Array.Clear(bytes, bytes.Length == 4 ? 3 : 6, bytes.Length == 4 ? 1 : 10);
        return new IPAddress(bytes).ToString();
    }
}
