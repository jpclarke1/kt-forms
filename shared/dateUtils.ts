/**
 * Date utility functions to handle dates consistently in Los Angeles timezone.
 * 
 * IMPORTANT: All date/time operations in this application use Los Angeles timezone
 * (PST/PDT) to ensure consistency across international call centers.
 * 
 * The problem: When JavaScript parses a date string like "2001-08-24", it interprets
 * it as UTC midnight. When displayed in a local timezone (like PST which is UTC-8),
 * it becomes "2001-08-23" in the evening - a 1-day shift.
 * 
 * Additionally, when Drizzle ORM returns a DATE column from MySQL, it creates a
 * JavaScript Date object at UTC midnight for that date. Using getDate() on this
 * object in a non-UTC timezone will return the wrong day.
 * 
 * Solution: Always use UTC methods (getUTCFullYear, getUTCMonth, getUTCDate) when
 * extracting date components from Date objects that represent dates (not datetimes).
 * For datetime displays, always use Los Angeles timezone.
 */

// Re-export timezone utilities for convenience
export { 
  LA_TIMEZONE,
  getNowLA,
  toLA,
  formatDateLA,
  formatDateOnlyLA,
  formatDateLongLA,
  formatDateFullLA,
  formatTimeLA,
  formatTimeOnlyLA,
  formatDateTimeLA,
  formatDateTimeShortLA,
  formatDateForInputLA,
  formatDateDisplayLA,
  startOfDayLA,
  endOfDayLA,
  isTodayLA,
  isTomorrowLA,
  getRelativeTimeLA,
  formatTimeWithTzLA,
  formatDateTimeWithTzLA,
  diffInDaysLA,
  addDaysLA,
  getLATimezoneAbbr,
  getTodayLA,
  parseDateLA,
  getDateSeparatorLabelLA,
  getDateKeyLA,
} from './timezone';

/**
 * Parse a date input into year, month, day components.
 * Handles both Date objects (using UTC) and date strings.
 */
function extractDateComponents(dateInput: string | Date | null | undefined): { year: number; month: number; day: number } | null {
  if (!dateInput) return null;
  
  // If it's a Date object, use UTC methods to avoid timezone issues
  if (dateInput instanceof Date) {
    if (isNaN(dateInput.getTime())) return null;
    return {
      year: dateInput.getUTCFullYear(),
      month: dateInput.getUTCMonth(),
      day: dateInput.getUTCDate()
    };
  }
  
  // Parse string date
  const dateStr = String(dateInput);
  
  // Handle ISO format (2001-08-24T00:00:00.000Z) or YYYY-MM-DD
  const isoMatch = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return {
      year: parseInt(isoMatch[1], 10),
      month: parseInt(isoMatch[2], 10) - 1, // JS months are 0-indexed
      day: parseInt(isoMatch[3], 10)
    };
  }
  
  // Handle MM/DD/YYYY format
  const usMatch = dateStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (usMatch) {
    return {
      year: parseInt(usMatch[3], 10),
      month: parseInt(usMatch[1], 10) - 1,
      day: parseInt(usMatch[2], 10)
    };
  }
  
  return null;
}

/**
 * Format a date for display in MM/DD/YYYY format
 */
export function formatDateDisplay(dateInput: string | Date | null | undefined): string {
  const components = extractDateComponents(dateInput);
  if (!components) return "";
  
  const month = (components.month + 1).toString().padStart(2, '0');
  const day = components.day.toString().padStart(2, '0');
  const year = components.year;
  
  return `${month}/${day}/${year}`;
}

/**
 * Format a date for display in "MMMM d, yyyy" format (e.g., "August 24, 2001")
 */
export function formatDateLong(dateInput: string | Date | null | undefined): string {
  const components = extractDateComponents(dateInput);
  if (!components) return "";
  
  const months = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  
  return `${months[components.month]} ${components.day}, ${components.year}`;
}

/**
 * Format a date for HTML date input (YYYY-MM-DD format)
 */
export function formatDateForInput(dateInput: string | Date | null | undefined): string {
  const components = extractDateComponents(dateInput);
  if (!components) return "";
  
  const year = components.year;
  const month = (components.month + 1).toString().padStart(2, '0');
  const day = components.day.toString().padStart(2, '0');
  
  return `${year}-${month}-${day}`;
}

