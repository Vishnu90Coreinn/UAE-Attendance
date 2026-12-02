import { describe, expect, it } from "vitest";
import { parseDate } from "./DateBox";

describe("dd/mm/yyyy", () => {
  it("reads day first and refuses dates that do not exist", () => {
    expect(parseDate("7/12/2026")).toBe("2026-12-07");
    expect(parseDate("31/02/2026")).toBeNull();
    expect(parseDate("12/31/2026")).toBeNull();
  });
});
