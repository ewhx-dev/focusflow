namespace FocusFlow.Core;

public interface IClock
{
    DateTimeOffset UtcNow { get; }
}
