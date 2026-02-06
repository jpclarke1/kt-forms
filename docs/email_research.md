# Email Service Research for Password Reset Feature

## Recommended: Resend

**Resend** is a modern email API designed for developers, with excellent Node.js support and a generous free tier.

### Pricing Tiers

| Plan | Price | Emails/Month | Daily Limit | Domains | Data Retention |
|------|-------|--------------|-------------|---------|----------------|
| Free | $0/mo | 3,000 | 100 | 1 | 1 day |
| Pro | $20/mo | 50,000 | No limit | 10 | 3 days |
| Scale | $90/mo | 100,000 | No limit | 1,000 | 7 days |
| Enterprise | Custom | Custom | No limit | Flexible | Flexible |

### Key Features (All Plans)
- RESTful API
- SMTP Relay
- Official Node.js SDK
- Schedule Emails
- Batch Sending
- Open & Link Tracking
- React Email templates
- DKIM, SPF, DMARC Authentication
- Webhook support

### Integration Code Example

```typescript
import { Resend } from 'resend';

const resend = new Resend(process.env.RESEND_API_KEY);

// Send password reset email
async function sendPasswordResetEmail(to: string, resetToken: string) {
  const resetUrl = `${process.env.APP_URL}/reset-password?token=${resetToken}`;
  
  const { data, error } = await resend.emails.send({
    from: 'noreply@yourdomain.com',
    to: to,
    subject: 'Reset Your Password - Pediatric Forms System',
    html: `
      <h1>Password Reset Request</h1>
      <p>You requested to reset your password. Click the link below:</p>
      <a href="${resetUrl}">Reset Password</a>
      <p>This link expires in 1 hour.</p>
      <p>If you didn't request this, please ignore this email.</p>
    `
  });

  return { data, error };
}
```

### Setup Requirements

1. **Create Resend Account**: Sign up at https://resend.com
2. **Get API Key**: Generate an API key from the dashboard
3. **Verify Domain**: Add DNS records (DKIM, SPF) for your custom domain
4. **Install SDK**: `pnpm add resend`
5. **Add Environment Variable**: `RESEND_API_KEY=re_xxxxxxxxx`

## Alternative Options

### SendGrid (Twilio)
- Free tier: 100 emails/day forever
- Pro: Starts at $19.95/mo for 50,000 emails
- More complex setup, but very reliable

### AWS SES
- Very cheap: $0.10 per 1,000 emails
- Requires AWS account and sandbox verification
- More complex setup with IAM roles

### Nodemailer (SMTP)
- Free with any SMTP provider (Gmail, Outlook, etc.)
- Gmail limits: 500 emails/day
- Less reliable for production

## Recommendation

For the Pediatric Forms System, **Resend** is the best choice because:
1. Generous free tier (3,000 emails/month) covers typical usage
2. Simple Node.js integration
3. Modern developer experience
4. Good deliverability
5. Easy domain verification

The free tier should be sufficient for password resets, invite notifications, and form completion alerts for a small to medium practice.
