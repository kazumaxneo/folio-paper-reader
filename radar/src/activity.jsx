import React, {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";

const ActivityContext = createContext(null);

export function ActivityProvider({ children, tabId }) {
  const [pending, setPending] = useState([]);
  const begin = useCallback((label) => {
    // Use identity rather than the label. Concurrent requests can share a name.
    const job = { label: String(label ?? "") };
    setPending((jobs) => [...jobs, job]);
    let finished = false;
    return () => {
      if (finished) return;
      finished = true;
      setPending((jobs) => jobs.filter((item) => item !== job));
    };
  }, []);

  const track = useCallback(
    async (label, run) => {
      const finish = begin(label);
      try {
        return await run();
      } finally {
        finish();
      }
    },
    [begin],
  );
  // A job with its own inline status still lights its tab, without hiding
  // a file operation in the same window.
  const active = pending.length > 0;
  useLayoutEffect(() => {
    if (!active) return;
    const tab = document.getElementById(tabId);
    tab?.setAttribute("aria-busy", "true");
    return () => tab?.removeAttribute("aria-busy");
  }, [active, tabId]);
  const status = pending.findLast((job) => job.label)?.label ?? "";
  const value = useMemo(
    () => ({ begin, track, status }),
    [begin, track, status],
  );
  return (
    <ActivityContext.Provider value={value}>
      {children}
    </ActivityContext.Provider>
  );
}

export function useActivity() {
  return useContext(ActivityContext);
}
