namespace FocusFlow.Core;

public sealed class WorkspaceService(IWorkspaceStore store, IClock clock)
{
    public Task<WorkspaceSnapshot> GetAsync(CancellationToken cancellationToken = default) =>
        store.ReadAsync(cancellationToken);

    public Task<FocusTask> CreateTaskAsync(
        string title,
        string? notes,
        TaskPriority priority,
        int estimatedMinutes,
        CancellationToken cancellationToken = default) =>
        store.UpdateAsync(snapshot =>
        {
            var task = FocusTask.Create(title, notes, priority, estimatedMinutes, clock.UtcNow);
            return (snapshot with { Tasks = [task, .. snapshot.Tasks] }, task);
        }, cancellationToken);

    public Task<FocusTask> UpdateTaskAsync(
        Guid taskId,
        string title,
        string? notes,
        TaskPriority priority,
        int estimatedMinutes,
        CancellationToken cancellationToken = default) =>
        store.UpdateAsync(snapshot =>
        {
            var taskIndex = snapshot.Tasks.FindIndex(task => task.Id == taskId);
            if (taskIndex < 0)
            {
                throw new DomainException(DomainError.NotFound, "Task not found.");
            }

            if (snapshot.ActiveSession?.TaskId == taskId)
            {
                throw new DomainException(DomainError.Conflict, "Stop the active focus session before editing this task.");
            }

            var updatedTask = snapshot.Tasks[taskIndex].WithDetails(title, notes, priority, estimatedMinutes);
            var tasks = new List<FocusTask>(snapshot.Tasks);
            tasks[taskIndex] = updatedTask;
            return (snapshot with { Tasks = tasks }, updatedTask);
        }, cancellationToken);

    public Task<FocusTask> SetTaskCompletionAsync(
        Guid taskId,
        bool isComplete,
        CancellationToken cancellationToken = default) =>
        store.UpdateAsync(snapshot =>
        {
            var taskIndex = snapshot.Tasks.FindIndex(task => task.Id == taskId);
            if (taskIndex < 0)
            {
                throw new DomainException(DomainError.NotFound, "Task not found.");
            }

            var task = snapshot.Tasks[taskIndex];
            if (isComplete && snapshot.ActiveSession?.TaskId == taskId)
            {
                throw new DomainException(DomainError.Conflict, "Stop the active focus session before completing this task.");
            }

            var updatedTask = task.WithCompletion(isComplete ? clock.UtcNow : null);
            var tasks = new List<FocusTask>(snapshot.Tasks);
            tasks[taskIndex] = updatedTask;
            return (snapshot with { Tasks = tasks }, updatedTask);
        }, cancellationToken);

    public Task DeleteTaskAsync(Guid taskId, CancellationToken cancellationToken = default) =>
        store.UpdateAsync(snapshot =>
        {
            if (!snapshot.Tasks.Exists(task => task.Id == taskId))
            {
                throw new DomainException(DomainError.NotFound, "Task not found.");
            }

            if (snapshot.ActiveSession?.TaskId == taskId)
            {
                throw new DomainException(DomainError.Conflict, "Stop the active focus session before deleting this task.");
            }

            var tasks = snapshot.Tasks.Where(task => task.Id != taskId).ToList();
            return (snapshot with { Tasks = tasks }, true);
        }, cancellationToken);

    public Task<FocusSession> StartSessionAsync(
        Guid? taskId,
        int plannedMinutes,
        CancellationToken cancellationToken = default) =>
        store.UpdateAsync(snapshot =>
        {
            if (snapshot.ActiveSession is not null)
            {
                throw new DomainException(DomainError.Conflict, "A focus session is already running.");
            }

            FocusTask? task = null;
            if (taskId is not null)
            {
                task = snapshot.Tasks.Find(item => item.Id == taskId.Value);
                if (task is null)
                {
                    throw new DomainException(DomainError.NotFound, "Task not found.");
                }

                if (task.CompletedAt is not null)
                {
                    throw new DomainException(DomainError.Conflict, "A completed task cannot have a focus session.");
                }
            }

            var session = FocusSession.Start(taskId, task?.Title, plannedMinutes, clock.UtcNow);
            return (snapshot with { ActiveSession = session }, session);
        }, cancellationToken);

    public Task<FocusSession> StopSessionAsync(CancellationToken cancellationToken = default) =>
        store.UpdateAsync(snapshot =>
        {
            if (snapshot.ActiveSession is null)
            {
                throw new DomainException(DomainError.Conflict, "There is no active focus session.");
            }

            var ended = snapshot.ActiveSession.Finish(clock.UtcNow);
            var sessions = new List<FocusSession>(snapshot.Sessions);
            sessions.Insert(0, ended);
            return (snapshot with { ActiveSession = null, Sessions = sessions }, ended);
        }, cancellationToken);
}
