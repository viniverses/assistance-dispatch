using AssistanceDispatch.Application.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace AssistanceDispatch.Infrastructure.Persistence;

internal sealed class EfCoreUnitOfWork(
    AppDbContext dbContext,
    IEventPublisher eventPublisher) : IUnitOfWork
{
    public Task<int> SaveChangesAsync(CancellationToken ct = default) =>
        dbContext.SaveChangesAsync(ct);

    public async Task PublishAndSaveAsync<TEvent>(TEvent @event, CancellationToken ct = default)
        where TEvent : class
    {
        await eventPublisher.PublishAsync(@event, ct);
        await dbContext.SaveChangesAsync(ct);
    }

    public async Task<IUnitOfWorkTransaction> BeginTransactionAsync(CancellationToken ct = default)
    {
        var transaction = await dbContext.Database.BeginTransactionAsync(ct);
        return new EfCoreUnitOfWorkTransaction(transaction);
    }

    public async Task<T> ExecuteInTransactionAsync<T>(
        Func<IUnitOfWorkTransaction, CancellationToken, Task<T>> operation,
        CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(operation);

        var strategy = dbContext.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            await using var transaction = await BeginTransactionAsync(ct);
            return await operation(transaction, ct);
        });
    }

    private sealed class EfCoreUnitOfWorkTransaction(IDbContextTransaction transaction) : IUnitOfWorkTransaction
    {
        public Task CommitAsync(CancellationToken ct = default) => transaction.CommitAsync(ct);
        public Task RollbackAsync(CancellationToken ct = default) => transaction.RollbackAsync(ct);
        public ValueTask DisposeAsync() => transaction.DisposeAsync();
    }
}
