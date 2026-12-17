export type StatRange = "day" | "week" | "month";

export type StatPoint = { label: string; value: number; day: string };

export type StatSegment = { label: string; value: number; color: string };

export type StatsPayload = {
  range: StatRange;
  anchor: string;
  today: string;
  totals: {
    tasks: number;
    completed: number;
    lists: number;
    days: number;
    percentile: number;
    since: string;
  };
  overview: {
    todayCompletion: number;
    todayPomo: number;
    todayFocusSec: number;
    totalCompletion: number;
    totalPomo: number;
    totalFocusSec: number;
  };
  series: {
    completion: StatPoint[];
    rate: StatPoint[];
    pomo: StatPoint[];
    focus: StatPoint[];
  };
  habits: { day: string; label: string; done: number; total: number; today: boolean }[];
  achievement: { score: number; level: number; history: StatPoint[] };
  task: {
    rangeLabel: string;
    hint: string;
    anchor: string;
    completed: number;
    completedPrev: number;
    rate: number;
    ratePrev: number;
    due: number;
    distribution: StatSegment[];
    groups: { list: StatSegment[]; priority: StatSegment[]; tag: StatSegment[] };
  };
  focus: {
    todayPomo: number;
    todayFocusSec: number;
    todayPomoPrev: number;
    todayFocusPrevSec: number;
    totalPomo: number;
    totalFocusSec: number;
    details: StatSegment[];
    records: {
      id: string;
      day: string;
      startedAt: string;
      endedAt: string;
      sec: number;
      title: string;
      color: string;
    }[];
    trend: StatPoint[];
    timeline: { day: string; hour: number; sec: number }[];
    timelineFrom: string;
    weekLabel: string;
    averageSec: number;
  };
};
