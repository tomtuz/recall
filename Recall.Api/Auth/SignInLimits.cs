using System.Globalization;
using Recall.Api.Common;

namespace Recall.Api.Auth;

/// <summary>
/// Log-ins of one address per window. A whole class can share one, so only wrong passwords and codes
/// use up its places; a right log-in gives its place back. A second, higher number counts every
/// log-in, because each costs a slow password hash. AttemptThrottle adds the limit per account.
/// </summary>
public sealed class SignInLimits(int wrong, int all, TimeSpan window, TimeProvider clock)
{
    private sealed class Address
    {
        public DateTimeOffset Start;
        public int Asked,
            Wrong,
            Checking,
            Waiting;
        public TaskCompletionSource Answered = NewSignal();
    }

    private readonly Dictionary<string, Address> addresses = [];
    private readonly Lock gate = new();
    private DateTimeOffset swept = clock.GetUtcNow();

    public static SignInLimits From(IConfiguration settings, bool enabled)
    {
        if (!enabled)
            return new(int.MaxValue, int.MaxValue, TimeSpan.FromMinutes(1), TimeProvider.System);
        var wrong = Math.Max(1, settings.GetValue("RateLimiting:AuthPermitLimit", 30));
        return new(
            wrong,
            Math.Max(wrong, settings.GetValue("RateLimiting:SignInPermitLimit", 120)),
            TimeSpan.FromSeconds(
                Math.Max(1, settings.GetValue("RateLimiting:AuthWindowSeconds", 60))
            ),
            TimeProvider.System
        );
    }

    /// <summary>A place for one log-in, or the time until the next window. Places being checked
    /// count as wrong until they are answered, so a burst cannot overshoot: while they fill the
    /// limit, the next log-in waits for one of them instead of being refused.</summary>
    public async Task<(Place? Place, TimeSpan Wait)> EnterAsync(string whose, CancellationToken ct)
    {
        Address address;
        lock (gate)
        {
            Sweep();
            if (!addresses.TryGetValue(whose, out address!))
                addresses[whose] = address = new() { Start = clock.GetUtcNow() };
            Renew(address);
            // A new window resets Asked, but checks and waiters from the previous one still exist.
            if (address.Asked >= all || address.Waiting + address.Checking >= all)
                return (null, Left(address));
            address.Asked++;
            address.Waiting++; // keeps the entry while this log-in is here
        }
        var granted = false;
        try
        {
            while (true)
            {
                Task answered;
                lock (gate)
                {
                    Renew(address);
                    if (address.Wrong >= wrong)
                        return (null, Left(address));
                    if (address.Wrong + address.Checking < wrong)
                    {
                        address.Waiting--;
                        address.Checking++;
                        granted = true;
                        return (new Place(right => Leave(address, right)), default);
                    }
                    answered = address.Answered.Task;
                }
                await answered.WaitAsync(ct);
            }
        }
        finally
        {
            if (!granted)
                lock (gate)
                    address.Waiting--;
        }
    }

    public static HeaderResult TooMany(TimeSpan wait) =>
        new(
            ApiErrors.Create(
                StatusCodes.Status429TooManyRequests,
                "RATE_LIMITED",
                "Too many requests. Try again later."
            ),
            "Retry-After",
            Math.Max(1, Math.Ceiling(wait.TotalSeconds)).ToString(CultureInfo.InvariantCulture)
        );

    private static TaskCompletionSource NewSignal() =>
        new(TaskCreationOptions.RunContinuationsAsynchronously);

    private TimeSpan Left(Address address) => address.Start + window - clock.GetUtcNow();

    private void Renew(Address address)
    {
        if (Left(address) > TimeSpan.Zero)
            return;
        address.Start = clock.GetUtcNow();
        address.Asked = address.Wrong = 0;
    }

    private void Sweep()
    {
        var now = clock.GetUtcNow();
        if (now - swept < window)
            return;
        swept = now;
        foreach (var (whose, address) in addresses)
            if (address is { Checking: 0, Waiting: 0 } && now - address.Start >= window)
                addresses.Remove(whose);
    }

    private void Leave(Address address, bool right)
    {
        TaskCompletionSource answered;
        lock (gate)
        {
            Renew(address);
            address.Checking--;
            if (!right)
                address.Wrong++;
            answered = address.Answered;
            address.Answered = NewSignal();
        }
        answered.SetResult();
    }

    /// <summary>Counts as wrong when it is left, unless <see cref="GiveBack"/> was called: an error
    /// or a broken connection is no free try.</summary>
    public sealed class Place(Action<bool> leave) : IDisposable
    {
        private bool right;

        public void GiveBack() => right = true;

        public void Dispose() => leave(right);
    }
}
