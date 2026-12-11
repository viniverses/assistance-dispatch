using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Domain.Entities;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.Pricing;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Application.Tests.Fakes;

internal sealed class FakeTimeProvider(DateTimeOffset utcNow) : TimeProvider
{
    public DateTimeOffset CurrentUtcNow { get; set; } = utcNow;
    public override DateTimeOffset GetUtcNow() => CurrentUtcNow;
}

internal sealed class FakeDistanceCalculator(decimal fixedKm = 10m) : IDistanceCalculator
{
    public int CallCount { get; private set; }

    public Task<Distance> CalculateAsync(Location origin, Location destination, CancellationToken ct = default)
    {
        ct.ThrowIfCancellationRequested();
        CallCount++;
        return Task.FromResult(Distance.FromKilometers(fixedKm));
    }
}

internal sealed class FakeTariffProvider : IServiceTariffProvider
{
    private readonly Dictionary<ServiceType, ServiceTariff> _tariffs = new()
    {
        [ServiceType.TowTruck] = ServiceTariff.Create(ServiceType.TowTruck, Money.From(50m), Money.From(5m), Money.From(80m)),
        [ServiceType.Flatbed] = ServiceTariff.Create(ServiceType.Flatbed, Money.From(80m), Money.From(7m), Money.From(120m)),
        [ServiceType.Taxi] = ServiceTariff.Create(ServiceType.Taxi, Money.From(10m), Money.From(3m), Money.From(20m))
    };

    public int CallCount { get; private set; }

    public void Remove(ServiceType serviceType) => _tariffs.Remove(serviceType);

    public Task<ServiceTariff?> GetByServiceTypeAsync(ServiceType serviceType, CancellationToken ct = default)
    {
        CallCount++;
        return Task.FromResult(_tariffs.GetValueOrDefault(serviceType));
    }
}

internal sealed class FakeEventPublisher : IEventPublisher
{
    public List<object> Published { get; } = [];

    public Task PublishAsync<TEvent>(TEvent @event, CancellationToken ct = default) where TEvent : class
    {
        Published.Add(@event);
        return Task.CompletedTask;
    }
}

internal sealed class FakeTransaction : IUnitOfWorkTransaction
{
    public bool Committed { get; private set; }
    public bool RolledBack { get; private set; }
    public CancellationToken? RollbackToken { get; private set; }

    public Task CommitAsync(CancellationToken ct = default)
    {
        Committed = true;
        return Task.CompletedTask;
    }

    public Task RollbackAsync(CancellationToken ct = default)
    {
        RolledBack = true;
        RollbackToken = ct;
        return Task.CompletedTask;
    }

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;
}

internal sealed class FakeUnitOfWork : IUnitOfWork
{
    public int SaveChangesCount { get; private set; }
    public List<object> Published { get; } = [];
    public FakeTransaction LastTransaction { get; private set; } = new();

    public Task<int> SaveChangesAsync(CancellationToken ct = default)
    {
        SaveChangesCount++;
        return Task.FromResult(1);
    }

    public Task PublishAndSaveAsync<TEvent>(TEvent @event, CancellationToken ct = default)
        where TEvent : class
    {
        Published.Add(@event);
        SaveChangesCount++;
        return Task.CompletedTask;
    }

    public Task<IUnitOfWorkTransaction> BeginTransactionAsync(CancellationToken ct = default)
    {
        LastTransaction = new FakeTransaction();
        return Task.FromResult<IUnitOfWorkTransaction>(LastTransaction);
    }

    public async Task<T> ExecuteInTransactionAsync<T>(
        Func<IUnitOfWorkTransaction, CancellationToken, Task<T>> operation,
        CancellationToken ct = default)
    {
        await using var transaction = await BeginTransactionAsync(ct);
        return await operation(transaction, ct);
    }
}

internal sealed class InMemoryRequestRepository : IAssistanceRequestRepository
{
    public Dictionary<Guid, AssistanceRequest> Items { get; } = [];

