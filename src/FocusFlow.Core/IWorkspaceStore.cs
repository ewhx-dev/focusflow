namespace FocusFlow.Core;

public interface IWorkspaceStore
{
    Task<WorkspaceSnapshot> ReadAsync(CancellationToken cancellationToken = default);

    Task<TResult> UpdateAsync<TResult>(
        Func<WorkspaceSnapshot, (WorkspaceSnapshot Snapshot, TResult Result)> update,
        CancellationToken cancellationToken = default);
}
