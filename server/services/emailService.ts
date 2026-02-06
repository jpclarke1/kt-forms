/**
 * Email Service
 *
 * Sends emails via SMTP (Office 365 / other SMTP providers)
 *
 * NOTE: nodemailer is lazy-loaded to reduce cold start time (~300KB+ savings)
 */

// Lazy load nodemailer to reduce cold start time
// import nodemailer from 'nodemailer';
import * as db from '../db';

// Create reusable transporter (lazy loaded)
let transporter: any | null = null;
let nodemailerModule: any | null = null;

async function getNodemailer() {
  if (!nodemailerModule) {
    nodemailerModule = await import('nodemailer');
  }
  return nodemailerModule.default || nodemailerModule;
}

async function getTransporter(): Promise<any | null> {
  if (!isEmailConfigured()) {
    return null;
  }

  if (!transporter) {
    const nodemailer = await getNodemailer();
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || '587'),
      secure: process.env.SMTP_PORT === '465', // true for 465, false for other ports
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
      connectionTimeout: 10000, // 10 seconds to establish connection
      greetingTimeout: 10000,   // 10 seconds for SMTP greeting
      socketTimeout: 30000,     // 30 seconds for socket inactivity
    });
  }

  return transporter;
}

export interface EmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
  from?: string;
  replyTo?: string;
}

export interface EmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

export interface EmailTemplateData {
  patientName: string;
  patientFirstName: string;
  appointmentDate?: string;
  appointmentTime?: string;
  formLink?: string;
  clinicName?: string;
  clinicPhone?: string;
  clinicEmail?: string;
  location?: string;
  locationAddress?: string;
}

export interface EmailBranding {
  logoUrl?: string;
  primaryColor: string;
  clinicName: string;
  clinicPhone: string;
  clinicEmail?: string;
  clinicAddress?: string;
  clinicWebsite?: string;
}

/**
 * Replace placeholders in email template with actual values
 */
export function replaceEmailPlaceholders(template: string, data: EmailTemplateData): string {
  return template
    .replace(/\[patient_name\]/g, data.patientName)
    .replace(/\[patient_first_name\]/g, data.patientFirstName)
    .replace(/\[appointment_date\]/g, data.appointmentDate || '')
    .replace(/\[appointment_time\]/g, data.appointmentTime || '')
    .replace(/\[form_link\]/g, data.formLink || '')
    .replace(/\[clinic_name\]/g, data.clinicName || '')
    .replace(/\[clinic_phone\]/g, data.clinicPhone || '')
    .replace(/\[location\]/g, data.location || data.clinicName || '')
    .replace(/\[location_address\]/g, data.locationAddress || '');
}

/**
 * Convert plain text email to basic HTML (legacy - no branding)
 */
export function textToHtml(text: string): string {
  // Convert line breaks to <br> and wrap in basic HTML
  const htmlContent = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>')
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>');

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      line-height: 1.6;
      color: #333;
      max-width: 600px;
      margin: 0 auto;
      padding: 20px;
    }
    a {
      color: #2563eb;
    }
  </style>
</head>
<body>
  ${htmlContent}
