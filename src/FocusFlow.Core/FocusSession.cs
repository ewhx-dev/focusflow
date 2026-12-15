namespace FocusFlow.Core;

public sealed record FocusSession(
    Guid Id,
    Guid? TaskId,
    string? TaskTitle,
    DateTimeOffset StartedAt,
    DateTimeOffset? EndedAt,
    int PlannedMinutes)
{
    public static FocusSession Start(
        Guid? taskId,
        string? taskTitle,
        int plannedMinutes,
        DateTimeOffset startedAt)
    {
        if (plannedMinutes is < 5 or > 180)
        {
            throw new DomainException(DomainError.Validation, "Focus sessions must be between 5 and 180 minutes.");
        }

        return new FocusSession(Guid.NewGuid(), taskId, taskTitle, startedAt, null, plannedMinutes);
    }

    public FocusSession Finish(DateTimeOffset endedAt)
    {
        if (EndedAt is not null)
        {
            throw new DomainException(DomainError.Conflict, "This focus session has already ended.");
        }

        if (endedAt < StartedAt)
        {
            throw new DomainException(DomainError.Validation, "A focus session cannot end before it starts.");
        }

        return this with { EndedAt = endedAt };
    }
}
