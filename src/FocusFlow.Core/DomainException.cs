namespace FocusFlow.Core;

public sealed class DomainException : Exception
{
    public DomainException(DomainError error, string message) : base(message)
    {
        Error = error;
    }

    public DomainError Error { get; }
}
