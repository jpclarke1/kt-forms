/**
 * Server-side date utility functions to handle dates consistently without timezone issues.
 * 
 * The problem: When JavaScript parses a date string like "2001-08-24", it interprets
 * it as UTC midnight. When the server is in a different timezone, this can cause
 * the date to shift by a day when stored in the database.
 * 
 * Solution: Parse dates by extracting year, month, day components and creating
 * a local date at noon (to avoid any edge cases around midnight).
 */

/**
 * Parse a date string (YYYY-MM-DD format) into a Date object
 * without timezone issues. The date will be at local noon.
 */
export function parseLocalDate(dateString: string): Date {
  // Extract year, month, day from YYYY-MM-DD format
  const match = dateString.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) {
    throw new Error(`Invalid date format: ${dateString}. Expected YYYY-MM-DD`);
  }
  
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10) - 1; // JS months are 0-indexed
  const day = parseInt(match[3], 10);
  
  // Create date at noon to avoid any timezone edge cases
  return new Date(year, month, day, 12, 0, 0, 0);
}

/**
 * Format a Date object to YYYY-MM-DD string for database storage
 */
export function formatDateForDb(date: Date): string {
  const year = date.getFullYear();
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const day = date.getDate().toString().padStart(2, '0');
  return `${year}-${month}-${day}`;
}
