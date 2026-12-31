// Steps shared by the E2E journeys.
import { expect, type Page } from "@playwright/test";

/** Signs out whoever is signed in and signs `user` in through the login page. */
export async function signIn(page: Page, user: { email: string; password: string }) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}
