/*
 * Copyright 2026 element-dis contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import { describe, it, expect } from "vitest";

import { Behaviours } from "./behaviours";
import { CollapseOnCallResizeBehaviour } from "./CollapseOnCallResizeBehaviour";
import { CollapseOnWindowResizeBehaviour } from "./CollapseOnWindowResizeBehaviour";

describe("Behaviours", () => {
    it("keeps the room list visible when joining a call", () => {
        expect(Behaviours).not.toContain(CollapseOnCallResizeBehaviour);
    });

    it("still collapses the left panel in narrow windows", () => {
        expect(Behaviours).toContain(CollapseOnWindowResizeBehaviour);
    });
});
