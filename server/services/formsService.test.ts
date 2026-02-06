import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Location } from '../../drizzle/schema';

// Import the formatLocationAddress function by extracting it
// Since it's not exported, we'll test the SMS placeholder replacement behavior
// by testing the full flow or by re-implementing the logic for testing

/**
 * Format full address from location object
 * This mirrors the function in formsService.ts for testing purposes
 */
function formatLocationAddress(location: Location | null | undefined): string {
  if (!location) return '';

  const parts: string[] = [];
  if (location.address) parts.push(location.address);

  // Build city, state ZIP portion
  const cityStateZip: string[] = [];
  if (location.city) cityStateZip.push(location.city);
  if (location.state) {
    if (location.zipCode) {
      cityStateZip.push(`${location.state} ${location.zipCode}`);
    } else {
      cityStateZip.push(location.state);
    }
  } else if (location.zipCode) {
    cityStateZip.push(location.zipCode);
  }

  if (cityStateZip.length > 0) {
    parts.push(cityStateZip.join(', '));
  }

  return parts.join(', ');
}

/**
 * Replace placeholders in SMS template
 * This mirrors the replacement logic in formsService.ts
 */
function replaceSmsPlaceholders(
  template: string,
  data: {
    patientName: string;
    patientFirstName: string;
    appointmentDate: string;
    appointmentTime: string;
    formLink: string;
    clinicName: string;
    clinicPhone: string;
    clinicEmail: string;
    location: Location | null;
  }
): string {
  return template
    .replace(/\[patient_name\]/g, data.patientName)
    .replace(/\[patient_first_name\]/g, data.patientFirstName)
    .replace(/\[appointment_date\]/g, data.appointmentDate)
    .replace(/\[appointment_time\]/g, data.appointmentTime)
    .replace(/\[form_link\]/g, data.formLink)
    .replace(/\[clinic_name\]/g, data.clinicName || '')
    .replace(/\[clinic_phone\]/g, data.clinicPhone || '')
    .replace(/\[clinic_email\]/g, data.clinicEmail || '')
    .replace(/\[location\]/g, data.location?.name || data.clinicName || '')
    .replace(/\[location_address\]/g, formatLocationAddress(data.location));
}

