using AssistanceDispatch.Domain.Entities;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Application.Interfaces;

public interface IProviderRepository
{
    Task AddAsync(Provider provider, CancellationToken ct = default);
    Task<Provider?> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<IReadOnlyList<Provider>> ListOnlineWithLocationAsync(DateTimeOffset locationUpdatedAfter, CancellationToken ct = default);
    Task<bool> TryAssignRequestAtomicallyAsync(
        Guid providerId,
        Guid requestId,
        ServiceType serviceType,
        CancellationToken ct = default);
    Task<IReadOnlyList<Provider>> FindEligibleWithinRadiusAsync(
        Location origin,
        Radius radius,
        ServiceType serviceType,
        DateTimeOffset locationUpdatedAfter,
        IReadOnlyCollection<Guid> excludedProviderIds,
        CancellationToken ct = default);
}
