using AssistanceDispatch.Infrastructure.Messaging.Saga;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace AssistanceDispatch.Infrastructure.Persistence.Configurations;

internal sealed class DispatchStateConfiguration : IEntityTypeConfiguration<DispatchState>
{
    public void Configure(EntityTypeBuilder<DispatchState> builder)
    {
        builder.ToTable("dispatch_states");

        builder.HasKey(x => x.CorrelationId);
        builder.Property(x => x.CorrelationId).HasColumnName("correlation_id").ValueGeneratedNever();
        builder.Property(x => x.CurrentState).HasColumnName("current_state").HasMaxLength(64).IsRequired();
        builder.Property(x => x.ServiceType).HasColumnName("service_type").IsRequired();
        builder.Property(x => x.OriginLatitude).HasColumnName("origin_latitude").IsRequired();
        builder.Property(x => x.OriginLongitude).HasColumnName("origin_longitude").IsRequired();
        builder.Property(x => x.CurrentRound).HasColumnName("current_round").IsRequired();
        builder.Property(x => x.AcceptedProviderId).HasColumnName("accepted_provider_id");
        builder.Property(x => x.RoundTimeoutTokenId).HasColumnName("round_timeout_token_id");
        builder.Property(x => x.ArrivalTimeoutTokenId).HasColumnName("arrival_timeout_token_id");
        builder.Property(x => x.NotifiedProviderIds).HasColumnName("notified_provider_ids").HasColumnType("uuid[]").IsRequired();

        // Optimistic concurrency via PostgreSQL system column xmin
        builder.Property(x => x.Version)
            .HasColumnName("xmin")
            .HasColumnType("xid")
            .ValueGeneratedOnAddOrUpdate()
            .IsConcurrencyToken();
    }
}
