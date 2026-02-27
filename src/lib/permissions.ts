/**
 * WONE Permission System
 * ======================
 * Single source of truth for roles, hierarchy, and the permission matrix.
 *
 * Design principles:
 * - Roles inherit downward: owner > admin > coach > athlete
 * - Every member implicitly has athlete permissions
 * - Coach-scoped permissions resolve through active CoachingRelationships
 * - Consent settings gate athlete-controlled data on top of role permissions
 */

// ============================================================
// ROLE HIERARCHY
// ============================================================

export const ROLE_HIERARCHY = {
  OWNER: 4,
  ADMIN: 3,
  COACH: 2,
  ATHLETE: 1,
} as const;

export type RoleName = keyof typeof ROLE_HIERARCHY;

/**
 * Get the effective (highest) role from a roles array.
 * Every member implicitly has ATHLETE, so minimum is always 1.
 */
export function getEffectiveRole(roles: RoleName[]): RoleName {
  if (!roles || roles.length === 0) return 'ATHLETE';

  let highest: RoleName = 'ATHLETE';
  for (const role of roles) {
    if (ROLE_HIERARCHY[role] > ROLE_HIERARCHY[highest]) {
      highest = role;
    }
  }
  return highest;
}

/**
 * Check if a role meets or exceeds a minimum required role.
 */
export function hasMinimumRole(userRole: RoleName, requiredRole: RoleName): boolean {
  return ROLE_HIERARCHY[userRole] >= ROLE_HIERARCHY[requiredRole];
}

// ============================================================
// PERMISSION SCOPES
// ============================================================

export const PermissionScope = {
  NONE: 'none',                           // No access
  OWN: 'own',                             // Only own data
  ACTIVE_RELATIONSHIP: 'active_relationship', // Athletes with active coaching relationship
  CLUB: 'club',                           // All members in the club
  SYSTEM_LOCKED: 'system_locked',         // Nobody can modify (verified data)
  OVERRIDE_WITH_NOTE: 'override_with_note', // Can modify, but original preserved + audit
  YES_WITH_NOTIFY: 'yes_with_notify',     // Allowed, but triggers admin notification
  CLUB_AGGREGATE: 'club_aggregate',       // Club-level aggregates + consented individual data
  LIMITED: 'limited',                     // Restricted subset (e.g., leaderboard only)
} as const;

export type Scope = typeof PermissionScope[keyof typeof PermissionScope];

// ============================================================
// ACTIONS
// ============================================================

export const Action = {
  VIEW_OWN_RACE_HISTORY: 'view_own_race_history',
  VIEW_ATHLETE_RACE_HISTORY: 'view_athlete_race_history',
  EDIT_VERIFIED_RACE_DATA: 'edit_verified_race_data',
  EDIT_SELF_REPORTED_DATA: 'edit_self_reported_data',
  ADD_COACHING_NOTES: 'add_coaching_notes',
  VIEW_COACHING_NOTES: 'view_coaching_notes',
  VIEW_DATA_PROVENANCE: 'view_data_provenance',
  ASSIGN_COACH_TO_ATHLETE: 'assign_coach_to_athlete',
  INVITE_NEW_MEMBERS: 'invite_new_members',
  MANAGE_BILLING: 'manage_billing',
  EXPORT_DATA: 'export_data',
  VIEW_UNCLAIMED_PROFILES: 'view_unclaimed_profiles',
  ARCHIVE_MEMBER: 'archive_member',
  REQUEST_OWN_DATA_DELETION: 'request_own_data_deletion',
  MANAGE_CONNECTED_ACCOUNTS: 'manage_connected_accounts',
  VIEW_CLUB_ANALYTICS: 'view_club_analytics',
  CREATE_EVENTS: 'create_events',
  SEND_ANNOUNCEMENTS: 'send_announcements',
} as const;

export type ActionName = typeof Action[keyof typeof Action];

