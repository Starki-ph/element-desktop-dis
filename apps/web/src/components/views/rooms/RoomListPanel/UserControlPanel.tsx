/*
 * Copyright 2026 element-dis contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import React, { type JSX, useCallback, useEffect, useRef, useState } from "react";
import { type User, UserEvent } from "matrix-js-sdk/src/matrix";
import { Menu, MenuItem } from "@vector-im/compound-web";
import MicOnIcon from "@vector-im/compound-design-tokens/assets/web/icons/mic-on-solid";
import MicOffIcon from "@vector-im/compound-design-tokens/assets/web/icons/mic-off-solid";
import HeadphonesIcon from "@vector-im/compound-design-tokens/assets/web/icons/headphones-solid";
import HeadphonesOffIcon from "@vector-im/compound-design-tokens/assets/web/icons/headphones-off-solid";
import SettingsIcon from "@vector-im/compound-design-tokens/assets/web/icons/settings-solid";
import ChevronDownIcon from "@vector-im/compound-design-tokens/assets/web/icons/chevron-down";
import CheckIcon from "@vector-im/compound-design-tokens/assets/web/icons/check";
import PresenceSolidIcon from "@vector-im/compound-design-tokens/assets/web/icons/presence-solid-8x8";
import PresenceOutlineIcon from "@vector-im/compound-design-tokens/assets/web/icons/presence-outline-8x8";
import PresenceStrikethroughIcon from "@vector-im/compound-design-tokens/assets/web/icons/presence-strikethrough-8x8";
import classNames from "classnames";

import { _t } from "../../../../languageHandler";
import { useMatrixClientContext } from "../../../../contexts/MatrixClientContext";
import { OwnProfileStore } from "../../../../stores/OwnProfileStore";
import { UPDATE_EVENT } from "../../../../stores/AsyncStore";
import { useEventEmitter, useEventEmitterState, useTypedEventEmitterState } from "../../../../hooks/useEventEmitter";
import { useSettingValue } from "../../../../hooks/useSettings";
import SettingsStore from "../../../../settings/SettingsStore";
import { SettingLevel } from "../../../../settings/SettingLevel";
import { CallStore, CallStoreEvent } from "../../../../stores/CallStore";
import { CallEvent, ElementCall } from "../../../../models/Call";
import MediaDeviceHandler, { MediaDeviceKindEnum } from "../../../../MediaDeviceHandler";
import PlatformPeg from "../../../../PlatformPeg";
import dis from "../../../../dispatcher/dispatcher";
import { Action } from "../../../../dispatcher/actions";
import { UserTab } from "../../dialogs/UserTab";
import { isPresenceEnabled } from "../../../../utils/presence";
import { getPresenceOverride, type PresenceOverride } from "../../../../Presence";
import { getPresenceFromUser, Presence } from "../../avatars/WithPresenceIndicator";
import BaseAvatar from "../../avatars/BaseAvatar";
import AccessibleButton from "../../elements/AccessibleButton";

/** The status picked from the menu, and the presence state its dot is drawn with. */
const STATUSES: { override: PresenceOverride; presence: Presence; label: () => string }[] = [
    { override: "online", presence: Presence.Online, label: () => _t("user_panel|status_online") },
    { override: "unavailable", presence: Presence.Away, label: () => _t("user_panel|status_away") },
    { override: "busy", presence: Presence.Busy, label: () => _t("user_panel|status_dnd") },
    { override: "offline", presence: Presence.Offline, label: () => _t("user_panel|status_invisible") },
];

/**
 * A presence dot drawn like the member list's, but without its tooltip: the dot sits inside a button or a
 * menu item whose label already names the status.
 */
function StatusDot({ presence, size }: { presence: Presence; size: number }): JSX.Element {
    let icon: JSX.Element;
    const props = { width: `${size}px`, height: `${size}px`, "aria-hidden": true };
    switch (presence) {
        case Presence.Online:
            icon = <PresenceSolidIcon {...props} className="mx_PresenceIconView_online" />;
            break;
        case Presence.Away:
            icon = <PresenceSolidIcon {...props} className="mx_PresenceIconView_unavailable" />;
            break;
        case Presence.Busy:
            icon = <PresenceStrikethroughIcon {...props} className="mx_PresenceIconView_dnd" />;
            break;
        default:
            icon = <PresenceOutlineIcon {...props} className="mx_PresenceIconView_offline" />;
    }
    return <span className="mx_PresenceIconView">{icon}</span>;
}

/** The Element Call the user is connected to, if any. */
function useConnectedElementCall(): ElementCall | null {
    return useEventEmitterState(CallStore.instance, CallStoreEvent.ConnectedCalls, () => {
        for (const call of CallStore.instance.connectedCalls) {
            if (call instanceof ElementCall) return call;
        }
        return null;
    });
}

/** Whether the microphone is on: in the call the user is in, or else for the next call they join. */
function useMicrophoneEnabled(call: ElementCall | null): boolean {
    const saved = useSettingValue("elementCallDeviceMute");
    const callMute = useTypedEventEmitterState(call ?? undefined, CallEvent.DeviceMute, () => call?.deviceMute ?? null);
    return (callMute ?? saved)?.audio_enabled ?? true;
}

