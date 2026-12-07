/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import React, { type JSX, memo } from "react";
import classNames from "classnames";
import { Avatar } from "@vector-im/compound-web";
import OnlineOrAwayIcon from "@vector-im/compound-design-tokens/assets/web/icons/presence-solid-8x8";
import OfflineIcon from "@vector-im/compound-design-tokens/assets/web/icons/presence-outline-8x8";
import BusyIcon from "@vector-im/compound-design-tokens/assets/web/icons/presence-strikethrough-8x8";

import { _t } from "../../../../core/i18n/i18n";
import { type CallParticipant, type CallParticipantPresence } from "./RoomListItemView";
import styles from "./RoomListItemCallParticipants.module.css";

/**
 * Props for {@link RoomListItemCallParticipants}.
 */
export interface RoomListItemCallParticipantsProps {
    /** The members connected to the call in the room */
    participants: CallParticipant[];
}

function getPresenceLabel(presence: CallParticipantPresence): string {
    switch (presence) {
        case "online":
            return _t("room_list|call_participants|presence_online");
        case "away":
            return _t("room_list|call_participants|presence_away");
        case "busy":
            return _t("room_list|call_participants|presence_busy");
        case "offline":
            return _t("room_list|call_participants|presence_offline");
    }
}

function PresenceDot({ presence }: { presence: CallParticipantPresence }): JSX.Element {
    let icon: JSX.Element;
    switch (presence) {
        case "busy":
            icon = <BusyIcon width="8px" height="8px" />;
            break;
        case "offline":
            icon = <OfflineIcon width="8px" height="8px" />;
            break;
        default:
            icon = <OnlineOrAwayIcon width="8px" height="8px" />;
    }

    return (
        <span
            className={classNames(styles.presence, styles[presence])}
            data-testid="call-participant-presence"
            data-presence={presence}
            title={getPresenceLabel(presence)}
        >
            {icon}
        </span>
    );
}

/**
 * The members connected to the call in a room, listed under the room like the members of a voice channel.
 * The list is decorative for assistive technologies: the room row names the participants in its label.
 */
export const RoomListItemCallParticipants = memo(function RoomListItemCallParticipants({
    participants,
}: RoomListItemCallParticipantsProps): JSX.Element {
    return (
        <ul className={styles.participants} aria-hidden={true} data-testid="call-participants">
            {participants.map((participant) => (
                <li key={participant.id} className={styles.participant} title={participant.id}>
                    <span className={styles.avatar}>
                        <Avatar id={participant.id} name={participant.name} src={participant.avatarUrl} size="20px" />
                        {participant.presence && <PresenceDot presence={participant.presence} />}
                    </span>
                    <span className={styles.name}>{participant.name}</span>
                </li>
            ))}
        </ul>
    );
});
