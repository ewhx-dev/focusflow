namespace FocusFlow.Core;

public sealed record WorkspaceSnapshot(
    List<FocusTask> Tasks,
    List<FocusSession> Sessions,
    FocusSession? ActiveSession)
{
    public static WorkspaceSnapshot Empty => new([], [], null);
}