/** Turns the microphone on or off, for the call the user is in and for the calls they join next. */
function setMicrophoneEnabled(call: ElementCall | null, enabled: boolean): void {
    const saved = SettingsStore.getValue("elementCallDeviceMute");
    SettingsStore.setValue("elementCallDeviceMute", null, SettingLevel.DEVICE, {
        audio_enabled: enabled,
        video_enabled: saved?.video_enabled ?? true,
    }).catch(() => {});
    call?.setMicrophoneEnabled(enabled).catch(() => {});
}

function openSettings(tab?: UserTab): void {
    dis.dispatch({ action: Action.ViewUserSettings, initialTabId: tab });
}

/** The status the user appears in: the one they picked, or else the one the homeserver reports. */
function useShownPresence(): Presence {
    const client = useMatrixClientContext();
    const override = useSettingValue("presenceOverride") as PresenceOverride;
    const [reported, setReported] = useState(() => getPresenceFromUser(client.getUser(client.getSafeUserId())));
    useEventEmitter(client, UserEvent.Presence, (_event: unknown, changed: User) => {
        if (changed?.userId === client.getSafeUserId()) setReported(getPresenceFromUser(changed));
    });

    const status = STATUSES.find((s) => s.override === override);
    if (status && override !== "online") return status.presence;
    // Following activity, the user is online or away. A fresh session may report anything else (offline,
    // or nothing) until the first sync with presence comes back.
    return reported === Presence.Away ? Presence.Away : Presence.Online;
}

interface DeviceMenuProps {
    kind: MediaDeviceKindEnum.AudioInput | MediaDeviceKindEnum.AudioOutput;
    label: string;
}

/** The arrow next to the microphone and headphones buttons: picks the device to use. */
function DeviceMenu({ kind, label }: DeviceMenuProps): JSX.Element {
    const [open, setOpen] = useState(false);
    const [devices, setDevices] = useState<MediaDeviceInfo[] | null>(null);
    const [selected, setSelected] = useState<string>("");

    useEffect(() => {
        if (!open) return;
        let cancelled = false;
        void MediaDeviceHandler.getDevices().then((all) => {
            if (cancelled) return;
            setDevices(all?.[kind] ?? []);
            setSelected(
                kind === MediaDeviceKindEnum.AudioInput
                    ? MediaDeviceHandler.getAudioInput()
                    : MediaDeviceHandler.getAudioOutput(),
            );
        });
        return () => {
            cancelled = true;
        };
    }, [open, kind]);

    const trigger = (
        <AccessibleButton className="mx_UserControlPanel_deviceMenuButton" title={label} onClick={null}>
            <ChevronDownIcon width="16px" height="16px" />
        </AccessibleButton>
    );

    return (
        <Menu trigger={trigger} title={label} showTitle={false} open={open} onOpenChange={setOpen} side="top">
            {devices?.length === 0 && <MenuItem as="div" label={_t("user_panel|no_devices")} onSelect={null} disabled />}
            {devices?.map((device, i) => (
                <MenuItem
                    key={device.deviceId || i}
                    as="div"
                    label={device.label || _t("user_panel|unnamed_device", { number: i + 1 })}
                    Icon={device.deviceId === selected ? <CheckIcon width="24px" height="24px" /> : undefined}
                    onSelect={() => {
                        void MediaDeviceHandler.instance.setDevice(device.deviceId, kind);
                    }}
                />
            ))}
            <MenuItem
                as="div"
                Icon={<SettingsIcon width="24px" height="24px" />}
                label={_t("user_panel|voice_settings")}
                onSelect={() => openSettings(UserTab.Voice)}
            />
        </Menu>
    );
}

/**
 * The panel at the bottom of the room list with the user's own avatar, name and status, and quick controls:
 * the microphone, all sound of the app, and the settings.
 */
