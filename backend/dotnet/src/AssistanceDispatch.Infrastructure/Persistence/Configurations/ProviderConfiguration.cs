using AssistanceDispatch.Domain.Entities;
using AssistanceDispatch.Domain.Enums;
using AssistanceDispatch.Infrastructure.Persistence.Converters;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace AssistanceDispatch.Infrastructure.Persistence.Configurations;

internal sealed class ProviderConfiguration : IEntityTypeConfiguration<Provider>
{
    public void Configure(EntityTypeBuilder<Provider> builder)
    {
        builder.ToTable("providers");

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("id").ValueGeneratedNever();

        builder.Property(x => x.Name).HasColumnName("name").HasMaxLength(200).IsRequired();
        builder.Property(x => x.PhoneNumber).HasColumnName("phone_number").HasMaxLength(30);
        builder.Property(x => x.IsAvailable).HasColumnName("is_available").IsRequired();
        builder.Property(x => x.ActiveRequestId).HasColumnName("active_request_id");

        builder.Property(x => x.LastLocation)
            .HasColumnName("last_location")
            .HasColumnType("geography (point, 4326)")
            .HasConversion(LocationToPointConverter.Instance);

        builder.Property(x => x.LocationUpdatedAt).HasColumnName("location_updated_at");

        var servicesConverter = new ValueConverter<HashSet<ServiceType>, int[]>(
            v => v.Select(s => (int)s).ToArray(),
            v => v.Select(i => (ServiceType)i).ToHashSet());

        var servicesComparer = new ValueComparer<HashSet<ServiceType>>(
            (left, right) => left != null && right != null && left.SetEquals(right),
            set => set.Aggregate(0, (hash, item) => HashCode.Combine(hash, item.GetHashCode())),
            set => set.ToHashSet());

        builder.Ignore(x => x.SupportedServices);

        builder.Property<HashSet<ServiceType>>("_supportedServices")
            .HasColumnName("supported_services")
            .HasColumnType("integer[]")
            .HasConversion(servicesConverter, servicesComparer)
            .IsRequired();

        // Optimistic concurrency via PostgreSQL system column xmin
        builder.Property<uint>("Version")
            .HasColumnName("xmin")
            .HasColumnType("xid")
            .ValueGeneratedOnAddOrUpdate()
            .IsConcurrencyToken();

        builder.HasOne<AssistanceRequest>()
            .WithMany()
            .HasForeignKey(x => x.ActiveRequestId)
            .HasConstraintName("fk_providers_active_request_id")
            .OnDelete(DeleteBehavior.SetNull);

        builder.HasIndex(x => x.ActiveRequestId)
            .IsUnique()
            .HasFilter("active_request_id IS NOT NULL")
            .HasDatabaseName("ix_providers_active_request_id_unique");

        builder.HasIndex(x => x.LastLocation)
            .HasMethod("GIST")
            .HasDatabaseName("ix_providers_last_location_gist");

        builder.HasIndex(x => x.LocationUpdatedAt)
            .HasFilter("is_available = TRUE AND active_request_id IS NULL")
            .HasDatabaseName("ix_providers_available_location");

        builder.HasIndex("_supportedServices")
            .HasMethod("GIN")
            .HasDatabaseName("ix_providers_supported_services_gin");
    }
}
