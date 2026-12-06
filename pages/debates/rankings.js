import { useEffect, useState } from "react";
import Link from "next/link";
import { onAuthStateChanged } from "firebase/auth";
import { ArrowLeft, Trophy } from "lucide-react";

import { auth } from "@/lib/firebase";
import { getAuthHeaders } from "@/components/debates/social";

function NameCell({ row }) {
  if (row.username) {
    return (
      <Link href={`/u/${encodeURIComponent(row.username)}`} className="font-semibold hover:text-primary hover:underline">
        {row.displayName}
      </Link>
    );
  }
  return <span className="font-semibold">{row.displayName}</span>;
}

export default function RankingsPage() {
  const [user, setUser] = useState(undefined);
  const [rankings, setRankings] = useState([]);
  const [me, setMe] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => onAuthStateChanged(auth, (u) => setUser(u || null)), []);

  useEffect(() => {
    if (user === undefined) return;
    (async () => {
      try {
        const res = await fetch("/api/debates/rankings?limit=100", { headers: await getAuthHeaders() });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body?.error || "Failed to load rankings");
        setRankings(body.rankings || []);
        setMe(body.me || null);
      } catch (e) {
        setError(e.message || "Failed to load rankings");
      } finally {
        setLoading(false);
      }
    })();
  }, [user]);

  return (
    <div className="min-h-screen w-full p-3 lg:p-4">
      <main className="surface-card mx-auto max-w-4xl rounded-2xl p-5 lg:p-7">
        <Link href="/debates/explore" className="mb-3 inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" />
          Watch debates
        </Link>
        <header className="mb-5">
          <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-primary">Leaderboard</div>
          <h1 className="mt-1 font-display text-4xl font-bold leading-[1] tracking-tight">Rankings</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Everyone starts at 1200. Ratings move after each debate the AI judge scores, and beating a
            higher-rated debater earns more. Audience wins count debates where the audience vote went your way.
          </p>
        </header>

        {me ? (
          <div className="mb-4 flex flex-wrap items-center gap-4 rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm">
            <Trophy className="h-5 w-5 text-primary" />
            <span className="font-semibold">Your rating: {me.rating}</span>
            <span className="text-muted-foreground">
              {me.wins}W · {me.losses}L · {me.draws}D · {me.audienceWins} audience wins
            </span>
          </div>
        ) : null}

        {error ? (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</div>
        ) : null}

        {loading ? (
          <div className="rounded-xl bg-surface-2 p-4 text-sm font-medium text-muted-foreground">Loading rankings...</div>
        ) : rankings.length === 0 ? (
          <div className="rounded-xl bg-surface-2 p-4 text-sm font-medium text-muted-foreground">
            No ranked debaters yet. Rankings start once a debate is scored by the AI judge.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-hairline">
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-left text-[10px] uppercase tracking-[0.15em] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">#</th>
                  <th className="px-3 py-2">Debater</th>
                  <th className="px-3 py-2 text-right">Rating</th>
                  <th className="px-3 py-2 text-right">W / L / D</th>
                  <th className="px-3 py-2 text-right">Audience wins</th>
                </tr>
              </thead>
              <tbody>
                {rankings.map((row) => (
                  <tr key={row.rank} className="border-t border-hairline">
                    <td className="px-3 py-2 font-display font-bold">{row.rank}</td>
                    <td className="px-3 py-2"><NameCell row={row} /></td>
                    <td className="px-3 py-2 text-right font-display font-bold">{row.rating}</td>
                    <td className="px-3 py-2 text-right text-muted-foreground">
                      {row.wins} / {row.losses} / {row.draws}
                    </td>
                    <td className="px-3 py-2 text-right text-muted-foreground">{row.audienceWins}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}