// ============================================================
// PERMISSION MATRIX
// ============================================================
//
// Read as: MATRIX[action][role] = scope
//
// "active_relationship" means the permission resolver must verify
// an active CoachingRelationship exists between the requesting
// coach and the target athlete.

type PermissionMatrix = Record<ActionName, Record<RoleName, Scope>>;

export const PERMISSION_MATRIX: PermissionMatrix = {
  [Action.VIEW_OWN_RACE_HISTORY]: {
    ATHLETE: 'own',
    COACH: 'own',
    ADMIN: 'own',
    OWNER: 'own',
  },
  [Action.VIEW_ATHLETE_RACE_HISTORY]: {
    ATHLETE: 'none',
    COACH: 'active_relationship',
    ADMIN: 'club',
    OWNER: 'club',
  },
  [Action.EDIT_VERIFIED_RACE_DATA]: {
    ATHLETE: 'none',
    COACH: 'none',
    ADMIN: 'none',
    OWNER: 'system_locked',
  },
  [Action.EDIT_SELF_REPORTED_DATA]: {
    ATHLETE: 'own',
    COACH: 'override_with_note',
    ADMIN: 'override_with_note',
    OWNER: 'override_with_note',
  },
  [Action.ADD_COACHING_NOTES]: {
    ATHLETE: 'none',
    COACH: 'active_relationship',
    ADMIN: 'club',
    OWNER: 'club',
  },
  [Action.VIEW_COACHING_NOTES]: {
    ATHLETE: 'own',
    COACH: 'active_relationship',
    ADMIN: 'club',
    OWNER: 'club',
  },
  [Action.VIEW_DATA_PROVENANCE]: {
    ATHLETE: 'own',
    COACH: 'active_relationship',
    ADMIN: 'club',
    OWNER: 'club',
  },
  [Action.ASSIGN_COACH_TO_ATHLETE]: {
    ATHLETE: 'none',
    COACH: 'none',
    ADMIN: 'club',
    OWNER: 'club',
  },
  [Action.INVITE_NEW_MEMBERS]: {
    ATHLETE: 'none',
    COACH: 'yes_with_notify',
    ADMIN: 'club',
    OWNER: 'club',
  },
  [Action.MANAGE_BILLING]: {
    ATHLETE: 'none',
    COACH: 'none',
    ADMIN: 'none',
    OWNER: 'club',
  },
  [Action.EXPORT_DATA]: {
    ATHLETE: 'own',
    COACH: 'active_relationship',
    ADMIN: 'club_aggregate',
    OWNER: 'club_aggregate',
  },
  [Action.VIEW_UNCLAIMED_PROFILES]: {
    ATHLETE: 'none',
    COACH: 'active_relationship',
    ADMIN: 'club',
    OWNER: 'club',
  },
  [Action.ARCHIVE_MEMBER]: {
    ATHLETE: 'none',
    COACH: 'none',
    ADMIN: 'club',
    OWNER: 'club',
  },
  [Action.REQUEST_OWN_DATA_DELETION]: {
    ATHLETE: 'own',
    COACH: 'own',
    ADMIN: 'own',
    OWNER: 'own',
  },
  [Action.MANAGE_CONNECTED_ACCOUNTS]: {
    ATHLETE: 'own',
    COACH: 'own',
    ADMIN: 'own',
    OWNER: 'own',
  },
  [Action.VIEW_CLUB_ANALYTICS]: {
    ATHLETE: 'limited',
    COACH: 'active_relationship',
    ADMIN: 'club',
    OWNER: 'club',
  },
  [Action.CREATE_EVENTS]: {
    ATHLETE: 'none',
    COACH: 'active_relationship',
    ADMIN: 'club',
    OWNER: 'club',
  },
  [Action.SEND_ANNOUNCEMENTS]: {
    ATHLETE: 'none',
    COACH: 'active_relationship',
    ADMIN: 'club',
    OWNER: 'club',
  },
};
