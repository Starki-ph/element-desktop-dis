/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import { CollapseOnWindowResizeBehaviour } from "./CollapseOnWindowResizeBehaviour";
import type { BaseCollapseBehaviour } from "./BaseCollapseBehaviour";
import type { CollapseHandler } from "../CollapseHandler";
import type { CallStore } from "../../../../stores/CallStore";

/** A behaviour class, as AutoCollapse constructs it. */
export interface CollapseBehaviourClass {
    new (collapseHandler: CollapseHandler, callStore: CallStore): BaseCollapseBehaviour;
    shouldStartCollapsed(): boolean;
}

/**
 * The auto-collapse behaviours used by the app.
 *
 * CollapseOnCallResizeBehaviour is deliberately left out: joining a call keeps the room list of the
 * space visible instead of collapsing the left panel.
 */
export const Behaviours: CollapseBehaviourClass[] = [CollapseOnWindowResizeBehaviour];