/**
 * Calculate age from date of birth (using LA timezone for "today")
 */
export function calculateAge(dateInput: string | Date | null | undefined): number {
  const components = extractDateComponents(dateInput);
  if (!components) return 0;

  // Use LA timezone for "today" to ensure consistent age calculation
  const today = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }));
  const todayYear = today.getFullYear();
  const todayMonth = today.getMonth();
  const todayDay = today.getDate();

  let age = todayYear - components.year;

  // Check if birthday hasn't occurred yet this year
  if (todayMonth < components.month ||
      (todayMonth === components.month && todayDay < components.day)) {
    age--;
  }

  // Prevent negative ages
  return Math.max(0, age);
}

/**
 * Calculate age in months from date of birth (using LA timezone for "today")
 */
export function calculateAgeInMonths(dateInput: string | Date | null | undefined): number {
  const components = extractDateComponents(dateInput);
  if (!components) return 0;

  // Use LA timezone for "today" to ensure consistent age calculation
  const today = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }));
  const todayYear = today.getFullYear();
  const todayMonth = today.getMonth();
  const todayDay = today.getDate();

  let months = (todayYear - components.year) * 12 + (todayMonth - components.month);

  // Adjust if birthday day hasn't occurred yet this month
  if (todayDay < components.day) {
    months--;
  }

  // Prevent negative ages
  return Math.max(0, months);
}

/**
 * Format age for display - shows months if under 2 years, otherwise years
 * Returns a string like "8 mo", "18 mo", "2 yrs", "5 yrs"
 */
export function formatAge(dateInput: string | Date | null | undefined): string {
  const months = calculateAgeInMonths(dateInput);

  if (months < 24) {
    return `${months} mo`;
  }

  const years = Math.floor(months / 12);
  return `${years} yrs`;
}

/**
 * Validate that a date is in the past or today (allows newborns)
 * Uses LA timezone for "today" comparison
 */
export function isDateInPast(dateInput: string | Date | null | undefined): boolean {
  if (!dateInput) return false;
  
  const components = extractDateComponents(dateInput);
  if (!components) return false;
  
  // Use LA timezone for "today"
  const today = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }));
  const todayYear = today.getFullYear();
  const todayMonth = today.getMonth() + 1; // JS months are 0-indexed
  const todayDay = today.getDate();
  
  // Compare year-month-day
  if (components.year < todayYear) return true;
  if (components.year > todayYear) return false;
  
  if (components.month + 1 < todayMonth) return true;
  if (components.month + 1 > todayMonth) return false;
  
  if (components.day <= todayDay) return true;
  
  return false;
}

/**
 * Validate date of birth - must be in the past/today and reasonable age (0-150 years)
 */
export function validateDateOfBirth(dateInput: string | Date | null | undefined): { valid: boolean; error?: string } {
  if (!dateInput) {
    return { valid: false, error: "Date of birth is required" };
  }
  
  const components = extractDateComponents(dateInput);
  if (!components) {
    return { valid: false, error: "Invalid date format" };
  }
  
  // Check if date is in the past or today (allows newborns)
  if (!isDateInPast(dateInput)) {
    return { valid: false, error: "Date of birth cannot be in the future" };
  }
  
  // Check if age is reasonable (0-150 years)
  const age = calculateAge(dateInput);
  if (age < 0) {
    return { valid: false, error: "Date of birth cannot be in the future" };
  }
  if (age > 150) {
    return { valid: false, error: "Age seems unrealistic (over 150 years)" };
  }
  
  return { valid: true };
}

/**
 * Parse a date string into a Date object for database storage.
 * This is used on the server side when saving dates.
 * @deprecated Use the server-side parseLocalDate from server/dateUtils.ts instead
 */
export function parseLocalDate(dateInput: string | Date | null | undefined): Date | null {
  const components = extractDateComponents(dateInput);
  if (!components) return null;
  
  // Create a date at noon local time to avoid edge cases
  return new Date(components.year, components.month, components.day, 12, 0, 0, 0);
}
