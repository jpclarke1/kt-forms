/**
 * Validation patterns and utilities for form fields
 */

export const VALIDATION_PRESETS = {
  email: {
    name: 'Email',
    pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$',
    description: 'Valid email address',
    example: 'user@example.com',
  },
  phone: {
    name: 'Phone Number',
    pattern: '^\\+?1?\\d{9,15}$',
    description: 'Valid phone number (9-15 digits)',
    example: '+1234567890',
  },
  ssn: {
    name: 'Social Security Number',
    pattern: '^\\d{3}-\\d{2}-\\d{4}$',
    description: 'SSN format (XXX-XX-XXXX)',
    example: '123-45-6789',
  },
  date: {
    name: 'Date (MM/DD/YYYY)',
    pattern: '^(0[1-9]|1[0-2])/(0[1-9]|[12]\\d|3[01])/\\d{4}$',
    description: 'Date in MM/DD/YYYY format',
    example: '01/15/2024',
  },
  zipcode: {
    name: 'US Zip Code',
    pattern: '^\\d{5}(-\\d{4})?$',
    description: 'US zip code (5 or 9 digits)',
    example: '12345 or 12345-6789',
  },
  number: {
    name: 'Number Only',
    pattern: '^\\d+(\\.\\d+)?$',
    description: 'Positive numbers with optional decimals',
    example: '123 or 123.45',
  },
  alphanumeric: {
    name: 'Alphanumeric',
    pattern: '^[a-zA-Z0-9]+$',
    description: 'Letters and numbers only',
    example: 'ABC123',
  },
  url: {
    name: 'URL',
    pattern: '^https?:\\/\\/(www\\.)?[-a-zA-Z0-9@:%._\\+~#=]{1,256}\\.[a-zA-Z0-9()]{1,6}\\b([-a-zA-Z0-9()@:%_\\+.~#?&//=]*)$',
    description: 'Valid URL',
    example: 'https://example.com',
  },
} as const;

export type ValidationPresetKey = keyof typeof VALIDATION_PRESETS;

export function getValidationPreset(key: ValidationPresetKey) {
  return VALIDATION_PRESETS[key];
}

export function validateField(value: string, pattern?: string | null): { valid: boolean; error?: string } {
  if (!pattern) {
    return { valid: true };
  }

  try {
    const regex = new RegExp(pattern);
    if (!regex.test(value)) {
      return { valid: false, error: 'Invalid format' };
    }
    return { valid: true };
  } catch (error) {
    return { valid: false, error: 'Invalid validation pattern' };
  }
}

export function getPresetOptions() {
  return Object.entries(VALIDATION_PRESETS).map(([key, value]) => ({
    value: key,
    label: value.name,
    description: value.description,
  }));
}

/**
 * Result of phone number normalization and validation
 */
export interface PhoneValidationResult {
  /** Whether the phone number is valid */
  valid: boolean;
  /** Normalized phone number (10 digits for US) or null if invalid */
  normalized: string | null;
  /** Error message if invalid */
  error?: string;
  /** Warning message for non-critical issues (e.g., cleaned up formatting) */
  warning?: string;
}

/**
 * Normalizes and validates a phone number for import
 *
 * Handles common import issues:
 * - Floating point artifacts (e.g., "3106586235.0" → "3106586235")
 * - Country code prefixes (+1, 1)
 * - Formatting characters (dashes, parentheses, spaces)
 * - E.164 format (+1XXXXXXXXXX)
 *
 * @param phone - Raw phone number from import
 * @returns Validation result with normalized phone or error
 *
 * @example
 * normalizeAndValidatePhone("3106586235.0")  // { valid: true, normalized: "3106586235", warning: "Removed '.0' suffix" }
 * normalizeAndValidatePhone("+1 (310) 658-6235")  // { valid: true, normalized: "3106586235" }
 * normalizeAndValidatePhone("123")  // { valid: false, normalized: null, error: "Phone number must be 10 digits" }
 */
export function normalizeAndValidatePhone(phone: string | null | undefined): PhoneValidationResult {
  if (!phone || !phone.trim()) {
    return { valid: true, normalized: null }; // Empty is valid (optional field)
  }

  let cleaned = phone.trim();
  let warning: string | undefined;

  // Fix 1: Remove floating point artifact from CSV import (e.g., "3106586235.0")
  if (/\.\d+$/.test(cleaned)) {
    cleaned = cleaned.replace(/\.\d+$/, '');
    warning = "Removed decimal suffix from phone number";
  }

  // Fix 2: Remove all non-digit characters except leading +
  const hasPlus = cleaned.startsWith('+');
  cleaned = cleaned.replace(/\D/g, '');

  // Fix 3: Handle country code
  // If 11 digits starting with 1, remove the leading 1 (US country code)
  if (cleaned.length === 11 && cleaned.startsWith('1')) {
    cleaned = cleaned.substring(1);
  }
  // If it had a + prefix with 11 digits starting with 1, also remove the 1
  if (hasPlus && cleaned.length === 11 && cleaned.startsWith('1')) {
    cleaned = cleaned.substring(1);
  }

  // Validate: US phone numbers should be exactly 10 digits
  if (cleaned.length === 0) {
    return { valid: false, normalized: null, error: "Phone number contains no digits" };
  }

  if (cleaned.length < 10) {
    return {
      valid: false,
      normalized: null,
      error: `Phone number too short (${cleaned.length} digits, expected 10)`
    };
  }

  if (cleaned.length > 10) {
    return {
      valid: false,
      normalized: null,
      error: `Phone number too long (${cleaned.length} digits, expected 10)`
    };
  }

  // Additional validation: US area codes don't start with 0 or 1
  if (cleaned.startsWith('0') || cleaned.startsWith('1')) {
    return {
      valid: false,
      normalized: null,
      error: `Invalid area code (cannot start with ${cleaned[0]})`
    };
  }

  return { valid: true, normalized: cleaned, warning };
}

/**
 * Validates an email address format
 *
 * @param email - Email address to validate
 * @returns Validation result
 */
export function validateEmail(email: string | null | undefined): { valid: boolean; error?: string } {
  if (!email || !email.trim()) {
    return { valid: true }; // Empty is valid (optional field)
  }

  const pattern = new RegExp(VALIDATION_PRESETS.email.pattern);
  if (!pattern.test(email.trim())) {
    return { valid: false, error: "Invalid email format" };
  }

  return { valid: true };
}
