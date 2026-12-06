import {
  allowMethods,
  badRequest,
  handleError,
  notFound,
  requireActor,
} from "@/lib/debates/http";
import {
  VOTE_CHOICES,
  getVotingWindow,
  isDebateParticipant,
  isPublicDebate,
} from "@/lib/debates/social";
import { castVote } from "@/lib/debates/socialStore";
import { getDebate } from "@/lib/debates/store";

// POST { choice: "speakerA" | "speakerB" | "draw" }. One vote per user,
// which they can change until voting closes.
export default async function handler(req, res) {
  if (!allowMethods(req, res, ["POST"])) return;

  try {
    const { debateId } = req.query;
    const choice = req.body?.choice;

    if (!VOTE_CHOICES.includes(choice)) {
      return badRequest(res, "choice must be speakerA, speakerB, or draw");
    }

    const actorUid = await requireActor(req, res);
    if (!actorUid) return;

    const debate = await getDebate(debateId);

    if (!isPublicDebate(debate)) {
      return notFound(res, "This debate is private.");
    }

    if (isDebateParticipant(debate, actorUid)) {
      return res.status(403).json({ error: "Debaters can't vote on their own debate." });
    }

    if (!getVotingWindow(debate).open) {
      return res.status(409).json({ error: "Voting is not open for this debate." });
    }

    await castVote(debateId, actorUid, choice);
    return res.status(200).json({ ok: true, myVote: choice });
  } catch (error) {
    return handleError(res, error);
  }
}