export function UserControlPanel(): JSX.Element {
    const client = useMatrixClientContext();
    const userId = client.getSafeUserId();
    const displayName = useEventEmitterState(OwnProfileStore.instance, UPDATE_EVENT, () => OwnProfileStore.instance.displayName);
    const avatarUrl = useEventEmitterState(OwnProfileStore.instance, UPDATE_EVENT, () =>
        OwnProfileStore.instance.getHttpAvatarUrl(64),
    );
    const presenceEnabled = isPresenceEnabled(client);
    const shownPresence = useShownPresence();
    const [statusMenuOpen, setStatusMenuOpen] = useState(false);

    const call = useConnectedElementCall();
    const microphoneEnabled = useMicrophoneEnabled(call);

    const platform = PlatformPeg.get();
    const canDeafen = platform?.supportsAudioMuting() ?? false;
    const deafened = useSettingValue("audioDeafened") && canDeafen;
    // Whether the microphone was on when the user deafened, to turn it back on with the sound
    const microphoneBeforeDeafen = useRef<boolean | null>(null);

    useEffect(() => {
        if (canDeafen) platform?.setAudioMuted(deafened);
    }, [platform, canDeafen, deafened]);

    const setDeafened = useCallback((value: boolean) => {
        SettingsStore.setValue("audioDeafened", null, SettingLevel.DEVICE, value).catch(() => {});
    }, []);

    const onToggleMicrophone = useCallback(() => {
        const enable = !microphoneEnabled;
        setMicrophoneEnabled(call, enable);
        // Speaking while hearing nothing makes no sense: turning the microphone on brings the sound back
        if (enable && deafened) {
            microphoneBeforeDeafen.current = null;
            setDeafened(false);
        }
    }, [call, microphoneEnabled, deafened, setDeafened]);

    const onToggleDeafen = useCallback(() => {
        if (deafened) {
            setDeafened(false);
            if (microphoneBeforeDeafen.current) setMicrophoneEnabled(call, true);
            microphoneBeforeDeafen.current = null;
        } else {
            microphoneBeforeDeafen.current = microphoneEnabled;
            if (microphoneEnabled) setMicrophoneEnabled(call, false);
            setDeafened(true);
        }
    }, [call, deafened, microphoneEnabled, setDeafened]);

    const onSelectStatus = useCallback((override: PresenceOverride) => {
        if (override === getPresenceOverride()) return;
        SettingsStore.setValue("presenceOverride", null, SettingLevel.ACCOUNT, override).catch(() => {});
    }, []);

    const name = displayName || userId;
    const shownStatus = (STATUSES.find((s) => s.presence === shownPresence) ?? STATUSES[0]).label();

    const identity = (
        <AccessibleButton
            className="mx_UserControlPanel_identity"
            title={presenceEnabled ? _t("user_panel|set_status") : undefined}
            disableTooltip={!presenceEnabled}
            onClick={presenceEnabled ? null : () => openSettings()}
        >
            <span className="mx_WithPresenceIndicator mx_UserControlPanel_avatar">
                <BaseAvatar name={name} idName={userId} url={avatarUrl ?? undefined} size="32px" />
                {presenceEnabled && (
                    <span className="mx_WithPresenceIndicator_icon">
                        <StatusDot presence={shownPresence} size={8} />
                    </span>
                )}
            </span>
            <span className="mx_UserControlPanel_names">
                <span className="mx_UserControlPanel_name">{name}</span>
                <span className="mx_UserControlPanel_status">{presenceEnabled ? shownStatus : userId}</span>
            </span>
        </AccessibleButton>
    );

    return (
        <div className="mx_UserControlPanel" role="group" aria-label={_t("user_panel|title")}>
            {presenceEnabled ? (
                <Menu
                    trigger={identity}
                    title={_t("user_panel|set_status")}
                    showTitle={false}
                    open={statusMenuOpen}
                    onOpenChange={setStatusMenuOpen}
                    side="top"
                    align="start"
                >
                    {STATUSES.map((status) => (
                        <MenuItem
                            key={status.override}
                            as="div"
                            Icon={
                                <span className="mx_UserControlPanel_statusIcon">
                                    <StatusDot presence={status.presence} size={12} />
                                </span>
                            }
                            label={status.label()}
                            onSelect={() => onSelectStatus(status.override)}
                        />
                    ))}
                </Menu>
            ) : (
                identity
            )}

            <div className="mx_UserControlPanel_controls">
                <div className="mx_UserControlPanel_control">
                    <AccessibleButton
                        className={classNames("mx_UserControlPanel_button", {
                            mx_UserControlPanel_button_off: !microphoneEnabled,
                        })}
                        title={
                            microphoneEnabled ? _t("user_panel|mute_microphone") : _t("user_panel|unmute_microphone")
                        }
                        aria-pressed={!microphoneEnabled}
                        onClick={onToggleMicrophone}
                    >
                        {microphoneEnabled ? (
                            <MicOnIcon width="20px" height="20px" />
                        ) : (
                            <MicOffIcon width="20px" height="20px" />
                        )}
                    </AccessibleButton>
                    <DeviceMenu kind={MediaDeviceKindEnum.AudioInput} label={_t("user_panel|microphone_options")} />
                </div>

                {canDeafen && (
                    <div className="mx_UserControlPanel_control">
                        <AccessibleButton
                            className={classNames("mx_UserControlPanel_button", {
                                mx_UserControlPanel_button_off: deafened,
                            })}
                            title={deafened ? _t("user_panel|undeafen") : _t("user_panel|deafen")}
                            aria-pressed={deafened}
                            onClick={onToggleDeafen}
                        >
                            {deafened ? (
                                <HeadphonesOffIcon width="20px" height="20px" />
                            ) : (
                                <HeadphonesIcon width="20px" height="20px" />
                            )}
                        </AccessibleButton>
                        <DeviceMenu kind={MediaDeviceKindEnum.AudioOutput} label={_t("user_panel|output_options")} />
                    </div>
                )}

                <AccessibleButton
                    className="mx_UserControlPanel_button"
                    title={_t("user_panel|settings")}
                    onClick={() => openSettings()}
                >
                    <SettingsIcon width="20px" height="20px" />
                </AccessibleButton>
            </div>
        </div>
    );
}
