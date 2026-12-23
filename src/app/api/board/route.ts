import { allowPublic, tooMany } from "@/lib/guard";
import { getBoard } from "@/lib/server/board";
import { publicError } from "@/lib/server/public-error";
import { fail, ok } from "@/lib/server/respond";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/* GET /api/board: supply, Chainlink price and share multiplier of the listed tokens. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "board", 60, 2_000))) return tooMany();
  try {
    return ok(await getBoard(), 30);
  } catch (e) {
    publicError("board", e);
    return fail(e);
  }
}
