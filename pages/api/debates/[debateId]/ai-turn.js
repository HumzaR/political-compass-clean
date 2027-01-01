import { allowMethods, handleError, requireDebateOwner } from "@/lib/debates/http";
import {
  AI_SEAT,
  AI_TURN_SAFETY_MS,
  HUMAN_SEAT,
  buildOpponentInput,
  cleanOpponentReply,
  isPracticeDebate,
} from "@/lib/debates/practice";
import {
  addMessageTurn,
  claimAiTurn,
  getDebate,
  listTranscriptSegments,
  releaseAiTurn,
} from "@/lib/debates/store";

export const config = { maxDuration: 60 };

function extractResponseText(data) {
  if (typeof data?.output_text === "string") return data.output_text;

  const pieces = [];
  for (const item of data?.output || []) {
    for (const content of item?.content || []) {
      if (typeof content?.text === "string") pieces.push(content.text);
    }
  }
  return pieces.join("\n").trim();
}

async function generateReply(input, timeoutMs) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("Missing OPENAI_API_KEY environment variable.");

  const model =
    process.env.OPENAI_OPPONENT_MODEL || process.env.OPENAI_JUDGE_MODEL || "gpt-5.5";

  const deadline = Date.now() + Math.max(5000, timeoutMs);

  async function call(withReasoning) {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        input,
        ...(withReasoning ? { reasoning: { effort: "low" } } : {}),
        max_output_tokens: 1200,
      }),
      signal: AbortSignal.timeout(Math.max(1000, deadline - Date.now())),
    });
    return { response, data: await response.json().catch(() => ({})) };
  }

  let { response, data } = await call(true);

  // Non-reasoning models (if OPENAI_OPPONENT_MODEL points at one) reject the
  // reasoning option: retry once without it.
  if (!response.ok && /reasoning/i.test(data?.error?.message || "")) {
    ({ response, data } = await call(false));
  }

  if (!response.ok) {
    throw new Error(
      `OpenAI opponent failed: ${data?.error?.message || `status ${response.status}`}`
    );
  }

  return cleanOpponentReply(extractResponseText(data));
}

// POST /api/debates/[debateId]/ai-turn
// Owner-only. If it's the AI's turn in a practice debate, writes its reply.
// Safe to call repeatedly: only one request per turn reaches OpenAI.
export default async function handler(req, res) {
  if (!allowMethods(req, res, ["POST"])) return;

  try {
    const { debateId } = req.query;
    const debate = await getDebate(debateId);

    if (!(await requireDebateOwner(req, res, debate))) return;

    if (!isPracticeDebate(debate)) {
      return res.status(409).json({ error: "This is not a practice debate." });
    }

    const claim = await claimAiTurn(debateId);

    if (!claim.ok) {
      if (claim.reason === "limit_reached") {
        return res.status(409).json({
          error: "The AI has reached its reply limit for this debate. End it to get your score.",
          reason: claim.reason,
        });
      }
      return res.status(200).json({ skipped: true, reason: claim.reason });
    }

    try {
      const segments = await listTranscriptSegments(debateId);
      const participants = debate.participants || [];
      const ai = participants.find((p) => p.seat === AI_SEAT);
      const human = participants.find((p) => p.seat === HUMAN_SEAT);
      const round =
        (debate.rounds || []).find((r) => r.status !== "closed") || null;

      const input = buildOpponentInput({
        debate,
        segments,
        aiCompass: ai?.compass || null,
        humanCompass: human?.compass || null,
        roundTitle: round?.title || "",
      });

      const timeLeftMs = claim.turn.endsAtMs - Date.now() - AI_TURN_SAFETY_MS / 2;
      const reply = await generateReply(input, timeLeftMs);

      if (!reply) throw new Error("The AI opponent returned an empty reply.");

      const saved = await addMessageTurn(debateId, AI_SEAT, reply, { aiTurn: true });

      return res.status(201).json({ segment: saved });
    } catch (error) {
      await releaseAiTurn(debateId).catch(() => {});
      throw error;
    }
  } catch (error) {
    if (error?.name === "TimeoutError" || error?.name === "AbortError") {
      return res.status(504).json({ error: "The AI opponent ran out of time on this turn." });
    }
    if (String(error?.message || "").startsWith("OpenAI opponent failed") ||
        String(error?.message || "").startsWith("Missing OPENAI_API_KEY") ||
        String(error?.message || "").startsWith("The AI opponent")) {
      console.error("[debates] AI opponent error:", error);
      return res.status(502).json({ error: "The AI opponent couldn't reply. Try again in a moment." });
    }
    return handleError(res, error);
  }
}
