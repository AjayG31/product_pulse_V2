import { createContext, useCallback, useContext, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { tokens } from "../../theme/tokens";

type Announce = (message: string) => void;
const AnnouncementContext = createContext<Announce>(() => undefined);

export function LiveAnnouncerProvider({ children }: { children: ReactNode }) {
  const [announcement, setAnnouncement] = useState({ sequence: 0, message: "" });
  const sequence = useRef(0);
  const announce: Announce = useCallback((message) => {
    sequence.current += 1;
    setAnnouncement({ sequence: sequence.current, message });
  }, []);
  return (
    <AnnouncementContext.Provider value={announce}>
      {children}
      <div style={visuallyHiddenStyle} role="status" aria-live="polite" aria-atomic="true">
        <span key={announcement.sequence}>{announcement.message}</span>
      </div>
    </AnnouncementContext.Provider>
  );
}

export function useAnnounce(): Announce {
  return useContext(AnnouncementContext);
}

export function SkipLink() {
  return (
    <a
      href="#main-content"
      data-skip-link="true"
      style={{
        position: "absolute",
        zIndex: 1500,
        top: 8,
        left: 8,
        padding: "10px 14px",
        border: `2px solid ${tokens.focus.onLight}`,
        borderRadius: 6,
        background: tokens.surface.primary,
        color: tokens.text.primary,
        fontWeight: 650,
        transform: "translateY(-160%)",
        transition: "transform 100ms ease-out",
      }}
      onFocus={(event) => { event.currentTarget.style.transform = "translateY(0)"; }}
      onBlur={(event) => { event.currentTarget.style.transform = "translateY(-160%)"; }}
    >
      Skip to main content
    </a>
  );
}

export function RefreshIcon() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 7v5h-5M4 17v-5h5" />
      <path d="M6.1 9A7 7 0 0 1 18 6l2 2M4 16l2 2a7 7 0 0 0 11.9-3" />
    </svg>
  );
}

export const visuallyHiddenStyle: CSSProperties = {
  position: "absolute",
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: "hidden",
  clip: "rect(0, 0, 0, 0)",
  whiteSpace: "nowrap",
  border: 0,
};
