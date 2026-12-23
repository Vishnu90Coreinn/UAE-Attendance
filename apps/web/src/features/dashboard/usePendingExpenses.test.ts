import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getPendingExpenseCount as getPendingExpenseCountApi } from "../../api/finance";
import { usePendingExpenses } from "./usePendingExpenses";

vi.mock("../../api/finance", () => ({ getPendingExpenseCount: vi.fn() }));
const getPendingExpenseCount = vi.mocked(getPendingExpenseCountApi);

describe("usePendingExpenses", () => {
  beforeEach(() => {
    getPendingExpenseCount.mockReset();
  });

  it("reads how many staff expenses wait for an approver", async () => {
    getPendingExpenseCount.mockResolvedValue({ count: 3 });
    const { result } = renderHook(() => usePendingExpenses(true, "/dashboard"));
    await waitFor(() => expect(result.current).toBe(3));
  });

  it("asks nothing, and shows nothing, for someone who does not approve", () => {
    const { result } = renderHook(() => usePendingExpenses(false, "/dashboard"));
    expect(result.current).toBe(0);
    expect(getPendingExpenseCount).not.toHaveBeenCalled();
  });

  it("shows no badge when the count cannot be read", async () => {
    getPendingExpenseCount.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => usePendingExpenses(true, "/dashboard"));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(getPendingExpenseCount).toHaveBeenCalledTimes(1);
    expect(result.current).toBe(0);
  });
});
