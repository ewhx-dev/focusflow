using System.Text.Json;
using System.Text.Json.Serialization;
using FocusFlow.Core;

namespace FocusFlow.Infrastructure;

public sealed class JsonWorkspaceStore : IWorkspaceStore
{
    private static readonly JsonSerializerOptions SerializerOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = true,
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) }
    };

    private readonly string _filePath;
    private readonly SemaphoreSlim _gate = new(1, 1);
    private WorkspaceSnapshot? _snapshot;

    public JsonWorkspaceStore(string filePath)
    {
        _filePath = Path.GetFullPath(filePath);
    }

    public async Task<WorkspaceSnapshot> ReadAsync(CancellationToken cancellationToken = default)
    {
        await _gate.WaitAsync(cancellationToken);
        try
        {
            await EnsureLoadedAsync(cancellationToken);
            return Clone(_snapshot!);
        }
        finally
        {
            _gate.Release();
        }
    }

    public async Task<TResult> UpdateAsync<TResult>(
        Func<WorkspaceSnapshot, (WorkspaceSnapshot Snapshot, TResult Result)> update,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(update);

        await _gate.WaitAsync(cancellationToken);
        try
        {
            await EnsureLoadedAsync(cancellationToken);
            var (snapshot, result) = update(Clone(_snapshot!));
            var nextSnapshot = Clone(snapshot);
            await PersistAsync(nextSnapshot, cancellationToken);
            _snapshot = nextSnapshot;
            return result;
        }
        finally
        {
            _gate.Release();
        }
    }

    private async Task EnsureLoadedAsync(CancellationToken cancellationToken)
    {
        if (_snapshot is not null)
        {
            return;
        }

        if (!File.Exists(_filePath))
        {
            _snapshot = WorkspaceSnapshot.Empty;
            return;
        }

        await using var stream = new FileStream(
            _filePath,
            FileMode.Open,
            FileAccess.Read,
            FileShare.Read,
            bufferSize: 16 * 1024,
            useAsync: true);

        _snapshot = await JsonSerializer.DeserializeAsync<WorkspaceSnapshot>(
            stream,
            SerializerOptions,
            cancellationToken) ?? throw new InvalidDataException("The FocusFlow workspace file is empty or invalid.");
    }

    private async Task PersistAsync(WorkspaceSnapshot snapshot, CancellationToken cancellationToken)
    {
        var directory = Path.GetDirectoryName(_filePath)
            ?? throw new InvalidOperationException("The workspace data path must include a directory.");
        Directory.CreateDirectory(directory);

        var temporaryPath = $"{_filePath}.{Guid.NewGuid():N}.tmp";
        await using (var stream = new FileStream(
            temporaryPath,
            FileMode.CreateNew,
            FileAccess.Write,
            FileShare.None,
            bufferSize: 16 * 1024,
            FileOptions.Asynchronous | FileOptions.WriteThrough))
        {
            await JsonSerializer.SerializeAsync(stream, snapshot, SerializerOptions, cancellationToken);
            await stream.FlushAsync(cancellationToken);
            stream.Flush(flushToDisk: true);
        }

        File.Move(temporaryPath, _filePath, overwrite: true);
    }

    private static WorkspaceSnapshot Clone(WorkspaceSnapshot snapshot) =>
        new(new List<FocusTask>(snapshot.Tasks), new List<FocusSession>(snapshot.Sessions), snapshot.ActiveSession);
}
