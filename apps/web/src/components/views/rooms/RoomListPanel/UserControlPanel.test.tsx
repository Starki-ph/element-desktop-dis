/*
 * Copyright 2026 element-dis contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

// @vitest-environment happy-dom

import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";
import React from "react";
import { TypedEventEmitter } from "matrix-js-sdk/src/matrix";
import { act, render, screen, waitFor } from "test-utils-rtl";
import { clientAndSDKContextRenderOptions, createTestClient, TestSDKContext } from "test-utils";
import userEvent from "@testing-library/user-event";

import { UserControlPanel } from "./UserControlPanel";
import SettingsStore from "../../../../settings/SettingsStore";
import { SettingLevel } from "../../../../settings/SettingLevel";
import PlatformPeg from "../../../../PlatformPeg";
import type BasePlatform from "../../../../BasePlatform";
import { CallStore } from "../../../../stores/CallStore";
import { CallEvent, ElementCall } from "../../../../models/Call";
import MediaDeviceHandler, { MediaDeviceKindEnum } from "../../../../MediaDeviceHandler";
import dis from "../../../../dispatcher/dispatcher";
import { Action } from "../../../../dispatcher/actions";
import { UserTab } from "../../dialogs/UserTab";

describe("<UserControlPanel />", () => {
    const client = createTestClient();
    const sdkContext = new TestSDKContext();
    sdkContext._client = client;

    let platform: { supportsAudioMuting: () => boolean; setAudioMuted: ReturnType<typeof vi.fn> };

    function renderPanel() {
        return render(<UserControlPanel />, clientAndSDKContextRenderOptions(client, sdkContext));
    }

    /** A connected Element Call that reports the given mute state */
    function mockConnectedCall(audioEnabled: boolean) {
        const call = Object.assign(Object.create(ElementCall.prototype), new TypedEventEmitter(), {
            deviceMute: { audio_enabled: audioEnabled, video_enabled: true },
            setMicrophoneEnabled: vi.fn(async () => {}),
        }) as ElementCall;
        vi.spyOn(CallStore.instance, "connectedCalls", "get").mockReturnValue(new Set([call]));
        return call;
    }

    beforeEach(async () => {
        await SettingsStore.setValue("elementCallDeviceMute", null, SettingLevel.DEVICE, null);
        await SettingsStore.setValue("audioDeafened", null, SettingLevel.DEVICE, false);
        platform = { supportsAudioMuting: () => true, setAudioMuted: vi.fn() };
        vi.spyOn(PlatformPeg, "get").mockReturnValue(platform as unknown as BasePlatform);
        vi.spyOn(dis, "dispatch").mockImplementation(() => {});
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("shows the user and their status", () => {
        renderPanel();
        expect(screen.getByRole("group", { name: "User controls" })).toBeInTheDocument();
        expect(screen.getByText("Online")).toBeInTheDocument();
    });

    it("sets the status picked from the menu", async () => {
        const setValue = vi.spyOn(SettingsStore, "setValue");
        renderPanel();
        await userEvent.click(screen.getByRole("button", { name: "Set status" }));
        await userEvent.click(await screen.findByRole("menuitem", { name: "Do not disturb" }));
        expect(setValue).toHaveBeenCalledWith("presenceOverride", null, SettingLevel.ACCOUNT, "busy");
    });

    it("shows the status picked by hand", () => {
        const getValue = SettingsStore.getValue.bind(SettingsStore);
        vi.spyOn(SettingsStore, "getValue").mockImplementation(((name: string, ...args: unknown[]) =>
            name === "presenceOverride" ? "offline" : (getValue as any)(name, ...args)) as any);
        renderPanel();
        expect(screen.getByText("Invisible")).toBeInTheDocument();
    });

    it("turns the microphone off for the next call when not in one", async () => {
        renderPanel();
        await userEvent.click(screen.getByRole("button", { name: "Mute microphone" }));
        expect(SettingsStore.getValue("elementCallDeviceMute")).toEqual({ audio_enabled: false, video_enabled: true });
        expect(await screen.findByRole("button", { name: "Unmute microphone" })).toBeInTheDocument();
    });

    it("turns the microphone off in the call the user is in, and follows changes made in the call", async () => {
        const call = mockConnectedCall(true);
        renderPanel();
        await userEvent.click(screen.getByRole("button", { name: "Mute microphone" }));
        expect(call.setMicrophoneEnabled).toHaveBeenCalledWith(false);

        // The user turns it back on in Element Call itself
        act(() => {
            call.deviceMute = { audio_enabled: true, video_enabled: true };
            call.emit(CallEvent.DeviceMute, call.deviceMute);
        });
        await userEvent.click(await screen.findByRole("button", { name: "Mute microphone" }));
        expect(call.setMicrophoneEnabled).toHaveBeenLastCalledWith(false);
    });

    it("turns off all sound and the microphone, and turns both back on", async () => {
        const call = mockConnectedCall(true);
        renderPanel();

        await userEvent.click(screen.getByRole("button", { name: "Turn off all sound" }));
        await waitFor(() => expect(platform.setAudioMuted).toHaveBeenLastCalledWith(true));
        expect(call.setMicrophoneEnabled).toHaveBeenCalledWith(false);

        await userEvent.click(await screen.findByRole("button", { name: "Turn sound back on" }));
        await waitFor(() => expect(platform.setAudioMuted).toHaveBeenLastCalledWith(false));
        expect(call.setMicrophoneEnabled).toHaveBeenLastCalledWith(true);
    });

    it("brings the sound back when the microphone is turned on", async () => {
        await SettingsStore.setValue("audioDeafened", null, SettingLevel.DEVICE, true);
        await SettingsStore.setValue("elementCallDeviceMute", null, SettingLevel.DEVICE, {
            audio_enabled: false,
            video_enabled: true,
        });
        renderPanel();
        await userEvent.click(screen.getByRole("button", { name: "Unmute microphone" }));
        await waitFor(() => expect(SettingsStore.getValue("audioDeafened")).toBe(false));
    });

    it("offers no sound button where the app cannot turn its sound off", () => {
        platform.supportsAudioMuting = () => false;
        renderPanel();
        expect(screen.queryByRole("button", { name: "Turn off all sound" })).toBeNull();
    });

    it("picks the microphone from the device menu", async () => {
        const device = { deviceId: "mic-2", label: "USB microphone", kind: "audioinput" } as MediaDeviceInfo;
        vi.spyOn(MediaDeviceHandler, "getDevices").mockResolvedValue({
            [MediaDeviceKindEnum.AudioInput]: [device],
            [MediaDeviceKindEnum.AudioOutput]: [],
            [MediaDeviceKindEnum.VideoInput]: [],
        });
        const setDevice = vi.spyOn(MediaDeviceHandler.instance, "setDevice").mockResolvedValue();
        renderPanel();
        await userEvent.click(screen.getByRole("button", { name: "Microphone options" }));
        await userEvent.click(await screen.findByRole("menuitem", { name: "USB microphone" }));
        expect(setDevice).toHaveBeenCalledWith("mic-2", MediaDeviceKindEnum.AudioInput);
    });

    it("opens the settings", async () => {
        renderPanel();
        await userEvent.click(screen.getByRole("button", { name: "User settings" }));
        expect(dis.dispatch).toHaveBeenCalledWith({ action: Action.ViewUserSettings, initialTabId: undefined });

        await userEvent.click(screen.getByRole("button", { name: "Microphone options" }));
        await userEvent.click(await screen.findByRole("menuitem", { name: "Voice & video settings" }));
        expect(dis.dispatch).toHaveBeenCalledWith({ action: Action.ViewUserSettings, initialTabId: UserTab.Voice });
    });
});
