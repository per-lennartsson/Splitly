import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { generateInviteCode } from "@/lib/household-access";

const createSchema = z.object({
  name: z.string().min(1).max(100),
  householdType: z.enum(["RECURRING", "EVENT"]),
  currency: z.enum(["USD", "SEK"]).optional().default("USD"),
});

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const memberships = await prisma.householdMember.findMany({
    where: { userId: session.user.id, leftAt: null },
    include: {
      household: {
        include: { _count: { select: { members: { where: { leftAt: null } } } } },
      },
    },
    orderBy: { joinedAt: "asc" },
  });

  const households = memberships.map((m) => ({
    id: m.household.id,
    name: m.household.name,
    householdType: m.household.householdType,
    currency: m.household.currency,
    inviteCode: m.household.inviteCode,
    role: m.role,
    memberCount: m.household._count.members,
  }));

  return NextResponse.json({ households });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = createSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  let inviteCode = generateInviteCode();
  let attempts = 0;
  while (await prisma.household.findUnique({ where: { inviteCode } })) {
    attempts++;
    if (attempts >= 5) {
      return NextResponse.json({ error: "Could not generate a unique invite code. Please try again." }, { status: 500 });
    }
    inviteCode = generateInviteCode();
  }

  const household = await prisma.household.create({
    data: {
      name: parsed.data.name,
      householdType: parsed.data.householdType,
      currency: parsed.data.currency,
      inviteCode,
      createdBy: session.user.id,
      members: {
        create: {
          userId: session.user.id,
          role: "ADMIN",
          defaultSplitPercent: parsed.data.householdType === "RECURRING" ? 100 : null,
        },
      },
    },
  });

  return NextResponse.json({ household }, { status: 201 });
}
