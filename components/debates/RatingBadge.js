import { useEffect, useState } from "react";
import Link from "next/link";

// Shows a user's debate rating, or nothing if they haven't been rated yet.
export default function RatingBadge({ uid }) {
  const [rating, setRating] = useState(null);

  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    fetch(`/api/debates/rankings?limit=0&uid=${encodeURIComponent(uid)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (!cancelled) setRating(body?.user || null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [uid]);

  if (!rating) return null;

  return (
    <Link
      href="/debates/rankings"
      className="px-3 py-1.5 rounded border bg-white hover:bg-gray-50 text-sm"
      title={`${rating.wins}W · ${rating.losses}L · ${rating.draws}D · ${rating.audienceWins} audience wins`}
    >
      Debate rating <span className="font-semibold">{rating.rating}</span>
    </Link>
  );
}
