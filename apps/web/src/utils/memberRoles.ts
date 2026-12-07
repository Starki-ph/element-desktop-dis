/*
 * Copyright 2026 element-dis contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import { type MatrixClient, type Room } from "matrix-js-sdk/src/matrix";

import { SDKContextClass } from "../contexts/SDKContextClass";

/**
 * State event holding the member roles of a space (or a room outside any space): the roles the
 * admins defined, in display order, and the role assigned to each member. These roles are labels for
 * grouping people (e.g. "System analyst", "Developer") and are independent of power levels.
 */
export const MEMBER_ROLES_EVENT_TYPE = "io.element.dis.member_roles";

/** A role members can be given. */
export interface MemberRole {
    /** Stable identifier, referenced by the assignments */
    id: string;
    /** The name shown to people */
    name: string;
}

/** Content of the {@link MEMBER_ROLES_EVENT_TYPE} state event. */
export interface MemberRolesContent {
    /** The roles, in the order their groups are shown */
    roles: MemberRole[];
    /** The role ID of each member that has one, keyed by user ID */
    assignments: Record<string, string>;
}

const EMPTY_CONTENT: MemberRolesContent = { roles: [], assignments: {} };

/**
 * The room whose {@link MEMBER_ROLES_EVENT_TYPE} event applies to the given room: a space holds its
 * own roles, and a room in a space uses the roles of its canonical parent space, so all rooms of a
 * "server" share them. A room outside any space holds its own roles.
 */
export function getMemberRolesRoom(client: MatrixClient, room: Room): Room {
    if (room.isSpaceRoom()) return room;
    const parent = SDKContextClass.instance.spaceStore.getCanonicalParent(room.roomId);
    return parent ?? client.getRoom(room.roomId) ?? room;
}

/**
 * Reads the member roles held by the given room, dropping malformed entries and assignments to roles
 * that no longer exist.
 */
export function readMemberRoles(rolesRoom: Room): MemberRolesContent {
    const content = rolesRoom.currentState.getStateEvents(MEMBER_ROLES_EVENT_TYPE, "")?.getContent();
    if (!content) return EMPTY_CONTENT;

    const seen = new Set<string>();
    const roles: MemberRole[] = [];
    if (Array.isArray(content.roles)) {
        for (const role of content.roles) {
            if (typeof role?.id !== "string" || typeof role?.name !== "string") continue;
            const name = role.name.trim();
            if (!role.id || !name || seen.has(role.id)) continue;
            seen.add(role.id);
            roles.push({ id: role.id, name });
        }
    }

    const assignments: Record<string, string> = {};
    if (content.assignments && typeof content.assignments === "object") {
        for (const [userId, roleId] of Object.entries(content.assignments)) {
            if (typeof roleId === "string" && seen.has(roleId)) assignments[userId] = roleId;
        }
    }
    return { roles, assignments };
}

/** The role of a member, if they have one. */
export function getMemberRole(content: MemberRolesContent, userId: string): MemberRole | undefined {
    const roleId = content.assignments[userId];
    return roleId === undefined ? undefined : content.roles.find((role) => role.id === roleId);
}

/** Whether the current user may change the roles held by the given room. */
export function canEditMemberRoles(client: MatrixClient, rolesRoom: Room): boolean {
    return rolesRoom.currentState.mayClientSendStateEvent(MEMBER_ROLES_EVENT_TYPE, client);
}

async function writeMemberRoles(client: MatrixClient, rolesRoom: Room, content: MemberRolesContent): Promise<void> {
    // The event type is not part of the SDK's typed state events
    await client.sendStateEvent(rolesRoom.roomId, MEMBER_ROLES_EVENT_TYPE as any, { ...content }, "");
}

/** Gives a member a role, or takes their role away when `roleId` is null. */
export async function setMemberRole(
    client: MatrixClient,
    rolesRoom: Room,
    userId: string,
    roleId: string | null,
): Promise<void> {
    const current = readMemberRoles(rolesRoom);
    const assignments = { ...current.assignments };
    if (roleId === null) {
        delete assignments[userId];
    } else {
        if (!current.roles.some((role) => role.id === roleId)) throw new Error(`Unknown member role ${roleId}`);
        assignments[userId] = roleId;
    }
    await writeMemberRoles(client, rolesRoom, { roles: current.roles, assignments });
}

/**
 * Replaces the list of roles. Members whose role was removed are left without a role.
 */
export async function setMemberRoleDefinitions(
    client: MatrixClient,
    rolesRoom: Room,
    roles: MemberRole[],
): Promise<void> {
    const current = readMemberRoles(rolesRoom);
    const ids = new Set(roles.map((role) => role.id));
    const assignments = Object.fromEntries(Object.entries(current.assignments).filter(([, roleId]) => ids.has(roleId)));
    await writeMemberRoles(client, rolesRoom, { roles, assignments });
}

/** A new, unique role identifier. */
export function newMemberRoleId(): string {
    return `role_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** A group of members sharing a role, for the member list. */
export interface MemberRoleGroup<T> {
    /** The role, or undefined for the members without one */
    role?: MemberRole;
    members: T[];
}

/**
 * Splits members into groups by role, in the order of the roles, followed by the members without a
 * role. Empty groups are left out and the order of members inside a group is kept.
 */
export function groupMembersByRole<T>(
    members: T[],
    getUserId: (member: T) => string,
    content: MemberRolesContent,
): MemberRoleGroup<T>[] {
    const byRole = new Map<string, T[]>();
    const withoutRole: T[] = [];
    for (const member of members) {
        const role = getMemberRole(content, getUserId(member));
        if (!role) {
            withoutRole.push(member);
            continue;
        }
        const group = byRole.get(role.id);
        if (group) group.push(member);
        else byRole.set(role.id, [member]);
    }

    const groups: MemberRoleGroup<T>[] = [];
    for (const role of content.roles) {
        const group = byRole.get(role.id);
        if (group) groups.push({ role, members: group });
    }
    if (withoutRole.length > 0) groups.push({ members: withoutRole });
    return groups;
}
