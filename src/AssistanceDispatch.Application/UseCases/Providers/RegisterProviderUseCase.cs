using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Domain.Entities;
using AssistanceDispatch.Domain.Enums;

namespace AssistanceDispatch.Application.UseCases.Providers;

public sealed record RegisterProviderCommand(
    string Name,
    IReadOnlyCollection<ServiceType> SupportedServices);

public sealed record RegisterProviderResult(
    Guid ProviderId,
    string Name,
    bool IsAvailable);

public sealed class RegisterProviderUseCase(
    IProviderRepository providerRepository,
    IUnitOfWork unitOfWork)
{
    public async Task<RegisterProviderResult> ExecuteAsync(
        RegisterProviderCommand command,
        CancellationToken ct = default)
    {
        var provider = Provider.Create(command.Name, command.SupportedServices);

        await providerRepository.AddAsync(provider, ct);
        await unitOfWork.SaveChangesAsync(ct);

        return new RegisterProviderResult(provider.Id, provider.Name, provider.IsAvailable);
    }
}
