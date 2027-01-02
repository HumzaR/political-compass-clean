import { ImageResponse } from "next/og";

import { getShareCardHeadline, isValidShareId } from "@/lib/debates/shareCard";
import { wasDecidedByMindChange } from "@/lib/debates/mindCheck";
import { getShareCard } from "@/lib/debates/store";

const COLORS = {
  background: "#0b1020",
  panel: "#141b33",
  text: "#f5f7ff",
  muted: "#9aa3c7",
  accent: "#f5b942",
  speakerA: "#4f8cff",
  speakerB: "#ff5f6d",
};

function ScoreColumn({ speaker, color, isWinner }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        flex: 1,
        padding: "28px 32px",
        borderRadius: 24,
        background: COLORS.panel,
        border: isWinner ? `4px solid ${COLORS.accent}` : "4px solid transparent",
      }}
    >
      <div style={{ display: "flex", fontSize: 30, color: COLORS.text, fontWeight: 700 }}>
        {speaker.name}
      </div>
      <div style={{ display: "flex", alignItems: "baseline", marginTop: 8 }}>
        <div style={{ fontSize: 96, color, fontWeight: 800, lineHeight: 1 }}>
          {Number(speaker.score).toFixed(1)}
        </div>
        <div style={{ fontSize: 28, color: COLORS.muted, marginLeft: 10 }}>/ 100</div>
      </div>
      <div
        style={{
          display: "flex",
          marginTop: 18,
          height: 14,
          width: "100%",
          borderRadius: 7,
          background: "#262f52",
        }}
      >
        <div
          style={{
            display: "flex",
            width: `${Math.max(2, Math.min(100, speaker.score))}%`,
            height: 14,
            borderRadius: 7,
            background: color,
          }}
        />
      </div>
    </div>
  );
}

function renderShareCardImage(card) {
  const [speakerA, speakerB] = card.speakers;
  const mindChanged = wasDecidedByMindChange(card);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          padding: "48px 56px",
          background: COLORS.background,
          color: COLORS.text,
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 22, color: COLORS.muted, letterSpacing: 3 }}>
          <div style={{ display: "flex" }}>{mindChanged ? "MIND CHANGED" : "AI JUDGE RESULT"}</div>
          <div style={{ display: "flex" }}>POLITICAL COMPASS DEBATES</div>
        </div>
        <div style={{ display: "flex", marginTop: 14, fontSize: 34, color: COLORS.muted, maxHeight: 84, overflow: "hidden" }}>
          {card.title}
        </div>
        <div style={{ display: "flex", marginTop: 6, fontSize: 68, fontWeight: 800, color: COLORS.accent }}>
          {getShareCardHeadline(card)}
        </div>
        {mindChanged ? (
          <div style={{ display: "flex", marginTop: 40, padding: "36px 40px", borderRadius: 24, background: COLORS.panel, fontSize: 40, lineHeight: 1.35 }}>
            {card.winnerReason}
          </div>
        ) : (
          <div style={{ display: "flex", gap: 28, marginTop: 26 }}>
            <ScoreColumn speaker={speakerA} color={COLORS.speakerA} isWinner={card.winnerSpeakerId === "speakerA"} />
            <ScoreColumn speaker={speakerB} color={COLORS.speakerB} isWinner={card.winnerSpeakerId === "speakerB"} />
          </div>
        )}
        {card.winnerReason && !mindChanged ? (
          <div style={{ display: "flex", marginTop: 26, fontSize: 24, color: COLORS.muted, lineHeight: 1.35, maxHeight: 70, overflow: "hidden" }}>
            {`“${card.winnerReason}”`}
          </div>
        ) : null}
      </div>
    ),
    { width: 1200, height: 630 }
  );
}

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { shareId } = req.query;
    if (!isValidShareId(shareId)) {
      return res.status(404).json({ error: "Share card not found" });
    }

    const card = await getShareCard(shareId);
    if (!card) {
      return res.status(404).json({ error: "Share card not found" });
    }

    const image = renderShareCardImage(card);
    const buffer = Buffer.from(await image.arrayBuffer());

    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).send(buffer);
  } catch (error) {
    console.error("[share-cards] Image render failed:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
}
