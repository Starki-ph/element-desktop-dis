/*
 * Copyright 2026 element-dis contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import React, { type ChangeEvent, useState } from "react";
import { type Room, type RoomMember } from "matrix-js-sdk/src/matrix";

import { _t } from "../../../../languageHandler";
import { useMatrixClientContext } from "../../../../contexts/MatrixClientContext";
import { useMemberRoles } from "../../../../hooks/useMemberRoles";
import { getMemberRole, setMemberRole } from "../../../../utils/memberRoles";
import Field from "../../elements/Field";
import Modal from "../../../../Modal";
import ErrorDialog from "../../dialogs/ErrorDialog";

const NO_ROLE = "";

/**
 * The member role of a person in a space or room: a picker for those who may assign roles, the role's
 * name for everyone else. Nothing is shown while no roles are defined.
 */
export const UserInfoMemberRole: React.FC<{ room: Room; member: RoomMember }> = ({ room, member }) => {
    const client = useMatrixClientContext();
    const { rolesRoom, content, canEdit } = useMemberRoles(room);
    const [isSaving, setIsSaving] = useState(false);

    if (content.roles.length === 0) return null;
    const role = getMemberRole(content, member.userId);

    if (!canEdit) {
        if (!role) return null;
        return (
            <div className="mx_UserInfo_profileField">
                <div className="mx_UserInfo_roleDescription">{role.name}</div>
            </div>
        );
    }

    const onChange = async (ev: ChangeEvent<HTMLSelectElement>): Promise<void> => {
        const roleId = ev.target.value === NO_ROLE ? null : ev.target.value;
        setIsSaving(true);
        try {
            await setMemberRole(client, rolesRoom, member.userId, roleId);
        } catch (e) {
            Modal.createDialog(ErrorDialog, {
                title: _t("user_info|member_role_error_title"),
                description: e instanceof Error ? e.message : String(e),
            });
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="mx_UserInfo_profileField">
            <Field
                element="select"
                label={_t("user_info|member_role")}
                value={role?.id ?? NO_ROLE}
                disabled={isSaving}
                onChange={onChange}
            >
                <option value={NO_ROLE}>{_t("user_info|member_role_none")}</option>
                {content.roles.map((r) => (
                    <option key={r.id} value={r.id}>
                        {r.name}
                    </option>
                ))}
            </Field>
        </div>
    );
};
