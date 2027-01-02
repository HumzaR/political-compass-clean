import { allowMethods, handleError, requireActor } from "@/lib/debates/http";
import {
  buildJudgedResult,
  CRITERIA_KEYS,
  DRAW_MARGIN,
  JUDGE_CRITERIA,
} from "@/lib/debates/judging";
import { describeMeasureForJudge } from "@/lib/debates/measure";
import { buildMindChangeResult, winnerByMindChange } from "@/lib/debates/mindCheck";
import {
  claimScoring,
  getDebate,
  getMindAnswers,
  listTranscriptSegments,
  releaseScoring,
  setFinalScore,
} from "@/lib/debates/store";
import { describeForJudge, isRoundsDebate, sideLabel } from "@/lib/debates/rounds";
import { isDebateParticipant } from "@/lib/debates/social";
import { applyRatingsForDebate } from "@/lib/debates/socialStore";

async function applyRatingsSafely(debateId) {
  try {
    return await applyRatingsForDebate(debateId);
  } catch (error) {
    console.error("[debates] Failed to apply ratings:", error);
    return null;
  }
}

function wordCount(text) {
  return String(text || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

function buildTranscriptText(segments, speakerId) {
  return (segments || [])
    .filter((segment) => segment.speakerUserId === speakerId)
    .map((segment) => segment.text)
    .join(" ")
    .trim();
}

function buildFullTranscript(segments, debate) {
  const sides = isRoundsDebate(debate) ? debate.sides : null;

  return (segments || [])
    .map((segment, index) => {
      const speaker =
        segment.speakerUserId === "speakerA"
          ? "Speaker A"
          : segment.speakerUserId === "speakerB"
            ? "Speaker B"
            : "Unknown speaker";

      const side = sides?.[segment.speakerUserId];
      const sideText = side ? ` (${sideLabel(side)})` : "";
      const roundText = segment.round?.label ? ` [${segment.round.label}]` : "";

      return `${index + 1}. ${speaker}${sideText}${roundText}: ${segment.text}`;
    })
    .join("\n");
}

function getZeroScoreFinal({ transcriptSegments, wordCounts }) {
  const silent = (name) => ({
    weaknesses: ["No meaningful speech was detected."],
    summary: `${name} did not provide enough speech to judge.`,
  });

  return {
    ...buildJudgedResult(
      {
        result: "draw",
        speakerA: silent("Speaker A"),
        speakerB: silent("Speaker B"),
        explanation: {
          winnerReason:
            "No winner was awarded because the transcript did not contain meaningful speech from either side.",
          loserReason:
            "Both speakers need to make clear arguments before the debate can be judged.",
        },
      },
      wordCounts
    ),
    decidedBy: "judge",
    source: "daily_transcript_no_speech",
    transcriptSegmentCount: transcriptSegments.length,
    transcriptWordCount: wordCounts.speakerA + wordCounts.speakerB,
    computedAt: new Date().toISOString(),
  };
}

function extractResponseText(data) {
  if (typeof data?.output_text === "string") {
    return data.output_text;
  }

  const pieces = [];

  for (const item of data?.output || []) {
    for (const content of item?.content || []) {
      if (typeof content?.text === "string") {
        pieces.push(content.text);
      }
    }
  }

  return pieces.join("\n").trim();
}

const textList = { type: "array", items: { type: "string" } };

function strictObject(properties) {
  return {
    type: "object",
    additionalProperties: false,
    properties,
    required: Object.keys(properties),
  };
}

const SPEAKER_SCHEMA = strictObject({
  dimensions: strictObject(
    Object.fromEntries(CRITERIA_KEYS.map((key) => [key, { type: "number" }]))
  ),
  strengths: textList,
  weaknesses: textList,
  evidenceQuotes: textList,
  summary: { type: "string" },
});

// Marks come before the result, so the explanation follows from them.
const JUDGEMENT_SCHEMA = strictObject({
  speakerA: SPEAKER_SCHEMA,
  speakerB: SPEAKER_SCHEMA,
  result: { type: "string", enum: ["speakerA", "speakerB", "draw"] },
  explanation: strictObject({
    winnerReason: { type: "string" },
    loserReason: { type: "string" },
  }),
});

async function judgeWithOpenAI({ debate, transcriptSegments, speakerAText, speakerBText }) {
  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    throw new Error("Missing OPENAI_API_KEY environment variable.");
  }

  const model = process.env.OPENAI_JUDGE_MODEL || "gpt-5.5";

  const fullTranscript = buildFullTranscript(transcriptSegments, debate);
  const roundsFormat = describeForJudge(debate);

  const payload = {
    model,
    input: [
      {
        role: "system",
        content:
          "You are an impartial debate judge. Judge only from the provided transcript. Do not invent claims, evidence, facts or arguments that are not in the transcript. Low-quality debates should receive low scores. Silence or meaningless speech should score close to 0. A draw is allowed. Only award a winner when the transcript clearly supports it.",
      },
      {
        role: "user",
        content: JSON.stringify(
          {
            debate: {
              title: debate.title || "",
              motionText: debate.motionText || "",
              format: debate.format || "",
              domain: debate.domain || "",
              ...(roundsFormat || {}),
              ...(describeMeasureForJudge(debate) || {}),
            },
            judgingRules: {
              scoresOutOf100: true,
              allowDraw: true,
              lowScoresAllowed: true,
              noTranscriptMeansZeroScore: true,
              criteria: Object.fromEntries(
                CRITERIA_KEYS.map((key) => [
                  key,
                  {
                    weightPercent: Math.round(JUDGE_CRITERIA[key].weight * 100),
                    guide: JUDGE_CRITERIA[key].guide,
                  },
                ])
              ),
              result: `Mark each speaker from 0 to 100 on every criterion. Their total is the weighted sum. The higher total wins; totals within ${DRAW_MARGIN} points are a draw. Set result to match, and explain it in terms of these criteria.`,
            },
            transcript: fullTranscript,
            speakerAText,
            speakerBText,
          },
          null,
          2
        ),
      },
    ],
    text: {
      format: {
        type: "json_schema",
        name: "debate_judgement",
        strict: true,
        schema: JUDGEMENT_SCHEMA,
      },
    },
    max_output_tokens: 1800,
  };

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data?.error?.message || `OpenAI judging failed with status ${response.status}`
    );
  }

  const text = extractResponseText(data);

  if (!text) {
    throw new Error("OpenAI judging returned an empty response.");
  }

  return JSON.parse(text);
}

