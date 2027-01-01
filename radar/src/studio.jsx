import React, {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useActivity } from "./activity";
const Mount = createContext(null);
export const useDock = () => useContext(Mount);

// Keep the composer visible below the independently scrolling reading pane.
// Measure the actual inspector, whose width varies by app and breakpoint.
export function WorkArea({ children }) {
  const [host, attach] = useState(null);
  const body = useRef(null);
  const { status } = useActivity();
  useLayoutEffect(() => {
    if (!host) return;
    const area = body.current;
    let pane;
    function measure() {
      if (!area.clientWidth || !pane?.offsetWidth) return;
      area.style.setProperty("--dock-size", pane.offsetWidth + "px");
      area.style.setProperty(
        "--dock-end",
        area.clientWidth -
          pane.parentElement.offsetLeft -
          pane.offsetLeft -
          pane.offsetWidth +
          "px",
      );
      area.style.setProperty("--dock-room", host.offsetHeight + "px");
    }
    const observer = new ResizeObserver(measure);
    function locate() {
      const next = area.querySelector("main > aside:is(.inspector,.reading)");
      if (next === pane) return;
      if (pane) observer.unobserve(pane);
      pane = next;
      if (pane) observer.observe(pane);
      measure();
    }
    const watch = new MutationObserver(locate);
    watch.observe(area, { childList: true, subtree: true });
    observer.observe(area);
    observer.observe(host);
    locate();
    return () => {
      observer.disconnect();
      watch.disconnect();
    };
  }, [host]);
  return (
    <Mount.Provider value={host}>
      <div className="work-area" ref={body}>
        <div className="orbit-host" ref={attach} />
        {status && (
          <div role="status" className="stage-progress">
            <i />
            {status}
          </div>
        )}
        {children}
      </div>
    </Mount.Provider>
  );
}
