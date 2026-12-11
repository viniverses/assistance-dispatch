using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Domain.Entities;
using AssistanceDispatch.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace AssistanceDispatch.Infrastructure.Persistence.Repositories;

internal sealed class AssistanceRequestRepository(AppDbContext dbContext) : IAssistanceRequestRepository
{
    public async Task AddAsync(AssistanceRequest request, CancellationToken ct = default)
    {
        await dbContext.AssistanceRequests.AddAsync(request, ct);
    }

    public async Task<AssistanceRequest?> GetByIdAsync(Guid id, CancellationToken ct = default)
    {
        return await dbContext.AssistanceRequests.FirstOrDefaultAsync(r => r.Id == id, ct);
    }

    public async Task<AssistanceRequest?> GetByIdNoTrackingAsync(Guid id, CancellationToken ct = default)
    {
        return await dbContext.AssistanceRequests.AsNoTracking().FirstOrDefaultAsync(r => r.Id == id, ct);
    }

    public async Task<IReadOnlyList<AssistanceRequest>> ListByStatusAsync(
        AssistanceRequestStatus? status,
        int? skip = null,
        int? take = null,
        CancellationToken ct = default)
    {
        var query = dbContext.AssistanceRequests.AsNoTracking();

        if (status.HasValue)
        {
            query = query.Where(r => r.Status == status.Value);
        }

        var safeSkip = Math.Max(skip ?? 0, 0);
        var safeTake = Math.Clamp(take ?? 200, 1, 500);

        return await query
            .OrderByDescending(r => r.CreatedAt)
            .Skip(safeSkip)
            .Take(safeTake)
            .ToListAsync(ct);
    }

    public async Task<bool> TryAcceptAtomicallyAsync(
        Guid requestId,
        Guid providerId,
        DateTimeOffset acceptedAt,
        int? estimatedArrivalMinutes = null,
        CancellationToken ct = default)
    {
        var affectedRows = await dbContext.AssistanceRequests
            .Where(r => r.Id == requestId && r.Status == AssistanceRequestStatus.Searching)
            .ExecuteUpdateAsync(
                setters => setters
                    .SetProperty(r => r.Status, AssistanceRequestStatus.Accepted)
                    .SetProperty(r => r.AcceptedProviderId, providerId)
                    .SetProperty(r => r.AcceptedAt, acceptedAt)
                    .SetProperty(r => r.EstimatedArrivalMinutes, estimatedArrivalMinutes),
                ct);

        return affectedRows == 1;
    }
}
