using AssistanceDispatch.Domain.Exceptions;

namespace AssistanceDispatch.Domain.ValueObjects;

public readonly record struct Radius
{
    public const decimal MaxKilometers = 5_000m;

    public decimal Kilometers { get; }

    public double Meters => Kilometers > 0m
        ? (double)(Kilometers * 1000m)
        : throw new DomainException("Radius must be greater than zero.");

    private Radius(decimal kilometers)
    {
        Kilometers = kilometers;
    }

    public static Radius FromKilometers(decimal kilometers)
    {
        if (kilometers <= 0m)
        {
            throw new DomainException("Radius must be greater than zero.");
        }

        if (kilometers > MaxKilometers)
        {
            throw new DomainException($"Radius cannot exceed {MaxKilometers} km.");
        }

        return new Radius(kilometers);
    }
}
