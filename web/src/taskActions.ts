import { api } from "./api";
import type { Task } from "./types";

/** One place for the task requests every view used to spell out inline. */
export const taskApi = {
  patch: (taskId: string, body: Record<string, unknown>) =>
    api(`/api/tasks/${taskId}`, { method: "PATCH", body: JSON.stringify(body) }),
  toggle: (task: Pick<Task, "id" | "completedAt">) =>
    api(`/api/tasks/${task.id}/complete`, { method: "POST", body: JSON.stringify({ completed: !task.completedAt }) }),
  remove: (taskId: string) => api(`/api/tasks/${taskId}`, { method: "DELETE" }),
  addSubtask: (parentId: string, title: string) =>
    api("/api/tasks", { method: "POST", body: JSON.stringify({ title, parentId }) }),
  reorder: (ids: string[]) => api("/api/tasks/reorder", { method: "POST", body: JSON.stringify({ ids }) }),
  addReminder: (taskId: string, spec: { offsetMin?: number; at?: string }) =>
    api(`/api/tasks/${taskId}/reminders`, { method: "POST", body: JSON.stringify(spec) }),
  removeReminder: (taskId: string, reminderId: string) =>
    api(`/api/tasks/${taskId}/reminders/${reminderId}`, { method: "DELETE" }),
};

/**
 * The TaskDetail callbacks for one open task. `after` runs once each request
 * lands (reload the view and the sidebar); it gets the open task's id, or
 * nothing after the task itself was deleted. Spread the result into
 * <TaskDetail> and override any callback a view handles differently.
 */
export function detailActions(
  task: Task,
  { after, onDeleted }: { after: (focusId?: string) => Promise<void>; onDeleted?: () => void },
) {
  const then = async (request: Promise<unknown>) => {
    await request;
    await after(task.id);
  };
  return {
    onPatch: (body: Record<string, unknown>) => then(taskApi.patch(task.id, body)),
    onToggle: () => then(taskApi.toggle(task)),
    onDelete: async () => {
      await taskApi.remove(task.id);
      onDeleted?.();
      await after();
    },
    onAddSubtask: (title: string) => then(taskApi.addSubtask(task.id, title)),
    onToggleSubtask: (sub: Task) => then(taskApi.toggle(sub)),
    onDeleteSubtask: (sub: Task) => then(taskApi.remove(sub.id)),
    onReorderSubtasks: (ids: string[]) => then(taskApi.reorder(ids)),
    onAddReminder: (spec: { offsetMin?: number; at?: string }) => then(taskApi.addReminder(task.id, spec)),
    onDeleteReminder: (reminderId: string) => then(taskApi.removeReminder(task.id, reminderId)),
  };
}
