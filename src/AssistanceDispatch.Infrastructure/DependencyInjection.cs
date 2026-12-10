using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Application.Services;
using AssistanceDispatch.Application.UseCases.Pricing;
using AssistanceDispatch.Application.UseCases.Providers;
using AssistanceDispatch.Application.UseCases.Requests;
using AssistanceDispatch.Infrastructure.Messaging;
using AssistanceDispatch.Infrastructure.Messaging.Consumers;
using AssistanceDispatch.Infrastructure.Messaging.Saga;
using AssistanceDispatch.Infrastructure.Persistence;
using AssistanceDispatch.Infrastructure.Persistence.Repositories;
using AssistanceDispatch.Infrastructure.Pricing;
using MassTransit;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Quartz;

namespace AssistanceDispatch.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("Default")
            ?? throw new InvalidOperationException("Connection string 'Default' is not configured.");

        var rabbitMqUri = configuration.GetConnectionString("RabbitMq")
            ?? "amqp://guest:guest@localhost:5672";

        services.Configure<DispatchOptions>(options =>
        {
            var section = configuration.GetSection(DispatchOptions.SectionName);
            if (int.TryParse(section[nameof(DispatchOptions.RoundTimeoutSeconds)], out var roundTimeout))
            {
                options.RoundTimeoutSeconds = roundTimeout;
            }

            if (int.TryParse(section[nameof(DispatchOptions.ArrivalTimeoutMinutes)], out var arrivalTimeout))
            {
                options.ArrivalTimeoutMinutes = arrivalTimeout;
            }

            if (int.TryParse(section[nameof(DispatchOptions.MaxLocationAgeMinutes)], out var maxLocationAge))
            {
                options.MaxLocationAgeMinutes = maxLocationAge;
            }
        });

        services.AddDbContext<AppDbContext>(options =>
            options.UseNpgsql(connectionString, npgsql => npgsql.UseNetTopologySuite()));

        services.AddScoped<IUnitOfWork>(sp => sp.GetRequiredService<AppDbContext>());
        services.AddScoped<IAssistanceRequestRepository, AssistanceRequestRepository>();
        services.AddScoped<IProviderRepository, ProviderRepository>();
        services.AddScoped<IEventPublisher, MassTransitEventPublisher>();

        services.AddSingleton(TimeProvider.System);
        services.AddSingleton<IDistanceCalculator, HaversineDistanceCalculator>();
        services.AddSingleton<IServiceTariffProvider, DefaultServiceTariffProvider>();

        services.AddScoped<EstimatePriceUseCase>();
        services.AddScoped<CreateAssistanceRequestUseCase>();
        services.AddScoped<AcceptAssistanceRequestUseCase>();
        services.AddScoped<DeclineOfferUseCase>();
        services.AddScoped<StartServiceUseCase>();
        services.AddScoped<CompleteServiceUseCase>();
        services.AddScoped<CancelAssistanceRequestUseCase>();
        services.AddScoped<RegisterProviderUseCase>();
        services.AddScoped<UpdateProviderAvailabilityUseCase>();
        services.AddScoped<UpdateProviderLocationUseCase>();

        services.AddQuartz();
        services.AddQuartzHostedService(options => options.WaitForJobsToComplete = true);

        services.AddMassTransit(x =>
        {
            x.SetKebabCaseEndpointNameFormatter();

            x.AddQuartzConsumers();
            x.AddPublishMessageScheduler();

            x.AddConsumer<DispatchRoundStartedConsumer>();
            x.AddConsumer<NoProviderAvailableConsumer>();
            x.AddConsumer<ProviderArrivalTimeoutConsumer>();

            x.AddSagaStateMachine<DispatchStateMachine, DispatchState>()
                .EntityFrameworkRepository(r =>
                {
                    r.ConcurrencyMode = ConcurrencyMode.Optimistic;
                    r.ExistingDbContext<AppDbContext>();
                    r.UsePostgres();
                });

            x.AddEntityFrameworkOutbox<AppDbContext>(o =>
            {
                o.UsePostgres();
                o.UseBusOutbox();
            });

            x.UsingRabbitMq((context, cfg) =>
            {
                cfg.Host(new Uri(rabbitMqUri));

                cfg.UsePublishMessageScheduler();

                cfg.UseMessageRetry(r => r.Exponential(
                    retryLimit: 5,
                    minInterval: TimeSpan.FromSeconds(1),
                    maxInterval: TimeSpan.FromSeconds(30),
                    intervalDelta: TimeSpan.FromSeconds(2)));

                cfg.ConfigureEndpoints(context);
            });
        });

        return services;
    }
}
