import {
  allowMethods,
  badRequest,
  handleError,
  requireActor,
} from "@/lib/debates/http";
import { getDebate, recordMindAnswer } from "@/lib/debates/store";

// POST { changed: true | false }: "was your mind changed?" after the debate.
// The first answer stands. The reply never says what the other debater chose.
export default async function handler(req, res) {
  if (!allowMethods(req, res, ["POST"])) return;

  try {
    const { debateId } = req.query;
    const actorUid = await requireActor(req, res);
    if (!actorUid) return;

    const debate = await getDebate(debateId);
    const seat = debate.participants.find((p) => p.userUid === actorUid)?.seat;

    if (!seat) {
      return res.status(403).json({ error: "Only the two debaters can answer this." });
    }

    const changed = req.body?.changed;
    if (typeof changed !== "boolean") {
      return badRequest(res, "changed must be true or false");
    }

    const mindCheck = await recordMindAnswer(debateId, seat, changed);
    return res.status(200).json({ mindCheck, serverNowMs: Date.now() });
  } catch (error) {
    return handleError(res, error);
  }
}
