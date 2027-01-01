using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Recall.Api.Data;
using Xunit;

namespace Recall.Api.Tests;

/// <summary>A throwaway PostgreSQL cluster in the temp folder on a free port; nothing else is touched.
/// Uses the programs in RECALL_PG_BIN (PostgreSQL 16 or 17) or the usual install folder.</summary>
public sealed class PostgresCluster : IAsyncLifetime
{
    internal static readonly string Bin =
        Environment.GetEnvironmentVariable("RECALL_PG_BIN")
        ?? (
            OperatingSystem.IsWindows()
                ? @"C:\Program Files\PostgreSQL\17\bin"
                : "/usr/lib/postgresql/17/bin"
        );
    private readonly string _root = Path.Combine(
        Path.GetTempPath(),
        "recall-pg-" + Guid.NewGuid().ToString("N")
    );
    private readonly int _port = FreePort();
    private static readonly Lock TimingLock = new();

    private string Data => Path.Combine(_root, "data");

    public async Task InitializeAsync()
    {
        Directory.CreateDirectory(_root);
        // Linux CI prepares one empty cluster. Each fixture starts a private copy, never the template.
        if (
            OperatingSystem.IsLinux()
            && Environment.GetEnvironmentVariable("RECALL_CI_TEMPLATE") is { Length: > 0 } source
        )
        {
            if (File.Exists(Path.Combine(source, "postmaster.pid")))
                throw new InvalidOperationException("The empty test cluster must be stopped.");
            await RunAsync("/bin/cp", "-R", "--", source, Data);
        }
        else
            await RunAsync(
                "initdb",
                "-D",
                Data,
                "-U",
                "postgres",
                "-A",
                "trust",
                "-E",
                "UTF8",
                "--no-sync"
            );
        // Thrown away after the tests, so nothing waits for the disk: slow on many CI computers.
        await File.AppendAllTextAsync(
            Path.Combine(Data, "postgresql.conf"),
            "\nfsync = off\nfull_page_writes = off\n"
        );
        // Debian's shared socket directory belongs to postgres. These tests connect only over loopback.
        if (!OperatingSystem.IsWindows())
            await File.AppendAllTextAsync(
                Path.Combine(Data, "postgresql.conf"),
                "\nunix_socket_directories = ''\n"
            );
        await RunAsync(
            "pg_ctl",
            "-D",
            Data,
            "-o",
            $"-p {_port} -h 127.0.0.1",
            "-l",
            Path.Combine(_root, "pg.log"),
            "-w",
            "start"
        );
    }

    public async Task DisposeAsync()
    {
        NpgsqlConnection.ClearAllPools();
        await RunAsync("pg_ctl", "-D", Data, "-m", "immediate", "-w", "stop");
        Directory.Delete(_root, true);
    }

    /// <summary>Connection string of a new, empty database.</summary>
    public async Task<string> CreateDatabaseAsync()
    {
        var start = Stopwatch.GetTimestamp();
        var name = "t" + Guid.NewGuid().ToString("N");
        await using var connection = new NpgsqlConnection(ConnectionString("postgres"));
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand($"CREATE DATABASE {name}", connection);
        await command.ExecuteNonQueryAsync();
        Measure("database", start);
        return ConnectionString(name);
    }

    public static RecallDbContext Open(string connectionString) =>
        new(new DbContextOptionsBuilder<RecallDbContext>().UseNpgsql(connectionString).Options);

    // A schema of its own for every case is quicker than a whole database.
    public async Task<string> CreateSchemaAsync()
    {
        var start = Stopwatch.GetTimestamp();
        var schema = "case_" + Guid.NewGuid().ToString("N");
        var admin = ConnectionString("postgres");
        await using var connection = new NpgsqlConnection(admin);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand($"CREATE SCHEMA {schema}", connection);
        await command.ExecuteNonQueryAsync();
        Measure("schema", start);
        return new NpgsqlConnectionStringBuilder(admin) { SearchPath = schema }.ConnectionString;
    }

    private string ConnectionString(string database) =>
        $"Host=127.0.0.1;Port={_port};Database={database};Username=postgres";

    private static async Task RunAsync(string tool, params string[] args)
    {
        var start = Stopwatch.GetTimestamp();
        // No redirected output: the server would inherit the pipe and keep it open.
        using var process = Process.Start(
            new ProcessStartInfo(Path.Combine(Bin, tool), args) { CreateNoWindow = true }
        )!;
        using var limit = new CancellationTokenSource(TimeSpan.FromMinutes(2));
        await process.WaitForExitAsync(limit.Token);
        if (process.ExitCode != 0)
            throw new InvalidOperationException($"{tool} exited with {process.ExitCode}.");
        Measure(tool == "pg_ctl" ? args[^1] : tool, start);
    }

    private static void Measure(string name, long start)
    {
        if (Environment.GetEnvironmentVariable("RECALL_CI_TIMINGS") is not { Length: > 0 } dir)
            return;
        var elapsed = (long)Stopwatch.GetElapsedTime(start).TotalMilliseconds;
        lock (TimingLock)
            File.AppendAllText(Path.Combine(dir, "postgres.txt"), $"{name} {elapsed}\n");
    }

    private static int FreePort()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        return ((IPEndPoint)listener.LocalEndpoint).Port;
    }
}
