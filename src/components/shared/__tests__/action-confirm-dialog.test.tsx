import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActionConfirmDialog } from "../action-confirm-dialog";

afterEach(cleanup);

describe("ActionConfirmDialog", () => {
  it("stays open with the error when the action fails, and closes once it succeeds", async () => {
    const action = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, error: { code: "LIMIT_REACHED", message: "Your plan is full." } })
      .mockResolvedValue({ ok: true, data: null });
    const onClose = vi.fn();
    render(<ActionConfirmDialog title="Activate Main?" action={action} successMessage="Done." onClose={onClose} />);

    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Your plan is full.");
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(await screen.findByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(action).toHaveBeenCalledTimes(2);
  });
});
