using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Application.Services;

public sealed class HaversineDistanceCalculator : IDistanceCalculator
{
    public Task<Distance> CalculateAsync(Location origin, Location destination, CancellationToken ct = default)
    {
        ct.ThrowIfCancellationRequested();
        return Task.FromResult(origin.DistanceTo(destination));
    }
}
