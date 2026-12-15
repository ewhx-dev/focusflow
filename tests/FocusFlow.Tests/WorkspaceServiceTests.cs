using FocusFlow.Core;

namespace FocusFlow.Tests;

public sealed class WorkspaceServiceTests
{
    [Fact]
    public async Task CreateTask_TrimsTitleAndPersistsTask()
    {
        var (service, store, clock) = CreateService();

        var task = await service.CreateTaskAsync("  Write tests  ", null, TaskPriority.High, 25);

        Assert.Equal("Write tests", task.Title);
        Assert.Equal(clock.UtcNow, task.CreatedAt);
        Assert.Contains(task, (await store.ReadAsync()).Tasks);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public async Task CreateTask_RejectsBlankTitle(string title)
    {
        var (service, store, _) = CreateService();

        var exception = await Assert.ThrowsAsync<DomainException>(
            () => service.CreateTaskAsync(title, null, TaskPriority.Medium, 25));

        Assert.Equal(DomainError.Validation, exception.Error);
        Assert.Empty((await store.ReadAsync()).Tasks);
    }

    [Fact]
    public async Task StartSession_RejectsCompletedTask()
    {
        var (service, _, clock) = CreateService();
        var task = await service.CreateTaskAsync("Ship feature", null, TaskPriority.Medium, 25);
        await service.SetTaskCompletionAsync(task.Id, true);

        var exception = await Assert.ThrowsAsync<DomainException>(
            () => service.StartSessionAsync(task.Id, 25));

        Assert.Equal(DomainError.Conflict, exception.Error);
        Assert.Equal(clock.UtcNow, (await service.GetAsync()).Tasks.Single().CompletedAt);
    }

    [Fact]
    public async Task StopSession_StoresCompletedSessionAndClearsActiveSession()
    {
        var (service, _, clock) = CreateService();
        var task = await service.CreateTaskAsync("Review pull request", null, TaskPriority.Low, 25);
        var started = await service.StartSessionAsync(task.Id, 25);
        clock.Advance(TimeSpan.FromMinutes(18));

        var completed = await service.StopSessionAsync();
        var workspace = await service.GetAsync();

        Assert.Equal(started.Id, completed.Id);
        Assert.Equal("Review pull request", completed.TaskTitle);
        Assert.Equal(clock.UtcNow, completed.EndedAt);
        Assert.Null(workspace.ActiveSession);
        Assert.Equal(completed, Assert.Single(workspace.Sessions));
    }

    [Fact]
    public async Task TaskCannotBeCompletedWhileItsSessionIsActive()
    {
        var (service, _, _) = CreateService();
        var task = await service.CreateTaskAsync("Write docs", null, TaskPriority.Medium, 25);
        await service.StartSessionAsync(task.Id, 25);

        var exception = await Assert.ThrowsAsync<DomainException>(
            () => service.SetTaskCompletionAsync(task.Id, true));

        Assert.Equal(DomainError.Conflict, exception.Error);
    }

    [Fact]
    public async Task StartingSecondSessionReturnsConflict()
    {
        var (service, _, _) = CreateService();
        await service.StartSessionAsync(null, 25);

        var exception = await Assert.ThrowsAsync<DomainException>(
            () => service.StartSessionAsync(null, 50));

        Assert.Equal(DomainError.Conflict, exception.Error);
    }

    private static (WorkspaceService Service, InMemoryWorkspaceStore Store, FakeClock Clock) CreateService()
    {
        var store = new InMemoryWorkspaceStore();
        var clock = new FakeClock();
        return (new WorkspaceService(store, clock), store, clock);
    }

    private sealed class InMemoryWorkspaceStore : IWorkspaceStore
    {
        private WorkspaceSnapshot _snapshot = WorkspaceSnapshot.Empty;

        public Task<WorkspaceSnapshot> ReadAsync(CancellationToken cancellationToken = default) =>
            Task.FromResult(Clone(_snapshot));

        public Task<TResult> UpdateAsync<TResult>(
            Func<WorkspaceSnapshot, (WorkspaceSnapshot Snapshot, TResult Result)> update,
            CancellationToken cancellationToken = default)
        {
            var (snapshot, result) = update(Clone(_snapshot));
            _snapshot = Clone(snapshot);
            return Task.FromResult(result);
        }

        private static WorkspaceSnapshot Clone(WorkspaceSnapshot snapshot) =>
            new(new List<FocusTask>(snapshot.Tasks), new List<FocusSession>(snapshot.Sessions), snapshot.ActiveSession);
    }

    private sealed class FakeClock : IClock
    {
        public DateTimeOffset UtcNow { get; private set; } = new(2026, 12, 15, 12, 0, 0, TimeSpan.Zero);

        public void Advance(TimeSpan amount) => UtcNow = UtcNow.Add(amount);
    }
}