describe('FormsService', () => {
  describe('formatLocationAddress', () => {
    it('should return empty string for null location', () => {
      expect(formatLocationAddress(null)).toBe('');
    });

    it('should return empty string for undefined location', () => {
      expect(formatLocationAddress(undefined)).toBe('');
    });

    it('should format full address with all fields', () => {
      const location: Location = {
        id: 1,
        name: 'Pasadena Office',
        address: '123 Main St',
        city: 'Pasadena',
        state: 'CA',
        zipCode: '91101',
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const result = formatLocationAddress(location);
      expect(result).toBe('123 Main St, Pasadena, CA 91101');
    });

    it('should handle missing zipCode', () => {
      const location: Location = {
        id: 1,
        name: 'Pasadena Office',
        address: '123 Main St',
        city: 'Pasadena',
        state: 'CA',
        zipCode: '',
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const result = formatLocationAddress(location);
      expect(result).toBe('123 Main St, Pasadena, CA');
    });

    it('should handle missing state', () => {
      const location: Location = {
        id: 1,
        name: 'Pasadena Office',
        address: '123 Main St',
        city: 'Pasadena',
        state: '',
        zipCode: '91101',
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const result = formatLocationAddress(location);
      expect(result).toBe('123 Main St, Pasadena, 91101');
    });

    it('should handle missing city', () => {
      const location: Location = {
        id: 1,
        name: 'Pasadena Office',
        address: '123 Main St',
        city: '',
        state: 'CA',
        zipCode: '91101',
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const result = formatLocationAddress(location);
      expect(result).toBe('123 Main St, CA 91101');
    });

    it('should handle only address', () => {
      const location: Location = {
        id: 1,
        name: 'Pasadena Office',
        address: '123 Main St',
        city: '',
        state: '',
        zipCode: '',
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const result = formatLocationAddress(location);
      expect(result).toBe('123 Main St');
    });
  });

  describe('SMS Placeholder Replacement', () => {
    const mockLocation: Location = {
      id: 1,
      name: 'Pasadena Office',
      address: '123 Main St',
      city: 'Pasadena',
      state: 'CA',
      zipCode: '91101',
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const baseData = {
      patientName: 'John Doe',
      patientFirstName: 'John',
      appointmentDate: 'Jan 15, 2026',
      appointmentTime: '10:30 AM',
      formLink: 'https://forms.example.com/abc123',
      clinicName: 'Kids & Teens Medical',
      clinicPhone: '(818) 555-1234',
      clinicEmail: 'info@kidsmedical.com',
    };

    it('should replace [location] placeholder with location name', () => {
      const template = 'Your appointment is at [location].';
      const result = replaceSmsPlaceholders(template, { ...baseData, location: mockLocation });
      expect(result).toBe('Your appointment is at Pasadena Office.');
    });

    it('should replace [location_address] placeholder with full address', () => {
      const template = 'Visit us at [location_address].';
      const result = replaceSmsPlaceholders(template, { ...baseData, location: mockLocation });
      expect(result).toBe('Visit us at 123 Main St, Pasadena, CA 91101.');
    });

    it('should replace both location placeholders in same template', () => {
      const template = 'Appointment at [location] ([location_address])';
      const result = replaceSmsPlaceholders(template, { ...baseData, location: mockLocation });
      expect(result).toBe('Appointment at Pasadena Office (123 Main St, Pasadena, CA 91101)');
    });

    it('should fall back to clinicName when location is null', () => {
      const template = 'Your appointment is at [location].';
      const result = replaceSmsPlaceholders(template, { ...baseData, location: null });
      expect(result).toBe('Your appointment is at Kids & Teens Medical.');
    });

    it('should replace [location_address] with empty string when location is null', () => {
      const template = 'Address: [location_address]';
      const result = replaceSmsPlaceholders(template, { ...baseData, location: null });
      expect(result).toBe('Address: ');
    });

    it('should replace all standard placeholders correctly', () => {
      const template = 'Hi [patient_first_name]! Appointment on [appointment_date] at [appointment_time] at [location]. Forms: [form_link]. Call [clinic_phone].';
      const result = replaceSmsPlaceholders(template, { ...baseData, location: mockLocation });
      expect(result).toBe('Hi John! Appointment on Jan 15, 2026 at 10:30 AM at Pasadena Office. Forms: https://forms.example.com/abc123. Call (818) 555-1234.');
    });

    it('should handle multiple occurrences of same placeholder', () => {
      const template = '[location] is great! Come to [location] today!';
      const result = replaceSmsPlaceholders(template, { ...baseData, location: mockLocation });
      expect(result).toBe('Pasadena Office is great! Come to Pasadena Office today!');
    });

    it('should handle Spanish appointment reminder template', () => {
      const template = '¡Hola [patient_first_name]! Recordatorio de su cita en [location] el [appointment_date] a las [appointment_time]. Formularios: [form_link]';
      const result = replaceSmsPlaceholders(template, { ...baseData, location: mockLocation });
      expect(result).toBe('¡Hola John! Recordatorio de su cita en Pasadena Office el Jan 15, 2026 a las 10:30 AM. Formularios: https://forms.example.com/abc123');
    });

    it('should handle template with all placeholders', () => {
      const template = '[patient_name] ([patient_first_name]) - [appointment_date] [appointment_time] at [location] ([location_address]). Link: [form_link]. Contact: [clinic_name] [clinic_phone] [clinic_email]';
      const result = replaceSmsPlaceholders(template, { ...baseData, location: mockLocation });
      expect(result).toBe('John Doe (John) - Jan 15, 2026 10:30 AM at Pasadena Office (123 Main St, Pasadena, CA 91101). Link: https://forms.example.com/abc123. Contact: Kids & Teens Medical (818) 555-1234 info@kidsmedical.com');
    });
  });

  describe('Location Data Validation', () => {
    it('should validate that location has required fields for address formatting', () => {
      // This test ensures the location schema matches what's needed for address formatting
      const validLocation: Location = {
        id: 1,
        name: 'Test Location',
        address: '123 Test St',
        city: 'Test City',
        state: 'CA',
        zipCode: '12345',
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const address = formatLocationAddress(validLocation);
      expect(address).toContain('123 Test St');
      expect(address).toContain('Test City');
      expect(address).toContain('CA');
      expect(address).toContain('12345');
    });

    it('should handle location with empty string fields', () => {
      const locationWithEmptyFields: Location = {
        id: 1,
        name: 'Empty Fields Location',
        address: '',
        city: '',
        state: '',
        zipCode: '',
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const address = formatLocationAddress(locationWithEmptyFields);
      expect(address).toBe('');
    });
  });
});
