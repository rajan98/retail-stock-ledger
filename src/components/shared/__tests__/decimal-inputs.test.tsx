import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { MoneyInput } from "../form/decimal-inputs";

test("blocks typing that would not be an amount with up to two decimals", () => {
  render(<MoneyInput aria-label="Price" defaultValue="12.3" />);
  const input = screen.getByLabelText<HTMLInputElement>("Price");
  input.setSelectionRange(4, 4);
  // fireEvent returns false when the key was prevented.
  const press = (key: string) => {
    const code = key.charCodeAt(0);
    return fireEvent.keyPress(input, { key, charCode: code, which: code });
  };
  expect(press("4")).toBe(true);
  expect(press("a")).toBe(false);
  expect(press("-")).toBe(false);
  expect(press(".")).toBe(false);
});
