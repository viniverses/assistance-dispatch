using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Domain.Exceptions;

namespace AssistanceDispatch.Application.UseCases.Providers;

public sealed record UpdateProviderAvailabilityCommand(Guid ProviderId, bool IsAvailable);

public sealed class UpdateProviderAvailabilityUseCase(
    IProviderRepository providerRepository,
    IUnitOfWork unitOfWork)
{
    public async Task ExecuteAsync(UpdateProviderAvailabilityCommand command, CancellationToken ct = default)
    {
        var provider = await providerRepository.GetByIdAsync(command.ProviderId, ct)
            ?? throw new DomainException($"Provider {command.ProviderId} was not found.");

        provider.SetAvailability(command.IsAvailable);
        await unitOfWork.SaveChangesAsync(ct);
    }
}
