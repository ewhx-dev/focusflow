const api = {
  async request(path, options = {}) {
    const response = await fetch(`/api${path}`, {
      ...options,
      headers: { "Content-Type": "application/json", ...options.headers },
    });
    if (!response.ok) {
      const problem = await response.json().catch(() => null);
      throw new Error(problem?.detail || `Request failed (${response.status}).`);
    }
    return response.status === 204 ? null : response.json();
  },
};

const state = { tasks: [], sessions: [], activeSession: null, toastTimer: null };
const elements = Object.fromEntries([
  "today-label", "streak-count", "focus-hours", "focus-minutes", "completed-count",
  "remaining-count", "task-count", "nav-task-count", "task-list", "task-summary",
  "task-form", "task-title", "task-priority", "form-error", "add-task-toggle",
  "task-estimate", "cancel-task", "session-task", "session-duration", "timer-display", "timer-caption",
  "timer-subtitle", "timer-progress", "timer-start", "timer-stop", "history-list", "toast",
].map((id) => [id, document.getElementById(id)]));

const ringCircumference = 2 * Math.PI * 96;
elements["timer-progress"].style.strokeDasharray = `${ringCircumference} ${ringCircumference}`;
elements["today-label"].textContent = new Intl.DateTimeFormat(undefined, {
  weekday: "short", month: "short", day: "numeric",
}).format(new Date());

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function showToast(message, isError = false) {
  elements.toast.textContent = message;
  elements.toast.classList.toggle("toast-error", isError);
  elements.toast.classList.add("toast-visible");
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => elements.toast.classList.remove("toast-visible"), 3200);
}

function renderTasks() {
  const activeTasks = state.tasks.filter((task) => !task.completedAt);
  const completedTasks = state.tasks.filter((task) => task.completedAt);
  elements["task-count"].textContent = state.tasks.length;
  elements["nav-task-count"].textContent = activeTasks.length;
  elements["remaining-count"].textContent = activeTasks.length;
  elements["completed-count"].textContent = completedTasks.length;
  elements["task-summary"].textContent = activeTasks.length
    ? `${activeTasks.length} ${activeTasks.length === 1 ? "task" : "tasks"} to keep you moving.`
    : "A clear list is a fresh start.";

  const sortedTasks = [...activeTasks, ...completedTasks];
  if (!sortedTasks.length) {
    elements["task-list"].innerHTML = `<div class="empty-tasks"><span class="empty-mark">✳</span><strong>A fresh page.</strong><span>Add one small task to get started.</span></div>`;
  } else {
    elements["task-list"].innerHTML = sortedTasks.map((task) => {
      const isComplete = Boolean(task.completedAt);
      const title = escapeHtml(task.title);
      const priority = escapeHtml(task.priority);
      const busy = state.activeSession?.taskId === task.id;
      return `<div class="task-row ${isComplete ? "task-completed" : ""}">
        <button class="task-check ${isComplete ? "checked" : ""}" type="button" data-action="complete" data-id="${task.id}" data-complete="${!isComplete}" aria-label="${isComplete ? "Reopen" : "Complete"} ${title}" ${busy ? "disabled title='Finish the active session first'" : ""}>${isComplete ? "✓" : ""}</button>
        <div class="task-copy"><strong>${title}</strong><span>${task.estimatedMinutes} min estimate <span class="priority-dot priority-${priority}"></span> ${priority} priority</span></div>
        <button class="task-more" type="button" data-action="delete" data-id="${task.id}" aria-label="Delete ${title}">×</button>
      </div>`;
    }).join("");
  }

  elements["session-task"].innerHTML = `<option value="">Focus without a task</option>` + activeTasks
    .map((task) => `<option value="${task.id}">${escapeHtml(task.title)}</option>`).join("");
  if (state.activeSession?.taskId) {
    elements["session-task"].value = state.activeSession.taskId;
  }
}

function renderStats() {
  const today = new Date();
  const completedToday = state.tasks.filter((task) => {
    const completedAt = task.completedAt ? new Date(task.completedAt) : null;
    return completedAt && completedAt.toDateString() === today.toDateString();
  });
  const todaysSessions = state.sessions.filter((session) => {
    const end = session.endedAt ? new Date(session.endedAt) : null;
    return end && end.toDateString() === today.toDateString();
  });
  const totalMinutes = todaysSessions.reduce((total, session) => {
    return total + Math.max(0, Math.round((new Date(session.endedAt) - new Date(session.startedAt)) / 60000));
  }, 0);
  elements["streak-count"].textContent = todaysSessions.length;
  elements["completed-count"].textContent = completedToday.length;
  elements["focus-hours"].textContent = Math.floor(totalMinutes / 60);
  elements["focus-minutes"].textContent = totalMinutes % 60;
}

