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

const routeLabels = {
  overview: "Overview",
  tasks: "My tasks",
  history: "Focus history",
  settings: "Settings",
};
const allowedDurations = [25, 50, 90];
const storedDuration = Number(localStorage.getItem("focusflow.defaultDuration"));
const state = {
  tasks: [],
  sessions: [],
  activeSession: null,
  page: "overview",
  taskFilter: "all",
  taskQuery: "",
  historyFilter: "all",
  defaultDuration: allowedDurations.includes(storedDuration) ? storedDuration : 25,
  completionAlerts: localStorage.getItem("focusflow.completionAlerts") !== "false",
  notifiedSessionId: null,
  editingTaskId: null,
  dialogAction: null,
  toastTimer: null,
  shortcutPending: false,
};
const elements = Object.fromEntries([
  "today-label", "current-page", "streak-count", "focus-hours", "focus-minutes",
  "completed-count", "remaining-count", "task-count", "nav-task-count", "task-list",
  "task-summary", "task-form", "task-title", "task-notes", "task-priority", "task-estimate",
  "task-form-title", "task-form-subtitle", "task-submit-button", "form-error",
  "add-task-toggle", "tasks-add-task", "cancel-task", "all-task-list",
  "task-search", "all-task-count", "active-task-count", "completed-task-count",
  "session-task", "session-duration", "timer-display", "timer-caption", "timer-subtitle",
  "timer-progress", "timer-start", "timer-stop", "recent-history-list", "full-history-list",
  "history-filter", "history-session-count", "history-total-time", "history-longest",
  "weekly-chart", "weekly-total", "weekly-caption",
  "settings-duration", "completion-alerts", "reset-settings", "details-dialog",
  "dialog-eyebrow", "dialog-title", "dialog-content", "dialog-close", "dialog-primary", "toast",
].map((id) => [id, document.getElementById(id)]));

const ringCircumference = 2 * Math.PI * 96;
elements["timer-progress"].style.strokeDasharray = `${ringCircumference} ${ringCircumference}`;
elements["today-label"].textContent = new Intl.DateTimeFormat(undefined, {
  weekday: "short", month: "short", day: "numeric",
}).format(new Date());
elements["session-duration"].value = String(state.defaultDuration);
elements["settings-duration"].value = String(state.defaultDuration);
elements["completion-alerts"].checked = state.completionAlerts;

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

function navigateTo(page) {
  const nextPage = Object.hasOwn(routeLabels, page) ? page : "overview";
  if (window.location.hash !== `#${nextPage}`) {
    window.history.pushState(null, "", `#${nextPage}`);
  }
  renderPage(nextPage);
}

