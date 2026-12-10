namespace ProviderSimulator;

internal static class SimulatorHttp
{
    public const string ClientName = "AssistanceDispatchApi";
}

internal sealed record ProviderSeed(
    string Name,
    string PhoneNumber,
    string[] Services,
    double Latitude,
    double Longitude,
    double AcceptChance);

internal sealed record RegisterProviderDto(Guid ProviderId, string Name, bool IsAvailable);

internal sealed record OnlineProviderDto(Guid Id, string Name, Guid? ActiveRequestId);

internal sealed class SimulatedProvider(
    Guid id,
    string name,
    double latitude,
    double longitude,
    double acceptChance)
{
    public Guid Id { get; } = id;
    public string Name { get; } = name;
    public double Latitude { get; set; } = latitude;
    public double Longitude { get; set; } = longitude;
    public double AcceptChance { get; } = acceptChance;
}
