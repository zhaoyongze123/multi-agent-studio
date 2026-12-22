import type { Locator, Page } from '@playwright/test';

export function chatInput(page: Page): Locator {
  return page.getByRole('textbox', { name: 'Message input' });
}

export function chatSendBtn(page: Page): Locator {
  return page.getByRole('button', { name: 'Send message' });
}

export function chatAddAttachmentBtn(page: Page): Locator {
  return page.getByRole('button', { name: 'Add Attachment' });
}
