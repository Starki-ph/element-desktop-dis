/*
 * Copyright 2026 element-dis contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import { useCallback, useMemo } from "react";
import { type Room, RoomStateEvent } from "matrix-js-sdk/src/matrix";

import { useMatrixClientContext } from "../contexts/MatrixClientContext";
import { useEventEmitterState } from "./useEventEmitter";
import { canEditMemberRoles, getMemberRolesRoom, type MemberRolesContent, readMemberRoles } from "../utils/memberRoles";

export interface MemberRolesState {
    /** The room holding the member roles that apply to the given room */
    rolesRoom: Room;
    /** The roles and their assignments, kept up to date */
    content: MemberRolesContent;
    /** Whether the current user may change them */
    canEdit: boolean;
}

/**
 * The member roles that apply to a room (its own, or those of its parent space), updated when they change.
 */
export function useMemberRoles(room: Room): MemberRolesState {
    const client = useMatrixClientContext();
    const rolesRoom = useMemo(() => getMemberRolesRoom(client, room), [client, room]);
    const read = useCallback(
        () => ({ content: readMemberRoles(rolesRoom), canEdit: canEditMemberRoles(client, rolesRoom) }),
        [client, rolesRoom],
    );
    const { content, canEdit } = useEventEmitterState(rolesRoom.currentState, RoomStateEvent.Update, read);
    return { rolesRoom, content, canEdit };
}
