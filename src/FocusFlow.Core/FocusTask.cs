namespace FocusFlow.Core;

public sealed record FocusTask(
    Guid Id,
    string Title,
    string? Notes,
    TaskPriority Priority,
    int EstimatedMinutes,
    DateTimeOffset CreatedAt,
    DateTimeOffset? CompletedAt)
{
    public static FocusTask Create(
        string title,
        string? notes,
        TaskPriority priority,
        int estimatedMinutes,
        DateTimeOffset createdAt)
    {
        var normalizedTitle = title?.Trim();
        if (string.IsNullOrWhiteSpace(normalizedTitle))
        {
            throw new DomainException(DomainError.Validation, "A task title is required.");
        }

        if (normalizedTitle.Length > 120)
        {
            throw new DomainException(DomainError.Validation, "Task titles must be 120 characters or fewer.");
        }

        var normalizedNotes = string.IsNullOrWhiteSpace(notes) ? null : notes.Trim();
        if (normalizedNotes?.Length > 500)
        {
            throw new DomainException(DomainError.Validation, "Task notes must be 500 characters or fewer.");
        }

        if (!Enum.IsDefined(priority))
        {
            throw new DomainException(DomainError.Validation, "Choose a valid task priority.");
        }

        if (estimatedMinutes is < 5 or > 180)
        {
            throw new DomainException(DomainError.Validation, "Task estimates must be between 5 and 180 minutes.");
        }

        return new FocusTask(
            Guid.NewGuid(),
            normalizedTitle,
            normalizedNotes,
            priority,
            estimatedMinutes,
            createdAt,
            null);
    }

    public FocusTask WithCompletion(DateTimeOffset? completedAt) => this with { CompletedAt = completedAt };

    public FocusTask WithDetails(string title, string? notes, TaskPriority priority, int estimatedMinutes)
    {
        var updated = Create(title, notes, priority, estimatedMinutes, CreatedAt);
        return this with
        {
            Title = updated.Title,
            Notes = updated.Notes,
            Priority = updated.Priority,
            EstimatedMinutes = updated.EstimatedMinutes
        };
    }
}
