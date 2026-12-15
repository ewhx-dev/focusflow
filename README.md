# FocusFlow

**A calm, local-first focus and task manager built with C# and ASP.NET Core.**

FocusFlow brings a lightweight task list and a Pomodoro-style focus timer into one responsive dashboard. No account, external database, or third-party service is required: workspace data stays in a JSON file on your machine.

## Features

- Start and finish timed focus sessions, with an at-a-glance countdown.
- Create, prioritize, complete, reopen, and remove tasks.
- Browse dedicated task, focus-history, and settings screens from the sidebar.
- Search and filter tasks; create, edit, complete, and reopen tasks.
- Open task and session details, and review a seven-day focus-time chart.
- Set a default timer length, configure completion alerts, and use keyboard shortcuts.
- Review recent sessions and see today's focus time.
- Persist changes safely between restarts using an atomically replaced JSON file.
- Use a responsive interface designed for desktop and mobile screens.
- Run locally with .NET 10; the application has no runtime NuGet dependencies.

## Requirements

- .NET 10 SDK

## Run locally

```powershell
dotnet run --project src\FocusFlow.Web
```

Open the local URL printed by ASP.NET Core (usually `http://localhost:5000` or `https://localhost:5001`).

By default, the workspace is stored at:

- Windows: `%LOCALAPPDATA%\FocusFlow\workspace.json`
- macOS/Linux: the platform's local application data directory under `FocusFlow/workspace.json`

Set `FOCUSFLOW_DATA_PATH` to choose another file location, or set `FocusFlow:DataFile` in configuration. Keep the data file private: it contains your task titles and focus history.

## Build and test

```powershell
dotnet build FocusFlow.sln
dotnet test FocusFlow.sln
```

## Architecture

- `FocusFlow.Core` contains the task/session rules, application service, and persistence contract.
- `FocusFlow.Infrastructure` implements serialized, atomic JSON persistence.
- `FocusFlow.Web` exposes a small HTTP API and serves the static dashboard.
- `FocusFlow.Tests` exercises validation and focus/task lifecycle rules.

The store serializes writes within one running process. Run one FocusFlow instance per data file; the JSON file is not a multi-process database.

The dashboard uses hash-based navigation (`#overview`, `#tasks`, `#history`, and `#settings`), so each workspace screen can be bookmarked and browser back/forward navigation works as expected. Timer preferences are stored in this browser; task and session data remain in the local JSON workspace file.

### Keyboard shortcuts

- Press `G`, then `O`, `T`, `H`, or `S` to open Overview, Tasks, History, or Settings.
- Press `Space` while the page is focused to start or finish the focus timer.

## License

Distributed under the MIT License. See [LICENSE](LICENSE).
