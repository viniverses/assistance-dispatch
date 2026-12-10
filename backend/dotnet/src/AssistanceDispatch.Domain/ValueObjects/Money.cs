using System.Globalization;
using AssistanceDispatch.Domain.Exceptions;

namespace AssistanceDispatch.Domain.ValueObjects;

public readonly record struct Money
{
    public decimal Amount { get; }
    public string Currency { get; }

    internal bool IsInitialized => !string.IsNullOrEmpty(Currency);

    private Money(decimal amount, string currency)
    {
        Amount = decimal.Round(amount, 2, MidpointRounding.AwayFromZero);
        Currency = currency;
    }

    public static Money Zero(string currency = "BRL") => new(0m, NormalizeCurrency(currency));

    public static Money From(decimal amount, string currency = "BRL")
    {
        if (amount < 0m)
        {
            throw new DomainException("Money amount cannot be negative.");
        }

        return new Money(amount, NormalizeCurrency(currency));
    }

    public Money Add(Money other)
    {
        EnsureSameCurrency(other);

        try
        {
            return new Money(checked(Amount + other.Amount), Currency);
        }
        catch (OverflowException)
        {
            throw new DomainException("Money amount exceeds the maximum supported value.");
        }
    }

    public Money Max(Money other)
    {
        EnsureSameCurrency(other);
        return Amount >= other.Amount ? this : other;
    }

    private void EnsureSameCurrency(Money other)
    {
        if (!IsInitialized || !other.IsInitialized)
        {
            throw new DomainException("Money must have a valid 3-letter ISO currency code.");
        }

        if (!string.Equals(Currency, other.Currency, StringComparison.Ordinal))
        {
            throw new DomainException($"Cannot operate on different currencies: {Currency} and {other.Currency}.");
        }
    }

    private static string NormalizeCurrency(string currency)
    {
        var trimmed = currency?.Trim();
        if (string.IsNullOrEmpty(trimmed) ||
            trimmed.Length != 3 ||
            !char.IsAsciiLetter(trimmed[0]) ||
            !char.IsAsciiLetter(trimmed[1]) ||
            !char.IsAsciiLetter(trimmed[2]))
        {
            throw new DomainException("Currency must be a valid 3-letter ISO code.");
        }

        return trimmed.ToUpperInvariant();
    }

    public override string ToString() =>
        IsInitialized
            ? string.Create(CultureInfo.InvariantCulture, $"{Currency} {Amount:F2}")
            : string.Create(CultureInfo.InvariantCulture, $"INVALID {Amount:F2}");
}
