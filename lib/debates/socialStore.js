import { FieldValue } from "firebase-admin/firestore";

import { normalizeLimit } from "@/lib/debates/pagination";
import {
  DEFAULT_RATING,
  SPECTATOR_ACTIVE_MS,
  VOTE_CHOICES,
  computeElo,
  getRatedOutcome,
  getVotingWindow,
  isPublicDebate,
  sortPublicDebates,
  tallyVotes,
} from "@/lib/debates/social";
import { adminDb } from "@/lib/firebaseAdmin";

const COLLECTIONS = {
  debates: "debates",
  participants: "debate_participants",
  finalScores: "debate_final_scores",
  votes: "debate_votes",
  spectators: "debate_spectators",
  ratings: "debate_ratings",
  profiles: "profiles",
};

const nowIso = () => new Date().toISOString();

// How many recent debates to scan when building the public list. Scanning and
// filtering in memory avoids needing a composite Firestore index.
const PUBLIC_SCAN_LIMIT = 200;

async function fetchParticipants(debateId) {
  const snap = await adminDb
    .collection(COLLECTIONS.participants)
    .where("debateId", "==", debateId)
    .get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

async function fetchFinalScore(debateId) {
  const doc = await adminDb
    .collection(COLLECTIONS.finalScores)
    .doc(debateId)
    .get();
  return doc.exists ? doc.data()?.finalScore || null : null;
}

export async function listPublicDebates(maxItems = 30) {
  const limitItems = normalizeLimit(maxItems, { min: 1, max: 60, fallback: 30 });

  const snap = await adminDb
    .collection(COLLECTIONS.debates)
    .orderBy("createdAt", "desc")
    .limit(PUBLIC_SCAN_LIMIT)
    .get();

  const publicDocs = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter(isPublicDebate);

  const ordered = sortPublicDebates(publicDocs).slice(0, limitItems);

  const debates = await Promise.all(
    ordered.map(async (debate) => {
      const [participants, finalScore] = await Promise.all([
        fetchParticipants(debate.id),
        fetchFinalScore(debate.id),
      ]);
      return { ...debate, participants, finalScore, rounds: [] };
    })
  );

  // Settle audience results for any finished debates whose voting has closed.
  await Promise.all(
    debates.map((debate) => settleAudienceResult(debate).catch(() => null))
  );

  return debates;
}

export async function recordSpectator(debateId, viewerId) {
  const cleanViewerId = String(viewerId || "")
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 64);
  if (!cleanViewerId) return;

  await adminDb
    .collection(COLLECTIONS.spectators)
    .doc(`${debateId}_${cleanViewerId}`)
    .set({
      debateId,
      viewerId: cleanViewerId,
      lastSeenAt: nowIso(),
      lastSeenAtServer: FieldValue.serverTimestamp(),
    });
}

export async function countActiveSpectators(debateId, now = Date.now()) {
  const snap = await adminDb
    .collection(COLLECTIONS.spectators)
    .where("debateId", "==", debateId)
    .get();
  const cutoff = now - SPECTATOR_ACTIVE_MS;
  return snap.docs.filter((d) => {
    const seen = Date.parse(d.data()?.lastSeenAt || "");
    return Number.isFinite(seen) && seen >= cutoff;
  }).length;
}

export async function listVotes(debateId) {
  const snap = await adminDb
    .collection(COLLECTIONS.votes)
    .where("debateId", "==", debateId)
    .get();
  return snap.docs.map((d) => d.data());
}

export async function getVote(debateId, uid) {
  if (!uid) return null;
  const doc = await adminDb
    .collection(COLLECTIONS.votes)
    .doc(`${debateId}_${uid}`)
    .get();
  return doc.exists ? doc.data()?.choice || null : null;
}

