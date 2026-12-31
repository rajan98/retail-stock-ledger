import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
  it("asks for GSTIN and state only for GST-registered stores", () => {
    render(<StoreForm doneHref="/stores" onSubmit={vi.fn()} />);
    expect(screen.queryByLabelText("GSTIN")).toBeNull();
    fireEvent.click(screen.getByLabelText("Regular"));
    expect(screen.getByLabelText("GSTIN")).toBeDefined();
    expect(screen.getByText("State")).toBeDefined();
    fireEvent.click(screen.getByLabelText("Unregistered"));
    expect(screen.queryByLabelText("GSTIN")).toBeNull();
  });
});
