/*
 * Copyright 2026 element-dis contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";
import { SetPresence } from "matrix-js-sdk/src/matrix";

import Presence from "./Presence";
import { MatrixClientPeg } from "./MatrixClientPeg";
import SettingsStore from "./settings/SettingsStore";
import dis from "./dispatcher/dispatcher";
import { Action } from "./dispatcher/actions";

describe("Presence", () => {
    let override: string;
    let onOverrideChange: (() => void) | undefined;
    const client = {
        isGuest: vi.fn(() => false),
        setSyncPresence: vi.fn(async () => {}),
        setPresence: vi.fn(async (_opts: { presence: string }) => {}),
    };

    /** Lets the presence updates started by an action or a setting change finish */
    const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

    beforeEach(() => {
        override = "online";
        onOverrideChange = undefined;
        vi.spyOn(MatrixClientPeg, "safeGet").mockReturnValue(client as any);
        const getValue = SettingsStore.getValue.bind(SettingsStore);
        vi.spyOn(SettingsStore, "getValue").mockImplementation(((name: string, ...args: unknown[]) =>
            name === "presenceOverride" ? override : (getValue as any)(name, ...args)) as any);
        vi.spyOn(SettingsStore, "watchSetting").mockImplementation(((name: string, _roomId: unknown, cb: () => void) => {
            if (name === "presenceOverride") onOverrideChange = cb;
            return "watcher";
        }) as any);
        vi.spyOn(SettingsStore, "unwatchSetting").mockImplementation(() => {});
        void Presence.start();
    });

    afterEach(() => {
        Presence.stop();
        vi.restoreAllMocks();
        client.setSyncPresence.mockClear();
        client.setPresence.mockClear();
        client.setPresence.mockImplementation(async (_opts: { presence: string }) => {});
    });

    it("follows the user's activity when no status was picked", async () => {
        dis.dispatch({ action: Action.UserActivity }, true);
        await settle();
        expect(client.setSyncPresence).toHaveBeenCalledWith(SetPresence.Online);
        expect(client.setPresence).not.toHaveBeenCalled();
    });

    it("appears offline right away when the user picks invisible, whatever their activity", async () => {
        override = "offline";
        onOverrideChange!();
        await settle();
        expect(client.setSyncPresence).toHaveBeenLastCalledWith(SetPresence.Offline);
        expect(client.setPresence).toHaveBeenLastCalledWith({ presence: "offline" });

        client.setSyncPresence.mockClear();
        dis.dispatch({ action: Action.UserActivity }, true);
        await settle();
        expect(client.setSyncPresence).not.toHaveBeenCalled();
    });

    it("goes back to following activity when the user picks online again", async () => {
        override = "unavailable";
        onOverrideChange!();
        await settle();
        dis.dispatch({ action: Action.UserActivity }, true);
        await settle();

        override = "online";
        onOverrideChange!();
        await settle();
        expect(client.setSyncPresence).toHaveBeenLastCalledWith(SetPresence.Online);
        expect(client.setPresence).toHaveBeenLastCalledWith({ presence: SetPresence.Online });
    });

    it("sets the busy presence for do not disturb, and shows away where the homeserver refuses it", async () => {
        override = "busy";
        onOverrideChange!();
        await settle();
        expect(client.setSyncPresence).toHaveBeenLastCalledWith(SetPresence.Online);
        expect(client.setPresence).toHaveBeenLastCalledWith({ presence: "org.matrix.msc3026.busy" });

        override = "online";
        onOverrideChange!();
        await settle();
        client.setPresence.mockImplementation(async ({ presence }: { presence: string }) => {
            if (presence !== SetPresence.Unavailable) throw new Error("M_INVALID_PARAM");
        });
        override = "busy";
        onOverrideChange!();
        await settle();
        expect(client.setSyncPresence).toHaveBeenLastCalledWith(SetPresence.Unavailable);
        expect(client.setPresence).toHaveBeenLastCalledWith({ presence: SetPresence.Unavailable });
    });
});
