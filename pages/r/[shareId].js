import Head from "next/head";
import Link from "next/link";
import { Compass, Gavel, MessageSquare, Trophy } from "lucide-react";

import { wasDecidedByMindChange } from "@/lib/debates/mindCheck";
import {
  getShareCardDescription,
  getShareCardHeadline,
  getShareCardPaths,
  getSiteOrigin,
  isValidShareId,
} from "@/lib/debates/shareCard";

export async function getServerSideProps({ params, req, res }) {
  const shareId = params?.shareId;
  if (!isValidShareId(shareId)) return { notFound: true };

  // Imported lazily so the Firebase Admin SDK never ends up in the client bundle.
  const { getShareCard } = await import("@/lib/debates/store");
  const card = await getShareCard(shareId);
  if (!card) return { notFound: true };

  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=3600");

  const origin = getSiteOrigin(req);
  const { pagePath, imagePath } = getShareCardPaths(shareId);

  return {
    props: {
      card: JSON.parse(JSON.stringify(card)),
      pageUrl: `${origin}${pagePath}`,
      imageUrl: `${origin}${imagePath}`,
    },
  };
}

function SpeakerScore({ speaker, isWinner }) {
  return (
    <div
      className={`rounded-xl border p-4 ${
        isWinner ? "border-primary bg-primary/5" : "border-hairline bg-surface"
      }`}
    >
      <div className="flex items-center gap-2 text-sm font-semibold">
        {isWinner ? <Trophy className="h-4 w-4 text-primary" /> : null}
        <span className="truncate">{speaker.name}</span>
      </div>
      <div className="mt-3 font-mono text-4xl font-semibold">
        {Number(speaker.score).toFixed(1)}
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary"
          style={{ width: `${Math.max(0, Math.min(100, speaker.score))}%` }}
        />
      </div>
      <div className="mt-2 text-xs font-medium text-muted-foreground">
        Score out of 100
      </div>
    </div>
  );
}

export default function ShareCardPage({ card, pageUrl, imageUrl }) {
  const headline = getShareCardHeadline(card);
  const description = getShareCardDescription(card);
  const pageTitle = `${headline}: ${card.title}`;
  const [speakerA, speakerB] = card.speakers;
  const mindChanged = wasDecidedByMindChange(card);

  return (
    <>
      <Head>
        <title>{pageTitle}</title>
        <meta name="description" content={description} />
        <meta property="og:type" content="article" />
        <meta property="og:title" content={pageTitle} />
        <meta property="og:description" content={description} />
        <meta property="og:url" content={pageUrl} />
        <meta property="og:image" content={imageUrl} />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={pageTitle} />
        <meta name="twitter:description" content={description} />
        <meta name="twitter:image" content={imageUrl} />
      </Head>

      <div className="mx-auto max-w-2xl px-4 py-10 sm:py-16">
        <div className="surface-card rounded-2xl p-6 sm:p-8">
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-primary">
            <Gavel className="h-3.5 w-3.5" />
            {mindChanged ? "Mind changed" : "AI Judge Result"}
          </div>

          <p className="mt-3 text-sm font-medium text-muted-foreground">
            {card.title}
          </p>

          <h1 className="mt-1 font-display text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
            {headline}
          </h1>

          {mindChanged ? null : (
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <SpeakerScore
                speaker={speakerA}
                isWinner={card.winnerSpeakerId === speakerA.speakerId}
              />
              <SpeakerScore
                speaker={speakerB}
                isWinner={card.winnerSpeakerId === speakerB.speakerId}
              />
            </div>
          )}

          {card.winnerReason ? (
            <div className="mt-5 rounded-xl border border-hairline bg-surface-2 p-4">
              <h2 className="text-sm font-semibold">
                {card.tie ? "Why it was a draw" : "Why this result was chosen"}
              </h2>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                {card.winnerReason}
              </p>
            </div>
          ) : null}

          <p className="mt-4 text-xs font-medium text-muted-foreground">
            {mindChanged
              ? "When a debater says their mind was changed, the other one wins."
              : "Scored by an AI judge from the debate transcript."}
          </p>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <Link
            href="/quiz"
            className="focus-ring flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground"
          >
            <Compass className="h-4 w-4" />
            Find your political compass
          </Link>
          <Link
            href="/debates"
            className="focus-ring flex items-center justify-center gap-2 rounded-full bg-muted px-5 py-3 text-sm font-semibold text-foreground"
          >
            <MessageSquare className="h-4 w-4" />
            Start your own debate
          </Link>
        </div>
      </div>
    </>
  );
}

// Render on the server without waiting for Firebase auth, so link-preview
// crawlers see the page and its meta tags.
ShareCardPage.skipAuthGate = true;
