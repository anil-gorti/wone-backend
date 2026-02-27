/**
 * PATCH /api/clubs/[clubId]/members/[membershipId]/roles
 * Update a member's roles. Admin/owner only.
 *
 * Body: { roles: Role[], displayRole?: string }
 */

import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { resolvePermission } from '@/lib/permission-resolver';

export async function PATCH(
  request: NextRequest,
  { params }: { params: { clubId: string; membershipId: string } },
) {
  const session = await getSession();
  if (!session?.user?.personId) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const perm = await resolvePermission(
    session.user.personId,
    params.clubId,
    'assign_coach_to_athlete',
  );

  if (!perm.allowed) {
    return NextResponse.json({ error: 'Action not available' }, { status: 403 });
  }

  const body = await request.json();
  const { roles, displayRole } = body;

  if (!roles || !Array.isArray(roles) || roles.length === 0) {
    return NextResponse.json({ error: 'roles array is required' }, { status: 400 });
  }

  const validRoles = ['OWNER', 'ADMIN', 'COACH', 'ATHLETE'];
  if (!roles.every((r: string) => validRoles.includes(r))) {
    return NextResponse.json(
      { error: `roles must be one of: ${validRoles.join(', ')}` },
      { status: 400 },
    );
  }

  // Non-owners cannot assign OWNER role
  const callerMembership = await prisma.clubMembership.findUnique({
    where: { personId_clubId: { personId: session.user.personId, clubId: params.clubId } },
  });

  if (roles.includes('OWNER') && !callerMembership?.roles.includes('OWNER')) {
    return NextResponse.json({ error: 'Only owners can assign the owner role' }, { status: 403 });
  }

  const target = await prisma.clubMembership.findFirst({
    where: { id: params.membershipId, clubId: params.clubId },
  });

  if (!target) {
    return NextResponse.json({ error: 'Membership not found' }, { status: 404 });
  }

  const updated = await prisma.clubMembership.update({
    where: { id: params.membershipId },
    data: {
      roles,
      ...(displayRole !== undefined ? { displayRole } : {}),
    },
    include: { person: { select: { fullName: true, email: true } } },
  });

  return NextResponse.json({
    membershipId: updated.id,
    personName: updated.person.fullName,
    roles: updated.roles,
    displayRole: updated.displayRole,
  });
}
