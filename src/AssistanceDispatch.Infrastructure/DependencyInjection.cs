using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Application.Services;
using AssistanceDispatch.Application.UseCases.Pricing;
using AssistanceDispatch.Application.UseCases.Providers;
using AssistanceDispatch.Application.UseCases.Requests;
using AssistanceDispatch.Infrastructure.Persistence;
using AssistanceDispatch.Infrastructure.Persistence.Repositories;
using AssistanceDispatch.Infrastructure.Pricing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace AssistanceDispatch.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("Default")
            ?? throw new InvalidOperationException("Connection string 'Default' is not configured.");

        services.AddDbContext<AppDbContext>(options =>
            options.UseNpgsql(connectionString, npgsql => npgsql.UseNetTopologySuite()));

        services.AddScoped<IUnitOfWork>(sp => sp.GetRequiredService<AppDbContext>());
        services.AddScoped<IAssistanceRequestRepository, AssistanceRequestRepository>();
        services.AddScoped<IProviderRepository, ProviderRepository>();

        services.AddSingleton(TimeProvider.System);
        services.AddSingleton<IDistanceCalculator, HaversineDistanceCalculator>();
        services.AddSingleton<IServiceTariffProvider, DefaultServiceTariffProvider>();

        services.AddScoped<EstimatePriceUseCase>();
        services.AddScoped<CreateAssistanceRequestUseCase>();
        services.AddScoped<AcceptAssistanceRequestUseCase>();
        services.AddScoped<CancelAssistanceRequestUseCase>();
        services.AddScoped<RegisterProviderUseCase>();
        services.AddScoped<UpdateProviderAvailabilityUseCase>();
        services.AddScoped<UpdateProviderLocationUseCase>();

        return services;
    }
}
