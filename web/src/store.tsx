import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "./api";
import type { Counts, ListInfo, Profile, SavedFilter, Tag } from "./types";

type Store = {
  lists: ListInfo[];
  tags: Tag[];
  filters: SavedFilter[];
  counts: Counts;
  profile: Profile | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  saveProfile: (patch: Partial<Profile>) => Promise<Profile>;
};

const emptyCounts: Counts = { all: 0, today: 0, tomorrow: 0, next7: 0, inbox: 0, lists: {} };
const Ctx = createContext<Store | null>(null);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const [lists, setLists] = useState<ListInfo[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [filters, setFilters] = useState<SavedFilter[]>([]);
  const [counts, setCounts] = useState<Counts>(emptyCounts);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    let last: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const [nextLists, nextTags, nextFilters, nextCounts, nextProfile] = await Promise.all([
          api<ListInfo[]>("/api/lists"),
          api<Tag[]>("/api/tags"),
          api<SavedFilter[]>("/api/filters"),
          api<Counts>("/api/counts"),
          api<Profile>("/api/profile"),
        ]);
        setLists(nextLists);
        setTags(nextTags);
        setFilters(nextFilters);
        setCounts(nextCounts);
        setProfile(nextProfile);
        setError(null);
        setLoading(false);
        return;
      } catch (err) {
        last = err;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
    setError(last instanceof Error ? last.message : "Failed to load");
    setLoading(false);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const saveProfile = useCallback(async (patch: Partial<Profile>) => {
    const updated = await api<Profile>("/api/profile", { method: "PATCH", body: JSON.stringify(patch) });
    setProfile(updated);
    return updated;
  }, []);

  // The accent colour and reduced-motion switch are user preferences, so they
  // land on the document root instead of being threaded through every view.
  useEffect(() => {
    if (!profile) return;
    document.documentElement.style.setProperty("--blue", profile.accent);
    document.body.classList.toggle("reduce-motion", profile.reduceMotion);
  }, [profile]);

  const value = useMemo(
    () => ({ lists, tags, filters, counts, profile, loading, error, reload, saveProfile }),
    [lists, tags, filters, counts, profile, loading, error, reload, saveProfile],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const value = useContext(Ctx);
  if (!value) throw new Error("Store missing");
  return value;
}
