import crypto from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";

import questions from "@/data/questions";
import { compassFromAnswers } from "@/lib/debates/compass";
import { openMindCheck, resolveMindCheck } from "@/lib/debates/mindCheck";
import { normalizeLimit } from "@/lib/debates/pagination";
import {
  isRoundsDebate,
  openFloor,
  passFloor,
  ROUND_SETTINGS,
  sidesFromHost,
} from "@/lib/debates/rounds";
import { DEFAULT_VISIBILITY, stripPrivateFields } from "@/lib/debates/social";
import { adminDb } from "@/lib/firebaseAdmin";
import { normaliseTurnSeconds, otherSeat, resolveTurn } from "@/lib/debates/turns";

const COLLECTIONS = {
  debates: "debates",
  rounds: "debate_rounds",
  transcriptSegments: "debate_transcript_segments",
  roundScores: "debate_round_scores",
  finalScores: "debate_final_scores",
  participants: "debate_participants",
  shareCards: "debate_share_cards",
  mindAnswers: "debate_mind_answers",
};

const nowIso = () => new Date().toISOString();

function debateRef(id) {
  return adminDb.collection(COLLECTIONS.debates).doc(id);
}

function roundRef(id) {
  return adminDb.collection(COLLECTIONS.rounds).doc(id);
}

function finalScoreRef(id) {
  return adminDb.collection(COLLECTIONS.finalScores).doc(id);
}

function participantRef(debateId, userUid) {
  return adminDb
    .collection(COLLECTIONS.participants)
    .doc(`${debateId}_${userUid}`);
}

async function fetchRounds(debateId) {
  const snap = await adminDb
    .collection(COLLECTIONS.rounds)
    .where("debateId", "==", debateId)
    .orderBy("roundNumber", "asc")
    .get();

  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

async function fetchRoundScores(debateId) {
  const snap = await adminDb
    .collection(COLLECTIONS.roundScores)
    .where("debateId", "==", debateId)
    .get();

  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

async function fetchFinalScore(debateId) {
  const doc = await finalScoreRef(debateId).get();

  if (!doc.exists) {
    return null;
  }

  return doc.data();
}

async function fetchTranscriptSegments(debateId) {
  const snap = await adminDb
    .collection(COLLECTIONS.transcriptSegments)
    .where("debateId", "==", debateId)
    .orderBy("startMs", "asc")
    .get();

  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

async function fetchParticipants(debateId) {
  const snap = await adminDb
    .collection(COLLECTIONS.participants)
    .where("debateId", "==", debateId)
    .get();

  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) =>
      String(a.joinedAt || "").localeCompare(String(b.joinedAt || ""))
    );
}

/**
 * Work out a user's compass position from their saved quiz answers
 * (/answers/{uid}) plus hot-topic adjustments on /profiles/{uid}.
 * Returns null if they have not taken the quiz. Never throws: a missing
 * compass must not block creating or joining a debate.
 */
export async function loadCompassPosition(userUid) {
  if (!userUid) return null;

  try {
    const [answersSnap, profileSnap] = await Promise.all([
      adminDb.collection("answers").doc(userUid).get(),
      adminDb.collection("profiles").doc(userUid).get(),
    ]);

    const answersData = answersSnap.exists ? answersSnap.data() || {} : {};
    const answersById = answersData.answers || {};
    const profile = profileSnap.exists ? profileSnap.data() || {} : {};

    return compassFromAnswers(answersById, questions, {
      economic: profile.hotEconDelta,
      social: profile.hotSocDelta,
    });
  } catch (error) {
    console.error("[debates] Failed to load compass position:", error);
    return null;
  }
}

async function fetchParticipantsForDebates(debateIds) {
  const byDebate = new Map(debateIds.map((id) => [id, []]));

  for (let i = 0; i < debateIds.length; i += 30) {
    const chunk = debateIds.slice(i, i + 30);
    const snap = await adminDb
      .collection(COLLECTIONS.participants)
      .where("debateId", "in", chunk)
      .get();

    for (const doc of snap.docs) {
      const data = { id: doc.id, ...doc.data() };
      byDebate.get(data.debateId)?.push(data);
    }
  }

  return byDebate;
}

/**
 * Recent debates with their participants, for opponent matching.
 */
export async function listDebatesWithParticipants(maxItems = 100) {
  const debates = await listDebates(maxItems);
  const scheduled = debates.filter((d) => d.status === "scheduled");
  const participantsByDebate = await fetchParticipantsForDebates(
    scheduled.map((d) => d.id)
  );

  return scheduled.map((debate) => ({
    debate,
    participants: participantsByDebate.get(debate.id) || [],
  }));
}

function assertCanStart(status) {
  if (status !== "scheduled") {
    throw new Error("Debate cannot be started from current status");
  }
}

function assertCanEnd(status) {
  if (status !== "live") {
    throw new Error("Debate can only be ended when live");
  }
}

function assertCanCloseRound(status) {
  if (status !== "live" && status !== "ended") {
    throw new Error("Rounds can only be closed while debate is live or ended");
  }
}

function assertCanSaveFinalScore(status) {
  if (status !== "ended") {
    throw new Error("Final score can only be saved after debate has ended");
  }
}

function normaliseRounds(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return 1;
  }

  return Math.max(1, Math.min(20, Math.floor(number)));
}

