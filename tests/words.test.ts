import { describe, expect, it } from "vitest";
import { makeT } from "../src/i18n";

describe("counted words", () => {
  it("says one of a thing in the singular", () => {
    expect(makeT("en")("entries", { n: 1 })).toBe("1 entry");
    expect(makeT("en")("entries", { n: 3 })).toBe("3 entries");
    expect(makeT("en")("signOutLost", { n: 1 })).toBe("1 change is NOT saved online yet. Sign out and lose it?");
    expect(makeT("hi")("months", { n: 1 })).toBe("1 महीना");
    expect(makeT("hi")("months", { n: 3 })).toBe("3 महीने");
  });
  it("leaves no unfilled braces in either language", () => {
    for (const lang of ["en", "hi"] as const)
      for (const key of ["entries", "inDays", "daysAgo", "months", "days", "waitingNet", "notYetSaved", "signOutLost", "needDays", "remindersDue", "rowsLeft", "waitSec", "referrals"] as const)
        for (const n of [1, 2]) expect(makeT(lang)(key, { n })).not.toMatch(/[{}|]/);
  });
});
