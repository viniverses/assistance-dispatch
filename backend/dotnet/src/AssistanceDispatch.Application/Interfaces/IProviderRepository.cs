using AssistanceDispatch.Domain.Entities;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Application.Interfaces;

public interface IProviderRepository
{
    Task AddAsync(Provider provider, CancellationToken ct = default);
    Task<Provider?> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<Provider?> GetByIdNoTrackingAsync(Guid id, CancellationToken ct = default);
    Task<IReadOnlyList<Provider>> ListOnlineWithLocationAsync(
        DateTimeOffset locationUpdatedAfter,
        int? skip = null,
        int? take = null,
        CancellationToken ct = default);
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
        int maxResults = 50,
        CancellationToken ct = default);
}