export async function createDebate({
  title,
  motionText,
  measureOfSuccess = null,
  debateMode = "video_voice",
  format,
  durationMinutes = null,
  domain,
  rounds = 1,
  roundSubtopics = [],
  createdByUid = null,
  turnSeconds = null,
  visibility = DEFAULT_VISIBILITY,
  debateStyle = null,
  hostSide = null,
}) {
  const id = crypto.randomUUID();
  const createdAt = nowIso();
  const roundCount = normaliseRounds(rounds);
  const hostCompass = createdByUid
    ? await loadCompassPosition(createdByUid)
    : null;

  const debate = {
    id,
    title,
    motionText,
    measureOfSuccess,
    debateMode,
    format,
    durationMinutes,
    domain,
    status: "scheduled",
    visibility,
    createdByUid,
    createdAt,
    startedAt: null,
    endedAt: null,
    live: null,
    turnSeconds:
      debateMode === "message" ? normaliseTurnSeconds(turnSeconds) : null,
    turn: null,
    debateStyle,
    sides: debateStyle ? sidesFromHost(hostSide) : null,
    floor: null,
    updatedAt: createdAt,
  };

  const batch = adminDb.batch();

  batch.set(debateRef(id), {
    ...debate,
    createdAtServer: FieldValue.serverTimestamp(),
    updatedAtServer: FieldValue.serverTimestamp(),
  });

  for (let i = 0; i < roundCount; i += 1) {
    const roundId = crypto.randomUUID();
    const subtopic = String(roundSubtopics[i] || "").trim();

    batch.set(roundRef(roundId), {
      id: roundId,
      debateId: id,
      roundNumber: i + 1,
      subtopic,
      title: subtopic || title,
      status: "scheduled",
      closedAt: null,
      createdAt,
      createdAtServer: FieldValue.serverTimestamp(),
      updatedAtServer: FieldValue.serverTimestamp(),
    });
  }

  if (createdByUid) {
    batch.set(participantRef(id, createdByUid), {
      id: `${id}_${createdByUid}`,
      debateId: id,
      userUid: createdByUid,
      role: "host",
      seat: "speakerA",
      displayName: "Host",
      compass: hostCompass,
      joinedAt: createdAt,
      lastSeenAt: createdAt,
      joinedAtServer: FieldValue.serverTimestamp(),
      lastSeenAtServer: FieldValue.serverTimestamp(),
    });
  }

  await batch.commit();

  return getDebate(id);
}

export async function listDebates(maxItems = 50) {
  const limitItems = normalizeLimit(maxItems, {
    min: 1,
    max: 100,
    fallback: 50,
  });

  const snap = await adminDb
    .collection(COLLECTIONS.debates)
    .orderBy("createdAt", "desc")
    .limit(limitItems)
    .get();

  // List views never include live call details (room URLs, meeting tokens).
  return snap.docs.map((d) => stripPrivateFields({ id: d.id, ...d.data() }));
}