</body>
</html>
  `.trim();
}

/**
 * Generate rich HTML email with clinic branding
 */
export function generateRichHtmlEmail(bodyText: string, branding: EmailBranding, buttonText?: string, buttonUrl?: string): string {
  // Convert body text line breaks to HTML
  const bodyHtml = bodyText
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>')
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color: ' + branding.primaryColor + ';">$1</a>');

  // Generate header with logo or clinic name
  const headerContent = branding.logoUrl
    ? `<img src="${branding.logoUrl}" alt="${branding.clinicName}" style="max-height: 60px; max-width: 200px;">`
    : `<span style="color: white; font-size: 24px; font-weight: bold;">${branding.clinicName}</span>`;

  // Generate button if URL provided
  const buttonHtml = buttonUrl && buttonText
    ? `
      <div style="margin: 30px 0; text-align: center;">
        <a href="${buttonUrl}" style="
          display: inline-block;
          background-color: ${branding.primaryColor};
          color: white;
          padding: 14px 28px;
          text-decoration: none;
          border-radius: 6px;
          font-weight: 600;
          font-size: 16px;
        ">${buttonText}</a>
      </div>
    `
    : '';

  // Generate footer contact info
  const footerLines: string[] = [];
  if (branding.clinicAddress) {
    footerLines.push(branding.clinicAddress.replace(/\n/g, '<br>'));
  }
  const contactParts: string[] = [];
  if (branding.clinicPhone) contactParts.push(branding.clinicPhone);
  if (branding.clinicEmail) contactParts.push(`<a href="mailto:${branding.clinicEmail}" style="color: #666;">${branding.clinicEmail}</a>`);
  if (contactParts.length > 0) footerLines.push(contactParts.join(' • '));
  if (branding.clinicWebsite) {
    footerLines.push(`<a href="${branding.clinicWebsite}" style="color: ${branding.primaryColor};">${branding.clinicWebsite}</a>`);
  }

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${branding.clinicName}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f4f4f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;">
  <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color: #f4f4f5;">
    <tr>
      <td style="padding: 40px 20px;">
        <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="600" style="margin: 0 auto; background-color: white; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
          <!-- Header -->
          <tr>
            <td style="background-color: ${branding.primaryColor}; padding: 30px; text-align: center;">
              ${headerContent}
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding: 40px 30px; color: #333; line-height: 1.6; font-size: 16px;">
              ${bodyHtml}
              ${buttonHtml}
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="background-color: #f9fafb; padding: 25px 30px; text-align: center; border-top: 1px solid #e5e7eb;">
              <p style="margin: 0 0 10px 0; font-weight: 600; color: #333; font-size: 14px;">${branding.clinicName}</p>
              ${footerLines.map(line => `<p style="margin: 5px 0; color: #666; font-size: 13px;">${line}</p>`).join('')}
            </td>
          </tr>
        </table>
        <!-- Unsubscribe -->
        <p style="text-align: center; margin-top: 20px; color: #9ca3af; font-size: 12px;">
          This email was sent by ${branding.clinicName}.
        </p>
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();
}

/**
 * Check if email service is configured
 *
 * Returns true when SMTP settings are available
 */
export function isEmailConfigured(): boolean {
  const smtpHost = process.env.SMTP_HOST;
  const smtpPort = process.env.SMTP_PORT;
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;

  return !!(smtpHost && smtpPort && smtpUser && smtpPass);
}

/**
 * Send an email via SMTP
 */
export async function sendEmail(options: EmailOptions): Promise<EmailResult> {
  const { to, subject, html, text, from, replyTo } = options;

  // Check if email is configured
  if (!isEmailConfigured()) {
    console.log('[Email Service] Email not configured. Would send:', {
      to,
      subject,
      textPreview: text?.substring(0, 100) || html.substring(0, 100),
    });

    return {
      success: false,
      error: 'Email service not configured. Please set up SMTP settings.',
    };
  }

  const emailTransporter = await getTransporter();
  if (!emailTransporter) {
    return {
      success: false,
      error: 'Failed to create email transporter',
    };
  }

  try {
    const fromAddress = from || process.env.SMTP_USER;

    const info = await emailTransporter.sendMail({
      from: fromAddress,
      to,
      subject,
      text: text || '',
      html,
      replyTo: replyTo || fromAddress,
    });

    console.log('[Email Service] Email sent successfully:', {
      to,
      subject,
      messageId: info.messageId,
    });

    return {
      success: true,
      messageId: info.messageId,
    };
  } catch (error: any) {
    console.error('[Email Service] Failed to send email:', error.message);
    return {
      success: false,
      error: error.message || 'Failed to send email',
    };
  }
}

/**
 * Send form link email to patient with rich HTML branding
 */
export async function sendFormLinkEmail(
  toEmail: string,
  language: 'en' | 'es',
  templateData: EmailTemplateData
): Promise<EmailResult> {
  // Get clinic settings for email template and branding
  const clinicSettings = await db.getClinicSettings();
  
  // Get the appropriate template based on language
  const template = language === 'es' 
    ? clinicSettings.formsEmailTemplateEs 
    : clinicSettings.formsEmailTemplateEn;
  
  if (!template) {
    return {
      success: false,
      error: `No email template configured for language: ${language}`,
    };
  }
  
  // Replace placeholders in template
  const emailBody = replaceEmailPlaceholders(template, {
    ...templateData,
    clinicName: templateData.clinicName || clinicSettings.clinicName,
    clinicPhone: templateData.clinicPhone || clinicSettings.clinicPhoneNumber,
    clinicEmail: templateData.clinicEmail || clinicSettings.clinicEmail || '',
  });
  
  // Create subject line from template or default
  const subjectTemplate = language === 'es'
    ? (clinicSettings as any).formsEmailSubjectEs || `[clinic_name] - Por Favor Complete Sus Formularios Médicos`
    : (clinicSettings as any).formsEmailSubjectEn || `[clinic_name] - Please Complete Your Medical Forms`;
  
  const subject = replaceEmailPlaceholders(subjectTemplate, {
    ...templateData,
    clinicName: templateData.clinicName || clinicSettings.clinicName,
    clinicPhone: templateData.clinicPhone || clinicSettings.clinicPhoneNumber,
    clinicEmail: templateData.clinicEmail || clinicSettings.clinicEmail || '',
  });
  
  // Build branding object
  const branding: EmailBranding = {
    logoUrl: (clinicSettings as any).clinicLogoUrl || undefined,
    primaryColor: (clinicSettings as any).clinicPrimaryColor || '#2563eb',
    clinicName: clinicSettings.clinicName,
    clinicPhone: clinicSettings.clinicPhoneNumber,
    clinicEmail: clinicSettings.clinicEmail || undefined,
    clinicAddress: (clinicSettings as any).clinicAddress || undefined,
    clinicWebsite: (clinicSettings as any).clinicWebsite || undefined,
  };
  
  // Generate rich HTML email with branding
  const buttonText = language === 'es' ? 'Completar Formularios' : 'Complete Forms';
  const html = generateRichHtmlEmail(emailBody, branding, buttonText, templateData.formLink);
  
  return sendEmail({
    to: toEmail,
    subject,
    html,
    text: emailBody,
    replyTo: clinicSettings.clinicEmail || undefined,
  });
}

/**
 * Send appointment reminder email with rich HTML branding
 */
export async function sendReminderEmail(
  toEmail: string,
  language: 'en' | 'es',
  templateData: EmailTemplateData,
  customTemplate?: string
): Promise<EmailResult> {
  const clinicSettings = await db.getClinicSettings();
  
  // Use custom template or fall back to forms template
  const template = customTemplate || (language === 'es' 
    ? clinicSettings.formsEmailTemplateEs 
    : clinicSettings.formsEmailTemplateEn);
  
  if (!template) {
    return {
      success: false,
      error: `No email template configured for language: ${language}`,
    };
  }
  
  const emailBody = replaceEmailPlaceholders(template, {
    ...templateData,
    clinicName: templateData.clinicName || clinicSettings.clinicName,
    clinicPhone: templateData.clinicPhone || clinicSettings.clinicPhoneNumber,
    clinicEmail: templateData.clinicEmail || clinicSettings.clinicEmail || '',
  });
  
  const subject = language === 'es'
    ? `${clinicSettings.clinicName} - Recordatorio de cita`
    : `${clinicSettings.clinicName} - Appointment Reminder`;
  
  // Build branding object
  const branding: EmailBranding = {
    logoUrl: (clinicSettings as any).clinicLogoUrl || undefined,
    primaryColor: (clinicSettings as any).clinicPrimaryColor || '#2563eb',
    clinicName: clinicSettings.clinicName,
    clinicPhone: clinicSettings.clinicPhoneNumber,
    clinicEmail: clinicSettings.clinicEmail || undefined,
    clinicAddress: (clinicSettings as any).clinicAddress || undefined,
    clinicWebsite: (clinicSettings as any).clinicWebsite || undefined,
  };
  
  // Generate rich HTML email with branding
  const html = generateRichHtmlEmail(emailBody, branding);
  
  return sendEmail({
    to: toEmail,
    subject,
    html,
    text: emailBody,
    replyTo: clinicSettings.clinicEmail || undefined,
  });
}

/**
 * Send recall campaign email with rich HTML branding
 */
export async function sendRecallEmail(
  toEmail: string,
  language: 'en' | 'es',
  templateData: EmailTemplateData,
  customTemplate?: string
): Promise<EmailResult> {
  const clinicSettings = await db.getClinicSettings();
  
  const template = customTemplate || (language === 'es' 
    ? clinicSettings.formsEmailTemplateEs 
    : clinicSettings.formsEmailTemplateEn);
  
  if (!template) {
    return {
      success: false,
      error: `No email template configured for language: ${language}`,
    };
  }
  
  const emailBody = replaceEmailPlaceholders(template, {
    ...templateData,
    clinicName: templateData.clinicName || clinicSettings.clinicName,
    clinicPhone: templateData.clinicPhone || clinicSettings.clinicPhoneNumber,
    clinicEmail: templateData.clinicEmail || clinicSettings.clinicEmail || '',
  });
  
  // Build branding object
  const branding: EmailBranding = {
    logoUrl: (clinicSettings as any).clinicLogoUrl || undefined,
    primaryColor: (clinicSettings as any).clinicPrimaryColor || '#2563eb',
    clinicName: clinicSettings.clinicName,
    clinicPhone: clinicSettings.clinicPhoneNumber,
    clinicEmail: clinicSettings.clinicEmail || undefined,
    clinicAddress: (clinicSettings as any).clinicAddress || undefined,
    clinicWebsite: (clinicSettings as any).clinicWebsite || undefined,
  };
  
  // Generate rich HTML email with branding
  const html = generateRichHtmlEmail(emailBody, branding);
  
  const subject = language === 'es'
    ? `${clinicSettings.clinicName} - Es hora de programar su cita`
    : `${clinicSettings.clinicName} - Time to schedule your appointment`;

  return sendEmail({
    to: toEmail,
    subject,
    html,
    text: emailBody,
    replyTo: clinicSettings.clinicEmail || undefined,
  });
}

/**
 * Send password reset email
 */
export async function sendPasswordResetEmail(
  toEmail: string,
  resetToken: string,
  userName?: string
): Promise<EmailResult> {
  // Build the reset URL
  const baseUrl = process.env.VITE_APP_URL || 'http://localhost:3000';
  const resetUrl = `${baseUrl}/reset-password?token=${resetToken}`;

  const firstName = userName?.split(' ')[0] || 'User';

  // Build email content
  const subject = 'Password Reset Request';

  const textContent = `
