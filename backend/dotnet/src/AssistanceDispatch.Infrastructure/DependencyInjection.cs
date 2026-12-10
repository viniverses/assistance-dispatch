using System.Globalization;
using AssistanceDispatch.Application.Interfaces;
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
        IConfiguration configuration,
        bool enableDispatchWorkers = true)
    {
        var connectionString = configuration.GetConnectionString("Default")
            ?? throw new InvalidOperationException("Connection string 'Default' is not configured.");

        var rabbitMqUri = configuration.GetConnectionString("RabbitMq")
            ?? "amqp://guest:guest@localhost:5672";

        services.Configure<DispatchOptions>(options =>
        {
            var section = configuration.GetSection(DispatchOptions.SectionName);

            var radii = section.GetSection(nameof(DispatchOptions.RoundRadiiKm))
                .GetChildren()
                .Select(c => decimal.TryParse(c.Value, CultureInfo.InvariantCulture, out var value) ? value : (decimal?)null)
                .Where(v => v.HasValue && v.Value > 0m)
                .Select(v => v!.Value)
                .ToArray();

            if (radii.Length > 0)
            {
                options.RoundRadiiKm = radii;
            }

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
            options.UseNpgsql(connectionString, npgsql =>
            {
                npgsql.UseNetTopologySuite();
                npgsql.EnableRetryOnFailure(
                    maxRetryCount: 5,
                    maxRetryDelay: TimeSpan.FromSeconds(10),
                    errorCodesToAdd: null);
            }));

        services.AddScoped<IUnitOfWork>(sp => sp.GetRequiredService<AppDbContext>());
        services.AddScoped<IAssistanceRequestRepository, AssistanceRequestRepository>();
        services.AddScoped<IProviderRepository, ProviderRepository>();
        services.AddScoped<IEventPublisher, MassTransitEventPublisher>();
        services.AddSingleton<IServiceTariffProvider, DefaultServiceTariffProvider>();

        if (enableDispatchWorkers)
        {
            services.AddQuartz();
            services.AddQuartzHostedService(options => options.WaitForJobsToComplete = true);
        }

        services.AddMassTransit(x =>
        {
            x.SetKebabCaseEndpointNameFormatter();

            if (enableDispatchWorkers)
            {
                x.AddQuartzConsumers();
                x.AddPublishMessageScheduler();

                x.AddConsumer<DispatchRoundStartedConsumer>();
                x.AddConsumer<NoProviderAvailableConsumer>();
                x.AddConsumer<ProviderArrivalTimeoutConsumer>();
                x.AddConsumer<RealtimeNotificationConsumer>();

                x.AddSagaStateMachine<DispatchStateMachine, DispatchState>()
                    .EntityFrameworkRepository(r =>
                    {
                        r.ConcurrencyMode = ConcurrencyMode.Optimistic;
                        r.ExistingDbContext<AppDbContext>();
                        r.UsePostgres();
                    });
            }

            x.AddEntityFrameworkOutbox<AppDbContext>(o =>
            {
                o.UsePostgres();

                if (enableDispatchWorkers)
                {
                    o.UseBusOutbox();
                }
                else
                {
                    o.DisableInboxCleanupService();
                    o.UseBusOutbox(b => b.DisableDeliveryService());
                }
            });

            x.UsingRabbitMq((context, cfg) =>
            {
                cfg.Host(new Uri(rabbitMqUri));

                if (enableDispatchWorkers)
                {
                    cfg.UsePublishMessageScheduler();
                }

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
