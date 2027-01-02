import { allowMethods, handleError, requireActor } from "@/lib/debates/http";
import { getDebate, joinDebate } from "@/lib/debates/store";

export default async function handler(req, res) {
  if (!allowMethods(req, res, ["GET", "POST"])) return;

  try {
    const { debateId } = req.query;

    const actorUid = await requireActor(req, res);

    if (!actorUid) {
      return;
    }

    // What the invited person should know before taking the seat.
    if (req.method === "GET") {
      const debate = await getDebate(debateId);
      const mySeat = debate.participants.find((p) => p.userUid === actorUid)?.seat;

      return res.status(200).json({
        title: debate.title || "",
        measureOfSuccess: debate.measureOfSuccess || null,
        side: debate.sides?.[mySeat || "speakerB"] || null,
      });
    }

    const displayName =
      req.body?.displayName ||
      req.body?.name ||
      "Guest";

    const debate = await joinDebate(debateId, actorUid, displayName);

    return res.status(200).json({
      ok: true,
      debate,
      participants: debate.participants || [],
    });
  } catch (error) {
    return handleError(res, error);
  }
}