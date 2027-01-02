import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { onAuthStateChanged } from "firebase/auth";
import { ArrowLeft, Eye, Gavel, Link2, Trophy, Users } from "lucide-react";

import Measure from "@/components/debates/Measure";
import { auth } from "@/lib/firebase";
import { wasDecidedByMindChange } from "@/lib/debates/mindCheck";
import {
  Label,
  StatusChip,
  Tag,
  aiVerdictLabel,
  getAuthHeaders,
  getDomainLabel,
  getModeLabel,
  getViewerId,
  speakerName,
  speakerNameWithSide,
} from "@/components/debates/social";

const POLL_MS = 5000;
const HEARTBEAT_MS = 15000;
// After the end, keep checking this long for the result.
const RESULT_WAIT_MS = 10 * 60 * 1000;

function Transcript({ debate, segments }) {
  const endRef = useRef(null);
  const sorted = useMemo(
    () => [...(segments || [])].sort((a, b) => Number(a.startMs || 0) - Number(b.startMs || 0)),
    [segments]
  );

  useEffect(() => {
    if (debate?.status === "live") endRef.current?.scrollIntoView({ block: "nearest" });
  }, [sorted.length, debate?.status]);

  const isText = debate?.debateMode === "message";

  return (
    <div className="surface-card overflow-hidden rounded-2xl">
      <div className="flex items-center justify-between border-b border-hairline p-4">
        <Label>{isText ? "Messages" : "Live transcript"}</Label>
        <span className="text-xs font-medium text-muted-foreground">{sorted.length} entries</span>
      </div>
      <div className="max-h-[560px] min-h-[320px] space-y-3 overflow-y-auto bg-surface-2 p-4">
        {sorted.length ? (
          sorted.map((segment) => {
            const isA = segment.speakerUserId === "speakerA";
            const isB = segment.speakerUserId === "speakerB";
            return (
              <div key={segment.id} className={`flex ${isB ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[80%] rounded-2xl px-4 py-3 ${
                    isB ? "bg-primary text-primary-foreground" : "border border-hairline bg-surface text-foreground"
                  }`}
                >
                  <div className={`mb-1 text-xs font-semibold ${isB ? "text-primary-foreground/75" : "text-muted-foreground"}`}>
                    {isA ? speakerNameWithSide(debate, "speakerA") : isB ? speakerNameWithSide(debate, "speakerB") : "Unknown speaker"}
                  </div>
                  <div className="whitespace-pre-wrap text-sm leading-6">{segment.text}</div>
                </div>
              </div>
            );
          })
        ) : (
          <div className="flex h-[280px] items-center justify-center text-center">
            <div>
              <div className="font-display text-lg font-bold">Nothing said yet</div>
              <p className="mt-1 text-sm font-medium text-muted-foreground">
                {debate?.status === "scheduled"
                  ? "This debate hasn't started. Keep this page open and it will update."
                  : isText
                    ? "Messages will appear here as the debaters post them."
                    : "The transcript will appear here as the debaters speak."}
              </p>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>
    </div>
  );
}

function VoteBar({ label, count, total, highlight }) {
  const pct = total ? Math.round((count / total) * 100) : 0;
  return (
    <div>
      <div className="flex items-center justify-between text-xs font-semibold">
        <span>{label}</span>
        <span className="text-muted-foreground">
          {count} · {pct}%
        </span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
        <div className={`h-full rounded-full ${highlight ? "bg-primary" : "bg-foreground/40"}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function AudiencePanel({ data, user, voting, onVote }) {
  const { debate, audience, viewer } = data;
  const nameA = speakerName(debate, "speakerA");
  const nameB = speakerName(debate, "speakerB");
  const options = [
    { value: "speakerA", label: nameA },
    { value: "draw", label: "Draw" },
    { value: "speakerB", label: nameB },
  ];
  const audienceWinner =
    audience.winner === "speakerA" ? nameA : audience.winner === "speakerB" ? nameB : audience.winner === "draw" ? "Draw" : null;

  let voteHint = null;
  if (!user) voteHint = <><Link href="/login" className="font-semibold text-primary hover:underline">Sign in</Link> to vote.</>;
  else if (viewer.isParticipant) voteHint = "You're in this debate, so you can't vote on it.";
  else if (!data.voting.open) {
    voteHint = data.voting.reason === "not_started" ? "Voting opens when the debate goes live." : "Voting has closed.";
  } else if (data.voting.closesAt) {
    voteHint = `Voting closes ${new Date(data.voting.closesAt).toLocaleString()}.`;
  }

  return (
    <section className="surface-card rounded-2xl p-4">
      <div className="flex items-center gap-2">
        <Users className="h-4 w-4 text-primary" />
        <h2 className="font-display text-lg font-bold">Audience vote</h2>
      </div>

      {viewer.canVote ? (
        <div className="mt-3 grid grid-cols-3 gap-1.5">
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              disabled={voting}
              onClick={() => onVote(o.value)}
              className={[
                "focus-ring truncate rounded-lg px-2 py-2 text-xs font-semibold transition",
                viewer.myVote === o.value
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-foreground hover:bg-foreground hover:text-background",
              ].join(" ")}
            >
              {o.label}
            </button>
          ))}
        </div>
      ) : null}

      {viewer.myVote ? (
        <p className="mt-2 text-xs font-medium text-muted-foreground">
          You voted for{" "}
          <span className="font-semibold text-foreground">{options.find((o) => o.value === viewer.myVote)?.label}</span>
          {viewer.canVote ? ". You can change it until voting closes." : "."}
        </p>
      ) : null}

      {voteHint ? <p className="mt-2 text-xs font-medium text-muted-foreground">{voteHint}</p> : null}

      <div className="mt-4 border-t border-hairline pt-3">
        {audience.hidden ? (
          <p className="text-xs font-medium text-muted-foreground">
            {audience.total} vote{audience.total === 1 ? "" : "s"} so far. Results are revealed when the debate ends.
          </p>
        ) : audience.total ? (
          <div className="space-y-2.5">
            <VoteBar label={nameA} count={audience.speakerA} total={audience.total} highlight={audience.winner === "speakerA"} />
            <VoteBar label="Draw" count={audience.draw} total={audience.total} highlight={audience.winner === "draw"} />
            <VoteBar label={nameB} count={audience.speakerB} total={audience.total} highlight={audience.winner === "speakerB"} />
          </div>
        ) : (
          <p className="text-xs font-medium text-muted-foreground">No audience votes yet.</p>
        )}
      </div>

      {debate.status === "ended" ? (
        <div className="mt-4 grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-surface-2 p-3">
            <div className="flex items-center gap-1.5">
              <Gavel className="h-3.5 w-3.5 text-primary" />
              <Label>{wasDecidedByMindChange(debate.finalScore) ? "Mind changed" : "AI judge"}</Label>
            </div>
            <div className="mt-1 font-display text-sm font-bold">{aiVerdictLabel(debate) || "Not scored yet"}</div>
          </div>
          <div className="rounded-xl bg-surface-2 p-3">
            <div className="flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-primary" />
              <Label>Audience</Label>
            </div>
            <div className="mt-1 font-display text-sm font-bold">
              {audienceWinner ? (audienceWinner === "Draw" ? "Draw" : `${audienceWinner} won`) : "No votes"}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function ResultPanel({ debate, ratingChange }) {
  const finalScore = debate.finalScore;
  if (!finalScore) return null;
  const mindChanged = wasDecidedByMindChange(finalScore);
  const scoreFor = (seat) => finalScore.leaderboard?.find((e) => e.speakerId === seat)?.score;
  const delta = (seat) => {
    const change = ratingChange?.[seat];
    if (!change) return null;
    const d = change.after - change.before;
    return `${change.after} (${d >= 0 ? "+" : ""}${d})`;
  };
  return (
    <section className="surface-card rounded-2xl p-4">
      <div className="flex items-center gap-2">
        <Trophy className="h-4 w-4 text-primary" />
        <h2 className="font-display text-lg font-bold">{mindChanged ? "Mind changed" : "AI judge scores"}</h2>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {["speakerA", "speakerB"].map((seat) => (
          <div key={seat} className={`rounded-xl p-3 ${finalScore.winnerSpeakerId === seat ? "bg-primary/10" : "bg-surface-2"}`}>
            <div className="truncate text-xs font-semibold text-muted-foreground">{speakerName(debate, seat)}</div>
            <div className="font-display text-2xl font-bold">
              {mindChanged
                ? finalScore.winnerSpeakerId === seat ? "Winner" : "Convinced"
                : Math.round(Number(scoreFor(seat) || 0))}
            </div>
            {delta(seat) ? <div className="text-[11px] font-medium text-muted-foreground">Rating {delta(seat)}</div> : null}
          </div>
        ))}
      </div>
      {finalScore.explanation?.winnerReason ? (
        <p className="mt-3 text-xs leading-5 text-muted-foreground">{finalScore.explanation.winnerReason}</p>
      ) : null}
    </section>
  );
}

export default function WatchDebatePage() {
  const router = useRouter();
  const { debateId } = router.query;
  const [user, setUser] = useState(undefined);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [voting, setVoting] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => onAuthStateChanged(auth, (u) => setUser(u || null)), []);

  const load = useCallback(async () => {
    if (!debateId) return;
    try {
      const res = await fetch(`/api/debates/${debateId}/watch`, { headers: await getAuthHeaders() });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || "Failed to load debate");
      setData(body);
      setError("");
    } catch (e) {
      setError(e.message || "Failed to load debate");
    }
  }, [debateId]);

  useEffect(() => {
    if (user === undefined || !debateId) return;
    load();
  }, [user, debateId, load]);

  const status = data?.debate?.status;
  const awaitingResult =
    status === "ended" &&
    !data.debate.finalScore &&
    Date.now() - Date.parse(data.debate.endedAt || "") < RESULT_WAIT_MS;

  useEffect(() => {
    if (!debateId || (status === "ended" && !awaitingResult)) return;
    const id = setInterval(load, POLL_MS);
    return () => clearInterval(id);
  }, [debateId, status, awaitingResult, load]);

  useEffect(() => {
    if (!debateId || status !== "live") return;
    const beat = () =>
      fetch(`/api/debates/${debateId}/watch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ viewerId: getViewerId() }),
      }).catch(() => {});
    beat();
    const id = setInterval(beat, HEARTBEAT_MS);
    return () => clearInterval(id);
  }, [debateId, status]);

  async function onVote(choice) {
    try {
      setVoting(true);
      const res = await fetch(`/api/debates/${debateId}/vote`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await getAuthHeaders()) },
        body: JSON.stringify({ choice }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || "Vote failed");
      await load();
    } catch (e) {
      setError(e.message || "Vote failed");
    } finally {
      setVoting(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore */
    }
  }

  if (user === undefined) return null;

  const debate = data?.debate;

  return (
    <div className="min-h-screen w-full p-3 lg:p-4">
      <div className="mx-auto max-w-6xl">
        <Link href="/debates/explore" className="mb-3 inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" />
          All public debates
        </Link>

        {error && !debate ? (
          <div className="surface-card rounded-2xl p-6">
            <h1 className="font-display text-2xl font-bold">Can't show this debate</h1>
            <p className="mt-2 text-sm text-muted-foreground">{error}</p>
          </div>
        ) : !debate ? (
          <div className="surface-card rounded-2xl p-6 text-sm font-medium text-muted-foreground">Loading debate...</div>
        ) : (
          <>
            <header className="surface-card mb-3 rounded-2xl p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <StatusChip status={debate.status} />
                    <Tag>{getModeLabel(debate.debateMode)}</Tag>
                    <Tag>{getDomainLabel(debate.domain)}</Tag>
                  </div>
                  <h1 className="mt-2 font-display text-3xl font-bold leading-tight tracking-tight">{debate.title}</h1>
                  <Measure debate={debate} className="mt-1" />
                  <div className="mt-2 text-sm font-medium">
                    {speakerNameWithSide(debate, "speakerA")} <span className="text-muted-foreground">vs</span>{" "}
                    {debate.speakerB ? speakerNameWithSide(debate, "speakerB") : "Waiting for opponent"}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {debate.status === "live" ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-semibold">
                      <Eye className="h-3.5 w-3.5" />
                      {data.spectatorCount} watching
                    </span>
                  ) : null}
                  {data.viewer.isParticipant ? (
                    <Link href={`/debates/${debate.id}`} className="focus-ring rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground">
                      Open your workspace
                    </Link>
                  ) : null}
                  <button type="button" onClick={copyLink} className="focus-ring inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-semibold hover:bg-foreground hover:text-background">
                    <Link2 className="h-3.5 w-3.5" />
                    {copied ? "Copied" : "Share"}
                  </button>
                </div>
              </div>
              {debate.debateMode !== "message" && debate.status === "live" ? (
                <p className="mt-3 text-xs font-medium text-muted-foreground">
                  Spectators follow voice debates through the live transcript.
                </p>
              ) : null}
              {error ? <p className="mt-3 text-xs font-semibold text-red-600">{error}</p> : null}
            </header>

            <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
              <Transcript debate={debate} segments={data.transcriptSegments} />
              <div className="flex flex-col gap-3">
                <AudiencePanel data={data} user={user} voting={voting} onVote={onVote} />
                <ResultPanel debate={debate} ratingChange={data.ratingChange} />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