Hi ${firstName},

We received a request to reset your password. Click the link below to create a new password:

${resetUrl}

This link will expire in 1 hour.

If you didn't request a password reset, you can safely ignore this email. Your password will remain unchanged.

Best regards,
The Modulo Team
`.trim();

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Password Reset</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f4f4f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;">
  <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color: #f4f4f5;">
    <tr>
      <td style="padding: 40px 20px;">
        <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="600" style="margin: 0 auto; background-color: white; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
          <!-- Header -->
          <tr>
            <td style="background-color: #2563eb; padding: 30px; text-align: center;">
              <span style="color: white; font-size: 24px; font-weight: bold;">Password Reset</span>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding: 40px 30px; color: #333; line-height: 1.6; font-size: 16px;">
              <p style="margin: 0 0 20px 0;">Hi ${firstName},</p>
              <p style="margin: 0 0 20px 0;">We received a request to reset your password. Click the button below to create a new password:</p>

              <div style="margin: 30px 0; text-align: center;">
                <a href="${resetUrl}" style="
                  display: inline-block;
                  background-color: #2563eb;
                  color: white;
                  padding: 14px 28px;
                  text-decoration: none;
                  border-radius: 6px;
                  font-weight: 600;
                  font-size: 16px;
                ">Reset Password</a>
              </div>

              <p style="margin: 0 0 20px 0; color: #666; font-size: 14px;">This link will expire in 1 hour.</p>
              <p style="margin: 0 0 20px 0; color: #666; font-size: 14px;">If you didn't request a password reset, you can safely ignore this email. Your password will remain unchanged.</p>

              <p style="margin: 20px 0 0 0; color: #999; font-size: 12px;">If the button doesn't work, copy and paste this link into your browser:<br>
              <a href="${resetUrl}" style="color: #2563eb; word-break: break-all;">${resetUrl}</a></p>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="background-color: #f9fafb; padding: 25px 30px; text-align: center; border-top: 1px solid #e5e7eb;">
              <p style="margin: 0; color: #666; font-size: 13px;">This email was sent by Modulo.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`.trim();

  return sendEmail({
    to: toEmail,
    subject,
    html,
    text: textContent,
  });
}
