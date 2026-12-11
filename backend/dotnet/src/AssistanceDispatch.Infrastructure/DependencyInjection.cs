using System.Globalization;
using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Domain.Exceptions;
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
using Microsoft.Extensions.DependencyInjection.Extensions;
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

        services.TryAddSingleton(TimeProvider.System);

        services.AddOptions<DispatchOptions>()
            .Configure(options =>
            {
                var section = configuration.GetSection(DispatchOptions.SectionName);

                var radiiChildren = section.GetSection(nameof(DispatchOptions.RoundRadiiKm)).GetChildren().ToArray();
                if (radiiChildren.Length > 0)
                {
                    options.RoundRadiiKm = radiiChildren
                        .Select(c => decimal.TryParse(c.Value, CultureInfo.InvariantCulture, out var value) ? value : -1m)
                        .ToArray();
                }

                if (int.TryParse(section[nameof(DispatchOptions.RoundTimeoutSeconds)], CultureInfo.InvariantCulture, out var roundTimeout))
                {
                    options.RoundTimeoutSeconds = roundTimeout;
                }

                if (int.TryParse(section[nameof(DispatchOptions.ArrivalTimeoutMinutes)], CultureInfo.InvariantCulture, out var arrivalTimeout))
                {
                    options.ArrivalTimeoutMinutes = arrivalTimeout;
                }

                if (int.TryParse(section[nameof(DispatchOptions.MaxLocationAgeMinutes)], CultureInfo.InvariantCulture, out var maxLocationAge))
                {
                    options.MaxLocationAgeMinutes = maxLocationAge;
                }

                if (int.TryParse(section[nameof(DispatchOptions.MaxCandidatesPerRound)], CultureInfo.InvariantCulture, out var maxCandidates))
                {
                    options.MaxCandidatesPerRound = maxCandidates;
                }
            })
            .Validate(
                o => o.RoundRadiiKm is { Length: > 0 } && o.RoundRadiiKm.All(r => r > 0m),
                "Dispatch:RoundRadiiKm must contain at least one positive radius.")
            .Validate(
                o => o.RoundTimeoutSeconds > 0,
                "Dispatch:RoundTimeoutSeconds must be greater than zero.")
            .Validate(
                o => o.ArrivalTimeoutMinutes > 0,
                "Dispatch:ArrivalTimeoutMinutes must be greater than zero.")
            .Validate(
                o => o.MaxLocationAgeMinutes > 0,
                "Dispatch:MaxLocationAgeMinutes must be greater than zero.")
            .Validate(
                o => o.MaxCandidatesPerRound is > 0 and <= 500,
                "Dispatch:MaxCandidatesPerRound must be between 1 and 500.")
            .ValidateOnStart();

        services.AddDbContext<AppDbContext>(options =>
            options.UseNpgsql(connectionString, npgsql =>
            {
                npgsql.UseNetTopologySuite();
                npgsql.EnableRetryOnFailure(
                    maxRetryCount: 5,
                    maxRetryDelay: TimeSpan.FromSeconds(10),
                    errorCodesToAdd: null);
            }));

        services.AddScoped<IUnitOfWork, EfCoreUnitOfWork>();
        services.AddScoped<IAssistanceRequestRepository, AssistanceRequestRepository>();
        services.AddScoped<IProviderRepository, ProviderRepository>();
        services.AddScoped<IEventPublisher, MassTransitEventPublisher>();
        services.AddOptions<TariffOptions>()
            .Configure(options =>
            {
                var section = configuration.GetSection(TariffOptions.SectionName);
                var currency = section[nameof(TariffOptions.Currency)];
                if (!string.IsNullOrWhiteSpace(currency))
                {
                    options.Currency = currency.Trim();
                }

                foreach (var child in section.GetSection(nameof(TariffOptions.Services)).GetChildren())
                {
                    if (decimal.TryParse(child[nameof(ServiceTariffItem.BaseFare)], CultureInfo.InvariantCulture, out var baseFare) &&
                        decimal.TryParse(child[nameof(ServiceTariffItem.RatePerKm)], CultureInfo.InvariantCulture, out var ratePerKm) &&
                        decimal.TryParse(child[nameof(ServiceTariffItem.MinimumFare)], CultureInfo.InvariantCulture, out var minFare))
                    {
                        options.Services[child.Key] = new ServiceTariffItem
                        {
                            BaseFare = baseFare,
                            RatePerKm = ratePerKm,
                            MinimumFare = minFare,
                            Currency = child[nameof(ServiceTariffItem.Currency)]
                        };
                    }
                }
            });
        services.AddSingleton<IServiceTariffProvider, DefaultServiceTariffProvider>();

        if (enableDispatchWorkers)
        {
            var usePersistentQuartz = bool.TryParse(configuration["Quartz:UsePersistentStore"], out var persistent) && persistent;
            services.AddQuartz(q =>
            {
                if (usePersistentQuartz)
                {
                    q.UsePersistentStore(store =>
                    {
                        store.UsePostgres(connectionString);
                        store.UseSystemTextJsonSerializer();
                        store.UseClustering();
                    });
                }
            });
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

                x.AddSagaStateMachine<DispatchStateMachine, DispatchState>(typeof(DispatchStateSagaDefinition))
                    .EntityFrameworkRepository(r =>
                    {
                        r.ConcurrencyMode = ConcurrencyMode.Optimistic;
                        r.ExistingDbContext<AppDbContext>();
                        r.UsePostgres();
                    });

                // Enable EF Core Inbox & Outbox on all domain receive endpoints (excluding Quartz scheduler queue).
                x.AddConfigureEndpointsCallback((context, name, cfg) =>
                {
                    if (!string.Equals(name, "quartz", StringComparison.OrdinalIgnoreCase))
                    {
                        cfg.UseEntityFrameworkOutbox<AppDbContext>(context);
                    }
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

            if (!enableDispatchWorkers)
            {
                x.ConfigureHealthCheckOptions(options => options.Tags.Clear());
            }

            // API-only mode still configures RabbitMQ topology (without receive endpoints or delivery service)
            // so OutboxMessage.DestinationAddress uses the rabbitmq:// scheme expected by DispatchWorker.
            var rabbitMqUri = configuration.GetConnectionString("RabbitMq")
                ?? "amqp://guest:guest@localhost:5672";

            x.UsingRabbitMq((context, cfg) =>
            {
                cfg.Host(new Uri(rabbitMqUri));

                if (enableDispatchWorkers)
                {
                    cfg.UsePublishMessageScheduler();

                    cfg.UseMessageRetry(r =>
                    {
                        r.Ignore<DomainException>();
                        r.Ignore<ArgumentException>();
                        r.Exponential(
                            retryLimit: 5,
                            minInterval: TimeSpan.FromSeconds(1),
                            maxInterval: TimeSpan.FromSeconds(30),
                            intervalDelta: TimeSpan.FromSeconds(2));
                    });

                    cfg.ConfigureEndpoints(context);
                }
            });
        });

        return services;
    }
}