function renderPage(page) {
  const activePage = Object.hasOwn(routeLabels, page) ? page : "overview";
  state.page = activePage;
  document.querySelectorAll("[data-page-view]").forEach((view) => {
    view.classList.toggle("hidden", view.dataset.pageView !== activePage);
  });
  document.querySelectorAll(".nav-link[data-route]").forEach((link) => {
    const active = link.dataset.route === activePage;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  elements["current-page"].textContent = routeLabels[activePage];
  document.title = `${routeLabels[activePage]} · FocusFlow`;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function createTaskRow(task, compact = false) {
  const isComplete = Boolean(task.completedAt);
  const title = escapeHtml(task.title);
  const priority = escapeHtml(task.priority);
  const busy = state.activeSession?.taskId === task.id;
  return `<div class="task-row ${isComplete ? "task-completed" : ""} ${compact ? "task-row-compact" : ""}">
    <button class="task-check ${isComplete ? "checked" : ""}" type="button" data-action="complete" data-id="${task.id}" data-complete="${!isComplete}" aria-label="${isComplete ? "Reopen" : "Complete"} ${title}" ${busy ? "disabled title='Finish the active session first'" : ""}>${isComplete ? "✓" : ""}</button>
    <button class="task-open" type="button" data-action="details" data-id="${task.id}">
      <strong>${title}</strong><span>${task.estimatedMinutes} min <span class="priority-dot priority-${priority}"></span> ${priority} priority</span>
    </button>
    <button class="task-more" type="button" data-action="delete" data-id="${task.id}" aria-label="Delete ${title}">×</button>
  </div>`;
}

function renderTasks() {
  const activeTasks = state.tasks.filter((task) => !task.completedAt);
  const completedTasks = state.tasks.filter((task) => task.completedAt);
  const sortedTasks = [...activeTasks, ...completedTasks];
  elements["task-count"].textContent = state.tasks.length;
  elements["nav-task-count"].textContent = activeTasks.length;
  elements["remaining-count"].textContent = activeTasks.length;
  elements["task-summary"].textContent = activeTasks.length
    ? `${activeTasks.length} ${activeTasks.length === 1 ? "task" : "tasks"} to keep you moving.`
    : "A clear list is a fresh start.";

  const previewTasks = sortedTasks.slice(0, 4);
  elements["task-list"].innerHTML = previewTasks.length
    ? previewTasks.map((task) => createTaskRow(task, true)).join("")
    : `<div class="empty-tasks"><span class="empty-mark">✳</span><strong>A fresh page.</strong><span>Add one small task to get started.</span></div>`;

  elements["all-task-count"].textContent = state.tasks.length;
  elements["active-task-count"].textContent = activeTasks.length;
  elements["completed-task-count"].textContent = completedTasks.length;
  const query = state.taskQuery.trim().toLocaleLowerCase();
  const visibleTasks = sortedTasks.filter((task) => {
    const matchesStatus = state.taskFilter === "all"
      || (state.taskFilter === "active" && !task.completedAt)
      || (state.taskFilter === "completed" && task.completedAt);
    return matchesStatus && task.title.toLocaleLowerCase().includes(query);
  });
  const emptyTitle = state.tasks.length ? "No matching tasks." : "Nothing on your list yet.";
  const emptyMessage = state.tasks.length ? "Try a different search or filter." : "Add your first task to make a plan.";
  elements["all-task-list"].innerHTML = visibleTasks.length
    ? visibleTasks.map((task) => createTaskRow(task)).join("")
    : `<div class="empty-tasks"><span class="empty-mark">⌕</span><strong>${emptyTitle}</strong><span>${emptyMessage}</span></div>`;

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

function sessionDuration(session) {
  if (!session.endedAt) return 0;
  return Math.max(1, Math.round((new Date(session.endedAt) - new Date(session.startedAt)) / 60000));
}

function createSessionRow(session) {
  const duration = sessionDuration(session);
  const completedAt = session.endedAt ? new Date(session.endedAt) : new Date(session.startedAt);
  const timeLabel = new Intl.DateTimeFormat(undefined, {
    weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  }).format(completedAt);
  const task = escapeHtml(session.taskTitle || "Independent focus");
  return `<button class="history-item" type="button" data-action="session-details" data-id="${session.id}">
    <span class="history-check">✓</span><span class="history-copy"><strong>${task}</strong><span>${timeLabel}</span></span><span class="history-duration">${duration} min</span><span class="history-arrow">↗</span>
  </button>`;
}

function renderHistory() {
  const now = new Date();
  const visibleSessions = state.sessions.filter((session) => {
    if (state.historyFilter === "all") return true;
    const endedAt = session.endedAt ? new Date(session.endedAt) : null;
    if (!endedAt) return false;
    if (state.historyFilter === "today") return endedAt.toDateString() === now.toDateString();
    const age = now.getTime() - endedAt.getTime();
    return age >= 0 && age <= 7 * 24 * 60 * 60 * 1000;
  });
  const totalMinutes = visibleSessions.reduce((total, session) => total + sessionDuration(session), 0);
  const longestSession = visibleSessions.reduce((longest, session) => Math.max(longest, sessionDuration(session)), 0);
  elements["history-session-count"].textContent = visibleSessions.length;
  elements["history-total-time"].textContent = totalMinutes;
  elements["history-longest"].textContent = longestSession;
  const empty = `<div class="empty-history">No sessions in this time range yet. Start a focus session to get going.</div>`;
  elements["recent-history-list"].innerHTML = state.sessions.length
    ? state.sessions.slice(0, 3).map(createSessionRow).join("")
    : `<div class="empty-history">Your completed sessions will show up here.</div>`;
  elements["full-history-list"].innerHTML = visibleSessions.length
    ? visibleSessions.map(createSessionRow).join("")
    : empty;
  renderWeeklyChart(now);
}

function renderWeeklyChart(now) {
  const days = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = new Date(now);
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - offset);
    days.push(date);
  }

  const totals = days.map((date) => state.sessions.reduce((total, session) => {
    if (!session.endedAt) return total;
    const endedAt = new Date(session.endedAt);
    if (endedAt.toDateString() !== date.toDateString()) return total;
    return total + Math.max(0, Math.round((endedAt - new Date(session.startedAt)) / 60000));
  }, 0));
  const weekTotal = totals.reduce((total, minutes) => total + minutes, 0);
  const maxMinutes = Math.max(30, ...totals);
  elements["weekly-total"].textContent = weekTotal;
  elements["weekly-caption"].textContent = weekTotal
    ? `${Math.round(weekTotal / 7)} minutes per day on average. Keep showing up.`
    : "Complete a focus session and your weekly progress will appear here.";
  elements["weekly-chart"].setAttribute(
    "aria-label",
    `Focus minutes in the last seven days: ${totals.map((minutes, index) => `${days[index].toLocaleDateString(undefined, { weekday: "long" })}, ${minutes} minutes`).join("; ")}`,
  );
  elements["weekly-chart"].innerHTML = days.map((date, index) => {
    const height = totals[index] ? Math.max(5, (totals[index] / maxMinutes) * 100) : 2;
    const isToday = date.toDateString() === now.toDateString();
    const label = new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(date);
    return `<div class="chart-day ${isToday ? "chart-today" : ""}" aria-label="${escapeHtml(label)}: ${totals[index]} minutes">
      <span class="chart-value">${totals[index] ? `${totals[index]}m` : ""}</span>
      <div class="chart-track"><div class="chart-bar" style="height:${height}%"></div></div>
      <span class="chart-label">${escapeHtml(label)}</span>
    </div>`;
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
    state.notifiedSessionId = null;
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
  if (!remainingSeconds && state.notifiedSessionId !== session.id) {
    state.notifiedSessionId = session.id;
    if (state.completionAlerts) showToast("Focus session complete. Take a moment to reset.");
  }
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

function setTaskFilter(filter) {
  state.taskFilter = filter;
  document.querySelectorAll(".filter-group [data-task-filter]").forEach((button) => {
    const active = button.dataset.taskFilter === filter;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  renderTasks();
}

function closeTaskForm() {
  elements["task-form"].reset();
  elements["task-estimate"].value = "25";
  state.editingTaskId = null;
  elements["task-form-title"].textContent = "Create a task";
  elements["task-form-subtitle"].textContent = "Make it clear and doable.";
  elements["task-submit-button"].textContent = "Save task";
  elements["task-form"].classList.add("hidden");
  elements["form-error"].classList.add("hidden");
}

function openTaskForm(task = null) {
  navigateTo("tasks");
  state.editingTaskId = task?.id ?? null;
  elements["task-form-title"].textContent = task ? "Edit task" : "Create a task";
  elements["task-form-subtitle"].textContent = task ? "Update the details and keep moving." : "Make it clear and doable.";
  elements["task-submit-button"].textContent = task ? "Save changes" : "Save task";
  elements["task-form"].classList.remove("hidden");
  if (task) {
    elements["task-title"].value = task.title;
    elements["task-notes"].value = task.notes || "";
    elements["task-priority"].value = task.priority;
    elements["task-estimate"].value = task.estimatedMinutes;
  }
  elements["task-title"].focus();
}

function openDialog(eyebrow, title, content, primaryLabel = "", action = null) {
  elements["dialog-eyebrow"].textContent = eyebrow;
  elements["dialog-title"].textContent = title;
  elements["dialog-content"].innerHTML = content;
  elements["dialog-primary"].classList.toggle("hidden", !primaryLabel);
  elements["dialog-primary"].textContent = primaryLabel;
  state.dialogAction = action;
  elements["details-dialog"].showModal();
}

function openTaskDetails(taskId) {
  const task = state.tasks.find((item) => item.id === taskId);
  if (!task) return;
  const created = new Intl.DateTimeFormat(undefined, { dateStyle: "long" }).format(new Date(task.createdAt));
  openDialog("TASK DETAILS", task.title, `
    <div class="detail-chips"><span class="priority-chip priority-${escapeHtml(task.priority)}">${escapeHtml(task.priority)} priority</span><span>${task.estimatedMinutes} min estimate</span></div>
    <p class="detail-label">NOTES</p><p class="detail-notes">${escapeHtml(task.notes || "No notes added yet.")}</p>
    <p class="detail-meta">${task.completedAt ? "Completed" : "Added"} ${task.completedAt ? new Intl.DateTimeFormat(undefined, { dateStyle: "long" }).format(new Date(task.completedAt)) : created}</p>
    <button class="button button-quiet detail-edit-button" type="button" data-action="edit-task" data-id="${task.id}">Edit task details</button>`,
    task.completedAt ? "Reopen task" : "Focus on this task",
    async () => {
      if (task.completedAt) {
        await api.request(`/tasks/${task.id}/completion`, {
          method: "PATCH",
          body: JSON.stringify({ isComplete: false }),
        });
        showToast("Task moved back to your list.");
      } else {
        if (state.activeSession) {
          elements["details-dialog"].close();
          showToast("Finish the current session before switching tasks.", true);
          return;
        }
        elements["session-task"].value = task.id;
        navigateTo("overview");
        elements["details-dialog"].close();
        return;
      }
      elements["details-dialog"].close();
      await refreshWorkspace();
    });
}

function openSessionDetails(sessionId) {
  const session = state.sessions.find((item) => item.id === sessionId);
  if (!session) return;
  const started = new Intl.DateTimeFormat(undefined, { dateStyle: "long", timeStyle: "short" }).format(new Date(session.startedAt));
  const ended = session.endedAt
    ? new Intl.DateTimeFormat(undefined, { dateStyle: "long", timeStyle: "short" }).format(new Date(session.endedAt))
    : "Still active";
  const duration = sessionDuration(session);
  openDialog("FOCUS SESSION", session.taskTitle || "Independent focus", `
    <div class="detail-chips"><span>${duration} ${duration === 1 ? "minute" : "minutes"} focused</span><span>${session.plannedMinutes} min planned</span></div>
    <p class="detail-label">STARTED</p><p class="detail-meta">${started}</p>
    <p class="detail-label">FINISHED</p><p class="detail-meta">${ended}</p>`,
    state.activeSession ? "Close" : "Set up again",
    () => {
      if (state.activeSession) {
        elements["details-dialog"].close();
        return;
      }
      if (session.taskId && state.tasks.some((task) => task.id === session.taskId && !task.completedAt)) {
        elements["session-task"].value = session.taskId;
      } else {
        elements["session-task"].value = "";
      }
      elements["session-duration"].value = String(session.plannedMinutes);
      navigateTo("overview");
      renderTimer();
      elements["details-dialog"].close();
    });
}

elements["task-form"].addEventListener("submit", async (event) => {
  event.preventDefault();
  elements["form-error"].classList.add("hidden");
  try {
    const editingTaskId = state.editingTaskId;
    await api.request(editingTaskId ? `/tasks/${editingTaskId}` : "/tasks", {
      method: editingTaskId ? "PUT" : "POST",
      body: JSON.stringify({
        title: elements["task-title"].value,
        notes: elements["task-notes"].value || null,
        priority: elements["task-priority"].value,
        estimatedMinutes: Number(elements["task-estimate"].value),
      }),
    });
    closeTaskForm();
    await refreshWorkspace();
    showToast(editingTaskId ? "Task updated." : "Task added to your list.");
  } catch (error) {
    elements["form-error"].textContent = error.message;
    elements["form-error"].classList.remove("hidden");
  }
});

for (const container of [elements["task-list"], elements["all-task-list"]]) {
  container.addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const { action, id } = button.dataset;
    if (action === "details") {
      openTaskDetails(id);
      return;
    }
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
}

elements["dialog-content"].addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action='edit-task']");
  if (!button) return;
  const task = state.tasks.find((item) => item.id === button.dataset.id);
  if (!task) return;
  elements["details-dialog"].close();
  openTaskForm(task);
});

for (const container of [elements["recent-history-list"], elements["full-history-list"]]) {
  container.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action='session-details']");
    if (button) openSessionDetails(button.dataset.id);
  });
}

document.addEventListener("click", (event) => {
  const routeLink = event.target.closest("[data-route]");
  if (!routeLink) return;
  event.preventDefault();
  if (routeLink.dataset.taskFilter) setTaskFilter(routeLink.dataset.taskFilter);
  navigateTo(routeLink.dataset.route);
  if (routeLink.id === "add-task-toggle") openTaskForm();
});

elements["tasks-add-task"].addEventListener("click", () => {
  elements["task-form"].classList.remove("hidden");
  elements["task-title"].focus();
});
elements["cancel-task"].addEventListener("click", closeTaskForm);
elements["task-search"].addEventListener("input", (event) => {
  state.taskQuery = event.target.value;
  renderTasks();
});
document.querySelectorAll(".filter-group [data-task-filter]").forEach((button) => {
  button.addEventListener("click", () => setTaskFilter(button.dataset.taskFilter));
});
elements["history-filter"].addEventListener("change", (event) => {
  state.historyFilter = event.target.value;
  renderHistory();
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

elements["session-duration"].addEventListener("change", (event) => {
  state.defaultDuration = Number(event.target.value);
  elements["settings-duration"].value = event.target.value;
  localStorage.setItem("focusflow.defaultDuration", event.target.value);
  renderTimer();
});
elements["settings-duration"].addEventListener("change", (event) => {
  state.defaultDuration = Number(event.target.value);
  elements["session-duration"].value = event.target.value;
  localStorage.setItem("focusflow.defaultDuration", event.target.value);
  renderTimer();
  showToast(`Default focus length set to ${event.target.value} minutes.`);
});
elements["completion-alerts"].addEventListener("change", (event) => {
  state.completionAlerts = event.target.checked;
  localStorage.setItem("focusflow.completionAlerts", String(state.completionAlerts));
  showToast(state.completionAlerts ? "Completion alerts enabled." : "Completion alerts disabled.");
});
elements["reset-settings"].addEventListener("click", () => {
  state.defaultDuration = 25;
  state.completionAlerts = true;
  elements["settings-duration"].value = "25";
  elements["session-duration"].value = "25";
  elements["completion-alerts"].checked = true;
  localStorage.setItem("focusflow.defaultDuration", "25");
  localStorage.setItem("focusflow.completionAlerts", "true");
  renderTimer();
  showToast("Default settings restored.");
});

elements["dialog-close"].addEventListener("click", () => elements["details-dialog"].close());
elements["dialog-primary"].addEventListener("click", async () => {
  if (!state.dialogAction) return;
  try {
    await state.dialogAction();
  } catch (error) {
    showToast(error.message, true);
  }
});
elements["details-dialog"].addEventListener("click", (event) => {
  if (event.target === elements["details-dialog"]) elements["details-dialog"].close();
});
document.querySelector(".side-nav").addEventListener("click", (event) => {
  const link = event.target.closest(".nav-link[data-route]");
  if (link) {
    document.querySelectorAll(".nav-link[data-route]").forEach((item) => item.classList.toggle("active", item === link));
  }
});
window.addEventListener("hashchange", () => renderPage(window.location.hash.slice(1)));
window.addEventListener("popstate", () => renderPage(window.location.hash.slice(1)));
window.addEventListener("keydown", (event) => {
  if (elements["details-dialog"].open || /INPUT|TEXTAREA|SELECT|BUTTON|A/.test(document.activeElement.tagName)) return;
  if (event.code === "Space") {
    event.preventDefault();
    (state.activeSession ? elements["timer-stop"] : elements["timer-start"]).click();
    return;
  }
  if (state.shortcutPending) {
    const routes = { o: "overview", t: "tasks", h: "history", s: "settings" };
    if (routes[event.key.toLowerCase()]) navigateTo(routes[event.key.toLowerCase()]);
    state.shortcutPending = false;
    return;
  }
  if (event.key.toLowerCase() === "g") {
    state.shortcutPending = true;
    window.setTimeout(() => { state.shortcutPending = false; }, 900);
  }
});

window.setInterval(renderTimer, 1000);
renderPage(window.location.hash.slice(1) || "overview");
refreshWorkspace().catch((error) => {
  elements["task-list"].innerHTML = `<div class="load-error">${escapeHtml(error.message)}<button id="retry-load" class="button button-quiet button-small" type="button">Try again</button></div>`;
  document.getElementById("retry-load").addEventListener("click", () => refreshWorkspace().catch((retryError) => showToast(retryError.message, true)));
});
