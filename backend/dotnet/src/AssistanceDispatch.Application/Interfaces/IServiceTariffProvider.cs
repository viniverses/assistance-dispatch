using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.Pricing;

namespace AssistanceDispatch.Application.Interfaces;

public interface IServiceTariffProvider
{
    Task<ServiceTariff?> GetByServiceTypeAsync(ServiceType serviceType, CancellationToken ct = default);
}
