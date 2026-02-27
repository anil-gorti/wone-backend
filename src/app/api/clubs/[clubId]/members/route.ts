/**
 * GET /api/clubs/[clubId]/members
 * List members. Scope is determined by role:
 *   - owner/admin: all active members + full details
 *   - coach: only their assigned athletes (active relationships)
 *   - athlete: only themselves
 */

import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { resolvePermission } from '@/lib/permission-resolver';
import { getCoachAthleteIds } from '@/lib/permission-resolver';

export async function GET(
  _request: NextRequest,
  { params }: { params: { clubId: string } },
) {
  const session = await getSession();
  if (!session?.user?.personId) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const perm = await resolvePermission(
    session.user.personId,
    params.clubId,
    'view_club_analytics',
  );

  if (!perm.allowed) {
    return NextResponse.json({ error: 'Action not available' }, { status: 403 });
  }

  const myMembership = await prisma.clubMembership.findUnique({
    where: { personId_clubId: { personId: session.user.personId, clubId: params.clubId } },
  });

  if (!myMembership) {
    return NextResponse.json({ error: 'Not a member of this club' }, { status: 403 });
  }

  let membershipIds: string[] | undefined;

  if (perm.scope === 'active_relationship') {
    // Coach: only see assigned athletes + themselves
    const athleteIds = await getCoachAthleteIds(myMembership.id, params.clubId);
    membershipIds = [...athleteIds, myMembership.id];
  } else if (perm.scope === 'own' || perm.scope === 'limited') {
    // Athlete: only themselves
    membershipIds = [myMembership.id];
  }
  // 'club' scope: no filter — all members

  const members = await prisma.clubMembership.findMany({
    where: {
      clubId: params.clubId,
      status: 'ACTIVE',
      ...(membershipIds ? { id: { in: membershipIds } } : {}),
    },
    include: {
      person: {
        select: {
          id: true,
          fullName: true,
          email: true,
          avatarUrl: true,
        },
      },
    },
    orderBy: [{ roles: 'asc' }, { joinedAt: 'asc' }],
  });

  return NextResponse.json({
    members: members.map((m) => ({
      membershipId: m.id,
      personId: m.person.id,
      fullName: m.person.fullName,
      email: perm.scope === 'club' ? m.person.email : undefined,
      avatarUrl: m.person.avatarUrl,
      roles: m.roles,
      displayRole: m.displayRole,
      joinedAt: m.joinedAt,
    })),
    total: members.length,
    scope: perm.scope,
  });
}
