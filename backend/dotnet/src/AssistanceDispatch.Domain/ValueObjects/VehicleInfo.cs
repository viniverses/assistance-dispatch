using AssistanceDispatch.Domain.Exceptions;

namespace AssistanceDispatch.Domain.ValueObjects;

public sealed record VehicleInfo
{
    public const int MaxPlateLength = 20;
    public const int MaxModelLength = 100;
    public const int MaxColorLength = 50;

    public string Plate { get; }
    public string Model { get; }
    public string? Color { get; }

    private VehicleInfo(string plate, string model, string? color)
    {
        Plate = plate;
        Model = model;
        Color = color;
    }

    public static VehicleInfo Create(string plate, string model, string? color = null)
    {
        if (string.IsNullOrWhiteSpace(plate))
        {
            throw new DomainException("Vehicle plate is required.");
        }

        if (string.IsNullOrWhiteSpace(model))
        {
            throw new DomainException("Vehicle model is required.");
        }

        var normalizedPlate = plate.Trim().ToUpperInvariant();
        if (normalizedPlate.Length > MaxPlateLength)
        {
            throw new DomainException($"Vehicle plate cannot exceed {MaxPlateLength} characters.");
        }

        var normalizedModel = model.Trim();
        if (normalizedModel.Length > MaxModelLength)
        {
            throw new DomainException($"Vehicle model cannot exceed {MaxModelLength} characters.");
        }

        var normalizedColor = string.IsNullOrWhiteSpace(color) ? null : color.Trim();
        if (normalizedColor is not null && normalizedColor.Length > MaxColorLength)
        {
            throw new DomainException($"Vehicle color cannot exceed {MaxColorLength} characters.");
        }

        return new VehicleInfo(normalizedPlate, normalizedModel, normalizedColor);
    }
}
