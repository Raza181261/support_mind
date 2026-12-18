import { test, expect, type Page } from '@playwright/test';
import { APP, closeAllPeople, newPerson, signUpCompany, unique } from './helpers';

test.afterEach(closeAllPeople);

// The fake Google asks which account to use
async function chooseGoogleAccount(page: Page, email: string) {
  await expect(page.getByRole('heading', { name: 'Fake Google' })).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Continue' }).click();
}

test('sign up with Google, log out, and log in with Google again', async ({ browser }) => {
  const page = await newPerson(browser);
  const email = `owner-${unique()}@example.test`;

  await page.goto(`${APP}/register`);
  await page.getByLabel('Company name').fill('Acme Inc');
  await page.getByRole('button', { name: 'Sign up with Google' }).click();
  await chooseGoogleAccount(page, email);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.getByRole('button', { name: 'Profile menu' }).click();
  await expect(page.getByRole('menu').getByText(email)).toBeVisible();

  await page.getByRole('menuitem', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await chooseGoogleAccount(page, email);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.getByRole('button', { name: 'Profile menu' }).click();
  await expect(page.getByRole('menu').getByText(email)).toBeVisible();
});

test('a Google account nobody connected is told what to do', async ({ browser }) => {
  const page = await newPerson(browser);

  await page.goto(`${APP}/login`);
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await chooseGoogleAccount(page, `stranger-${unique()}@example.test`);

  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByText("No SupportMind account is connected to this Google account"),
  ).toBeVisible();
});

test('a password account connects Google, logs in with it, and can disconnect it again', async ({ browser }) => {
  const page = await newPerson(browser);
  const accountEmail = `admin-${unique()}@acme.test`;
  const googleEmail = `ann-${unique()}@example.test`;
  await signUpCompany(page, 'Acme Inc', accountEmail);

  await page.getByRole('link', { name: 'Account' }).click();
  await expect(page.getByTestId('google-status')).toHaveText('Not connected');
  await page.getByRole('button', { name: 'Connect Google' }).click();
  await chooseGoogleAccount(page, googleEmail);
  await expect(page).toHaveURL(/\/dashboard\/account$/);
  await expect(page.getByText('Google connected.')).toBeVisible();
  await expect(page.getByTestId('google-status')).toHaveText('Connected');

  await page.getByRole('button', { name: 'Profile menu' }).click();
  await page.getByRole('menuitem', { name: 'Log out' }).click();
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await chooseGoogleAccount(page, googleEmail);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.getByRole('button', { name: 'Profile menu' }).click();
  await expect(page.getByRole('menu').getByText(accountEmail)).toBeVisible(); // the same account the password created

  await page.getByRole('link', { name: 'Account' }).click();
  await page.getByRole('button', { name: 'Disconnect Google' }).click();
  await page.getByRole('button', { name: 'Confirm disconnect' }).click();
  await expect(page.getByTestId('google-status')).toHaveText('Not connected');
});