// The role × permission matrix of spec 05 §3, written out independently of the code.
import { describe, expect, it } from "vitest";
import { hasPermission, PERMISSIONS, ROLE_PERMISSIONS } from "@/core/auth/permissions";
import { requirePermission } from "@/core/auth/require-permission";
import { ORG_ROLES } from "@/core/tenancy/types";

// Columns: owner, admin, manager, cashier, viewer.
const SPEC: Record<string, string> = {
  "dashboard.view": "YYYYY",
  "catalog.read": "YYYYY",
  "catalog.write": "YYY--",
  "stock.read": "YYYYY",
  "stock.adjust": "YYY--",
  "stock.count": "YYYY-",
  "cost.view": "YYY-Y",
  "party.read": "YYYYY",
  "supplier.write": "YYY--",
  "customer.write": "YYYY-",
  "purchase.read": "YYY-Y",
  "purchase.write": "YYY--",
  "purchase.cancel": "YY---",
  "supplier_payment.write": "YYY--",
  "sale.read": "YYYYY",
  "sale.create": "YYYY-",
  "sale.discount_override": "YYY--",
  "sale.credit_override": "YY---",
  "sale.return": "YYYY-",
  "sale.cancel": "YY---",
  "receipt.write": "YYYY-",
  "expense.write": "YYYY-",
  "day.close": "YYYY-",
  "day.reopen": "YY---",
  "documents.backdate": "YY---",
  "report.view": "YYY-Y",
  "report.export": "YYY-Y",
  "import.run": "YY---",
  "media.upload": "YYY--",
  "org.users.manage": "YY---",
  "org.stores.manage": "YY---",
  "org.settings.manage": "YY---",
  "audit.view": "YY---",
};

describe("permission matrix", () => {
  it("lists exactly the permissions of the spec", () => {
    expect([...PERMISSIONS].sort()).toEqual(Object.keys(SPEC).sort());
  });

  it.each(Object.entries(SPEC))("%s → %s", (permission, row) => {
    const actual = ORG_ROLES.map((role) => (ROLE_PERMISSIONS[role].has(permission as never) ? "Y" : "-")).join("");
    expect(actual).toBe(row);
  });

  it("guards with FORBIDDEN", () => {
    const cashier = { permissions: ROLE_PERMISSIONS.cashier };
    expect(hasPermission(cashier, "sale.create")).toBe(true);
    expect(() => requirePermission(cashier, "org.users.manage")).toThrow(
      expect.objectContaining({ code: "FORBIDDEN" }),
    );
  });
});