function renderHistory() {
  if (!state.sessions.length) {
    elements["history-list"].innerHTML = `<div class="empty-history">Your completed sessions will show up here.</div>`;
    return;
  }

  elements["history-list"].innerHTML = state.sessions.slice(0, 5).map((session) => {
    const duration = session.endedAt
      ? Math.max(1, Math.round((new Date(session.endedAt) - new Date(session.startedAt)) / 60000))
      : 0;
    const completedAt = session.endedAt ? new Date(session.endedAt) : new Date(session.startedAt);
    const timeLabel = new Intl.DateTimeFormat(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" }).format(completedAt);
    const task = escapeHtml(session.taskTitle || "Independent focus");
    return `<article class="history-item"><span class="history-check">✓</span><div class="history-copy"><strong>${task}</strong><span>${timeLabel}</span></div><span class="history-duration">${duration} min</span></article>`;
  }).join("");
}

function renderTimer() {
  const session = state.activeSession;
  const isRunning = Boolean(session);
  elements["timer-start"].classList.toggle("hidden", isRunning);
  elements["timer-stop"].classList.toggle("hidden", !isRunning);
  elements["session-task"].disabled = isRunning;
  elements["session-duration"].disabled = isRunning;
  document.getElementById("timer-ring").classList.toggle("timer-running", isRunning);

  if (!session) {
    elements["timer-display"].textContent = `${String(elements["session-duration"].value).padStart(2, "0")}:00`;
    elements["timer-caption"].textContent = "READY WHEN YOU ARE";
    elements["timer-subtitle"].textContent = "A little focus goes a long way";
    elements["timer-progress"].style.strokeDashoffset = "0";
    return;
  }

  const totalSeconds = session.plannedMinutes * 60;
  const elapsedSeconds = Math.max(0, Math.floor((Date.now() - new Date(session.startedAt).getTime()) / 1000));
  const remainingSeconds = Math.max(0, totalSeconds - elapsedSeconds);
  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds % 60;
  const progress = Math.min(1, elapsedSeconds / totalSeconds);
  elements["timer-display"].textContent = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  elements["timer-caption"].textContent = remainingSeconds ? "YOU'RE IN THE FLOW" : "SESSION COMPLETE";
  elements["timer-subtitle"].textContent = session.taskTitle ? `Working on ${session.taskTitle}` : "Stay with the moment";
  elements["timer-progress"].style.strokeDashoffset = String(ringCircumference * progress);
}

async function refreshWorkspace() {
  const workspace = await api.request("/workspace");
  state.tasks = workspace.tasks;
  state.sessions = workspace.sessions;
  state.activeSession = workspace.activeSession;
  renderTasks();
  renderStats();
  renderHistory();
  renderTimer();
}

elements["add-task-toggle"].addEventListener("click", () => {
  elements["task-form"].classList.remove("hidden");
  elements["task-title"].focus();
});

function closeTaskForm() {
  elements["task-form"].reset();
  elements["task-form"].classList.add("hidden");
  elements["form-error"].classList.add("hidden");
}

elements["cancel-task"].addEventListener("click", closeTaskForm);

elements["task-form"].addEventListener("submit", async (event) => {
  event.preventDefault();
  elements["form-error"].classList.add("hidden");
  try {
    await api.request("/tasks", {
      method: "POST",
      body: JSON.stringify({
        title: elements["task-title"].value,
        notes: null,
        priority: elements["task-priority"].value,
        estimatedMinutes: Number(elements["task-estimate"].value),
      }),
    });
    closeTaskForm();
    await refreshWorkspace();
    showToast("Task added to your list.");
  } catch (error) {
    elements["form-error"].textContent = error.message;
    elements["form-error"].classList.remove("hidden");
  }
});

elements["task-list"].addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const { action, id } = button.dataset;
  try {
    if (action === "complete") {
      await api.request(`/tasks/${id}/completion`, {
        method: "PATCH",
        body: JSON.stringify({ isComplete: button.dataset.complete === "true" }),
      });
      showToast(button.dataset.complete === "true" ? "Task completed. Nice work!" : "Task moved back to your list.");
    } else if (action === "delete") {
      const task = state.tasks.find((item) => item.id === id);
      if (!task || !window.confirm(`Delete "${task.title}"?`)) return;
      await api.request(`/tasks/${id}`, { method: "DELETE" });
      showToast("Task deleted.");
    }
    await refreshWorkspace();
  } catch (error) {
    showToast(error.message, true);
  }
});

elements["timer-start"].addEventListener("click", async () => {
  try {
    await api.request("/sessions", {
      method: "POST",
      body: JSON.stringify({
        taskId: elements["session-task"].value || null,
        plannedMinutes: Number(elements["session-duration"].value),
      }),
    });
    await refreshWorkspace();
  } catch (error) {
    showToast(error.message, true);
  }
});

elements["timer-stop"].addEventListener("click", async () => {
  try {
    await api.request("/sessions/stop", { method: "POST" });
    await refreshWorkspace();
    showToast("Session saved. Take a moment to reset.");
  } catch (error) {
    showToast(error.message, true);
  }
});

elements["session-duration"].addEventListener("change", renderTimer);
document.getElementById("timer-settings").addEventListener("click", () => elements["session-duration"].focus());
document.querySelector(".side-nav").addEventListener("click", (event) => {
  const link = event.target.closest(".nav-link");
  if (!link) return;
  document.querySelectorAll(".nav-link").forEach((item) => item.classList.toggle("active", item === link));
});

window.setInterval(renderTimer, 1000);
refreshWorkspace().catch((error) => {
  elements["task-list"].innerHTML = `<div class="load-error">${escapeHtml(error.message)}<button id="retry-load" class="button button-quiet button-small" type="button">Try again</button></div>`;
  document.getElementById("retry-load").addEventListener("click", () => refreshWorkspace().catch((retryError) => showToast(retryError.message, true)));
});
