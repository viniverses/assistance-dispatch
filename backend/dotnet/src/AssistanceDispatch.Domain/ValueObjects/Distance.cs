using AssistanceDispatch.Domain.Exceptions;

namespace AssistanceDispatch.Domain.ValueObjects;

public readonly record struct Distance
{
    public const decimal MaxKilometers = 50_000m;

    public decimal Kilometers { get; }

    private Distance(decimal kilometers)
    {
        Kilometers = decimal.Round(kilometers, 3, MidpointRounding.AwayFromZero);
    }

    public static Distance Zero => new(0m);

    public static Distance FromKilometers(decimal kilometers)
    {
        if (kilometers < 0m)
        {
            throw new DomainException("Distance cannot be negative.");
        }

        if (kilometers > MaxKilometers)
        {
            throw new DomainException($"Distance cannot exceed {MaxKilometers} km.");
        }

        return new Distance(kilometers);
    }
}
