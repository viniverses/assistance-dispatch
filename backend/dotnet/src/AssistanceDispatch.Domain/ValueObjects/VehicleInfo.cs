using AssistanceDispatch.Domain.Exceptions;

namespace AssistanceDispatch.Domain.ValueObjects;

public sealed record VehicleInfo
{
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
        var normalizedModel = model.Trim();
        var normalizedColor = string.IsNullOrWhiteSpace(color) ? null : color.Trim();

        return new VehicleInfo(normalizedPlate, normalizedModel, normalizedColor);
    }
}
