using System.Text.Json;
using System.Text.Json.Serialization;
using FocusFlow.Core;
using FocusFlow.Infrastructure;
using FocusFlow.Web;

var builder = WebApplication.CreateBuilder(args);

builder.Services.ConfigureHttpJsonOptions(options =>
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase)));

var dataPath = builder.Configuration["FocusFlow:DataFile"]
    ?? Environment.GetEnvironmentVariable("FOCUSFLOW_DATA_PATH")
    ?? Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "FocusFlow",
        "workspace.json");

builder.Services.AddSingleton<IWorkspaceStore>(_ => new JsonWorkspaceStore(dataPath));
builder.Services.AddSingleton<IClock, SystemClock>();
builder.Services.AddSingleton<WorkspaceService>();

var app = builder.Build();

app.UseDefaultFiles();
app.UseStaticFiles();
app.MapGet("/health", () => Results.Ok(new { status = "healthy" }));
app.MapFocusFlowApi();

app.Run();

public partial class Program;
