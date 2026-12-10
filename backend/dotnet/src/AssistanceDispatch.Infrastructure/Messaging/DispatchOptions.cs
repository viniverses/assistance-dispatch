namespace AssistanceDispatch.Infrastructure.Messaging;

public sealed class DispatchOptions
{
    public const string SectionName = "Dispatch";

    public decimal[] RoundRadiiKm { get; set; } = [5m, 10m, 15m, 20m];
    public int RoundTimeoutSeconds { get; set; } = 60;
    public int ArrivalTimeoutMinutes { get; set; } = 30;
    public int MaxLocationAgeMinutes { get; set; } = 2;
    public int MaxCandidatesPerRound { get; set; } = 50;
}
