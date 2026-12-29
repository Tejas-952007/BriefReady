import { describe, expect, it } from 'vitest';
import {
  buildClientOutreachMessage,
  buildMailtoUrl,
  buildWhatsAppUrl,
} from '../../../client/src/utils/outreach.js';

describe('Email & Client Outreach Helper', () => {
  it('includes the review link, special characters, and proper mailto encoding with and without recipient', () => {
    const msg = buildClientOutreachMessage({
      projectTitle: 'Bakery & Café Website',
      clientName: 'Sweet Crumbs',
      questions: [
        {
          id: 'q-1',
          text: 'What is your budget & target launch date?',
          priority: 'CRITICAL',
          reason: 'Clarifies scope',
          answered: false,
        },
      ],
      shareUrl: 'https://brief-ready.vercel.app/share/abc_123?ref=email',
    });

    expect(msg).not.toBeNull();
    expect(msg!.subject).toBe('Quick scope questions — Bakery & Café Website');
    expect(msg!.body).toContain('https://brief-ready.vercel.app/share/abc_123?ref=email');
    expect(msg!.body).toContain('What is your budget & target launch date?');

    // Without recipient
    const noRecipientUrl = buildMailtoUrl({
      subject: msg!.subject,
      body: msg!.body,
    });
    expect(noRecipientUrl.startsWith('mailto:?subject=')).toBe(true);
    expect(noRecipientUrl).toContain(encodeURIComponent('Bakery & Café Website'));
    expect(noRecipientUrl).toContain('%0D%0A'); // CRLF encoded newlines
    expect(noRecipientUrl).toContain(encodeURIComponent('?ref=email'));

    // With recipient
    const withRecipientUrl = buildMailtoUrl({
      recipient: 'client@bakery.com',
      subject: msg!.subject,
      body: msg!.body,
    });
    expect(withRecipientUrl.startsWith('mailto:client%40bakery.com?subject=')).toBe(true);

    const whatsappUrl = buildWhatsAppUrl(msg!.body);
    expect(whatsappUrl.startsWith('https://wa.me/?text=')).toBe(true);
    expect(whatsappUrl).toContain(encodeURIComponent('https://brief-ready.vercel.app/share/abc_123?ref=email'));
    expect(whatsappUrl).toContain(encodeURIComponent('What is your budget & target launch date?'));
  });
});
