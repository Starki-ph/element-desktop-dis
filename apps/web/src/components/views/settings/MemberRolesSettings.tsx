/*
 * Copyright 2026 element-dis contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import React, { type FormEvent, useEffect, useState } from "react";
import { type Room } from "matrix-js-sdk/src/matrix";

import { _t } from "../../../languageHandler";
import { useMatrixClientContext } from "../../../contexts/MatrixClientContext";
import { useMemberRoles } from "../../../hooks/useMemberRoles";
import { type MemberRole, newMemberRoleId, setMemberRoleDefinitions } from "../../../utils/memberRoles";
import SettingsFieldset from "./SettingsFieldset";
import Field from "../elements/Field";
import AccessibleButton from "../elements/AccessibleButton";
import Modal from "../../../Modal";
import ErrorDialog from "../dialogs/ErrorDialog";

/** The name of a role, saved when the field loses focus. */
const RoleNameField: React.FC<{ name: string; disabled: boolean; onCommit: (name: string) => void }> = ({
    name,
    disabled,
    onCommit,
}) => {
    const [value, setValue] = useState(name);
    // Follow renames made elsewhere
    useEffect(() => setValue(name), [name]);
    return (
        <Field
            label={_t("room_settings|member_roles|role_name")}
            value={value}
            disabled={disabled}
            onChange={(ev: React.ChangeEvent<HTMLInputElement>) => setValue(ev.target.value)}
            onBlur={() => onCommit(value)}
        />
    );
};

/**
 * Lets admins define the member roles of a space (or of a room outside any space): add, rename,
 * reorder and remove them. The order is the order of the groups in the member list.
 */
export const MemberRolesSettings: React.FC<{ room: Room }> = ({ room }) => {
    const client = useMatrixClientContext();
    const { rolesRoom, content, canEdit } = useMemberRoles(room);
    const [newRoleName, setNewRoleName] = useState("");
    const [isSaving, setIsSaving] = useState(false);

    if (rolesRoom.roomId !== room.roomId) {
        // A room in a space shares the roles of the space
        return (
            <SettingsFieldset
                legend={_t("room_settings|member_roles|title")}
                description={_t("room_settings|member_roles|managed_in_space", { spaceName: rolesRoom.name })}
            />
        );
    }

    const save = async (roles: MemberRole[]): Promise<void> => {
        setIsSaving(true);
        try {
            await setMemberRoleDefinitions(client, rolesRoom, roles);
        } catch (e) {
            Modal.createDialog(ErrorDialog, {
                title: _t("room_settings|member_roles|error_title"),
                description: e instanceof Error ? e.message : String(e),
            });
        } finally {
            setIsSaving(false);
        }
    };

    const onAdd = async (ev: FormEvent): Promise<void> => {
        ev.preventDefault();
        const name = newRoleName.trim();
        if (!name) return;
        await save([...content.roles, { id: newMemberRoleId(), name }]);
        setNewRoleName("");
    };

    const move = (index: number, delta: number): Promise<void> => {
        const roles = [...content.roles];
        const [role] = roles.splice(index, 1);
        roles.splice(index + delta, 0, role);
        return save(roles);
    };

    const rename = (index: number, name: string): Promise<void> => {
        const trimmed = name.trim();
        if (!trimmed || trimmed === content.roles[index].name) return Promise.resolve();
        return save(content.roles.map((role, i) => (i === index ? { ...role, name: trimmed } : role)));
    };

    const remove = (index: number): Promise<void> => save(content.roles.filter((_, i) => i !== index));

    return (
        <SettingsFieldset
            legend={_t("room_settings|member_roles|title")}
            description={_t("room_settings|member_roles|description")}
        >
            {content.roles.length === 0 && <p>{_t("room_settings|member_roles|empty")}</p>}
            {content.roles.map((role, index) => (
                <div className="mx_MemberRolesSettings_role" key={role.id}>
                    {canEdit ? (
                        <RoleNameField
                            name={role.name}
                            disabled={isSaving}
                            onCommit={(name) => void rename(index, name)}
                        />
                    ) : (
                        <span>{role.name}</span>
                    )}
                    {canEdit && (
                        <>
                            <AccessibleButton
                                kind="link_sm"
                                disabled={isSaving || index === 0}
                                onClick={() => void move(index, -1)}
                                title={_t("room_settings|member_roles|move_up")}
                            >
                                ↑
                            </AccessibleButton>
                            <AccessibleButton
                                kind="link_sm"
                                disabled={isSaving || index === content.roles.length - 1}
                                onClick={() => void move(index, 1)}
                                title={_t("room_settings|member_roles|move_down")}
                            >
                                ↓
                            </AccessibleButton>
                            <AccessibleButton kind="danger_sm" disabled={isSaving} onClick={() => void remove(index)}>
                                {_t("action|remove")}
                            </AccessibleButton>
                        </>
                    )}
                </div>
            ))}
            {canEdit && (
                <form className="mx_MemberRolesSettings_add" onSubmit={onAdd}>
                    <Field
                        label={_t("room_settings|member_roles|new_role")}
                        value={newRoleName}
                        disabled={isSaving}
                        onChange={(ev: React.ChangeEvent<HTMLInputElement>) => setNewRoleName(ev.target.value)}
                    />
                    <AccessibleButton
                        kind="primary_sm"
                        element="button"
                        type="submit"
                        disabled={isSaving || !newRoleName.trim()}
                        onClick={null}
                    >
                        {_t("action|add")}
                    </AccessibleButton>
                </form>
            )}
        </SettingsFieldset>
    );
};
