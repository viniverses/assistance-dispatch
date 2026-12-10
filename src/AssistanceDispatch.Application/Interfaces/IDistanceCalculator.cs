using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Application.Interfaces;

public interface IDistanceCalculator
{
    Task<Distance> CalculateAsync(Location origin, Location destination, CancellationToken ct = default);
}
