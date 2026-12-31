import { describe, expect, it } from "vitest";
import { DOC_STATUSES } from "@/core/db/columns";
import { AppError } from "@/core/errors";
import { assertTransition, entryClassFor } from "..";

describe("assertTransition", () => {
  it("allows only draft → posted and posted → cancelled", () => {
    const allowed: string[] = [];
    for (const from of DOC_STATUSES) {
      for (const to of DOC_STATUSES) {
        try {
          assertTransition(from, to, "Purchase bill");
          allowed.push(`${from}>${to}`);
        } catch (error) {
          expect((error as AppError).code).toBe("INVALID_STATE");
        }
      }
    }
    expect(allowed).toEqual(["draft>posted", "posted>cancelled"]);
  });

  it("explains why", () => {
    expect(() => assertTransition("posted", "posted", "Purchase bill")).toThrow(
      "This purchase bill is already posted.",
    );
    expect(() => assertTransition("draft", "cancelled", "sale")).toThrow("Delete it instead");
    expect(() => assertTransition("cancelled", "posted", "GST invoice")).toThrow("This GST invoice is cancelled");
  });
});

describe("entryClassFor", () => {
  it("copies the view's class", () => {
    expect(entryClassFor({ entryView: "authorized" })).toBe("authorized");
    expect(entryClassFor({ entryView: "internal" })).toBe("internal");
  });

  it("refuses the read-only consolidated view", () => {
    expect(() => entryClassFor({ entryView: "consolidated" })).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
  });
});
