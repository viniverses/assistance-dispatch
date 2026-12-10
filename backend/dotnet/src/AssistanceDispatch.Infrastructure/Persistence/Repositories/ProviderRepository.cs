using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Domain.Entities;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.ValueObjects;
using Microsoft.EntityFrameworkCore;

namespace AssistanceDispatch.Infrastructure.Persistence.Repositories;

internal sealed class ProviderRepository(AppDbContext dbContext) : IProviderRepository
{
    public async Task AddAsync(Provider provider, CancellationToken ct = default)
    {
        await dbContext.Providers.AddAsync(provider, ct);
    }

    public async Task<Provider?> GetByIdAsync(Guid id, CancellationToken ct = default)
    {
        return await dbContext.Providers.FirstOrDefaultAsync(p => p.Id == id, ct);
    }

    public async Task<Provider?> GetByIdNoTrackingAsync(Guid id, CancellationToken ct = default)
    {
        return await dbContext.Providers.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct);
    }

    public async Task<IReadOnlyList<Provider>> ListOnlineWithLocationAsync(
        DateTimeOffset locationUpdatedAfter,
        int? skip = null,
        int? take = null,
        CancellationToken ct = default)
    {
        var safeSkip = Math.Max(skip ?? 0, 0);
        var safeTake = Math.Clamp(take ?? 200, 1, 500);

        return await dbContext.Providers
            .AsNoTracking()
            .Where(p => p.IsAvailable && p.LastLocation != null && p.LocationUpdatedAt >= locationUpdatedAfter)
            .OrderBy(p => p.Name)
            .Skip(safeSkip)
            .Take(safeTake)
            .ToListAsync(ct);
    }

    public async Task<bool> TryAssignRequestAtomicallyAsync(
        Guid providerId,
        Guid requestId,
        ServiceType serviceType,
        CancellationToken ct = default)
    {
        var serviceTypeId = (int)serviceType;

        var affectedRows = await dbContext.Database.ExecuteSqlInterpolatedAsync(
            $"""
             UPDATE providers
             SET active_request_id = {requestId}
             WHERE id = {providerId}
               AND active_request_id IS NULL
               AND is_available = TRUE
               AND supported_services @> ARRAY[{serviceTypeId}]
             """,
            ct);

        return affectedRows == 1;
    }

    public async Task<IReadOnlyList<Provider>> FindEligibleWithinRadiusAsync(
        Location origin,
        Radius radius,
        ServiceType serviceType,
        DateTimeOffset locationUpdatedAfter,
        IReadOnlyCollection<Guid> excludedProviderIds,
        int maxResults = 50,
        CancellationToken ct = default)
    {
        var serviceTypeId = (int)serviceType;
        var excludedArray = excludedProviderIds.ToArray();
        var safeLimit = Math.Clamp(maxResults, 1, 500);

        return await dbContext.Providers
            .FromSqlInterpolated($"""
                SELECT id, name, phone_number, is_available, active_request_id,
                       last_location, location_updated_at, supported_services, xmin
                FROM providers
                WHERE is_available = TRUE
                  AND active_request_id IS NULL
                  AND last_location IS NOT NULL
                  AND location_updated_at >= {locationUpdatedAfter}
                  AND supported_services @> ARRAY[{serviceTypeId}]
                  AND NOT (id = ANY({excludedArray}))
                  AND ST_DWithin(
                        last_location,
                        ST_SetSRID(ST_MakePoint({origin.Longitude}, {origin.Latitude}), 4326)::geography,
                        {radius.Meters})
                ORDER BY ST_Distance(
                        last_location,
                        ST_SetSRID(ST_MakePoint({origin.Longitude}, {origin.Latitude}), 4326)::geography)
                LIMIT {safeLimit}
                """)
            .AsNoTracking()
            .ToListAsync(ct);
    }
}
