/*
 * Copyright 2026 element-dis contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

// @vitest-environment happy-dom

import { describe, it, expect, vi, afterEach } from "vitest";
import { type MatrixClient, MatrixEvent, type Room } from "matrix-js-sdk/src/matrix";

import {
    getMemberRole,
    getMemberRolesRoom,
    groupMembersByRole,
    MEMBER_ROLES_EVENT_TYPE,
    readMemberRoles,
    setMemberRole,
    setMemberRoleDefinitions,
} from "./memberRoles";
import { SDKContextClass } from "../contexts/SDKContextClass";

function mkRolesRoom(content?: object, roomId = "!space:example.org"): Room {
    const event = content
        ? new MatrixEvent({ type: MEMBER_ROLES_EVENT_TYPE, state_key: "", room_id: roomId, content })
        : undefined;
    return {
        roomId,
        isSpaceRoom: () => true,
        currentState: {
            getStateEvents: (type: string, stateKey: string) =>
                type === MEMBER_ROLES_EVENT_TYPE && stateKey === "" ? event : undefined,
        },
    } as unknown as Room;
}

const ROLES = {
    roles: [
        { id: "dev", name: "Developer" },
        { id: "analyst", name: "System analyst" },
    ],
    assignments: { "@alice:example.org": "dev", "@bob:example.org": "analyst" },
};

describe("memberRoles", () => {
    afterEach(() => vi.restoreAllMocks());

    describe("readMemberRoles", () => {
        it("reads the roles and assignments", () => {
            expect(readMemberRoles(mkRolesRoom(ROLES))).toEqual(ROLES);
        });

        it("returns no roles when the event is missing", () => {
            expect(readMemberRoles(mkRolesRoom())).toEqual({ roles: [], assignments: {} });
        });

        it("drops malformed and duplicate roles and assignments to unknown roles", () => {
            const content = readMemberRoles(
                mkRolesRoom({
                    roles: [
                        { id: "dev", name: " Developer " },
                        { id: "dev", name: "Again" },
                        { id: "x" },
                        null,
                        { id: "", name: "Empty id" },
                    ],
                    assignments: { "@alice:example.org": "dev", "@bob:example.org": "gone", "@carol:example.org": 3 },
                }),
            );
            expect(content).toEqual({
                roles: [{ id: "dev", name: "Developer" }],
                assignments: { "@alice:example.org": "dev" },
            });
        });
    });

    it("finds the role of a member", () => {
        const content = readMemberRoles(mkRolesRoom(ROLES));
        expect(getMemberRole(content, "@bob:example.org")?.name).toBe("System analyst");
        expect(getMemberRole(content, "@nobody:example.org")).toBeUndefined();
    });

    describe("groupMembersByRole", () => {
        it("groups members in the order of the roles and puts members without a role last", () => {
            const members = ["@carol:example.org", "@bob:example.org", "@alice:example.org", "@dave:example.org"];
            const groups = groupMembersByRole(members, (m) => m, readMemberRoles(mkRolesRoom(ROLES)));
            expect(groups).toEqual([
                { role: ROLES.roles[0], members: ["@alice:example.org"] },
                { role: ROLES.roles[1], members: ["@bob:example.org"] },
                { members: ["@carol:example.org", "@dave:example.org"] },
            ]);
        });

        it("leaves out empty groups", () => {
            const groups = groupMembersByRole(["@alice:example.org"], (m) => m, readMemberRoles(mkRolesRoom(ROLES)));
            expect(groups).toEqual([{ role: ROLES.roles[0], members: ["@alice:example.org"] }]);
        });
    });

    describe("writing", () => {
        const mkClient = () => ({ sendStateEvent: vi.fn().mockResolvedValue({}) }) as unknown as MatrixClient;

        it("assigns a role", async () => {
            const client = mkClient();
            await setMemberRole(client, mkRolesRoom(ROLES), "@carol:example.org", "analyst");
            expect(client.sendStateEvent).toHaveBeenCalledWith(
                "!space:example.org",
                MEMBER_ROLES_EVENT_TYPE,
                { roles: ROLES.roles, assignments: { ...ROLES.assignments, "@carol:example.org": "analyst" } },
                "",
            );
        });

        it("takes a role away", async () => {
            const client = mkClient();
            await setMemberRole(client, mkRolesRoom(ROLES), "@alice:example.org", null);
            expect(vi.mocked(client.sendStateEvent).mock.calls[0][2]).toEqual({
                roles: ROLES.roles,
                assignments: { "@bob:example.org": "analyst" },
            });
        });

        it("refuses unknown roles", async () => {
            const client = mkClient();
            await expect(setMemberRole(client, mkRolesRoom(ROLES), "@alice:example.org", "gone")).rejects.toThrow();
            expect(client.sendStateEvent).not.toHaveBeenCalled();
        });

        it("drops the assignments of removed roles", async () => {
            const client = mkClient();
            await setMemberRoleDefinitions(client, mkRolesRoom(ROLES), [ROLES.roles[1]]);
            expect(vi.mocked(client.sendStateEvent).mock.calls[0][2]).toEqual({
                roles: [ROLES.roles[1]],
                assignments: { "@bob:example.org": "analyst" },
            });
        });
    });

    describe("getMemberRolesRoom", () => {
        const client = { getRoom: vi.fn() } as unknown as MatrixClient;

        it("uses the space itself for a space", () => {
            const space = mkRolesRoom();
            expect(getMemberRolesRoom(client, space)).toBe(space);
        });

        it("uses the canonical parent space for a room in a space", () => {
            const space = mkRolesRoom();
            const room = { roomId: "!room:example.org", isSpaceRoom: () => false } as unknown as Room;
            vi.spyOn(SDKContextClass.instance.spaceStore, "getCanonicalParent").mockReturnValue(space);
            expect(getMemberRolesRoom(client, room)).toBe(space);
        });

        it("uses the room itself outside any space", () => {
            const room = { roomId: "!room:example.org", isSpaceRoom: () => false } as unknown as Room;
            vi.spyOn(SDKContextClass.instance.spaceStore, "getCanonicalParent").mockReturnValue(null);
            expect(getMemberRolesRoom(client, room)).toBe(room);
        });
    });
});