async function decideResult(debate) {
  const [transcriptSegments, mindAnswers] = await Promise.all([
    listTranscriptSegments(debate.id),
    getMindAnswers(debate.id),
  ]);

  const speakerAText = buildTranscriptText(transcriptSegments, "speakerA");
  const speakerBText = buildTranscriptText(transcriptSegments, "speakerB");
  const wordCounts = {
    speakerA: wordCount(speakerAText),
    speakerB: wordCount(speakerBText),
  };
  const transcriptWordCount = wordCounts.speakerA + wordCounts.speakerB;

  // A changed mind beats any score, so there is nothing for the judge to do.
  const winner = winnerByMindChange(mindAnswers);
  if (winner) {
    return buildMindChangeResult({
      winner,
      participants: debate.participants,
      transcriptWordCount,
    });
  }

  // Both said yes: shown with the judge's result, so they know why it decided.
  const bothMindsChanged = !!(mindAnswers.speakerA && mindAnswers.speakerB);

  if (transcriptWordCount < 5) {
    return {
      ...getZeroScoreFinal({ transcriptSegments, wordCounts }),
      bothMindsChanged,
    };
  }

  const judgement = await judgeWithOpenAI({
    debate,
    transcriptSegments,
    speakerAText,
    speakerBText,
  });

  return {
    ...buildJudgedResult(judgement, wordCounts),
    decidedBy: "judge",
    bothMindsChanged,
    source: "openai_transcript_judge",
    judgeModel: process.env.OPENAI_JUDGE_MODEL || "gpt-5.5",
    transcriptSegmentCount: transcriptSegments.length,
    transcriptWordCount,
    computedAt: new Date().toISOString(),
  };
}

// Either debater can ask for the result, so it still comes if one has left.
// 202 means it isn't ready: ask again after retryAfterSeconds.
export default async function handler(req, res) {
  if (!allowMethods(req, res, ["POST"])) return;

  try {
    const { debateId } = req.query;
    const actorUid = await requireActor(req, res);
    if (!actorUid) return;

    const debate = await getDebate(debateId);

    if (!isDebateParticipant(debate, actorUid)) {
      return res.status(403).json({ error: "Only the two debaters can do this." });
    }

    const claim = await claimScoring(debateId);

    if (claim.finalScore) {
      return res.status(200).json({ finalScore: claim.finalScore });
    }

    if (!claim.claimed) {
      return res
        .status(202)
        .json({ pending: true, retryAfterSeconds: claim.waitSeconds });
    }

    let finalScore;

    try {
      finalScore = await decideResult(debate);
      await setFinalScore(debateId, finalScore);
    } catch (error) {
      await releaseScoring(debateId).catch(() => null);
      throw error;
    }

    await applyRatingsSafely(debateId);

    return res.status(200).json({ finalScore });
  } catch (error) {
    return handleError(res, error);
  }
}
