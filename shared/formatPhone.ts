/**
 * Format a phone number for display
 * Converts +18082762490 to +1 (808) 276-2490
 */
export function formatPhoneNumber(phone: string | null | undefined): string {
  if (!phone) return "";
  
  // Remove all non-digit characters except the leading +
  const hasPlus = phone.startsWith("+");
  const digits = phone.replace(/\D/g, "");
  
  // Handle US phone numbers (11 digits starting with 1, or 10 digits)
  if (digits.length === 11 && digits.startsWith("1")) {
    // Format as +1 (XXX) XXX-XXXX
    const countryCode = digits.substring(0, 1);
    const areaCode = digits.substring(1, 4);
    const prefix = digits.substring(4, 7);
    const lineNumber = digits.substring(7, 11);
    return `+${countryCode} (${areaCode}) ${prefix}-${lineNumber}`;
  } else if (digits.length === 10) {
    // Format as +1 (XXX) XXX-XXXX (assume US)
    const areaCode = digits.substring(0, 3);
    const prefix = digits.substring(3, 6);
    const lineNumber = digits.substring(6, 10);
    return `+1 (${areaCode}) ${prefix}-${lineNumber}`;
  } else if (digits.length > 10) {
    // International number - format with country code
    const countryCode = digits.substring(0, digits.length - 10);
    const rest = digits.substring(digits.length - 10);
    const areaCode = rest.substring(0, 3);
    const prefix = rest.substring(3, 6);
    const lineNumber = rest.substring(6, 10);
    return `+${countryCode} (${areaCode}) ${prefix}-${lineNumber}`;
  }
  
  // Return original if we can't format it
  return hasPlus ? phone : `+${phone}`;
}
