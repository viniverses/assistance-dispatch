using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Application.Services;
using AssistanceDispatch.Application.UseCases.Pricing;
using AssistanceDispatch.Application.UseCases.Providers;
using AssistanceDispatch.Application.UseCases.Requests;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace AssistanceDispatch.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.TryAddSingleton(TimeProvider.System);
        services.TryAddSingleton<IDistanceCalculator, HaversineDistanceCalculator>();
        services.AddScoped<PriceEstimationService>();

        services.AddScoped<EstimatePriceUseCase>();
        services.AddScoped<CreateAssistanceRequestUseCase>();
        services.AddScoped<AcceptAssistanceRequestUseCase>();
        services.AddScoped<DeclineOfferUseCase>();
        services.AddScoped<StartServiceUseCase>();
        services.AddScoped<CompleteServiceUseCase>();
        services.AddScoped<CancelAssistanceRequestUseCase>();
        services.AddScoped<ReopenSearchUseCase>();
        services.AddScoped<RegisterProviderUseCase>();
        services.AddScoped<UpdateProviderAvailabilityUseCase>();
        services.AddScoped<UpdateProviderLocationUseCase>();

        return services;
    }
}
