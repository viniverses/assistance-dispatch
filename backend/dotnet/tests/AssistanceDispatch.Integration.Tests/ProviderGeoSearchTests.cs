using AssistanceDispatch.Domain.Entities;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Domain.ValueObjects;
using AssistanceDispatch.Infrastructure.Persistence.Repositories;
using AssistanceDispatch.Integration.Tests.Fixtures;

namespace AssistanceDispatch.Integration.Tests;

[Collection(PostgresCollection.Name)]
public class ProviderGeoSearchTests(PostgresContainerFixture fixture)
{
    // Reference point: Praca da Se, Sao Paulo
    private static readonly Location Origin = Location.Create(-23.5503099, -46.6342009);
    // ~2.5 km from Origin (MASP)
    private static readonly Location NearPoint = Location.Create(-23.561414, -46.6558819);
    // ~9.5 km from Origin (Congonhas Airport)
    private static readonly Location MediumPoint = Location.Create(-23.626111, -46.656389);

    [Fact]
    public async Task FindEligibleWithinRadius_ShouldRespectRadiusFreshnessServiceExclusionsOrderingAndLimit()
    {
        await fixture.ResetDatabaseAsync();
        var now = DateTimeOffset.UtcNow;

        var nearEligible = Provider.Create("Near Eligible", [ServiceType.TowTruck, ServiceType.Flatbed]);
        nearEligible.SetAvailability(true);
        nearEligible.UpdateLocation(NearPoint, now.AddSeconds(-30));

        var mediumEligible = Provider.Create("Medium Eligible", [ServiceType.TowTruck]);
        mediumEligible.SetAvailability(true);
        mediumEligible.UpdateLocation(MediumPoint, now.AddSeconds(-45));

        var staleLocation = Provider.Create("Stale GPS", [ServiceType.TowTruck]);
        staleLocation.SetAvailability(true);
        staleLocation.UpdateLocation(NearPoint, now.AddMinutes(-3));

        var wrongService = Provider.Create("Taxi Only", [ServiceType.Taxi]);
        wrongService.SetAvailability(true);
        wrongService.UpdateLocation(NearPoint, now.AddSeconds(-10));

        var activeRequest = AssistanceRequest.Create(
            Guid.CreateVersion7(),
            ServiceType.TowTruck,
            Origin,
            destination: null,
            VehicleInfo.Create("XYZ9A88", "VW Gol"),
            Money.From(100m),
            now.AddMinutes(-5));
        activeRequest.Confirm();

        var busyProvider = Provider.Create("Busy Tow", [ServiceType.TowTruck]);
        busyProvider.SetAvailability(true);
        busyProvider.UpdateLocation(NearPoint, now.AddSeconds(-10));

        var offlineProvider = Provider.Create("Offline Tow", [ServiceType.TowTruck]);
        offlineProvider.SetAvailability(true);
        offlineProvider.UpdateLocation(NearPoint, now.AddSeconds(-10));
        offlineProvider.SetAvailability(false);

        await using (var setupDb = fixture.CreateDbContext())
        {
            setupDb.Providers.AddRange(
                nearEligible,
                mediumEligible,
                staleLocation,
                wrongService,
                busyProvider,
                offlineProvider);
            setupDb.AssistanceRequests.Add(activeRequest);
            await setupDb.SaveChangesAsync();

            activeRequest.Accept(busyProvider.Id, now.AddMinutes(-1));
            busyProvider.AssignRequest(activeRequest.Id, ServiceType.TowTruck);
            await setupDb.SaveChangesAsync();
        }

        await using var queryDb = fixture.CreateDbContext();
        var repository = new ProviderRepository(queryDb);
        var freshnessCutoff = now.AddMinutes(-2);

        // Round 1: 5 km -> exactly nearEligible
        var round1 = await repository.FindEligibleWithinRadiusAsync(
            Origin,
            Radius.FromKilometers(5m),
            ServiceType.TowTruck,
            freshnessCutoff,
            excludedProviderIds: []);

        Assert.Single(round1);
        Assert.Equal(nearEligible.Id, round1[0].Id);

        // 15 km without exclusions -> ordered closest first: nearEligible, then mediumEligible
        var allIn15Km = await repository.FindEligibleWithinRadiusAsync(
            Origin,
            Radius.FromKilometers(15m),
            ServiceType.TowTruck,
            freshnessCutoff,
            excludedProviderIds: []);

        Assert.Equal([nearEligible.Id, mediumEligible.Id], allIn15Km.Select(p => p.Id).ToArray());

        // Limit = 1 -> only the closest provider
        var limited = await repository.FindEligibleWithinRadiusAsync(
            Origin,
            Radius.FromKilometers(15m),
            ServiceType.TowTruck,
            freshnessCutoff,
            excludedProviderIds: [],
            maxResults: 1);

        Assert.Single(limited);
        Assert.Equal(nearEligible.Id, limited[0].Id);

        // Round 2: 15 km excluding nearEligible (RN-04) -> exactly mediumEligible
        var round2 = await repository.FindEligibleWithinRadiusAsync(
            Origin,
            Radius.FromKilometers(15m),
            ServiceType.TowTruck,
            freshnessCutoff,
            excludedProviderIds: [nearEligible.Id]);

        Assert.Single(round2);
        Assert.Equal(mediumEligible.Id, round2[0].Id);
    }
}
