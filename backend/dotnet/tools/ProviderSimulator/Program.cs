using MassTransit;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using ProviderSimulator;

var builder = Host.CreateApplicationBuilder(args);

var positionalBaseUrl = args.FirstOrDefault(arg =>
    Uri.TryCreate(arg, UriKind.Absolute, out var uri) &&
    (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps));

var baseUrl = (positionalBaseUrl
    ?? builder.Configuration["API_BASE_URL"]
    ?? "http://localhost:5000").TrimEnd('/');
var rabbitMqUrl = builder.Configuration.GetConnectionString("RabbitMq")
    ?? "amqp://guest:guest@localhost:5672";

builder.Services.AddSingleton<SimulatedProviderRegistry>();
builder.Services.AddHttpClient(SimulatorHttp.ClientName, client =>
{
    client.BaseAddress = new Uri(baseUrl + "/");
    client.Timeout = TimeSpan.FromSeconds(15);
});

// Consume offers and request creation/reopen events directly from RabbitMQ via a temporary auto-delete queue.
builder.Services.AddMassTransit(x =>
{
    x.AddConsumer<SimulatedProviderOfferConsumer>();
    x.AddConsumer<SimulatedRequestFallbackConsumer>();
    x.UsingRabbitMq((context, cfg) =>
    {
        cfg.Host(new Uri(rabbitMqUrl));
        cfg.ReceiveEndpoint($"provider-simulator-{Guid.NewGuid():N}", e =>
        {
            e.Durable = false;
            e.AutoDelete = true;
            e.ConfigureConsumer<SimulatedProviderOfferConsumer>(context);
            e.ConfigureConsumer<SimulatedRequestFallbackConsumer>(context);
        });
    });
});

builder.Services.AddHostedService<ProviderSimulatorWorker>();

var host = builder.Build();
var startupLogger = host.Services.GetRequiredService<ILoggerFactory>().CreateLogger("ProviderSimulator");
startupLogger.LogInformation("Connecting to Assistance Dispatch API at {BaseUrl}", baseUrl);

await host.RunAsync();
