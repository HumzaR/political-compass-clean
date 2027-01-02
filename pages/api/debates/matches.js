import { allowMethods, handleError, requireActor } from "@/lib/debates/http";
import { isOpenForOpponent, rankOpponents } from "@/lib/debates/compass";
import {
  listDebatesWithParticipants,
  loadCompassPosition,
} from "@/lib/debates/store";

const MAX_LIVE_COMPASS_LOOKUPS = 20;

// GET /api/debates/matches
// Open politics debates waiting for a second debater, ranked so the host whose
// compass position is furthest from the viewer's comes first.
export default async function handler(req, res) {
  if (!allowMethods(req, res, ["GET"])) return;

  try {
    const actorUid = await requireActor(req, res);
    if (!actorUid) return;

    const [myCompass, recent] = await Promise.all([
      loadCompassPosition(actorUid),
      listDebatesWithParticipants(100),
    ]);

    const open = recent.filter(({ debate, participants }) =>
      isOpenForOpponent(debate, participants, actorUid)
    );

    // Debates created before compass snapshots existed: look the host up live.
    let lookups = 0;
    const candidates = await Promise.all(
      open.map(async ({ debate, participants }) => {
        const host = participants[0];
        let compass = host?.compass || null;
        if (!compass && host?.userUid && lookups < MAX_LIVE_COMPASS_LOOKUPS) {
          lookups += 1;
          compass = await loadCompassPosition(host.userUid);
        }

        return {
          debate: {
            id: debate.id,
            title: debate.title,
            motionText: debate.motionText,
            measureOfSuccess: debate.measureOfSuccess || null,
            debateMode: debate.debateMode,
            format: debate.format,
            durationMinutes: debate.durationMinutes,
            domain: debate.domain,
            createdAt: debate.createdAt,
          },
          host: {
            displayName: host?.displayName || "Host",
            compass,
          },
        };
      })
    );

    return res.status(200).json({
      myCompass,
      matches: rankOpponents(myCompass, candidates).slice(0, 20),
    });
  } catch (error) {
    return handleError(res, error);
  }
}
