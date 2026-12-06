import { useState } from "react";
import { Check, Copy, Download, Loader2, Share2 } from "lucide-react";

async function requestShareCard(debateId, getAuthHeaders) {
  const response = await fetch(`/api/debates/${debateId}/share-card`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await getAuthHeaders()),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error || "Could not create a share link.");
  }
  return data;
}

export default function ShareResultButton({ debateId, title, getAuthHeaders }) {
  const [share, setShare] = useState(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  async function ensureShare() {
    if (share) return share;
    setBusy(true);
    setError("");
    try {
      const created = await requestShareCard(debateId, getAuthHeaders);
      setShare(created);
      return created;
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function onShare() {
    const created = await ensureShare();
    if (!created) return;

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: title || "Debate result",
          text: "See who won this debate",
          url: created.url,
        });
        return;
      } catch (err) {
        if (err?.name === "AbortError") return;
      }
    }
    await onCopy(created);
  }

  async function onCopy(existing) {
    const created = existing || (await ensureShare());
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy automatically. Copy the link below.");
    }
  }

  return (
    <div className="mt-4 rounded-xl border border-hairline bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">Share the result</h3>
          <p className="mt-1 text-xs font-medium text-muted-foreground">
            Anyone with the link sees the topic, names, scores and the judge&apos;s
            reason. The transcript stays private.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onShare}
            className="focus-ring inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
            Share
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => onCopy()}
            className="focus-ring inline-flex items-center gap-2 rounded-full bg-muted px-4 py-2 text-sm font-semibold text-foreground disabled:opacity-50"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? "Copied" : "Copy link"}
          </button>

          {share ? (
            <a
              href={share.imageUrl}
              download={`debate-result-${share.shareId}.png`}
              className="focus-ring inline-flex items-center gap-2 rounded-full bg-muted px-4 py-2 text-sm font-semibold text-foreground"
            >
              <Download className="h-4 w-4" />
              Download image
            </a>
          ) : null}
        </div>
      </div>

      {share ? (
        <input
          readOnly
          value={share.url}
          onFocus={(e) => e.target.select()}
          className="mt-3 w-full rounded-lg border border-hairline bg-surface-2 px-3 py-2 font-mono text-xs"
        />
      ) : null}

      {error ? (
        <p className="mt-2 text-xs font-medium text-red-600">{error}</p>
      ) : null}
    </div>
  );
}
