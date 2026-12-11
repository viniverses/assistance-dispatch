using AssistanceDispatch.Domain.Entities;
using AssistanceDispatch.Domain.Enums;

namespace AssistanceDispatch.Application.Interfaces;

public interface IAssistanceRequestRepository
{
    Task AddAsync(AssistanceRequest request, CancellationToken ct = default);
    Task<AssistanceRequest?> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<AssistanceRequest?> GetByIdNoTrackingAsync(Guid id, CancellationToken ct = default);
    Task<IReadOnlyList<AssistanceRequest>> ListByStatusAsync(
        AssistanceRequestStatus? status,
        int? skip = null,
        int? take = null,
        CancellationToken ct = default);
    Task<bool> TryAcceptAtomicallyAsync(
        Guid requestId,
        Guid providerId,
        DateTimeOffset acceptedAt,
        int? estimatedArrivalMinutes = null,
        CancellationToken ct = default);
}
