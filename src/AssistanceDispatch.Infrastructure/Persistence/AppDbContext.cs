using AssistanceDispatch.Application.Interfaces;
using AssistanceDispatch.Domain.Entities;
using AssistanceDispatch.Infrastructure.Messaging.Saga;
using MassTransit;
using Microsoft.EntityFrameworkCore;

namespace AssistanceDispatch.Infrastructure.Persistence;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options), IUnitOfWork
{
    public DbSet<AssistanceRequest> AssistanceRequests => Set<AssistanceRequest>();
    public DbSet<Provider> Providers => Set<Provider>();
    public DbSet<DispatchState> DispatchStates => Set<DispatchState>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasPostgresExtension("postgis");
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);

        // MassTransit EF Core Outbox & Inbox tables
        modelBuilder.AddInboxStateEntity();
        modelBuilder.AddOutboxMessageEntity();
        modelBuilder.AddOutboxStateEntity();
    }
}