export async function getDebate(id) {
  const doc = await debateRef(id).get();

  if (!doc.exists) {
    throw new Error("Debate not found");
  }

  const base = { id: doc.id, ...doc.data() };

  const [rounds, roundScores, finalScore, participants] = await Promise.all([
    fetchRounds(id),
    fetchRoundScores(id),
    fetchFinalScore(id),
    fetchParticipants(id),
  ]);

  return {
    ...base,
    rounds,
    roundScores,
    participants,
    finalScore: finalScore?.finalScore || null,
  };
}

export async function joinDebate(debateId, userUid, displayName = "Guest") {
  const debate = await getDebate(debateId);

  const participants = debate.participants || [];
  const existing = participants.find((p) => p.userUid === userUid);

  if (!existing && participants.length >= 2) {
    throw new Error("Debate is full");
  }

  const seat =
    existing?.seat ||
    (participants.some((p) => p.seat === "speakerA") ? "speakerB" : "speakerA");

  const role = debate.createdByUid === userUid ? "host" : "guest";
  const joinedAt = existing?.joinedAt || nowIso();

  const payload = {
    id: `${debateId}_${userUid}`,
    debateId,
    userUid,
    role,
    seat,
    displayName,
    joinedAt,
    lastSeenAt: nowIso(),
    lastSeenAtServer: FieldValue.serverTimestamp(),
  };

  // Snapshot the compass once, on first join, so it stays fixed for the debate.
  if (!existing?.compass) {
    payload.compass = await loadCompassPosition(userUid);
  }

  if (!existing?.joinedAtServer) {
    payload.joinedAtServer = FieldValue.serverTimestamp();
  }

  await participantRef(debateId, userUid).set(payload, { merge: true });

  return getDebate(debateId);
}

