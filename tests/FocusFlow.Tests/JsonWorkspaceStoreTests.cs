using FocusFlow.Core;
using FocusFlow.Infrastructure;

namespace FocusFlow.Tests;

public sealed class JsonWorkspaceStoreTests
{
    [Fact]
    public async Task UpdateAsync_PersistsWorkspaceForANewStoreInstance()
    {
        var directory = Path.Combine(Path.GetTempPath(), $"focusflow-tests-{Guid.NewGuid():N}");
        var filePath = Path.Combine(directory, "workspace.json");

        try
        {
            var store = new JsonWorkspaceStore(filePath);
            var service = new WorkspaceService(store, new TestClock());
            var created = await service.CreateTaskAsync("Persist this task", null, TaskPriority.High, 30);

            var reopened = await new JsonWorkspaceStore(filePath).ReadAsync();

            Assert.Equal(created, Assert.Single(reopened.Tasks));
            Assert.Null(reopened.ActiveSession);
            Assert.True(File.Exists(filePath));
        }
        finally
        {
            if (Directory.Exists(directory))
            {
                Directory.Delete(directory, recursive: true);
            }
        }
    }

    private sealed class TestClock : IClock
    {
        public DateTimeOffset UtcNow { get; } = new(2026, 12, 15, 12, 0, 0, TimeSpan.Zero);
    }
}
