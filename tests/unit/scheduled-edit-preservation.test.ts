import { describe, expect, it } from "vitest";
import { resolveScheduleUpdateFields } from "../../apps/api/src/services/automation.service";

describe("P0 Regression: Scheduled Automation Edit Preservation", () => {
  const scheduledAt = new Date("2026-12-20T16:15:00.000Z");
  const windowEndAt = new Date("2026-12-20T16:45:00.000Z");

  const existingScheduled = {
    status: "SCHEDULED",
    targetMode: "SCHEDULED_TIME" as const,
    scheduledActivateAt: scheduledAt,
    bindingWindowEndAt: windowEndAt,
    mediaTypeFilter: "REELS" as const,
    captionKeywordFilter: "#winterdrop",
  };

  it("preserves SCHEDULED_TIME, scheduledActivateAt, bindingWindowEndAt, and filters when only name/cooldown change", () => {
    const resolved = resolveScheduleUpdateFields(existingScheduled, {});

    expect(resolved.targetMode).toBe("SCHEDULED_TIME");
    expect(resolved.scheduledActivateAt).toEqual(scheduledAt);
    expect(resolved.bindingWindowEndAt).toEqual(windowEndAt);
    expect(resolved.mediaTypeFilter).toBe("REELS");
    expect(resolved.captionKeywordFilter).toBe("#winterdrop");
  });

  it("never wipes scheduledActivateAt with null while targetMode remains SCHEDULED_TIME", () => {
    const resolved = resolveScheduleUpdateFields(existingScheduled, {
      targetMode: "SCHEDULED_TIME",
      scheduledActivateAt: null,
    });

    expect(resolved.targetMode).toBe("SCHEDULED_TIME");
    expect(resolved.scheduledActivateAt).toEqual(scheduledAt);
    expect(resolved.bindingWindowEndAt).toEqual(windowEndAt);
  });

  it("updates scheduledActivateAt and bindingWindowEndAt when a new future date/window is explicitly supplied", () => {
    const nextIso = "2026-12-21T18:00:00.000Z";
    const resolved = resolveScheduleUpdateFields(
      existingScheduled,
      {
        targetMode: "SCHEDULED_TIME",
        scheduledActivateAt: nextIso,
      },
      60
    );

    expect(resolved.targetMode).toBe("SCHEDULED_TIME");
    expect(resolved.scheduledActivateAt).toEqual(new Date(nextIso));
    expect(resolved.bindingWindowEndAt).toEqual(new Date("2026-12-21T19:00:00.000Z"));
  });

  it("clears scheduledActivateAt and bindingWindowEndAt only when explicitly switching targetMode away from SCHEDULED_TIME", () => {
    const resolved = resolveScheduleUpdateFields(existingScheduled, {
      targetMode: "ALL_POSTS",
    });

    expect(resolved.targetMode).toBe("ALL_POSTS");
    expect(resolved.scheduledActivateAt).toBeNull();
    expect(resolved.bindingWindowEndAt).toBeNull();
  });
});
