import {
  expect,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";

export const APP = "http://localhost:3100";
export const PASSWORD = "Password123";

// Emails must be unique because the test database keeps what earlier runs created
export const unique = () =>
  `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;

const contexts: BrowserContext[] = [];

// Every person gets their own browser profile: separate cookies and storage
export async function newPerson(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  contexts.push(context);
  return context.newPage();
}

export async function closeAllPeople() {
  await Promise.all(contexts.splice(0).map((context) => context.close()));
}

export async function signUpCompany(
  page: Page,
  companyName: string,
  email: string,
) {
  await page.goto(`${APP}/register`);
  await page.getByLabel("Company name").fill(companyName);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText("Live", { exact: true })).toBeVisible(); // the socket is connected
}

// Reads the visitor chat link from Settings, then returns to the inbox
export async function readWidgetLink(page: Page): Promise<string> {
  await page.getByRole("link", { name: "Settings" }).click();
  const link = page.getByTestId("widget-link");
  await expect(link).toBeVisible();
  const href = await link.getAttribute("href");
  await page.getByRole("link", { name: "Inbox" }).click();
  return href!;
}

// Uploads a text document on the Knowledge page and waits until it is ready
export async function uploadDocument(
  page: Page,
  name: string,
  content: string,
) {
  await page.getByRole("link", { name: "Knowledge" }).click();
  await page
    .getByLabel("Document file")
    .setInputFiles({
      name,
      mimeType: "text/plain",
      buffer: Buffer.from(content),
    });
  await page.getByRole("button", { name: "Upload document" }).click();
  const row = page.getByRole("listitem").filter({ hasText: name });
  await expect(row.getByText("Ready", { exact: true })).toBeVisible({
    timeout: 45_000,
  });
}
