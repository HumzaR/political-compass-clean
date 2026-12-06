import { allowMethods, badRequest, handleError, requireDebateOwner } from "@/lib/debates/http";
import {
  buildShareCardSnapshot,
  getShareCardPaths,
  getSiteOrigin,
} from "@/lib/debates/shareCard";
import { getDebate, upsertShareCard } from "@/lib/debates/store";

export default async function handler(req, res) {
  if (!allowMethods(req, res, ["POST"])) return;

  try {
    const { debateId } = req.query;
    const debate = await getDebate(debateId);
    const actorUid = await requireDebateOwner(req, res, debate);
    if (!actorUid) return;

    if (debate.status !== "ended" || !debate.finalScore) {
      return badRequest(res, "Final score has not been computed yet");
    }

    const snapshot = buildShareCardSnapshot(debate);
    const card = await upsertShareCard(debateId, snapshot, actorUid);
    const { pagePath, imagePath } = getShareCardPaths(card.id);
    const origin = getSiteOrigin(req);

    return res.status(201).json({
      shareId: card.id,
      url: `${origin}${pagePath}`,
      imageUrl: `${origin}${imagePath}`,
    });
  } catch (error) {
    return handleError(res, error);
  }
}
