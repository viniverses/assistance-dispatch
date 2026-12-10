namespace AssistanceDispatch.Application.Interfaces;

public interface IUnitOfWorkTransaction : IAsyncDisposable
{
    Task CommitAsync(CancellationToken ct = default);
    Task RollbackAsync(CancellationToken ct = default);
}

public interface IUnitOfWork
{
    Task<int> SaveChangesAsync(CancellationToken ct = default);

    /// <summary>
    /// Enqueues an integration event into the transactional outbox and persists all pending changes atomically.
    /// </summary>
    Task PublishAndSaveAsync<TEvent>(TEvent @event, CancellationToken ct = default)
        where TEvent : class;

    Task<IUnitOfWorkTransaction> BeginTransactionAsync(CancellationToken ct = default);

    Task<T> ExecuteInTransactionAsync<T>(
        Func<IUnitOfWorkTransaction, CancellationToken, Task<T>> operation,
        CancellationToken ct = default);
}
