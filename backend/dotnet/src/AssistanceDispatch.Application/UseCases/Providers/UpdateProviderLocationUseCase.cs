using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Domain.Exceptions;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Application.UseCases.Providers;

public sealed record UpdateProviderLocationCommand(
    Guid ProviderId,
    double Latitude,
    double Longitude);

public sealed class UpdateProviderLocationUseCase(
    IProviderRepository providerRepository,
    IUnitOfWork unitOfWork,
    TimeProvider timeProvider)
{
    public async Task ExecuteAsync(UpdateProviderLocationCommand command, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(command);

        var provider = await providerRepository.GetByIdAsync(command.ProviderId, ct)
            ?? throw new NotFoundException($"Provider {command.ProviderId} was not found.");

        var location = Location.Create(command.Latitude, command.Longitude);
        provider.UpdateLocation(location, timeProvider.GetUtcNow());

        await unitOfWork.SaveChangesAsync(ct);
    }
}
