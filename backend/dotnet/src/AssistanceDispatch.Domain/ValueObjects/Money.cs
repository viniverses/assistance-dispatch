using AssistanceDispatch.Domain.Exceptions;

namespace AssistanceDispatch.Domain.ValueObjects;

public readonly record struct Money
{
  public decimal Amount { get; }
  public string Currency { get; }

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
    return new Money(Amount + other.Amount, Currency);
  }

  public Money Max(Money other)
  {
    EnsureSameCurrency(other);
    return Amount >= other.Amount ? this : other;
  }

  private void EnsureSameCurrency(Money other)
  {
    if (!string.Equals(Currency, other.Currency, StringComparison.Ordinal))
    {
      throw new DomainException($"Cannot operate on different currencies: {Currency} and {other.Currency}.");
    }
  }

  private static string NormalizeCurrency(string currency)
  {
    if (string.IsNullOrWhiteSpace(currency) || currency.Trim().Length != 3)
    {
      throw new DomainException("Currency must be a valid 3-letter ISO code.");
    }

    return currency.Trim().ToUpperInvariant();
  }

  public override string ToString() => $"{Currency} {Amount:F2}";
}