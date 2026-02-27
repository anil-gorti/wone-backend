/**
 * POST /api/clubs/[clubId]/invites
 * Invite a person to the club. Find-or-create Person by email.
 * If inviter is a coach (yes_with_notify scope), admin gets a nudge.
 *
 * Body: { email: string, fullName?: string, roles?: Role[], displayRole?: string }
 */

import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { resolvePermission } from '@/lib/permission-resolver';

export async function POST(
  request: NextRequest,
  { params }: { params: { clubId: string } },
) {
  const session = await getSession();
  if (!session?.user?.personId) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const perm = await resolvePermission(
    session.user.personId,
    params.clubId,
    'invite_new_members',
  );

  if (!perm.allowed) {
    return NextResponse.json({ error: 'Action not available' }, { status: 403 });
  }

  const body = await request.json();
  const { email, fullName, roles = ['ATHLETE'], displayRole } = body;

  if (!email) {
    return NextResponse.json({ error: 'email is required' }, { status: 400 });
  }

  // Verify the club exists and is active
  const club = await prisma.club.findUnique({ where: { id: params.clubId } });
  if (!club || club.status !== 'ACTIVE') {
    return NextResponse.json({ error: 'Club not found or inactive' }, { status: 404 });
  }

  // Check if person is already a member
  const existingMembership = await prisma.clubMembership.findFirst({
    where: {
      clubId: params.clubId,
      person: { email },
    },
    include: { person: true },
  });

  if (existingMembership) {
    if (existingMembership.status === 'ACTIVE') {
      return NextResponse.json(
        { error: 'Person is already an active member of this club' },
        { status: 409 },
      );
    }
    // Re-activate if previously left
    const reactivated = await prisma.clubMembership.update({
      where: { id: existingMembership.id },
      data: { status: 'ACTIVE', leftAt: null, roles, displayRole },
      include: { person: true },
    });
    return NextResponse.json(
      { membershipId: reactivated.id, personId: reactivated.personId, reactivated: true },
      { status: 200 },
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    // Find or create the Person
    const person = await tx.person.upsert({
      where: { email },
      create: {
        fullName: fullName ?? email.split('@')[0],
        email,
      },
      update: {},
    });

    // Create membership
    const membership = await tx.clubMembership.create({
      data: {
        personId: person.id,
        clubId: params.clubId,
        roles,
        displayRole,
      },
    });

    // Initialize consent settings with defaults
    await tx.consentSettings.create({
      data: { membershipId: membership.id },
    });

    // If coach invited, nudge admins (yes_with_notify)
    if (perm.notifyAdmin) {
      const inviterMembership = await tx.clubMembership.findUnique({
        where: { personId_clubId: { personId: session.user.personId, clubId: params.clubId } },
        include: { person: true },
      });

      const admins = await tx.clubMembership.findMany({
        where: {
          clubId: params.clubId,
          status: 'ACTIVE',
          roles: { hasSome: ['ADMIN', 'OWNER'] },
        },
      });

      await tx.systemNudge.createMany({
        data: admins.map((admin) => ({
          clubId: params.clubId,
          recipientMembershipId: admin.id,
          triggerType: 'MEMBERSHIP_CHANGE' as const,
          triggerEntityId: membership.id,
          triggerEntityType: 'club_membership',
          title: 'New member invited',
          body: `${inviterMembership?.person.fullName ?? 'A coach'} invited ${person.fullName} to the club`,
        })),
      });
    }

    return { person, membership };
  });

  return NextResponse.json(
    {
      membershipId: result.membership.id,
      personId: result.person.id,
      fullName: result.person.fullName,
      email: result.person.email,
      roles,
    },
    { status: 201 },
  );
}
