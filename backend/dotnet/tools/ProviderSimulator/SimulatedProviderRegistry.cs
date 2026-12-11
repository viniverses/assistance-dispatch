using System.Collections.Concurrent;

namespace ProviderSimulator;

internal sealed class SimulatedProviderRegistry
{
    private readonly ConcurrentDictionary<Guid, SimulatedProvider> _providers = new();
    private readonly ConcurrentDictionary<string, Guid> _idsByName = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<Guid, Task> _inFlightTasks = new();
    private readonly TaskCompletionSource _readyTcs = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public IEnumerable<SimulatedProvider> Values => _providers.Values;

    public bool ContainsId(Guid id) => _providers.ContainsKey(id);

    public bool ContainsName(string name) => _idsByName.ContainsKey(name);

    public void Add(SimulatedProvider provider)
    {
        _providers[provider.Id] = provider;
        _idsByName[provider.Name] = provider.Id;
    }

    public bool TryGetValue(Guid id, out SimulatedProvider provider) =>
        _providers.TryGetValue(id, out provider!);

    public void MarkReady() => _readyTcs.TrySetResult();

    public Task WaitUntilReadyAsync(CancellationToken ct) => _readyTcs.Task.WaitAsync(ct);

    public void TrackTask(Task task)
    {
        var key = Guid.NewGuid();
        _inFlightTasks[key] = task;
        _ = task.ContinueWith(_ => _inFlightTasks.TryRemove(key, out var _), TaskScheduler.Default);
    }

    public Task WaitForInFlightTasksAsync() => Task.WhenAll(_inFlightTasks.Values);
}
