import { allowMethods, handleError } from "@/lib/debates/http";
import { toPublicDebate } from "@/lib/debates/social";
import { listPublicDebates } from "@/lib/debates/socialStore";

// Anyone can browse public debates; no sign-in needed.
export default async function handler(req, res) {
  if (!allowMethods(req, res, ["GET"])) return;

  try {
    const debates = await listPublicDebates(req.query?.limit ?? 30);
    res.setHeader("Cache-Control", "public, s-maxage=10, stale-while-revalidate=30");
    return res.status(200).json({ debates: debates.map(toPublicDebate) });
  } catch (error) {
    return handleError(res, error);
  }
}
