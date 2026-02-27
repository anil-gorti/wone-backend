/**
 * WONE Relationship Service
 * =========================
 * Manages coaching relationships and their lifecycle.
 *
 * Key invariants:
 * - One active coaching relationship per athlete per club
 * - When a coach leaves, all their relationships auto-complete
 * - When an athlete leaves, their relationship auto-completes
 * - Cohort transfers end the old relationship and create a new one atomically
 */

import prisma from './prisma';

// ============================================================
// CREATE RELATIONSHIP
// ============================================================

interface CreateRelationshipInput {
  coachMembershipId: string;
  athleteMembershipId: string;
  clubId: string;
  cohortLabel?: string;
}

export async function createCoachingRelationship(input: CreateRelationshipInput) {
  const { coachMembershipId, athleteMembershipId, clubId, cohortLabel } = input;

  const [coach, athlete] = await Promise.all([
    prisma.clubMembership.findUnique({ where: { id: coachMembershipId } }),
    prisma.clubMembership.findUnique({ where: { id: athleteMembershipId } }),
  ]);

  if (!coach || coach.clubId !== clubId || coach.status !== 'ACTIVE') {
    throw new Error('Coach is not an active member of this club');
  }
  if (!athlete || athlete.clubId !== clubId || athlete.status !== 'ACTIVE') {
    throw new Error('Athlete is not an active member of this club');
  }
  if (
    !coach.roles.includes('COACH') &&
    !coach.roles.includes('ADMIN') &&
    !coach.roles.includes('OWNER')
  ) {
    throw new Error('Person does not have a coaching role');
  }

  const existing = await prisma.coachingRelationship.findFirst({
    where: { athleteMembershipId, clubId, status: 'ACTIVE' },
  });

  if (existing) {
    throw new Error(
      'Athlete already has an active coaching relationship. Use transferAthleteToCohort() to move them.',
    );
  }

  const relationship = await prisma.coachingRelationship.create({
    data: {
      coachMembershipId,
      athleteMembershipId,
      clubId,
      cohortLabel,
      status: 'ACTIVE',
      startedAt: new Date(),
    },
  });

  // Ensure athlete has consent settings (created with defaults if missing)
  await prisma.consentSettings.upsert({
    where: { membershipId: athleteMembershipId },
    create: { membershipId: athleteMembershipId },
    update: {},
  });

  return relationship;
}

// ============================================================
// COHORT TRANSFER
// ============================================================

interface CohortTransferInput {
  athleteMembershipId: string;
  newCoachMembershipId: string;
  clubId: string;
  newCohortLabel?: string;
}

/**
 * Atomically end the current coaching relationship and create a new one.
 * Generates nudges for all affected parties.
 */
export async function transferAthleteToCohort(input: CohortTransferInput) {
  const { athleteMembershipId, newCoachMembershipId, clubId, newCohortLabel } = input;
  const now = new Date();

  return await prisma.$transaction(async (tx) => {
    const currentRelationship = await tx.coachingRelationship.findFirst({
      where: { athleteMembershipId, clubId, status: 'ACTIVE' },
      include: {
        coach: { include: { person: true } },
        athlete: { include: { person: true } },
      },
    });

    if (currentRelationship) {
      await tx.coachingRelationship.update({
        where: { id: currentRelationship.id },
        data: { status: 'TRANSFERRED', endedAt: now },
      });
    }

    const newRelationship = await tx.coachingRelationship.create({
      data: {
        coachMembershipId: newCoachMembershipId,
        athleteMembershipId,
        clubId,
        cohortLabel: newCohortLabel,
        status: 'ACTIVE',
        startedAt: now,
      },
      include: {
        coach: { include: { person: true } },
        athlete: { include: { person: true } },
      },
    });

    const athleteName = newRelationship.athlete.person.fullName;
    const newCoachName = newRelationship.coach.person.fullName;

    await tx.systemNudge.create({
      data: {
        clubId,
        recipientMembershipId: athleteMembershipId,
        triggerType: 'COHORT_CHANGE',
        triggerEntityId: newRelationship.id,
        triggerEntityType: 'coaching_relationship',
        title: 'Cohort updated',
        body: newCohortLabel
          ? `You've been moved to ${newCohortLabel} with ${newCoachName}`
          : `You're now working with ${newCoachName}`,
      },
    });

    await tx.systemNudge.create({
      data: {
        clubId,
        recipientMembershipId: newCoachMembershipId,
        triggerType: 'COHORT_CHANGE',
        triggerEntityId: newRelationship.id,
        triggerEntityType: 'coaching_relationship',
        title: 'New athlete assigned',
        body: `${athleteName} has been assigned to your cohort`,
      },
    });

    if (currentRelationship) {
      await tx.systemNudge.create({
        data: {
          clubId,
          recipientMembershipId: currentRelationship.coachMembershipId,
          triggerType: 'COHORT_CHANGE',
          triggerEntityId: newRelationship.id,
          triggerEntityType: 'coaching_relationship',
          title: 'Athlete transferred',
          body: `${athleteName} has moved to ${newCoachName}'s cohort`,
        },
      });
    }

    return newRelationship;
  });
}

// ============================================================
// LIFECYCLE HOOKS
// ============================================================

/**
 * Called when a membership goes inactive (person leaves club).
 * Auto-completes all coaching relationships.
 * BLOCKS if the membership has the owner role (must transfer first).
 */
