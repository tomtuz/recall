using System.Net;
using System.Net.Http.Headers;
using System.Net.Sockets;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading.Channels;

namespace Recall.Api.Faults;

/// <summary>
/// The way of a fault report to a receiver, a container of its own. A visitor's request only puts
/// the report in a short queue: a receiver that is slow, full or gone costs nobody any time. Nothing is tried twice.
/// Without Faults:Receiver every report is refused and nothing is sent anywhere.
/// </summary>
public sealed partial class FaultReports(
    IConfiguration settings,
    IWebHostEnvironment host,
    ILogger<FaultReports> log
) : BackgroundService
{
    public const string Path = "/api/visit-fault";
    public const int Bytes = 24 * 1024,
        PlainBytes = 4 * 1024;

    public sealed record Report(byte[] Body, string Address, string Browser, int? Account);

    // What automated traffic is told apart by. Never a path, a query, a cookie or a token.
    public sealed record Visit(
        string Ip,
        int Status,
        string Route,
        string Ua,
        bool Accept,
        string? Platform,
        string? Mode,
        string? Dest,
        bool? SignedIn
    );

    private readonly Uri? receiver = settings["Faults:Receiver"] is { Length: > 0 } url
        ? new Uri(url)
        : null;
    private readonly Channel<Report> reports = Queue<Report>(64);
    private readonly Channel<Visit> visits = Queue<Visit>(512);
    private bool failing;

    // The version of the page this server ships: the name its build gave the first script.
    private readonly Lazy<string?> shipped = new(() =>
    {
        var page = host.WebRootFileProvider.GetFileInfo("index.html");
        if (!page.Exists)
            return null;
        using var text = new StreamReader(page.CreateReadStream());
        return FirstScript().Match(text.ReadToEnd()) is { Success: true } name
            ? name.Groups[1].Value
            : null;
    });

    [GeneratedRegex(@"/assets/index-([A-Za-z0-9_-]{8})\.js")]
    private static partial Regex FirstScript();

    /// <summary>A page still open from before an update says a version this server does not know. It is kept as
    /// "older", so that the field never carries a word somebody made up.</summary>
    public string Release(string said) => said == shipped.Value ? said : "older";

    public bool On => receiver is not null;

    public bool Add(Report report) => On && reports.Writer.TryWrite(report);

    public void Watch(Visit visit) => visits.Writer.TryWrite(visit);

    // Full: the new one is dropped and nobody waits.
    private static Channel<T> Queue<T>(int size) =>
        Channel.CreateBounded<T>(
            new BoundedChannelOptions(size)
            {
                FullMode = BoundedChannelFullMode.Wait,
                SingleReader = true,
            }
        );

    protected override Task ExecuteAsync(CancellationToken stoppingToken) =>
        receiver is null
            ? Task.CompletedTask
            : Task.WhenAll(Send(receiver, stoppingToken), Tell(receiver, stoppingToken));

    private async Task Send(Uri to, CancellationToken stop)
    {
        using var http = new HttpClient(
            new SocketsHttpHandler
            {
                ConnectTimeout = TimeSpan.FromSeconds(1),
                PooledConnectionLifetime = TimeSpan.FromMinutes(1),
                ActivityHeadersPropagator = null,
                AllowAutoRedirect = false,
                UseCookies = false,
                UseProxy = false,
            }
        )
        {
            Timeout = TimeSpan.FromSeconds(3),
        };
        await foreach (var report in reports.Reader.ReadAllAsync(stop))
        {
            try
            {
                using var request = new HttpRequestMessage(HttpMethod.Post, new Uri(to, Path))
                {
                    Content = new ByteArrayContent(report.Body),
                };
                request.Content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
                request.Headers.Add("X-Visit-IP", report.Address);
                request.Headers.TryAddWithoutValidation("User-Agent", report.Browser);
                if (report.Account is { } account)
                    request.Headers.Add("X-Visit-Account", account.ToString());
                using var answer = await http.SendAsync(request, stop);
                Say(
                    (int)answer.StatusCode is 202 or 400 or 413 or 429
                        ? null
                        : $"answered {(int)answer.StatusCode}"
                );
            }
            catch (Exception) when (!stop.IsCancellationRequested) // an exception that gets out of here would end Recall
            {
                Say("does not answer");
            }
        }
    }

    // One line when it starts to fail and one when it is back; never anything of a report.
    private void Say(string? problem)
    {
        if (failing == (problem is not null))
            return;
        failing = !failing;
        if (failing)
            log.LogWarning(
                "The fault receiver {Problem}; reports are dropped until it is back.",
                problem
            );
        else
            log.LogInformation("The fault receiver answers again.");
    }

    private async Task Tell(Uri to, CancellationToken stop)
    {
        UdpClient? socket = null;
        IPEndPoint? end = null;
        var known = 0L;
        try
        {
            await foreach (var visit in visits.Reader.ReadAllAsync(stop))
            {
                try
                {
                    // a receiver that was started again can have another address
                    if (Environment.TickCount64 - known > 60_000 || known == 0)
                    {
                        known = Environment.TickCount64;
                        var found = await Dns.GetHostAddressesAsync(to.DnsSafeHost, stop);
                        // a name with both kinds of address: IPv4, where the receiver listens
                        var address =
                            found.FirstOrDefault(a => a.AddressFamily == AddressFamily.InterNetwork)
                            ?? found.FirstOrDefault();
                        end = address is null ? null : new IPEndPoint(address, to.Port);
                        if (end is not null && socket?.Client.AddressFamily != end.AddressFamily)
                        {
                            socket?.Dispose();
                            socket = new UdpClient(end.AddressFamily);
                        }
                    }
                    var packet = JsonSerializer.SerializeToUtf8Bytes(
                        visit,
                        JsonSerializerOptions.Web
                    );
                    if (end is not null && socket is not null && packet.Length <= 2048)
                        await socket.SendAsync(packet, end, stop);
                }
                catch (Exception) when (!stop.IsCancellationRequested)
                {
                    end = null;
                }
            }
        }
        finally
        {
            socket?.Dispose();
        }
    }
}