export async function castVote(debateId, uid, choice) {
  if (!VOTE_CHOICES.includes(choice)) {
    throw new Error("Invalid vote choice");
  }
  const ref = adminDb.collection(COLLECTIONS.votes).doc(`${debateId}_${uid}`);
  const existing = await ref.get();
  const at = nowIso();
  await ref.set(
    {
      debateId,
      voterUid: uid,
      choice,
      updatedAt: at,
      ...(existing.exists ? {} : { createdAt: at }),
      updatedAtServer: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );
  return choice;
}

function ratingRef(uid) {
  return adminDb.collection(COLLECTIONS.ratings).doc(uid);
}

function blankRating(uid) {
  return {
    uid,
    displayName: null,
    rating: DEFAULT_RATING,
    wins: 0,
    losses: 0,
    draws: 0,
    debates: 0,
    audienceWins: 0,
  };
}

// Apply the AI judge's result to both debaters' Elo ratings, once per debate.
export async function applyRatingsForDebate(debateId) {
  const debateDocRef = adminDb.collection(COLLECTIONS.debates).doc(debateId);
  const finalRef = adminDb.collection(COLLECTIONS.finalScores).doc(debateId);
  const participantsQuery = adminDb
    .collection(COLLECTIONS.participants)
    .where("debateId", "==", debateId);

  return adminDb.runTransaction(async (tx) => {
    const [debateDoc, finalDoc, participantsSnap] = await Promise.all([
      tx.get(debateDocRef),
      tx.get(finalRef),
      tx.get(participantsQuery),
    ]);

    if (!debateDoc.exists) return { applied: false, reason: "not_found" };
    const debate = debateDoc.data();
    if (debate.ratingsAppliedAt) {
      return { applied: false, reason: "already_applied" };
    }
    // Practice debates against the AI never touch anyone's rating.
    if (debate.practice) return { applied: false, reason: "practice" };

    const outcome = getRatedOutcome(finalDoc.exists ? finalDoc.data()?.finalScore : null);
    if (outcome === null) return { applied: false, reason: "no_result" };

    const participants = participantsSnap.docs.map((d) => d.data());
    const a = participants.find((p) => p.seat === "speakerA");
    const b = participants.find((p) => p.seat === "speakerB");
    if (!a?.userUid || !b?.userUid || a.userUid === b.userUid) {
      return { applied: false, reason: "missing_debaters" };
    }

    const [aDoc, bDoc] = await Promise.all([
      tx.get(ratingRef(a.userUid)),
      tx.get(ratingRef(b.userUid)),
    ]);
    const aRating = aDoc.exists ? { ...blankRating(a.userUid), ...aDoc.data() } : blankRating(a.userUid);
    const bRating = bDoc.exists ? { ...blankRating(b.userUid), ...bDoc.data() } : blankRating(b.userUid);

    const next = computeElo(aRating.rating, bRating.rating, outcome);
    const at = nowIso();

    const update = (current, participant, rating, result) => ({
      ...current,
      displayName: participant.displayName || current.displayName || null,
      rating,
      wins: current.wins + (result === 1 ? 1 : 0),
      losses: current.losses + (result === 0 ? 1 : 0),
      draws: current.draws + (result === 0.5 ? 1 : 0),
      debates: current.debates + 1,
      lastDebateId: debateId,
      updatedAt: at,
      updatedAtServer: FieldValue.serverTimestamp(),
    });

    tx.set(ratingRef(a.userUid), update(aRating, a, next.speakerA, outcome));
    tx.set(ratingRef(b.userUid), update(bRating, b, next.speakerB, 1 - outcome));
    tx.set(
      debateDocRef,
      {
        ratingsAppliedAt: at,
        ratingChange: {
          speakerA: { before: aRating.rating, after: next.speakerA },
          speakerB: { before: bRating.rating, after: next.speakerB },
        },
      },
      { merge: true }
    );

    return { applied: true, ratingChange: next };
  });
}

// Once voting has closed, credit the audience's pick with an audience win.
export async function settleAudienceResult(debate) {
  if (!debate || debate.audienceSettledAt) return null;
  const votingWindow = getVotingWindow(debate);
  if (debate.status !== "ended" || votingWindow.reason !== "closed") {
    return null;
  }

  const debateDocRef = adminDb.collection(COLLECTIONS.debates).doc(debate.id);
  const votesQuery = adminDb
    .collection(COLLECTIONS.votes)
    .where("debateId", "==", debate.id);
  const participantsQuery = adminDb
    .collection(COLLECTIONS.participants)
    .where("debateId", "==", debate.id);

  return adminDb.runTransaction(async (tx) => {
    const [debateDoc, votesSnap, participantsSnap] = await Promise.all([
      tx.get(debateDocRef),
      tx.get(votesQuery),
      tx.get(participantsQuery),
    ]);
    if (!debateDoc.exists || debateDoc.data()?.audienceSettledAt) return null;

    const tally = tallyVotes(votesSnap.docs.map((d) => d.data()));
    const winnerSeat = tally.winner === "speakerA" || tally.winner === "speakerB" ? tally.winner : null;
    const winner = winnerSeat
      ? participantsSnap.docs.map((d) => d.data()).find((p) => p.seat === winnerSeat)
      : null;

    let winnerRating = null;
    if (winner?.userUid) {
      const doc = await tx.get(ratingRef(winner.userUid));
      winnerRating = doc.exists
        ? { ...blankRating(winner.userUid), ...doc.data() }
        : blankRating(winner.userUid);
    }

    const at = nowIso();
    if (winnerRating) {
      tx.set(ratingRef(winner.userUid), {
        ...winnerRating,
        displayName: winner.displayName || winnerRating.displayName || null,
        audienceWins: winnerRating.audienceWins + 1,
        updatedAt: at,
        updatedAtServer: FieldValue.serverTimestamp(),
      });
    }
    tx.set(
      debateDocRef,
      {
        audienceSettledAt: at,
        audienceResult: {
          speakerA: tally.speakerA,
          speakerB: tally.speakerB,
          draw: tally.draw,
          total: tally.total,
          winner: tally.winner,
        },
      },
      { merge: true }
    );
    return tally;
  });
}

async function attachUsernames(rows) {
  if (!rows.length) return rows;
  const refs = rows.map((r) => adminDb.collection(COLLECTIONS.profiles).doc(r.uid));
  const docs = await adminDb.getAll(...refs);
  const byId = new Map(docs.map((d) => [d.id, d.exists ? d.data() : null]));
  return rows.map((row) => ({
    ...row,
    username: byId.get(row.uid)?.username || null,
  }));
}

function toPublicRating(row) {
  return {
    username: row.username || null,
    displayName: row.username || row.displayName || "Debater",
    rating: row.rating,
    wins: row.wins || 0,
    losses: row.losses || 0,
    draws: row.draws || 0,
    debates: row.debates || 0,
    audienceWins: row.audienceWins || 0,
  };
}

export async function listRankings(maxItems = 50) {
  const limitItems = normalizeLimit(maxItems, { min: 1, max: 100, fallback: 50 });
  const snap = await adminDb
    .collection(COLLECTIONS.ratings)
    .orderBy("rating", "desc")
    .limit(limitItems)
    .get();
  const rows = await attachUsernames(
    snap.docs.map((d) => ({ uid: d.id, ...d.data() }))
  );
  return rows.map((row, index) => ({ rank: index + 1, ...toPublicRating(row) }));
}

export async function getRatingForUser(uid) {
  if (!uid) return null;
  const doc = await ratingRef(uid).get();
  if (!doc.exists) return null;
  const [row] = await attachUsernames([{ uid, ...doc.data() }]);
  return toPublicRating(row);
}
