using FocusFlow.Core;

namespace FocusFlow.Web;

public static class ApiEndpoints
{
    public static RouteGroupBuilder MapFocusFlowApi(this IEndpointRouteBuilder endpoints)
    {
        var api = endpoints.MapGroup("/api");
        api.AddEndpointFilter(async (context, next) =>
        {
            try
            {
                return await next(context);
            }
            catch (DomainException exception)
            {
                var statusCode = exception.Error switch
                {
                    DomainError.Validation => StatusCodes.Status400BadRequest,
                    DomainError.NotFound => StatusCodes.Status404NotFound,
                    DomainError.Conflict => StatusCodes.Status409Conflict,
                    _ => StatusCodes.Status500InternalServerError
                };

                return Results.Problem(
                    statusCode: statusCode,
                    title: exception.Error.ToString(),
                    detail: exception.Message);
            }
        });

        api.MapGet("/workspace", async (WorkspaceService service, CancellationToken cancellationToken) =>
            Results.Ok(await service.GetAsync(cancellationToken)));

        api.MapPost("/tasks", async (
            CreateTaskRequest request,
            WorkspaceService service,
            CancellationToken cancellationToken) =>
        {
            var task = await service.CreateTaskAsync(
                request.Title,
                request.Notes,
                request.Priority,
                request.EstimatedMinutes,
                cancellationToken);
            return Results.Created($"/api/tasks/{task.Id}", task);
        });

        api.MapPut("/tasks/{taskId:guid}", async (
            Guid taskId,
            UpdateTaskRequest request,
            WorkspaceService service,
            CancellationToken cancellationToken) =>
            Results.Ok(await service.UpdateTaskAsync(
                taskId,
                request.Title,
                request.Notes,
                request.Priority,
                request.EstimatedMinutes,
                cancellationToken)));

        api.MapPatch("/tasks/{taskId:guid}/completion", async (
            Guid taskId,
            CompletionRequest request,
            WorkspaceService service,
            CancellationToken cancellationToken) =>
            Results.Ok(await service.SetTaskCompletionAsync(taskId, request.IsComplete, cancellationToken)));

        api.MapDelete("/tasks/{taskId:guid}", async (
            Guid taskId,
            WorkspaceService service,
            CancellationToken cancellationToken) =>
        {
            await service.DeleteTaskAsync(taskId, cancellationToken);
            return Results.NoContent();
        });

        api.MapPost("/sessions", async (
            StartSessionRequest request,
            WorkspaceService service,
            CancellationToken cancellationToken) =>
            Results.Ok(await service.StartSessionAsync(request.TaskId, request.PlannedMinutes, cancellationToken)));

        api.MapPost("/sessions/stop", async (
            WorkspaceService service,
            CancellationToken cancellationToken) =>
            Results.Ok(await service.StopSessionAsync(cancellationToken)));

        return api;
    }

    public sealed record CreateTaskRequest(
        string Title,
        string? Notes,
        TaskPriority Priority,
        int EstimatedMinutes);

    public sealed record UpdateTaskRequest(
        string Title,
        string? Notes,
        TaskPriority Priority,
        int EstimatedMinutes);

    public sealed record CompletionRequest(bool IsComplete);

    public sealed record StartSessionRequest(Guid? TaskId, int PlannedMinutes);
}
