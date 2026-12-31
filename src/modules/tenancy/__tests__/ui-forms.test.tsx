import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { assignableRoles, MemberAccessFields } from "../components/member-access-fields";
import { StoreForm } from "../components/store-form";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/" }));

beforeAll(() => {
  // Radix measures radios and checkboxes; jsdom has no layout.
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
afterEach(cleanup);

const stores = [{ id: "s1", name: "Paint shop", code: "paint", isActive: true }];
const access = (role: "cashier" | "manager") =>
  render(
    <MemberAccessFields
      idPrefix="t"
      value={{ role, allStores: false, storeIds: [] }}
      onChange={() => {}}
      actorRole="admin"
      stores={stores}
      errors={{}}
    />,
  );

describe("member access fields", () => {
  it("lets only an owner or the super admin give the owner role", () => {
    expect(assignableRoles("owner")).toContain("owner");
    expect(assignableRoles(null)).toContain("owner");
    expect(assignableRoles("admin")).not.toContain("owner");
  });

  it("hides the all stores option for cashiers", () => {
    access("cashier");
    expect(screen.queryByText(/All stores/)).toBeNull();
    expect(screen.getByText("Paint shop")).toBeDefined();
    cleanup();
    access("manager");
    expect(screen.getByText(/All stores/)).toBeDefined();
  });
});

describe("store form", () => {
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it("asks for a GSTIN only for GST-registered stores, and always offers the state", () => {
    render(<StoreForm doneHref="/stores" onSubmit={vi.fn()} />);
    expect(screen.queryByLabelText("GSTIN")).toBeNull();
    expect(screen.getByText("State")).toBeDefined();
    fireEvent.click(screen.getByLabelText("Regular"));
    expect(screen.getByLabelText("GSTIN")).toBeDefined();
    expect(screen.getByText("State")).toBeDefined();
    fireEvent.click(screen.getByLabelText("Unregistered"));
    expect(screen.queryByLabelText("GSTIN")).toBeNull();
  });

  it("drops the GSTIN but keeps the state when the store becomes unregistered", async () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: true, data: null });
    render(<StoreForm doneHref="/stores" onSubmit={onSubmit} />);
    type("Store name", "Main");
    type("Store code", "main");
    type("Document prefix", "MN");
    fireEvent.click(screen.getByLabelText("Regular"));
    type("GSTIN", "27ABCDE1234F1Z5");
    fireEvent.click(screen.getByLabelText("Unregistered"));
    fireEvent.click(screen.getByRole("button", { name: "Create store" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ gstin: "", stateCode: "27" });
  });
});
