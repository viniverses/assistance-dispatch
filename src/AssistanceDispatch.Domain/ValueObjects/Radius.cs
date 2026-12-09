using AssistanceDispatch.Domain.Exceptions;

namespace AssistanceDispatch.Domain.ValueObjects;

public readonly record struct Radius
{
    public decimal Kilometers { get; }

    public double Meters => (double)(Kilometers * 1000m);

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

        return new Radius(kilometers);
    }
}
