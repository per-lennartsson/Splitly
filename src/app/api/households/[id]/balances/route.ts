import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { ForbiddenError, requireMembership } from "@/lib/household-access";
import { getHouseholdBalances } from "@/lib/household-balances";

export async function GET(_req: Request, { params: paramsPromise }: { params: Promise<{ id: string }> }) {
  const params = await paramsPromise;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    await requireMembership(params.id, session.user.id);
  } catch (e) {
    if (e instanceof ForbiddenError) return NextResponse.json({ error: e.message }, { status: 403 });
    throw e;
  }

  const balances = await getHouseholdBalances(params.id);
  return NextResponse.json(balances);
}