export async function onMembershipDeactivated(membershipId: string) {
  const membership = await prisma.clubMembership.findUnique({
    where: { id: membershipId },
    include: { person: true },
  });

  if (!membership) throw new Error('Membership not found');

  if (membership.roles.includes('OWNER')) {
    throw new Error('Cannot deactivate owner membership. Transfer ownership first.');
  }

  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.clubMembership.update({
      where: { id: membershipId },
      data: { status: 'INACTIVE', leftAt: now },
    });

    const coachRelationships = await tx.coachingRelationship.findMany({
      where: { coachMembershipId: membershipId, status: 'ACTIVE' },
      include: { athlete: { include: { person: true } } },
    });

    if (coachRelationships.length > 0) {
      await tx.coachingRelationship.updateMany({
        where: { coachMembershipId: membershipId, status: 'ACTIVE' },
        data: { status: 'COMPLETED', endedAt: now },
      });

      const adminMemberships = await tx.clubMembership.findMany({
        where: {
          clubId: membership.clubId,
          status: 'ACTIVE',
          roles: { hasSome: ['ADMIN', 'OWNER'] },
        },
      });

      for (const admin of adminMemberships) {
        await tx.systemNudge.create({
          data: {
            clubId: membership.clubId,
            recipientMembershipId: admin.id,
            triggerType: 'MEMBERSHIP_CHANGE',
            triggerEntityId: membershipId,
            triggerEntityType: 'club_membership',
            title: 'Coach departed',
            body: `${membership.person.fullName} has left the club. ${coachRelationships.length} athlete(s) are unassigned.`,
          },
        });
      }

      for (const rel of coachRelationships) {
        await tx.systemNudge.create({
          data: {
            clubId: membership.clubId,
            recipientMembershipId: rel.athleteMembershipId,
            triggerType: 'MEMBERSHIP_CHANGE',
            triggerEntityId: membershipId,
            triggerEntityType: 'club_membership',
            title: 'Coaching update',
            body: 'Your coaching assignment has changed. Your club admin will assign a new coach.',
          },
        });
      }
    }

    await tx.coachingRelationship.updateMany({
      where: { athleteMembershipId: membershipId, status: 'ACTIVE' },
      data: { status: 'COMPLETED', endedAt: now },
    });
  });
}

/**
 * End a specific coaching relationship.
 * Coach retains read-only access to their authored notes.
 */
export async function endCoachingRelationship(relationshipId: string) {
  const now = new Date();

  const relationship = await prisma.coachingRelationship.update({
    where: { id: relationshipId },
    data: { status: 'COMPLETED', endedAt: now },
    include: {
      coach: { include: { person: true } },
      athlete: { include: { person: true } },
    },
  });

  await prisma.systemNudge.createMany({
    data: [
      {
        clubId: relationship.clubId,
        recipientMembershipId: relationship.coachMembershipId,
        triggerType: 'MEMBERSHIP_CHANGE',
        triggerEntityId: relationshipId,
        triggerEntityType: 'coaching_relationship',
        title: 'Coaching relationship ended',
        body: `Your coaching relationship with ${relationship.athlete.person.fullName} has ended`,
      },
      {
        clubId: relationship.clubId,
        recipientMembershipId: relationship.athleteMembershipId,
        triggerType: 'MEMBERSHIP_CHANGE',
        triggerEntityId: relationshipId,
        triggerEntityType: 'coaching_relationship',
        title: 'Coaching update',
        body: `Your coaching relationship with ${relationship.coach.person.fullName} has ended`,
      },
    ],
  });

  return relationship;
}

// ============================================================
// QUERIES
// ============================================================

/**
 * Get all athletes for a coach in a club, grouped by cohort.
 */
export async function getCoachAthletes(coachMembershipId: string, clubId: string) {
  const relationships = await prisma.coachingRelationship.findMany({
    where: { coachMembershipId, clubId, status: 'ACTIVE' },
    include: { athlete: { include: { person: true } } },
    orderBy: [{ cohortLabel: 'asc' }, { startedAt: 'asc' }],
  });

  const byCohort: Record<string, typeof relationships> = {};
  for (const rel of relationships) {
    const label = rel.cohortLabel || 'Unassigned';
    if (!byCohort[label]) byCohort[label] = [];
    byCohort[label].push(rel);
  }

  return { total: relationships.length, byCohort, relationships };
}

export async function getAthleteCoach(athleteMembershipId: string, clubId: string) {
  return prisma.coachingRelationship.findFirst({
    where: { athleteMembershipId, clubId, status: 'ACTIVE' },
    include: { coach: { include: { person: true } } },
  });
}

export async function getAthleteCoachingHistory(athleteMembershipId: string, clubId: string) {
  return prisma.coachingRelationship.findMany({
    where: { athleteMembershipId, clubId },
    include: { coach: { include: { person: true } } },
    orderBy: { startedAt: 'desc' },
  });
}

export async function getUnassignedAthletes(clubId: string) {
  const memberships = await prisma.clubMembership.findMany({
    where: { clubId, status: 'ACTIVE' },
    include: {
      person: true,
      coachingAsAthlete: { where: { status: 'ACTIVE' } },
    },
  });

  return memberships.filter((m) => m.coachingAsAthlete.length === 0);
}
