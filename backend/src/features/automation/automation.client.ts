import { env } from '../../config/env';

export type AutomationKind = 'ticket-escalated' | 'daily-summary';

// The workflow in n8n listens on these paths (see automation/supportmind.workflow.json)
const WEBHOOK_PATHS: Record<AutomationKind, string> = {
  'ticket-escalated': 'supportmind-ticket-escalated',
  'daily-summary': 'supportmind-daily-summary',
};
export const TOKEN_HEADER = 'X-SupportMind-Token';

// retryable = true means "try again in a moment" (busy, down). false means retrying cannot help.
export class AutomationError extends Error {
  constructor(
    message: string,
    public retryable: boolean
  ) {
    super(message);
    this.name = 'AutomationError';
  }
}

export const isAutomationConfigured = (): boolean => Boolean(env.automationBaseUrl && env.automationToken);

function failureFor(status: number): AutomationError {
  if (status === 401 || status === 403) {
    return new AutomationError('n8n rejected the token. Check N8N_WEBHOOK_TOKEN and the credential in n8n.', false);
  }
  if (status === 404) {
    return new AutomationError('n8n has no published workflow at this address. Publish it and check the path.', false);
  }
  if (status === 429 || status >= 500) return new AutomationError('n8n had a temporary error.', true);
  return new AutomationError(`n8n rejected the request (HTTP ${status}).`, false);
}

// With the workflow's "respond when the last node finished" setting, a 2xx answer means the
// message really was sent, and an error answer means it was not.
export async function postToAutomation(kind: AutomationKind, payload: unknown): Promise<void> {
  if (!isAutomationConfigured()) throw new AutomationError('Automation is not configured.', false);

  let response: Response;
  try {
    response = await fetch(`${env.automationBaseUrl.replace(/\/+$/, '')}/${WEBHOOK_PATHS[kind]}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [TOKEN_HEADER]: env.automationToken },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(env.automationTimeoutMs),
    });
  } catch {
    throw new AutomationError('Could not reach n8n.', true);
  }
  if (!response.ok) throw failureFor(response.status);
}