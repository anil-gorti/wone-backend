/**
 * GET /api/clubs/[clubId]
 * Get club details. Caller must be an active member.
 */

import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';

export async function GET(
  _request: NextRequest,
  { params }: { params: { clubId: string } },
) {
  const session = await getSession();
  if (!session?.user?.personId) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  // Verify the caller is an active member of this club
  const membership = await prisma.clubMembership.findUnique({
    where: {
      personId_clubId: { personId: session.user.personId, clubId: params.clubId },
    },
  });

  if (!membership || membership.status !== 'ACTIVE') {
    return NextResponse.json({ error: 'Not a member of this club' }, { status: 403 });
  }

  const club = await prisma.club.findUnique({
    where: { id: params.clubId },
    include: {
      _count: {
        select: { memberships: { where: { status: 'ACTIVE' } } },
      },
    },
  });

  if (!club) {
    return NextResponse.json({ error: 'Club not found' }, { status: 404 });
  }

  return NextResponse.json({
    id: club.id,
    name: club.name,
    slug: club.slug,
    description: club.description,
    city: club.city,
    sportTypes: club.sportTypes,
    status: club.status,
    activeMemberCount: club._count.memberships,
    createdAt: club.createdAt,
    // Caller's own membership context
    myMembership: {
      id: membership.id,
      roles: membership.roles,
      displayRole: membership.displayRole,
      joinedAt: membership.joinedAt,
    },
  });
}
