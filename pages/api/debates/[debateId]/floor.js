import {
  allowMethods,
  badRequest,
  handleError,
  requireActor,
} from "@/lib/debates/http";
import { isRoundsDebate } from "@/lib/debates/rounds";
import { getDebate, handOverFloor, startFloor } from "@/lib/debates/store";

// POST { action: "start" }       both debaters are in the call
// POST { action: "pass", turn }  the current speaker has finished
// Returns the floor as it now stands. Late or repeated requests change nothing.
export default async function handler(req, res) {
  if (!allowMethods(req, res, ["POST"])) return;

  try {
    const { debateId } = req.query;
    const actorUid = await requireActor(req, res);
    if (!actorUid) return;

    const debate = await getDebate(debateId);
    const seat = debate.participants.find((p) => p.userUid === actorUid)?.seat;

    if (!seat) {
      return res.status(403).json({ error: "Only the two debaters can do this." });
    }

    if (!isRoundsDebate(debate)) {
      return badRequest(res, "This debate does not use structured rounds");
    }

    const { action, turn } = req.body || {};
    let floor;

    if (action === "start") {
      floor = await startFloor(debateId);
    } else if (action === "pass" && Number.isInteger(turn)) {
      floor = await handOverFloor(debateId, seat, turn);
    } else {
      return badRequest(res, "action must be start, or pass with a turn number");
    }

    return res.status(200).json({ floor, serverNowMs: Date.now() });
  } catch (error) {
    return handleError(res, error);
  }
}
