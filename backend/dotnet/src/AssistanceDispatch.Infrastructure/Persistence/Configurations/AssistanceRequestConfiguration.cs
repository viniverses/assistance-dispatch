using AssistanceDispatch.Domain.Entities;
using AssistanceDispatch.Infrastructure.Persistence.Converters;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace AssistanceDispatch.Infrastructure.Persistence.Configurations;

internal sealed class AssistanceRequestConfiguration : IEntityTypeConfiguration<AssistanceRequest>
{
    public void Configure(EntityTypeBuilder<AssistanceRequest> builder)
    {
        builder.ToTable("assistance_requests");

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("id").ValueGeneratedNever();

        builder.Property(x => x.InsuredId).HasColumnName("insured_id").IsRequired();
        builder.Property(x => x.ServiceType).HasColumnName("service_type").IsRequired();
        builder.Property(x => x.Status).HasColumnName("status").IsRequired();

        builder.Property(x => x.Origin)
            .HasColumnName("origin")
            .HasColumnType("geography (point, 4326)")
            .HasConversion(LocationToPointConverter.Instance)
            .IsRequired();

        builder.Property(x => x.OriginAddress).HasColumnName("origin_address").HasMaxLength(300);

        builder.Property(x => x.Destination)
            .HasColumnName("destination")
            .HasColumnType("geography (point, 4326)")
            .HasConversion(LocationToPointConverter.Instance);

        builder.Property(x => x.DestinationAddress).HasColumnName("destination_address").HasMaxLength(300);

        builder.OwnsOne(x => x.Vehicle, vehicle =>
        {
            vehicle.Property(v => v.Plate).HasColumnName("vehicle_plate").HasMaxLength(20);
            vehicle.Property(v => v.Model).HasColumnName("vehicle_model").HasMaxLength(100);
            vehicle.Property(v => v.Color).HasColumnName("vehicle_color").HasMaxLength(50);
        });

        builder.ComplexProperty(x => x.EstimatedPrice, money =>
        {
            money.Property(m => m.Amount).HasColumnName("estimated_price_amount").HasPrecision(18, 2);
            money.Property(m => m.Currency).HasColumnName("estimated_price_currency").HasMaxLength(3);
        });

        builder.ComplexProperty(x => x.FinalPrice, money =>
        {
            money.Property(m => m.Amount).HasColumnName("final_price_amount").HasPrecision(18, 2);
            money.Property(m => m.Currency).HasColumnName("final_price_currency").HasMaxLength(3);
        });

        builder.Property(x => x.AcceptedProviderId).HasColumnName("accepted_provider_id");
        builder.Property(x => x.EstimatedArrivalMinutes).HasColumnName("estimated_arrival_minutes");
        builder.Ignore(x => x.EstimatedArrivalAt);
        builder.Property(x => x.CreatedAt).HasColumnName("created_at").IsRequired();
        builder.Property(x => x.AcceptedAt).HasColumnName("accepted_at");
        builder.Property(x => x.StartedAt).HasColumnName("started_at");
        builder.Property(x => x.CompletedAt).HasColumnName("completed_at");
        builder.Property(x => x.CancelledAt).HasColumnName("cancelled_at");
        builder.Property(x => x.CancellationReason).HasColumnName("cancellation_reason").HasMaxLength(500);

        // Optimistic concurrency via PostgreSQL system column xmin
        builder.Property<uint>("Version")
            .HasColumnName("xmin")
            .HasColumnType("xid")
            .ValueGeneratedOnAddOrUpdate()
            .IsConcurrencyToken();

        builder.HasOne<Provider>()
            .WithMany()
            .HasForeignKey(x => x.AcceptedProviderId)
            .HasConstraintName("fk_assistance_requests_accepted_provider_id")
            .OnDelete(DeleteBehavior.SetNull);

        builder.HasIndex(x => new { x.Status, x.CreatedAt })
            .IsDescending(false, true)
            .HasDatabaseName("ix_assistance_requests_status_created_at");

        builder.HasIndex(x => x.InsuredId)
            .HasDatabaseName("ix_assistance_requests_insured_id");
    }
}
