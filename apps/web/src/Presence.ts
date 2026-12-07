/*
Copyright 2024 New Vector Ltd.
Copyright 2019 The Matrix.org Foundation C.I.C.
Copyright 2018 New Vector Ltd
Copyright 2015, 2016 OpenMarket Ltd

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { logger } from "matrix-js-sdk/src/logger";
import { SetPresence } from "matrix-js-sdk/src/matrix";

import { MatrixClientPeg } from "./MatrixClientPeg";
import dis from "./dispatcher/dispatcher";
import Timer from "./utils/Timer";
import { type ActionPayload } from "./dispatcher/payloads";
import { Action } from "./dispatcher/actions.ts";
import SettingsStore from "./settings/SettingsStore";
import { UnstableValue } from "matrix-js-sdk/src/NamespacedValue";

// Time in ms after that a user is considered as unavailable/away
const UNAVAILABLE_TIME_MS = 3 * 60 * 1000; // 3 mins

// The same value as in PresenceLabel, which is a component this module should not pull in
const BUSY_PRESENCE_NAME = new UnstableValue("busy", "org.matrix.msc3026.busy");

/**
 * The status the user picked by hand. "online" means no override: the status then follows the user's
 * activity (online, or away after a while without activity). The others hold until the user changes them:
 * away, do not disturb (the unstable "busy" presence, MSC3026) and invisible (shown to others as offline).
 */
export type PresenceOverride = "online" | "unavailable" | "busy" | "offline";

const PRESENCE_OVERRIDES: PresenceOverride[] = ["online", "unavailable", "busy", "offline"];

/** The status the user picked by hand, see {@link PresenceOverride}. */
export function getPresenceOverride(): PresenceOverride {
    const value = SettingsStore.getValue("presenceOverride");
    return PRESENCE_OVERRIDES.includes(value as PresenceOverride) ? (value as PresenceOverride) : "online";
}

class Presence {
    private unavailableTimer?: Timer;
    private dispatcherRef?: string;
    private overrideWatcherRef?: string;
    /** The state worked out from the user's activity */
    private state?: SetPresence;
    /** What was last sent to the homeserver: the activity state or the user's override */
    private sentState?: string;

    /**
     * Start listening the user activity to evaluate his presence state.
     * Any state change will be sent to the homeserver.
     */
    public async start(): Promise<void> {
        this.unavailableTimer = new Timer(UNAVAILABLE_TIME_MS);
        // the user_activity_start action starts the timer
        this.dispatcherRef = dis.register(this.onAction);
        this.overrideWatcherRef = SettingsStore.watchSetting("presenceOverride", null, () => {
            void this.apply(true);
        });
        if (getPresenceOverride() !== "online") void this.apply(true);
        while (this.unavailableTimer) {
            try {
                await this.unavailableTimer.finished();
                await this.setState(SetPresence.Unavailable);
            } catch {
                /* aborted, stop got called */
            }
        }
    }

    /**
     * Stop tracking user activity
     */
    public stop(): void {
        dis.unregister(this.dispatcherRef);
        this.dispatcherRef = undefined;
        if (this.overrideWatcherRef) SettingsStore.unwatchSetting(this.overrideWatcherRef);
        this.overrideWatcherRef = undefined;
        this.unavailableTimer?.abort();
        this.unavailableTimer = undefined;
        this.sentState = undefined;
    }

    /**
     * Get the current presence state.
     * @returns {string} the presence state (see PRESENCE enum)
     */
    public getState(): SetPresence | null {
        return this.state ?? null;
    }

    private onAction = (payload: ActionPayload): void => {
        if (payload.action === Action.UserActivity) {
            void this.setState(SetPresence.Online);
            this.unavailableTimer?.restart();
        }
    };

    /**
     * Set the presence state.
     * If the state has changed, the homeserver will be notified.
     * @param {string} newState the new presence state (see PRESENCE enum)
     */
    private async setState(newState: SetPresence): Promise<void> {
        if (newState === this.state) {
            return;
        }

        const oldState = this.state;
        this.state = newState;
        if (!(await this.apply(false))) this.state = oldState;
    }

    /**
     * Sends the state the user should appear in, the override they picked or else the one worked out from
     * their activity, if it differs from what was last sent.
     * @param immediate whether to set the presence right away rather than with the next sync, as when the
     *     user picks a status
     * @returns false if the homeserver could not be told
     */
    private async apply(immediate: boolean): Promise<boolean> {
        const override = getPresenceOverride();
        // A user picking a status is active, even before any activity was seen
        const activityState = this.state ?? (immediate ? SetPresence.Online : undefined);
        const target = override === "online" ? activityState : override;
        if (target === undefined || target === this.sentState) return true;

        const client = MatrixClientPeg.safeGet();
        if (client.isGuest()) {
            return true; // don't try to set presence when a guest; it won't work.
        }

        try {
            if (target === "busy") {
                // Syncing as online keeps a busy presence on homeservers that support it
                await client.setSyncPresence(SetPresence.Online);
                try {
                    // The unstable name: homeservers implement the presence under MSC3026
                    await client.setPresence({ presence: BUSY_PRESENCE_NAME.name as SetPresence });
                } catch (err) {
                    logger.warn("Presence: the homeserver does not accept busy, showing away instead", err);
                    await client.setSyncPresence(SetPresence.Unavailable);
                    await client.setPresence({ presence: SetPresence.Unavailable });
                }
            } else {
                await client.setSyncPresence(target as SetPresence);
                if (immediate) await client.setPresence({ presence: target });
            }
            this.sentState = target;
            logger.debug("Presence:", target);
            return true;
        } catch (err) {
            logger.error("Failed to set presence:", err);
            return false;
        }
    }
}

export default new Presence();
