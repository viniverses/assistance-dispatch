using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using NetTopologySuite.Geometries;
using DomainLocation = AssistanceDispatch.Domain.ValueObjects.Location;

namespace AssistanceDispatch.Infrastructure.Persistence.Converters;

internal sealed class LocationToPointConverter : ValueConverter<DomainLocation, Point>
{
    public static readonly LocationToPointConverter Instance = new();

    private LocationToPointConverter()
        : base(
            location => new Point(location.Longitude, location.Latitude) { SRID = 4326 },
            point => DomainLocation.Create(point.Y, point.X))
    {
    }
}
