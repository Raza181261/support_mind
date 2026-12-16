import { test, expect, type Page } from '@playwright/test';
import { closeAllPeople, newPerson, readWidgetLink, signUpCompany, unique, uploadDocument } from './helpers';

test.afterEach(closeAllPeople);

const POLICY = 'Items may be returned within 14 days of delivery. Items must be unused and returned in original packaging.';
const COVERED = 'Can items be returned within 14 days of delivery?';
const UNCOVERED = 'What is the weather in Lahore today?';

// An admin with a ready knowledge base, plus the link a visitor would open
async function companyWithKnowledge(page: Page) {
  await signUpCompany(page, 'Acme Inc', `admin-${unique()}@acme.test`);
  await uploadDocument(page, 'returns.txt', POLICY);
  return readWidgetLink(page);
}

async function visitorAsks(visitor: Page, widgetUrl: string, question: string) {
  await visitor.goto(widgetUrl);
  await visitor.getByRole('textbox', { name: 'Message' }).fill(question);
  await visitor.getByRole('button', { name: 'Send' }).click();
  await expect(visitor.getByRole('log').getByText(question)).toBeVisible();
}

test('the assistant answers a covered question and names its source', async ({ browser }) => {
  const admin = await newPerson(browser);
  const widgetUrl = await companyWithKnowledge(admin);
  const visitor = await newPerson(browser);

  await visitorAsks(visitor, widgetUrl, COVERED);

  const log = visitor.getByRole('log');
  await expect(log.getByText(/Here is what our help article says/)).toBeVisible({ timeout: 30_000 });
  await expect(log.getByText('Source: returns.txt')).toBeVisible();
});

test('a question it cannot answer becomes a ticket that appears live, and an agent can resolve it', async ({ browser }) => {
  const admin = await newPerson(browser);
  const widgetUrl = await companyWithKnowledge(admin);
  await admin.getByRole('link', { name: 'Tickets' }).click();
  await expect(admin.getByText(/No active tickets/)).toBeVisible();
  const visitor = await newPerson(browser);

  await visitorAsks(visitor, widgetUrl, UNCOVERED);

  await expect(visitor.getByRole('log').getByText(/connecting you with a support agent/)).toBeVisible({ timeout: 30_000 });
  const ticket = admin.getByTestId('ticket'); // it arrives without a reload
  await expect(ticket).toContainText('Not in the knowledge base');
  await expect(ticket).toContainText('What is the weather in Lahore today?');

  await ticket.getByLabel(/Status of ticket from/).selectOption('resolved');
  await expect(admin.getByText(/No active tickets/)).toBeVisible();
  await admin.getByRole('button', { name: 'Done' }).click();
  await expect(admin.getByTestId('ticket')).toBeVisible();
});

test('the admin’s match threshold decides whether the assistant answers', async ({ browser }) => {
  const admin = await newPerson(browser);
  const widgetUrl = await companyWithKnowledge(admin);

  await admin.getByRole('link', { name: 'AI assistant' }).click();
  await expect(admin.getByLabel('Minimum match')).toHaveValue('0.25');
  await admin.getByLabel('Minimum match').fill('1'); // only a perfect match may answer
  await admin.getByRole('button', { name: 'Save settings' }).click();
  await expect(admin.getByText('Settings saved.')).toBeVisible();

  const visitor = await newPerson(browser);
  await visitorAsks(visitor, widgetUrl, COVERED);

  const log = visitor.getByRole('log');
  await expect(log.getByText(/connecting you with a support agent/)).toBeVisible({ timeout: 30_000 });
  await expect(log.getByText(/Here is what our help article says/)).toHaveCount(0);
});