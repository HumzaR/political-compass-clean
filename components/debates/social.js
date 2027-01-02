import { Radio } from "lucide-react";

import { auth } from "@/lib/firebase";
import { sideLabel } from "@/lib/debates/rounds";

export async function getAuthHeaders() {
  const user = auth.currentUser;
  if (!user) return {};
  const token = await user.getIdToken();
  return { Authorization: `Bearer ${token}` };
}

// A stable anonymous id per browser, used only to count live spectators.
export function getViewerId() {
  if (typeof window === "undefined") return null;
  const key = "debateViewerId";
  let id = window.localStorage.getItem(key);
  if (!id) {
    id =
      (window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`).replace(
        /[^a-zA-Z0-9_-]/g,
        ""
      );
    window.localStorage.setItem(key, id);
  }
  return id;
}

export function speakerName(debate, seat) {
  const fallback = seat === "speakerA" ? "Debater A" : "Debater B";
  return debate?.[seat]?.displayName || fallback;
}

// "Sam (For)" in debates with sides, plain "Sam" otherwise.
export function speakerNameWithSide(debate, seat) {
  const side = sideLabel(debate?.sides?.[seat]);
  return side ? `${speakerName(debate, seat)} (${side})` : speakerName(debate, seat);
}

export function getModeLabel(mode) {
  return mode === "message" ? "Text" : "Voice";
}

export function getDomainLabel(domain) {
  if (domain === "sports") return "Sports";
  if (domain === "general") return "General";
  return "Politics";
}

export function aiVerdictLabel(debate) {
  const finalScore = debate?.finalScore;
  if (!finalScore) return null;
  if (finalScore.tie || !finalScore.winnerSpeakerId) return "Draw";
  return `${speakerName(debate, finalScore.winnerSpeakerId)} won`;
}

export function StatusChip({ status }) {
  if (status === "live") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-primary-foreground">
        <Radio className="h-2.5 w-2.5" />
        Live
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center rounded-full bg-muted px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
      {status === "ended" ? "Ended" : status === "scheduled" ? "Upcoming" : status || "Draft"}
    </span>
  );
}

export function Tag({ children }) {
  return (
    <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
      {children}
    </span>
  );
}

export function Label({ children }) {
  return (
    <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
      {children}
    </span>
  );
}
