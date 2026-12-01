import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import * as staffApi from "../../api/staff";
import { StaffPayrollPage } from "./StaffPayrollPage";

vi.mock("../../api/staff");
vi.mock("../../api/salaries");
const auth = vi.hoisted(() => ({ role: "Manager" }));
vi.mock("../../contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: 1, username: "u", role: auth.role } }) }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(staffApi.getStaffPayroll).mockResolvedValue({
    status: "Draft", month: "2026-11", label: "November 2026", totalSalary: 3000, totalDeductions: 0, totalNet: 3000,
    deductAbsentDays: false, lateDeductionPerMinute: 0,
    rows: [{
      workerId: 7, code: "OFF-1", name: "Office Person", department: null, monthlySalary: 3000, workingDays: 26, presentDays: 26,
      absentDays: 0, leaveDays: 0, lateDays: 0, lateMinutes: 0, earlyLeaveMinutes: 0, workedHours: 208, absenceDeduction: 0,
      lateDeduction: 0, net: 3000,
    } as unknown as staffApi.StaffPayrollRow],
  });
});

// Downloading payslips and closing the month are separate permissions: the Partner has the first and not the second.
it.each([
  ["Manager", true, true],
  ["Viewer", true, false],
  ["HR", false, false],
])("offers a %s payslips and finalising as their permissions allow", async (role, payslips, finalise) => {
  auth.role = role;
  render(<MemoryRouter><StaffPayrollPage /></MemoryRouter>);
  await screen.findAllByText("Office Person");

  expect(!!screen.queryByRole("button", { name: "All payslips" })).toBe(payslips);
  expect(!!screen.queryByRole("button", { name: "Payslip for Office Person" })).toBe(payslips);
  expect(!!screen.queryByRole("button", { name: "Finalise month" })).toBe(finalise);
});
