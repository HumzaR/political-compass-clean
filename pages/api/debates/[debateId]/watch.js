import { allowMethods, getActorUid, handleError, notFound } from "@/lib/debates/http";
import {
  getVotingWindow,
  isDebateParticipant,
  isPublicDebate,
  publicTally,
  tallyVotes,
  toPublicDebate,
} from "@/lib/debates/social";
import {
  countActiveSpectators,
  getVote,
  listVotes,
  recordSpectator,
  settleAudienceResult,
} from "@/lib/debates/socialStore";
import { getDebate, listTranscriptSegments } from "@/lib/debates/store";

// GET: read-only spectator view of a public debate (sign-in optional).
// POST { viewerId }: spectator heartbeat for the live viewer count.
export default async function handler(req, res) {
  if (!allowMethods(req, res, ["GET", "POST"])) return;

  try {
    const { debateId } = req.query;
    const [debate, actorUid] = await Promise.all([
      getDebate(debateId),
      getActorUid(req),
    ]);

    if (!isPublicDebate(debate)) {
      return notFound(res, "This debate is private.");
    }

    if (req.method === "POST") {
      if (debate.status === "live") {
        await recordSpectator(debateId, req.body?.viewerId);
      }
      return res.status(204).end();
    }

    await settleAudienceResult(debate).catch(() => null);

    const [segments, votes, myVote, spectatorCount] = await Promise.all([
      listTranscriptSegments(debateId),
      listVotes(debateId),
      getVote(debateId, actorUid),
      debate.status === "live" ? countActiveSpectators(debateId) : 0,
    ]);

    const isParticipant = isDebateParticipant(debate, actorUid);
    const votingWindow = getVotingWindow(debate);

    return res.status(200).json({
      debate: toPublicDebate(debate),
      transcriptSegments: segments.map((s) => ({
        id: s.id,
        speakerUserId: s.speakerUserId || null,
        startMs: s.startMs,
        text: s.text,
      })),
      spectatorCount,
      audience: publicTally(tallyVotes(votes), debate),
      ratingChange: debate.ratingChange || null,
      viewer: {
        signedIn: !!actorUid,
        isParticipant,
        myVote,
        canVote: !!actorUid && !isParticipant && votingWindow.open,
      },
      voting: votingWindow,
    });
  } catch (error) {
    return handleError(res, error);
  }
}
