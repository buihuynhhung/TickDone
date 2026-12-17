import type { RepeatRule } from "./repeat";

export type { RepeatRule };
export type Priority = "none" | "low" | "medium" | "high";
export type Bucket = "today" | "tomorrow" | "next7" | "later" | "nodate";
export type ListType = "task" | "note";

export type Tag = { id: string; name: string; color: string };

export type TaskReminder = {
  id: string;
  offsetMin: number | null;
  at: string | null;
  dueAt: string | null;
  firedAt: string | null;
  missedAt: string | null;
  sort: number;
};

export type ListInfo = {
  id: string;
  name: string;
  emoji: string;
  color: string;
  sort: number;
  inbox: boolean;
  type: ListType;
  count: number;
};

export type Note = {
  id: string;
  listId: string;
  title: string;
  content: string;
  pinned: boolean;
  sort: number;
  createdAt: string;
  updatedAt: string;
};

export type KanbanColumn = { id: string; name: string; sort: number };

export type Task = {
  id: string;
  title: string;
  notes: string;
  listId: string;
  columnId: string | null;
  listName: string;
  listEmoji: string;
  listColor: string;
  priority: Priority;
  startAt: string | null;
  endAt: string | null;
  allDay: boolean;
  completedAt: string | null;
  deletedAt: string | null;
  sort: number;
  tags: Tag[];
  bucket: Bucket;
  parentId: string | null;
  repeat: RepeatRule | null;
  repeatUntil: string | null;
  repeatLeft: number | null;
  remindAt: string | null;
  reminders: TaskReminder[];
  subtasks: Task[];
};

export type Group = { key: Bucket; title: string; tasks: Task[] };

export type TaskPage = {
  tasks: Task[];
  groups: Group[];
  completed: Task[];
  completedToday: Task[];
};

export type Counts = {
  all: number;
  today: number;
  tomorrow: number;
  next7: number;
  inbox: number;
  lists: Record<string, number>;
};

export type SavedFilter = {
  id: string;
  name: string;
  query: {
    q?: string;
    listId?: string;
    tagId?: string;
    priority?: string;
    status?: "open" | "completed" | "all";
    from?: string;
    to?: string;
  };
};

export type HabitSection = "morning" | "afternoon" | "evening" | "other";

export type Habit = {
  id: string;
  name: string;
  section: HabitSection;
  icon: string;
  color: string;
  sort: number;
  streak: number;
  total: number;
  days: { day: string; done: boolean }[];
};

export type HabitDay = { day: string; done: boolean; note: string };

export type HabitDetail = {
  id: string;
  name: string;
  section: HabitSection;
  icon: string;
  color: string;
  sort: number;
  today: string;
  streak: number;
  best: number;
  total: number;
  month: {
    key: string;
    from: string;
    to: string;
    daysInMonth: number;
    checkins: number;
    rate: number;
  };
  days: HabitDay[];
  thoughts: { day: string; note: string }[];
};

export type CountdownType = "holiday" | "birthday" | "anniversary" | "countdown";
export type CountdownUnit = "days" | "weeks" | "months";

export type Countdown = {
  id: string;
  title: string;
  targetDate: string;
  color: string;
  icon: string;
  note: string;
  style: string;
  image: string;
  pinned: boolean;
  unit: CountdownUnit;
  repeat: "none" | "yearly";
  type: CountdownType;
  sort: number;
  days: number;
  nextDate: string;
  archived: boolean;
};

export type SubscribedCalendar = {
  id: string;
  name: string;
  url: string;
  color: string;
  visible: boolean;
  sort: number;
  fetchedAt: string | null;
  fetchError: string | null;
};

export type CalendarEvent = {
  id: string;
  calendarId: string;
  calendarName: string;
  color: string;
  uid: string;
  title: string;
  notes: string;
  location: string;
  startAt: string;
  endAt: string;
  allDay: boolean;
};

export type FocusTask = {
  id: string;
  title: string;
  listName: string;
  listEmoji: string;
  listColor: string;
};

export type FocusSession = {
  id: string;
  mode: string;
  startedAt: string;
  endedAt: string | null;
  durationSec: number;
  taskId: string | null;
  note: string;
  task: FocusTask | null;
};

export type FocusDay = { day: string; sec: number; pomo: number };

export type FocusState = {
  sessions: FocusSession[];
  todaySessions: FocusSession[];
  todayCount: number;
  todaySec: number;
  totalCount: number;
  totalSec: number;
  weekSec: number;
  streak: number;
};

export type Profile = {
  name: string;
  email: string;
  avatar: string;
  emoji: string;
  accent: string;
  reduceMotion: boolean;
  joinedAt: string;
  counts: {
    tasks: number;
    completed: number;
    lists: number;
    habits: number;
    notes: number;
    countdowns: number;
    focusSec: number;
  };
};
