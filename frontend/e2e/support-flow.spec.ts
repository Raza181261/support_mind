import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

const APP = 'http://localhost:3100';
const PASSWORD = 'Password123';

// Emails must be unique because the test database keeps what earlier runs created
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;

const contexts: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(contexts.splice(0).map((context) => context.close()));
});

// Every person gets their own browser profile: separate cookies and storage
async function newPerson(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  contexts.push(context);
  return context.newPage();
}

async function signUpCompany(page: Page, companyName: string, email: string) {
  await page.goto(`${APP}/register`);
  await page.getByLabel('Company name').fill(companyName);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText('Live', { exact: true })).toBeVisible(); // the socket is connected
}

// Reads the chat link from Settings, then returns to the inbox
async function readWidgetLink(page: Page): Promise<string> {
  await page.getByRole('link', { name: 'Settings' }).click();
  const link = page.getByTestId('widget-link');
  await expect(link).toBeVisible();
  const href = await link.getAttribute('href');
  await page.getByRole('link', { name: 'Inbox' }).click();
  return href!;
}

async function visitorSays(page: Page, text: string) {
  await page.getByRole('textbox', { name: 'Message' }).fill(text);
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByRole('log').getByText(text)).toBeVisible();
}

test('a visitor and an agent chat live, from the first message to a closed conversation', async ({ browser }) => {
  const run = unique();
  const agent = await newPerson(browser);
  const visitor = await newPerson(browser);

  await signUpCompany(agent, 'Acme Inc', `admin-${run}@acme.test`);
  const widgetUrl = await readWidgetLink(agent);

  // The visitor writes; the agent's open inbox updates without a reload
  await visitor.goto(widgetUrl);
  await visitorSays(visitor, 'Where is my order?');
  const inboxEntry = agent.getByRole('button', { name: /Guest/ });
  await expect(inboxEntry).toBeVisible();

  // The agent opens it and sees the message
  await inboxEntry.click();
  await expect(agent.getByRole('log').getByText('Where is my order?')).toBeVisible();

  // The agent starts typing: the visitor sees it
  await agent.getByRole('textbox', { name: 'Message' }).pressSequentially('It ships tomorrow.');
  await expect(visitor.getByText('Support is typing…')).toBeVisible();

  // The agent sends: the visitor receives it live and the typing indicator goes away
  await agent.getByRole('button', { name: 'Send' }).click();
  await expect(visitor.getByRole('log').getByText('It ships tomorrow.')).toBeVisible();
  await expect(visitor.getByText('Support is typing…')).toBeHidden();

  // The agent closes the conversation: the visitor is told
  await agent.getByRole('button', { name: 'Close conversation' }).click();
  await expect(agent.getByText('This conversation is closed.')).toBeVisible();
  await expect(visitor.getByText(/This conversation was closed/)).toBeVisible();
});

test('the session survives a page reload, and logging out ends it', async ({ page }) => {
  const email = `admin-${unique()}@acme.test`;
  await signUpCompany(page, 'Acme Inc', email);

  await page.reload();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.getByRole('button', { name: 'Profile menu' }).click();
  await expect(page.getByRole('menu').getByText(email)).toBeVisible();
  await expect(page.getByText('Live', { exact: true })).toBeVisible();

  await page.getByRole('menuitem', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.goto(`${APP}/dashboard`);
  await expect(page).toHaveURL(/\/login$/);
});

test('one company never sees the conversations of another', async ({ browser }) => {
  const run = unique();
  const acme = await newPerson(browser);
  const globex = await newPerson(browser);
  const visitor = await newPerson(browser);

  await signUpCompany(acme, 'Acme Inc', `admin-${run}@acme.test`);
  await signUpCompany(globex, 'Globex', `admin-${run}@globex.test`);
  const acmeWidget = await readWidgetLink(acme);

  await visitor.goto(acmeWidget);
  await visitorSays(visitor, 'Acme private question');

  // Acme hears about it, which proves the server really broadcast something
  await expect(acme.getByRole('button', { name: /Guest/ })).toBeVisible();

  // Globex has been watching its inbox the whole time and sees nothing
  await globex.waitForTimeout(500); // give a wrongly delivered event time to arrive
  await expect(globex.getByText('No conversations here yet.')).toBeVisible();
  await expect(globex.getByRole('button', { name: /Guest/ })).toHaveCount(0);
});