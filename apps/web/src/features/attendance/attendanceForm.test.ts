import { describe, expect, it } from "vitest";
import { previewPay, stepHours } from "./attendanceForm";
import type { AttendanceRow } from "../../api/attendance";

describe("stepHours", () => {
  it("moves the value by the step", () => {
    expect(stepHours("8", 0.5, 24)).toBe("8.5");
    expect(stepHours("8", -0.5, 24)).toBe("7.5");
  });

  it("starts from zero when the field is empty or not a number", () => {
    expect(stepHours("", 0.5, 24)).toBe("0.5");
    expect(stepHours("abc", 0.5, 24)).toBe("0.5");
  });

  it("never goes below zero", () => {
    expect(stepHours("0", -0.5, 24)).toBe("0");
    expect(stepHours("0.25", -0.5, 24)).toBe("0");
  });

  it("never goes above the maximum", () => {
    expect(stepHours("8", 0.5, 8)).toBe("8");
    expect(stepHours("7.75", 0.5, 8)).toBe("8");
  });

  it("keeps at most two decimals so the value stays valid", () => {
    expect(stepHours("1.1", 0.1, 24)).toBe("1.2");
    expect(stepHours("0.1", 0.2, 24)).toBe("0.3");
  });
});

describe("previewPay", () => {
  const row = {
    worker: { id: 1, hourlyRate: 6.67, overtimeRate: 3 },
    record: null,
    dailyPay: null,
    basicRate: 1600 / 224,
  } as unknown as AttendanceRow;
  const present = { workerId: 1, status: "Present" as const, basicHours: "8", overtimeHours: "2" };

  it("uses the server's exact rate for basic pay when the month is paid by calendar days", () => {
    expect(previewPay(row, present, 8, 3)).toBe(63.14);
  });

  it("keeps the worker's hourly rate otherwise", () => {
    expect(previewPay({ ...row, basicRate: null }, present, 8, 3)).toBe(59.36);
  });
});
