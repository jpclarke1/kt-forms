import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  replaceEmailPlaceholders,
  textToHtml,
  generateRichHtmlEmail,
  isEmailConfigured,
  EmailTemplateData,
  EmailBranding,
} from './emailService';

describe('Email Service', () => {
  describe('replaceEmailPlaceholders', () => {
    it('should replace all placeholders with actual values', () => {
      const template = 'Hi [patient_name], your appointment is on [appointment_date] at [appointment_time]. Link: [form_link]. Call [clinic_name] at [clinic_phone].';
      const data: EmailTemplateData = {
        patientName: 'John Doe',
        patientFirstName: 'John',
        appointmentDate: 'January 15, 2026',
        appointmentTime: '10:30 AM',
        formLink: 'https://example.com/forms/abc123',
        clinicName: 'Kids & Teens Medical',
        clinicPhone: '(818) 555-1234',
      };

      const result = replaceEmailPlaceholders(template, data);

      expect(result).toBe('Hi John Doe, your appointment is on January 15, 2026 at 10:30 AM. Link: https://example.com/forms/abc123. Call Kids & Teens Medical at (818) 555-1234.');
    });

    it('should replace [patient_first_name] placeholder', () => {
      const template = 'Hello [patient_first_name]!';
      const data: EmailTemplateData = {
        patientName: 'John Doe',
        patientFirstName: 'John',
        clinicName: 'Test Clinic',
        clinicPhone: '555-1234',
      };

      const result = replaceEmailPlaceholders(template, data);

      expect(result).toBe('Hello John!');
    });

    it('should handle empty optional fields', () => {
      const template = 'Date: [appointment_date], Time: [appointment_time]';
      const data: EmailTemplateData = {
        patientName: 'Jane',
        patientFirstName: 'Jane',
        clinicName: 'Clinic',
        clinicPhone: '555-0000',
      };

      const result = replaceEmailPlaceholders(template, data);

      expect(result).toBe('Date: , Time: ');
    });

    it('should replace [location] placeholder with location name', () => {
      const template = 'Your appointment is at [location].';
      const data: EmailTemplateData = {
        patientName: 'John Doe',
        patientFirstName: 'John',
        clinicName: 'Kids & Teens Medical',
        clinicPhone: '555-1234',
        location: 'Pasadena Office',
      };

      const result = replaceEmailPlaceholders(template, data);

      expect(result).toBe('Your appointment is at Pasadena Office.');
    });

    it('should replace [location_address] placeholder with full address', () => {
      const template = 'Visit us at [location_address].';
      const data: EmailTemplateData = {
        patientName: 'John Doe',
        patientFirstName: 'John',
        clinicName: 'Kids & Teens Medical',
        clinicPhone: '555-1234',
        locationAddress: '123 Main St, Pasadena, CA 91101',
      };

      const result = replaceEmailPlaceholders(template, data);

      expect(result).toBe('Visit us at 123 Main St, Pasadena, CA 91101.');
    });

    it('should replace both [location] and [location_address] in same template', () => {
      const template = 'Your appointment at [location] is located at [location_address].';
      const data: EmailTemplateData = {
        patientName: 'John Doe',
        patientFirstName: 'John',
        clinicName: 'Kids & Teens Medical',
        clinicPhone: '555-1234',
        location: 'Pasadena Office',
        locationAddress: '123 Main St, Pasadena, CA 91101',
      };

      const result = replaceEmailPlaceholders(template, data);

      expect(result).toBe('Your appointment at Pasadena Office is located at 123 Main St, Pasadena, CA 91101.');
    });

    it('should fall back to clinicName when location is not provided', () => {
      const template = 'Your appointment is at [location].';
      const data: EmailTemplateData = {
        patientName: 'John Doe',
        patientFirstName: 'John',
        clinicName: 'Kids & Teens Medical',
        clinicPhone: '555-1234',
        // location not provided
      };

      const result = replaceEmailPlaceholders(template, data);

      expect(result).toBe('Your appointment is at Kids & Teens Medical.');
    });

    it('should replace [location_address] with empty string when not provided', () => {
      const template = 'Address: [location_address]';
      const data: EmailTemplateData = {
        patientName: 'John Doe',
        patientFirstName: 'John',
        clinicName: 'Kids & Teens Medical',
        clinicPhone: '555-1234',
        // locationAddress not provided
      };

      const result = replaceEmailPlaceholders(template, data);

      expect(result).toBe('Address: ');
    });
  });

  describe('textToHtml', () => {
    it('should convert plain text to HTML with line breaks', () => {
      const text = 'Hello\nWorld';
      const result = textToHtml(text);

      expect(result).toContain('Hello<br>World');
      expect(result).toContain('<!DOCTYPE html>');
      expect(result).toContain('<body>');
    });

    it('should escape HTML entities', () => {
      const text = '<script>alert("xss")</script>';
      const result = textToHtml(text);

      expect(result).toContain('&lt;script&gt;');
      expect(result).not.toContain('<script>');
    });

    it('should convert URLs to links', () => {
      const text = 'Visit https://example.com for more info';
      const result = textToHtml(text);

      expect(result).toContain('<a href="https://example.com">https://example.com</a>');
    });
  });

  describe('generateRichHtmlEmail', () => {
    const defaultBranding: EmailBranding = {
      primaryColor: '#2563eb',
      clinicName: 'Test Clinic',
      clinicPhone: '(555) 123-4567',
    };

    it('should generate HTML email with clinic name in header when no logo', () => {
      const result = generateRichHtmlEmail('Test body content', defaultBranding);

      expect(result).toContain('Test Clinic');
      expect(result).toContain('Test body content');
      expect(result).toContain('#2563eb');
      expect(result).toContain('<!DOCTYPE html>');
    });

    it('should include logo image when logoUrl is provided', () => {
      const brandingWithLogo: EmailBranding = {
        ...defaultBranding,
        logoUrl: 'https://example.com/logo.png',
      };

      const result = generateRichHtmlEmail('Body', brandingWithLogo);

      expect(result).toContain('<img src="https://example.com/logo.png"');
      expect(result).toContain('alt="Test Clinic"');
    });

    it('should include button when buttonText and buttonUrl are provided', () => {
      const result = generateRichHtmlEmail(
        'Please complete your forms',
        defaultBranding,
        'Complete Forms',
        'https://example.com/forms/123'
      );

      expect(result).toContain('Complete Forms');
      expect(result).toContain('href="https://example.com/forms/123"');
      expect(result).toContain('background-color: #2563eb');
    });

    it('should not include button when buttonUrl is not provided', () => {
      const result = generateRichHtmlEmail('Body content', defaultBranding);

      // Should not have the button styling
      expect(result).not.toContain('padding: 14px 28px');
    });

    it('should include footer with clinic address when provided', () => {
      const brandingWithAddress: EmailBranding = {
        ...defaultBranding,
        clinicAddress: '123 Main St\nSuite 100\nLos Angeles, CA',
      };

      const result = generateRichHtmlEmail('Body', brandingWithAddress);

      expect(result).toContain('123 Main St');
      expect(result).toContain('Suite 100');
    });

    it('should include clinic email in footer when provided', () => {
      const brandingWithEmail: EmailBranding = {
        ...defaultBranding,
        clinicEmail: 'info@clinic.com',
      };

      const result = generateRichHtmlEmail('Body', brandingWithEmail);

      expect(result).toContain('mailto:info@clinic.com');
      expect(result).toContain('info@clinic.com');
    });

    it('should include website link in footer when provided', () => {
      const brandingWithWebsite: EmailBranding = {
        ...defaultBranding,
        clinicWebsite: 'https://www.clinic.com',
      };

      const result = generateRichHtmlEmail('Body', brandingWithWebsite);

      expect(result).toContain('href="https://www.clinic.com"');
    });

    it('should use custom primary color throughout email', () => {
      const brandingCustomColor: EmailBranding = {
        ...defaultBranding,
        primaryColor: '#ff5500',
      };

      const result = generateRichHtmlEmail('Body', brandingCustomColor, 'Click', 'https://example.com');

      expect(result).toContain('background-color: #ff5500');
    });

    it('should escape HTML in body text to prevent XSS', () => {
      const result = generateRichHtmlEmail('<script>alert("xss")</script>', defaultBranding);

      expect(result).toContain('&lt;script&gt;');
      expect(result).not.toContain('<script>alert');
    });

    it('should convert line breaks in body to HTML breaks', () => {
      const result = generateRichHtmlEmail('Line 1\nLine 2\nLine 3', defaultBranding);

      expect(result).toContain('Line 1<br>Line 2<br>Line 3');
    });
  });

  describe('isEmailConfigured', () => {
    beforeEach(() => {
      // Clear all SMTP env vars
      delete process.env.SMTP_HOST;
      delete process.env.SMTP_PORT;
      delete process.env.SMTP_USER;
      delete process.env.SMTP_PASS;
    });

    it('should return false when no SMTP settings are configured', () => {
      expect(isEmailConfigured()).toBe(false);
    });

    it('should return false when only some SMTP settings are configured', () => {
      process.env.SMTP_HOST = 'smtp.example.com';
      process.env.SMTP_PORT = '587';
      // Missing SMTP_USER and SMTP_PASSWORD

      expect(isEmailConfigured()).toBe(false);
    });

    it('should return true when all SMTP settings are configured', () => {
      process.env.SMTP_HOST = 'smtp.example.com';
      process.env.SMTP_PORT = '587';
      process.env.SMTP_USER = 'user@example.com';
      process.env.SMTP_PASS = 'password123';

      expect(isEmailConfigured()).toBe(true);
    });
  });
});