    public Task AddAsync(AssistanceRequest request, CancellationToken ct = default)
    {
        Items[request.Id] = request;
        return Task.CompletedTask;
    }

    public Task<AssistanceRequest?> GetByIdAsync(Guid id, CancellationToken ct = default) =>
        Task.FromResult(Items.GetValueOrDefault(id));

    public Task<AssistanceRequest?> GetByIdNoTrackingAsync(Guid id, CancellationToken ct = default) =>
        Task.FromResult(Items.GetValueOrDefault(id));

    public Task<IReadOnlyList<AssistanceRequest>> ListByStatusAsync(
        AssistanceRequestStatus? status,
        int? skip = null,
        int? take = null,
        CancellationToken ct = default)
    {
        var list = Items.Values
            .Where(r => !status.HasValue || r.Status == status.Value)
            .OrderByDescending(r => r.CreatedAt)
            .Skip(Math.Max(skip ?? 0, 0))
            .Take(Math.Clamp(take ?? 200, 1, 500))
            .ToList();
        return Task.FromResult<IReadOnlyList<AssistanceRequest>>(list);
    }

    public Task<bool> TryAcceptAtomicallyAsync(
        Guid requestId,
        Guid providerId,
        DateTimeOffset acceptedAt,
        int? estimatedArrivalMinutes = null,
        CancellationToken ct = default)
    {
        if (!Items.TryGetValue(requestId, out var request) || request.Status != AssistanceRequestStatus.Searching)
        {
            return Task.FromResult(false);
        }

        request.Accept(providerId, acceptedAt, estimatedArrivalMinutes);
        return Task.FromResult(true);
    }
}

internal sealed class InMemoryProviderRepository : IProviderRepository
{
    public Dictionary<Guid, Provider> Items { get; } = [];

    public Task AddAsync(Provider provider, CancellationToken ct = default)
    {
        Items[provider.Id] = provider;
        return Task.CompletedTask;
    }

    public Task<Provider?> GetByIdAsync(Guid id, CancellationToken ct = default) =>
        Task.FromResult(Items.GetValueOrDefault(id));

    public Task<Provider?> GetByIdNoTrackingAsync(Guid id, CancellationToken ct = default) =>
        Task.FromResult(Items.GetValueOrDefault(id));

    public Task<IReadOnlyList<Provider>> ListOnlineWithLocationAsync(
        DateTimeOffset locationUpdatedAfter,
        int? skip = null,
        int? take = null,
        CancellationToken ct = default)
    {
        var list = Items.Values
            .Where(p => p.IsAvailable && p.LastLocation is not null && p.LocationUpdatedAt >= locationUpdatedAfter)
            .Skip(Math.Max(skip ?? 0, 0))
            .Take(Math.Clamp(take ?? 200, 1, 500))
            .ToList();
        return Task.FromResult<IReadOnlyList<Provider>>(list);
    }

    public Task<bool> TryAssignRequestAtomicallyAsync(Guid providerId, Guid requestId, ServiceType serviceType, CancellationToken ct = default)
    {
        if (!Items.TryGetValue(providerId, out var provider) ||
            provider.ActiveRequestId is not null ||
            !provider.IsAvailable ||
            !provider.SupportedServices.Contains(serviceType))
        {
            return Task.FromResult(false);
        }

        provider.AssignRequest(requestId, serviceType);
        return Task.FromResult(true);
    }

    public Task<IReadOnlyList<Provider>> FindEligibleWithinRadiusAsync(
        Location origin,
        Radius radius,
        ServiceType serviceType,
        DateTimeOffset locationUpdatedAfter,
        IReadOnlyCollection<Guid> excludedProviderIds,
        int maxResults = 50,
        CancellationToken ct = default)
    {
        return Task.FromResult<IReadOnlyList<Provider>>([]);
    }
}
