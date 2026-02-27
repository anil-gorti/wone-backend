/**
 * WONE Permission Resolver
 * ========================
 * Single entry point for all permission checks.
 *
 * Every API endpoint calls resolvePermission() which:
 * 1. Looks up the person's membership in the club
 * 2. Determines their effective role (highest in hierarchy)
 * 3. Checks the permission matrix
 * 4. For coach-scoped actions, verifies active CoachingRelationship
 * 5. For athlete data, checks ConsentSettings
 */

import prisma from './prisma';
import {
  PERMISSION_MATRIX,
  getEffectiveRole,
  type RoleName,
  type ActionName,
  type Scope,
} from './permissions';

// ============================================================
// TYPES
// ============================================================

export interface PermissionResult {
  allowed: boolean;
  scope: Scope;
  reason?: string;
  /** True if the action should trigger an admin notification */
  notifyAdmin?: boolean;
  /** True if modification must preserve original + require reason */
  requiresAuditNote?: boolean;
}

// ============================================================
// CORE RESOLVER
// ============================================================

export async function resolvePermission(
  personId: string,
  clubId: string,
  action: ActionName,
  targetAthleteMembershipId?: string,
): Promise<PermissionResult> {
  // 1. Look up membership
  const membership = await prisma.clubMembership.findUnique({
    where: {
      personId_clubId: { personId, clubId },
    },
    include: {
      consentSettings: true,
    },
  });

  if (!membership || membership.status !== 'ACTIVE') {
    return {
      allowed: false,
      scope: 'none',
      reason: 'Not an active member of this club',
    };
  }

  // 2. Determine effective role
  const effectiveRole = getEffectiveRole(membership.roles as RoleName[]);

  // 3. Look up permission from matrix
  const matrixEntry = PERMISSION_MATRIX[action];
  if (!matrixEntry) {
    return {
      allowed: false,
      scope: 'none',
      reason: `Unknown action: ${action}`,
    };
  }

  const scope = matrixEntry[effectiveRole];

  // 4. Resolve scope
  switch (scope) {
    case 'none':
      return {
        allowed: false,
        scope: 'none',
        reason: 'Action not available for your role',
      };

    case 'system_locked':
      return {
        allowed: false,
        scope: 'system_locked',
        reason: 'This data is system-verified and cannot be modified',
      };

    case 'own':
      return { allowed: true, scope: 'own' };

    case 'active_relationship': {
      if (!targetAthleteMembershipId) {
        return {
          allowed: false,
          scope: 'none',
          reason: 'Target athlete not specified',
        };
      }

      const hasRelationship = await checkActiveCoachingRelationship(
        membership.id,
        targetAthleteMembershipId,
        clubId,
      );

      if (!hasRelationship) {
        return {
          allowed: false,
          scope: 'none',
          reason: 'No active coaching relationship with this athlete',
        };
      }

      const consentAllowed = await checkConsent(targetAthleteMembershipId, action);
      if (!consentAllowed) {
        return {
          allowed: false,
          scope: 'none',
          reason: 'Athlete has not consented to sharing this data',
        };
      }

      return { allowed: true, scope: 'active_relationship' };
    }

    case 'club': {
      // Admin/owner bypass consent for operational data, NOT health data
      if (targetAthleteMembershipId && isHealthDataAction(action)) {
        const consentAllowed = await checkConsent(targetAthleteMembershipId, action);
        if (!consentAllowed) {
          return {
            allowed: false,
            scope: 'none',
            reason: 'Athlete has not consented to sharing health data',
          };
        }
      }
      return { allowed: true, scope: 'club' };
    }

    case 'override_with_note': {
      if (effectiveRole === 'COACH' && targetAthleteMembershipId) {
        const coachHasRelationship = await checkActiveCoachingRelationship(
          membership.id,
          targetAthleteMembershipId,
          clubId,
        );
        if (!coachHasRelationship) {
          return {
            allowed: false,
            scope: 'none',
            reason: 'No active coaching relationship with this athlete',
          };
        }
      }
      return { allowed: true, scope: 'override_with_note', requiresAuditNote: true };
    }

    case 'yes_with_notify':
      return { allowed: true, scope: 'yes_with_notify', notifyAdmin: true };

    case 'club_aggregate':
      return { allowed: true, scope: 'club_aggregate' };

    case 'limited':
      return { allowed: true, scope: 'limited' };

    default:
      return { allowed: false, scope: 'none', reason: 'Unknown permission scope' };
  }
}

// ============================================================
// RELATIONSHIP CHECK
// ============================================================

/**
 * The single query that every "active_relationship" permission resolves through.
 */
async function checkActiveCoachingRelationship(
  coachMembershipId: string,
  athleteMembershipId: string,
  clubId: string,
): Promise<boolean> {
  const relationship = await prisma.coachingRelationship.findFirst({
    where: { coachMembershipId, athleteMembershipId, clubId, status: 'ACTIVE' },
  });
  return relationship !== null;
}

/**
 * Get all athlete membership IDs that a coach has active relationships with.
 */
export async function getCoachAthleteIds(
  coachMembershipId: string,
  clubId: string,
): Promise<string[]> {
  const relationships = await prisma.coachingRelationship.findMany({
    where: { coachMembershipId, clubId, status: 'ACTIVE' },
    select: { athleteMembershipId: true },
  });
  return relationships.map((r) => r.athleteMembershipId);
}

// ============================================================
// CONSENT CHECK
// ============================================================

async function checkConsent(athleteMembershipId: string, action: ActionName): Promise<boolean> {
  const consentField = ACTION_TO_CONSENT_FIELD[action];
  if (!consentField) return true;

  const consent = await prisma.consentSettings.findUnique({
    where: { membershipId: athleteMembershipId },
  });

  if (!consent) return true; // defaults are permissive

  return consent[consentField as keyof typeof consent] as boolean;
}

const ACTION_TO_CONSENT_FIELD: Partial<Record<ActionName, string>> = {
  view_athlete_race_history: 'shareRaceHistory',
  view_coaching_notes: 'shareTrainingData',
  view_club_analytics: 'sharePersonalBests',
  export_data: 'shareRaceHistory',
};

function isHealthDataAction(_action: ActionName): boolean {
  return false; // Expand when health data features are added
}
