import {
  allowMethods,
  badRequest,
  handleError,
  requireActor,
} from "@/lib/debates/http";
import { isRoundsDebate, segmentRound } from "@/lib/debates/rounds";
import {
  addMessageTurn,
  addTranscriptSegments,
  getDebate,
  listTranscriptSegments,
} from "@/lib/debates/store";

function getActorParticipant(debate, actorUid) {
  return (debate.participants || []).find(
    (participant) => participant.userUid === actorUid
  );
}

export default async function handler(req, res) {
  if (!allowMethods(req, res, ["GET", "POST"])) return;

  try {
    const { debateId } = req.query;

    const actorUid = await requireActor(req, res);
    if (!actorUid) return;

    const debate = await getDebate(debateId);

    const isOwner = debate.createdByUid === actorUid;
    const actorParticipant = getActorParticipant(debate, actorUid);
    const isParticipant = !!actorParticipant;

    if (!isOwner && !isParticipant) {
      return res.status(403).json({
        error: "You must be part of this debate to access the transcript.",
      });
    }

    if (req.method === "GET") {
      const segments = await listTranscriptSegments(debateId);
      return res.status(200).json({ segments });
    }

    const { segments, source = "daily_transcript" } = req.body || {};

    if (!Array.isArray(segments) || segments.length === 0) {
      return badRequest(res, "segments[] is required");
    }

    if (source === "message") {
      if (!actorParticipant?.seat) {
        return res.status(403).json({
          error: "Only debate participants can send debate messages.",
        });
      }

      if (debate.status !== "live") {
        return res.status(409).json({
          error: "Messages can only be sent while the debate is live.",
        });
      }

      if (segments.length !== 1) {
        return badRequest(res, "Send one message per turn");
      }

      const text = String(segments[0]?.text || "").trim().slice(0, 4000);

      if (!text) {
        return badRequest(res, "Message text is required");
      }

      const saved = await addMessageTurn(debateId, actorParticipant.seat, text);

      return res.status(202).json({ accepted: 1, segments: [saved] });
    }

    if (!isOwner) {
      return res.status(403).json({
        error: "Only the debate owner can save non-message transcript segments.",
      });
    }

    // Structured rounds: note the round each line was said in, and leave out
    // anything said before the debate began.
    const toSave = isRoundsDebate(debate)
      ? segments
          .map((s) => ({ ...s, round: segmentRound(debate, s?.speakerUserId) }))
          .filter((s) => s.round)
      : segments.map((s) => ({ ...s, round: null }));

    if (!toSave.length) {
      return res.status(202).json({ accepted: 0, segments: [] });
    }

    const savedSegments = await addTranscriptSegments(debateId, toSave);

    return res.status(202).json({
      accepted: savedSegments.length,
      segments: savedSegments,
    });
  } catch (error) {
    return handleError(res, error);
  }
}