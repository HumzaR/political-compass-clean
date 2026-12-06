import { allowMethods, getActorUid, handleError } from "@/lib/debates/http";
import { getRatingForUser, listRankings } from "@/lib/debates/socialStore";

// GET ?limit=N            leaderboard, plus `me` for the signed-in user
// GET ?uid=<uid>&limit=0  just one user's rating (for profile pages)
export default async function handler(req, res) {
  if (!allowMethods(req, res, ["GET"])) return;

  try {
    const uid = typeof req.query?.uid === "string" ? req.query.uid : null;
    const wantList = String(req.query?.limit ?? "") !== "0";

    const [rankings, actorUid, user] = await Promise.all([
      wantList ? listRankings(req.query?.limit ?? 50) : [],
      getActorUid(req),
      uid ? getRatingForUser(uid) : null,
    ]);
    const me = actorUid ? await getRatingForUser(actorUid) : null;
    return res.status(200).json({ rankings, me, user });
  } catch (error) {
    return handleError(res, error);
  }
}