export async function setLiveSession(id, liveSession) {
  await debateRef(id).set(
    {
      live: liveSession,
      updatedAt: nowIso(),
      updatedAtServer: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  return getDebate(id);
}

export async function startDebate(id) {
  const current = await getDebate(id);
  assertCanStart(current.status);

  const startedAt = nowIso();

  await debateRef(id).set(
    {
      status: "live",
      startedAt,
      ...(current.debateMode === "message"
        ? {
            turnSeconds: normaliseTurnSeconds(current.turnSeconds),
            turn: { seat: "speakerA", startedAt },
          }
        : {}),
      updatedAt: startedAt,
      updatedAtServer: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  return getDebate(id);
}

export async function endDebate(id) {
  const current = await getDebate(id);
  assertCanEnd(current.status);

  await debateRef(id).set(
    {
      status: "ended",
      endedAt: nowIso(),
      mindCheck: openMindCheck(current.participants),
      updatedAt: nowIso(),
      updatedAtServer: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  return getDebate(id);
}

export async function addTranscriptSegments(id, segments) {
  await getDebate(id);

  const batch = adminDb.batch();

  const normalized = segments.map((s) => {
    const segmentId = crypto.randomUUID();

    const item = {
      id: segmentId,
      debateId: id,
      speakerUserId: s.speakerUserId || null,
      startMs: Number(s.startMs ?? 0),
      endMs: Number(s.endMs ?? 0),
      text: String(s.text || ""),
      confidence: Number(s.confidence ?? 0),
      ...(s.round ? { round: s.round } : {}),
      createdAt: nowIso(),
      createdAtServer: FieldValue.serverTimestamp(),
    };

    batch.set(
      adminDb.collection(COLLECTIONS.transcriptSegments).doc(segmentId),
      item
    );

    return item;
  });

  await batch.commit();

  return normalized;
}

// Saves one text-debate message and hands the turn to the other speaker.
// Runs in a transaction so two quick sends can't both claim the same turn.
export async function addMessageTurn(debateId, seat, text) {
  return adminDb.runTransaction(async (tx) => {
    const ref = debateRef(debateId);
    const doc = await tx.get(ref);

    if (!doc.exists) {
      throw new Error("Debate not found");
    }

    const debate = doc.data();

    if (debate.status !== "live") {
      throw new Error("Messages can only be sent while the debate is live");
    }

    const nowMs = Date.now();
    const current = resolveTurn(debate.turn, debate.turnSeconds, nowMs);

    // Debates started before turn timers existed have no turn: allow anyone.
    if (current && current.seat !== seat) {
      throw new Error("It's not your turn yet");
    }

    const segmentId = crypto.randomUUID();
    const createdAt = new Date(nowMs).toISOString();

    const item = {
      id: segmentId,
      debateId,
      speakerUserId: seat,
      startMs: nowMs,
      endMs: nowMs,
      text: String(text || ""),
      confidence: 1,
      createdAt,
    };

    tx.set(adminDb.collection(COLLECTIONS.transcriptSegments).doc(segmentId), {
      ...item,
      createdAtServer: FieldValue.serverTimestamp(),
    });

    if (current) {
      tx.set(
        ref,
        {
          turn: { seat: otherSeat(seat), startedAt: createdAt },
          updatedAt: createdAt,
          updatedAtServer: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }

    return item;
  });
}

// Changes who has the floor in a structured-rounds debate. Runs in a
// transaction so a late or repeated request can't skip a turn.
async function updateFloor(debateId, change) {
  return adminDb.runTransaction(async (tx) => {
    const ref = debateRef(debateId);
    const doc = await tx.get(ref);

    if (!doc.exists) {
      throw new Error("Debate not found");
    }

    const debate = doc.data();

    if (!isRoundsDebate(debate) || debate.status !== "live") {
      return debate.floor || null;
    }

    const floor = change(debate);

    if (!floor) {
      return debate.floor || null;
    }

    tx.update(ref, {
      floor,
      updatedAt: nowIso(),
      updatedAtServer: FieldValue.serverTimestamp(),
    });

    return floor;
  });
}

// Both debaters are in the call: count down to the first opener.
export function startFloor(debateId) {
  return updateFloor(debateId, (debate) =>
    debate.floor
      ? null
      : openFloor(
          debate.sides,
          Date.now() + ROUND_SETTINGS.readyCountdownSeconds * 1000
        )
  );
}

// The speaker finished early: hand the floor over.
export function handOverFloor(debateId, seat, turn) {
  return updateFloor(debateId, (debate) => passFloor(debate, seat, turn));
}

export async function listTranscriptSegments(debateId) {
  await getDebate(debateId);
  return fetchTranscriptSegments(debateId);
}

export async function closeRound(debateId, roundId, scoreResult) {
  const debate = await getDebate(debateId);
  assertCanCloseRound(debate.status);

  const roundDoc = await roundRef(roundId).get();

  if (!roundDoc.exists) {
    throw new Error("Round not found");
  }

  const round = roundDoc.data();

  if (round.debateId !== debateId) {
    throw new Error("Round not found");
  }

  if (round.status === "closed") {
    throw new Error("Round already closed");
  }

  const closedAt = nowIso();

  const batch = adminDb.batch();

  batch.set(
    roundRef(roundId),
    {
      status: "closed",
      closedAt,
      updatedAtServer: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  const scoreId = `${debateId}_${roundId}`;

  batch.set(adminDb.collection(COLLECTIONS.roundScores).doc(scoreId), {
    id: scoreId,
    debateId,
    roundId,
    ...scoreResult,
    updatedAtServer: FieldValue.serverTimestamp(),
  });

  await batch.commit();

  return {
    round: {
      ...round,
      status: "closed",
      closedAt,
    },
    scoreResult,
  };
}

function mindAnswersRef(debateId) {
  return adminDb.collection(COLLECTIONS.mindAnswers).doc(debateId);
}

// Saves one debater's answer. Repeated or late answers change nothing.
export async function recordMindAnswer(debateId, seat, changed) {
  return adminDb.runTransaction(async (tx) => {
    const ref = debateRef(debateId);
    const doc = await tx.get(ref);

    if (!doc.exists) {
      throw new Error("Debate not found");
    }

    const debate = doc.data();
    const check = resolveMindCheck(debate);

    if (!check) {
      throw new Error("This can only be answered after the debate has ended");
    }

    if (!check.open || check.answered[seat] || debate.scoringStartedAt) {
      return debate.mindCheck;
    }

    const answered = { ...check.answered, [seat]: true };

    tx.set(
      mindAnswersRef(debateId),
      { debateId, [seat]: changed, updatedAt: nowIso() },
      { merge: true }
    );
    tx.update(ref, {
      "mindCheck.answered": answered,
      updatedAt: nowIso(),
      updatedAtServer: FieldValue.serverTimestamp(),
    });

    return { ...debate.mindCheck, answered };
  });
}

export async function getMindAnswers(debateId) {
  const doc = await mindAnswersRef(debateId).get();
  return doc.exists ? doc.data() : {};
}

// A judge that hasn't finished after this long is assumed to have crashed.
const SCORING_CLAIM_MS = 3 * 60 * 1000;

/**
 * Both debaters' browsers ask for the result, so only the first one gets to
 * work it out. Returns one of:
 * { finalScore }   already decided; a result is never recalculated
 * { waitSeconds }  still waiting for answers, or being worked out right now
 * { claimed }      the caller must now save a score or call releaseScoring()
 */
export async function claimScoring(debateId) {
  return adminDb.runTransaction(async (tx) => {
    const ref = debateRef(debateId);
    const [doc, scoreDoc] = await Promise.all([
      tx.get(ref),
      tx.get(finalScoreRef(debateId)),
    ]);

    if (!doc.exists) {
      throw new Error("Debate not found");
    }

    const debate = doc.data();
    assertCanSaveFinalScore(debate.status);

    const finalScore = scoreDoc.exists ? scoreDoc.data()?.finalScore : null;
    if (finalScore) return { finalScore };

    const check = resolveMindCheck(debate);
    if (check?.open) return { waitSeconds: Math.min(5, check.remainingSeconds) };

    const claimedMs = Date.parse(debate.scoringStartedAt || "");
    if (Date.now() - claimedMs < SCORING_CLAIM_MS) return { waitSeconds: 5 };

    tx.update(ref, { scoringStartedAt: nowIso() });
    return { claimed: true };
  });
}

export async function releaseScoring(debateId) {
  await debateRef(debateId).update({ scoringStartedAt: FieldValue.delete() });
}

export async function setFinalScore(debateId, finalScore) {
  const debate = await getDebate(debateId);
  assertCanSaveFinalScore(debate.status);

  await finalScoreRef(debateId).set(
    {
      id: debateId,
      debateId,
      finalScore,
      updatedAt: nowIso(),
      updatedAtServer: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  return getDebate(debateId);
}
function newShareId() {
  return crypto.randomBytes(9).toString("base64url");
}

/**
 * Save (or refresh) the public share card for a debate. A debate keeps one
 * share link: re-sharing after a re-score updates the same card.
 */
export async function upsertShareCard(debateId, snapshot, createdByUid) {
  const collection = adminDb.collection(COLLECTIONS.shareCards);
  const existing = await collection
    .where("debateId", "==", debateId)
    .limit(1)
    .get();

  if (!existing.empty) {
    const doc = existing.docs[0];
    await doc.ref.set(
      { ...snapshot, updatedAt: nowIso() },
      { merge: true }
    );
    return { id: doc.id, ...doc.data(), ...snapshot };
  }

  const id = newShareId();
  const record = {
    ...snapshot,
    id,
    createdByUid,
    createdAt: nowIso(),
    createdAtServer: FieldValue.serverTimestamp(),
  };
  await collection.doc(id).set(record);
  return record;
}

export async function getShareCard(shareId) {
  const doc = await adminDb.collection(COLLECTIONS.shareCards).doc(shareId).get();
  if (!doc.exists) return null;
  const { createdAtServer, createdByUid, ...card } = doc.data();
  return { ...card, id: doc.id };
}
