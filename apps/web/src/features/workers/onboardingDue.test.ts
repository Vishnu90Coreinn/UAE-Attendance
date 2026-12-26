import { expect, it } from "vitest";
import type { Worker } from "../../api/workers";
import { onboardingDue } from "./WorkersTable";

const now = Date.parse("2026-12-26");
const worker = (more: Partial<Worker>) => ({ isActive: true, joinDate: "2025-01-01", ...more }) as Worker;

it("chases a new joiner, or a checklist someone has started, and nothing else", () => {
  expect(onboardingDue(worker({ joinDate: "2026-12-01" }), now)).toBe(true);
  expect(onboardingDue(worker({ contractSigned: true }), now)).toBe(true);
  expect(onboardingDue(worker({}), now)).toBe(false);
  expect(onboardingDue(worker({ joinDate: null }), now)).toBe(false);
  expect(onboardingDue(worker({ joinDate: "2026-12-01", isActive: false }), now)).toBe(false);
});
