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

    public async Task<IReadOnlyList<Provider>> ListOnlineWithLocationAsync(
        DateTimeOffset locationUpdatedAfter,
        CancellationToken ct = default)
    {
        return await dbContext.Providers
            .AsNoTracking()
            .Where(p => p.IsAvailable && p.LastLocation != null && p.LocationUpdatedAt >= locationUpdatedAfter)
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
        CancellationToken ct = default)
    {
        var serviceTypeId = (int)serviceType;
        var excludedArray = excludedProviderIds.ToArray();

        return await dbContext.Providers
            .FromSqlInterpolated($"""
                SELECT *
                FROM providers
                WHERE is_available = TRUE
                  AND active_request_id IS NULL
                  AND last_location IS NOT NULL
                  AND location_updated_at >= {locationUpdatedAfter}
                  AND {serviceTypeId} = ANY(supported_services)
                  AND NOT (id = ANY({excludedArray}))
                  AND ST_DWithin(
                        last_location,
                        ST_SetSRID(ST_MakePoint({origin.Longitude}, {origin.Latitude}), 4326)::geography,
                        {radius.Meters})
                ORDER BY ST_Distance(
                        last_location,
                        ST_SetSRID(ST_MakePoint({origin.Longitude}, {origin.Latitude}), 4326)::geography)
                """)
            .AsNoTracking()
            .ToListAsync(ct);
    }
}
