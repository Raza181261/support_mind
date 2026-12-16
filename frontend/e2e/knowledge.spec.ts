import { test, expect } from '@playwright/test';
import { APP, PASSWORD, closeAllPeople, newPerson, signUpCompany, unique } from './helpers';

test.afterEach(closeAllPeople);

// Three sections of about 700 characters, so they become three separate passages
const section = (title: string, sentence: string, times: number) => `${title}. ${sentence} `.repeat(times).trim();
const FAQ = [
  section('Refund policy', 'You can return any item within thirty days for a full refund.', 9),
  section('Shipping', 'Orders leave our warehouse within two business days.', 11),
  section('Passwords', 'Use the reset link on the login page to choose a new password.', 10),
].join('\n\n');

test('an admin uploads a document, watches it become ready, searches it and deletes it', async ({ browser }) => {
  const page = await newPerson(browser);
  await signUpCompany(page, 'Acme Inc', `admin-${unique()}@acme.test`);

  await page.getByRole('link', { name: 'Knowledge' }).click();
  await expect(page.getByText('No documents yet.')).toBeVisible();

  await page.getByLabel('Document file').setInputFiles({
    name: 'faq.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(FAQ),
  });
  await page.getByRole('button', { name: 'Upload document' }).click();

  // The page checks again by itself until the background worker has finished
  const row = page.getByRole('listitem').filter({ hasText: 'faq.txt' });
  await expect(row).toBeVisible();
  await expect(row.getByText('Ready', { exact: true })).toBeVisible({ timeout: 45_000 });
  await expect(row.getByText(/passages/)).toBeVisible();

  await page.getByLabel('Ask a question').fill('refund policy');
  await page.getByRole('button', { name: 'Search' }).click();
  const best = page.getByTestId('search-results').getByRole('listitem').first();
  await expect(best).toContainText('Refund policy');

  await row.getByRole('button', { name: 'Delete faq.txt' }).click();
  await row.getByRole('button', { name: 'Confirm delete' }).click();
  await expect(page.getByText('No documents yet.')).toBeVisible();
});

test('an agent can look and search, but cannot change the knowledge base', async ({ browser }) => {
  const admin = await newPerson(browser);
  const agentEmail = `agent-${unique()}@acme.test`;
  await signUpCompany(admin, 'Acme Inc', `admin-${unique()}@acme.test`);

  await admin.getByRole('link', { name: 'Settings' }).click();
  await admin.getByLabel('Email').fill(agentEmail);
  await admin.getByLabel('Password').fill(PASSWORD);
  await admin.getByRole('button', { name: 'Add team member' }).click();
  await expect(admin.getByText(agentEmail)).toBeVisible();

  const agent = await newPerson(browser);
  await agent.goto(`${APP}/login`);
  await agent.getByLabel('Email').fill(agentEmail);
  await agent.getByLabel('Password').fill(PASSWORD);
  await agent.getByRole('button', { name: 'Log in' }).click();
  await expect(agent).toHaveURL(/\/dashboard$/);

  await agent.getByRole('link', { name: 'Knowledge' }).click();
  await expect(agent.getByText('Only admins can upload or remove documents.')).toBeVisible();
  await expect(agent.getByLabel('Document file')).toHaveCount(0);
  await expect(agent.getByRole('button', { name: 'Search' })).toBeVisible();
});