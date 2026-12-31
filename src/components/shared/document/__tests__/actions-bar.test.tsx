import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/core/errors";
import { DocumentActionsBar } from "../actions-bar";

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const ok: ActionResult<unknown> = { ok: true, data: null };
const shortage: ActionResult<unknown> = {
  ok: false,
  error: {
    code: "INSUFFICIENT_STOCK",
    message: "Stock of Putty will go below zero.",
    details: { canConfirm: true, items: [{ itemId: "a", name: "Putty", available: "2", requested: "3" }] },
  },
};

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const confirmIn = (name: string) => {
  const buttons = screen.getAllByRole("button", { name });
  fireEvent.click(buttons[buttons.length - 1]!);
};

describe("DocumentActionsBar", () => {
  it("asks before going below zero, then posts with the confirmation", async () => {
    const onPost = vi.fn().mockResolvedValueOnce(shortage).mockResolvedValueOnce(ok);
    render(<DocumentActionsBar status="draft" onPost={onPost} />);
    click("Post");
    confirmIn("Post");
    expect(await screen.findByText("Stock will go below zero")).toBeTruthy();
    expect(screen.getByText("2 on hand, 3 going out")).toBeTruthy();
    click("Continue");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(onPost.mock.calls).toEqual([[false], [true]]);
    expect(router.refresh).toHaveBeenCalled();
  });

  it("requires a reason to cancel and keeps the dialog open on an error", async () => {
    const onCancel = vi
      .fn()
      .mockResolvedValue({ ok: false, error: { code: "PERIOD_LOCKED", message: "The day is closed." } });
    render(<DocumentActionsBar status="posted" onCancel={onCancel} />);
    click("Cancel document");
    confirmIn("Cancel document");
    expect(await screen.findByText("Enter a reason.")).toBeTruthy();
    expect(onCancel).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: " Wrong qty " } });
    confirmIn("Cancel document");
    expect(await screen.findByText("The day is closed.")).toBeTruthy();
    expect(onCancel).toHaveBeenCalledWith("Wrong qty");
  });

  it("deletes a draft and leaves the page", async () => {
    render(<DocumentActionsBar status="draft" onDelete={async () => ok} deletedHref="/list" editHref="/edit" />);
    expect(screen.getByRole("link", { name: "Edit" }).getAttribute("href")).toBe("/edit");
    click("Delete draft");
    confirmIn("Delete draft");
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/list"));
  });

  it("shows nothing for a cancelled document", () => {
    const { container } = render(<DocumentActionsBar status="cancelled" onCancel={async () => ok} />);
    expect(container.textContent).toBe("");
  });
});
