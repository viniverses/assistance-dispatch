namespace AssistanceDispatch.Domain.Enums;

public enum AssistanceRequestStatus
{
    Created = 1,
    Searching = 2,
    Accepted = 3,
    InProgress = 4,
    Completed = 5,
    NoProviderFound = 6,
    Cancelled = 7
}
