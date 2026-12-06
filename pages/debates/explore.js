import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Eye, Trophy } from "lucide-react";

import {
  StatusChip,
  Tag,
  aiVerdictLabel,
  getDomainLabel,
  getModeLabel,
  speakerName,
} from "@/components/debates/social";

const FILTERS = [
  { value: "all", label: "All" },
  { value: "live", label: "Live" },
  { value: "scheduled", label: "Upcoming" },
  { value: "ended", label: "Finished" },
];

function DebateCard({ debate }) {
  const verdict = aiVerdictLabel(debate);
  return (
    <article className="flex flex-col rounded-xl border border-hairline bg-surface-2 p-4 transition-all hover:border-primary/40 hover:shadow-[0_8px_24px_-12px_var(--primary)]">
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-display text-base font-bold leading-tight">
          {debate.title || "Untitled debate"}
        </h3>
        <StatusChip status={debate.status} />
      </div>

      <div className="mt-2 text-sm font-medium text-foreground">
        {speakerName(debate, "speakerA")}{" "}
        <span className="text-muted-foreground">vs</span>{" "}
        {debate.speakerB ? speakerName(debate, "speakerB") : "Waiting for opponent"}
      </div>

      <div className="mt-2 flex flex-wrap gap-1">
        <Tag>{getModeLabel(debate.debateMode)}</Tag>
        <Tag>{getDomainLabel(debate.domain)}</Tag>
        {debate.rounds?.length > 1 ? <Tag>{debate.rounds.length} rounds</Tag> : null}
      </div>

      {verdict ? (
        <div className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
          <Trophy className="h-3.5 w-3.5 text-primary" />
          AI judge: {verdict}
        </div>
      ) : null}

      <div className="min-h-4 flex-1" />

      <Link
        href={`/debates/${debate.id}/watch`}
        className="focus-ring inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary/10 px-3 py-2 text-xs font-semibold text-primary hover:bg-primary hover:text-primary-foreground"
      >
        <Eye className="h-3.5 w-3.5" />
        {debate.status === "live" ? "Watch live" : debate.status === "ended" ? "Watch replay & vote" : "Open"}
      </Link>
    </article>
  );
}

export default function ExploreDebatesPage() {
  const [debates, setDebates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/debates/public?limit=60");
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body?.error || "Failed to load debates");
        if (!cancelled) setDebates(Array.isArray(body.debates) ? body.debates : []);
      } catch (e) {
        if (!cancelled) setError(e.message || "Failed to load debates");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    const id = setInterval(load, 30000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  const visible = useMemo(
    () => (filter === "all" ? debates : debates.filter((d) => d.status === filter)),
    [debates, filter]
  );
  const liveCount = debates.filter((d) => d.status === "live").length;

  return (
    <div className="min-h-screen w-full p-3 lg:p-4">
      <main className="surface-card mx-auto max-w-6xl rounded-2xl p-5 lg:p-7">
        <header className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-primary">
              Spectate
            </div>
            <h1 className="mt-1 font-display text-4xl font-bold leading-[1] tracking-tight lg:text-5xl">
              Watch debates
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Follow public debates live, then vote on who you think won.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-lime-200 px-3 py-1 text-[11px] font-semibold text-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
              {liveCount} live now
            </span>
            <Link
              href="/debates/rankings"
              className="focus-ring inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-[11px] font-semibold text-foreground hover:bg-foreground hover:text-background"
            >
              <Trophy className="h-3 w-3" />
              Rankings
            </Link>
          </div>
        </header>

        <div className="mb-5 inline-flex gap-1 rounded-xl bg-muted p-1">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setFilter(f.value)}
              className={[
                "focus-ring rounded-lg px-3 py-1.5 text-sm font-semibold transition-all",
                filter === f.value
                  ? "bg-surface text-foreground shadow-[0_2px_8px_-2px_rgba(15,23,42,0.18)]"
                  : "text-muted-foreground hover:text-foreground",
              ].join(" ")}
            >
              {f.label}
            </button>
          ))}
        </div>

        {error ? (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
            {error}
          </div>
        ) : null}

        {loading ? (
          <div className="rounded-xl bg-surface-2 p-4 text-sm font-medium text-muted-foreground">
            Loading debates...
          </div>
        ) : visible.length === 0 ? (
          <div className="rounded-xl bg-surface-2 p-4 text-sm font-medium text-muted-foreground">
            No public debates here yet.{" "}
            <Link href="/debates" className="font-semibold text-primary hover:underline">
              Start one
            </Link>
            .
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((debate) => (
              <DebateCard key={debate.id} debate={debate} />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
