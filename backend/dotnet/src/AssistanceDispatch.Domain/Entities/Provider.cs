using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.Exceptions;
using AssistanceDispatch.Domain.ValueObjects;

namespace AssistanceDispatch.Domain.Entities;

public sealed class Provider
{
    public static readonly TimeSpan DefaultMaxLocationAge = TimeSpan.FromMinutes(2);

    private readonly HashSet<ServiceType> _supportedServices = [];

    public Guid Id { get; private set; }
    public string Name { get; private set; } = string.Empty;
    public string? PhoneNumber { get; private set; }
    public bool IsAvailable { get; private set; }
    public Guid? ActiveRequestId { get; private set; }
    public Location? LastLocation { get; private set; }
    public DateTimeOffset? LocationUpdatedAt { get; private set; }
    public IReadOnlyCollection<ServiceType> SupportedServices => _supportedServices;

    // Required by EF Core for materialization
    private Provider()
    {
    }

    public static Provider Create(
        string name,
        IEnumerable<ServiceType> supportedServices,
        string? phoneNumber = null)
    {
        if (string.IsNullOrWhiteSpace(name))
        {
            throw new DomainException("Provider name is required.");
        }

        ArgumentNullException.ThrowIfNull(supportedServices);

        var services = supportedServices.ToList();
        if (services.Count == 0)
        {
            throw new DomainException("Provider must support at least one service type.");
        }

        foreach (var service in services)
        {
            if (!Enum.IsDefined(service))
            {
                throw new DomainException($"Invalid service type: {service}.");
            }
        }

        var provider = new Provider
        {
            Id = Guid.CreateVersion7(),
            Name = name.Trim(),
            PhoneNumber = string.IsNullOrWhiteSpace(phoneNumber) ? null : phoneNumber.Trim(),
            IsAvailable = false
        };

        foreach (var service in services)
        {
            provider._supportedServices.Add(service);
        }

        return provider;
    }

    public void SetAvailability(bool isAvailable)
    {
        IsAvailable = isAvailable;
    }

    public void UpdateLocation(Location location, DateTimeOffset updatedAt)
    {
        if (!IsAvailable && ActiveRequestId is null)
        {
            throw new DomainException("Location can only be updated while provider is available or on an active request.");
        }

        if (LocationUpdatedAt is not null && updatedAt < LocationUpdatedAt.Value)
        {
            throw new DomainException("Location timestamp cannot be older than the last recorded update.");
        }

        LastLocation = location;
        LocationUpdatedAt = updatedAt;
    }

    public void AssignRequest(Guid requestId)
    {
        if (requestId == Guid.Empty)
        {
            throw new DomainException("Request ID is required.");
        }

        if (ActiveRequestId is not null)
        {
            throw new DomainException("Provider already has an active request.");
        }

        ActiveRequestId = requestId;
    }

    public void ReleaseRequest()
    {
        ActiveRequestId = null;
    }

    public bool CanReceiveOffer(
        ServiceType serviceType,
        DateTimeOffset now,
        TimeSpan? maxLocationAge = null)
    {
        if (!IsAvailable || ActiveRequestId is not null)
        {
            return false;
        }

        if (!_supportedServices.Contains(serviceType))
        {
            return false;
        }

        if (LastLocation is null || LocationUpdatedAt is null)
        {
            return false;
        }

        var freshnessLimit = maxLocationAge ?? DefaultMaxLocationAge;
        var locationAge = now - LocationUpdatedAt.Value;

        return locationAge >= TimeSpan.Zero && locationAge <= freshnessLimit;
    }
}
