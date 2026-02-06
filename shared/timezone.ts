/**
 * Timezone Utilities for Los Angeles (PST/PDT)
 * 
 * All date/time operations in this application should use Los Angeles timezone
 * to ensure consistency across international call centers.
 * 
 * PST = Pacific Standard Time (UTC-8) - November to March
 * PDT = Pacific Daylight Time (UTC-7) - March to November
 */

// Los Angeles timezone identifier
export const LA_TIMEZONE = 'America/Los_Angeles';

/**
 * Get the current date/time in Los Angeles timezone
 */
export function getNowLA(): Date {
  return new Date(new Date().toLocaleString('en-US', { timeZone: LA_TIMEZONE }));
}

/**
 * Get the current timestamp in Los Angeles timezone as ISO string
 */
export function getNowLAISO(): string {
  return formatToLAISO(new Date());
}

/**
 * Convert any date to Los Angeles timezone
 */
export function toLA(date: Date | string | number): Date {
  const d = new Date(date);
  return new Date(d.toLocaleString('en-US', { timeZone: LA_TIMEZONE }));
}

/**
 * Format a date to ISO string in LA timezone (for database storage)
 */
export function formatToLAISO(date: Date | string | number): string {
  const d = new Date(date);
  const laDate = new Date(d.toLocaleString('en-US', { timeZone: LA_TIMEZONE }));
  return laDate.toISOString();
}

/**
 * Format date for display in LA timezone
 * @param date - The date to format
 * @param options - Intl.DateTimeFormat options
 */
export function formatDateLA(
  date: Date | string | number,
  options: Intl.DateTimeFormatOptions = {}
): string {
  const d = new Date(date);
  return d.toLocaleString('en-US', {
    timeZone: LA_TIMEZONE,
    ...options,
  });
}

/**
 * Format date only (no time) in LA timezone
 * Example: "Jan 3, 2026"
 */
export function formatDateOnlyLA(date: Date | string | number): string {
  return formatDateLA(date, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Format date in long format in LA timezone
 * Example: "January 3, 2026"
 */
export function formatDateLongLA(date: Date | string | number): string {
  return formatDateLA(date, {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Format date in full format with weekday in LA timezone
 * Example: "Friday, January 3, 2026"
 */
export function formatDateFullLA(date: Date | string | number): string {
  return formatDateLA(date, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Format time only in LA timezone
 * Example: "10:30 AM"
 */
export function formatTimeLA(date: Date | string | number): string {
  return formatDateLA(date, {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Format date and time in LA timezone
 * Example: "Jan 3, 2026, 10:30 AM"
 */
export function formatDateTimeLA(date: Date | string | number): string {
  return formatDateLA(date, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Format date and time in short format in LA timezone
 * Example: "1/3/26, 10:30 AM"
 */
export function formatDateTimeShortLA(date: Date | string | number): string {
  return formatDateLA(date, {
    month: 'numeric',
    day: 'numeric',
    year: '2-digit',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Format date for input fields (YYYY-MM-DD) in LA timezone
 */
export function formatDateForInputLA(date: Date | string | number): string {
  const d = new Date(date);
  const laDate = new Date(d.toLocaleString('en-US', { timeZone: LA_TIMEZONE }));
  const year = laDate.getFullYear();
  const month = String(laDate.getMonth() + 1).padStart(2, '0');
  const day = String(laDate.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Format date for display (MM/DD/YYYY) in LA timezone
 */
export function formatDateDisplayLA(date: Date | string | number): string {
  const d = new Date(date);
  const laDate = new Date(d.toLocaleString('en-US', { timeZone: LA_TIMEZONE }));
  const year = laDate.getFullYear();
  const month = String(laDate.getMonth() + 1).padStart(2, '0');
  const day = String(laDate.getDate()).padStart(2, '0');
  return `${month}/${day}/${year}`;
}

/**
 * Get start of day in LA timezone
 */
export function startOfDayLA(date?: Date | string | number): Date {
  const d = date ? new Date(date) : new Date();
  const laDateStr = d.toLocaleString('en-US', { timeZone: LA_TIMEZONE });
  const laDate = new Date(laDateStr);
  laDate.setHours(0, 0, 0, 0);
  return laDate;
}

/**
 * Get end of day in LA timezone
 */
export function endOfDayLA(date?: Date | string | number): Date {
  const d = date ? new Date(date) : new Date();
  const laDateStr = d.toLocaleString('en-US', { timeZone: LA_TIMEZONE });
  const laDate = new Date(laDateStr);
  laDate.setHours(23, 59, 59, 999);
  return laDate;
}

/**
 * Check if a date is today in LA timezone
 */
export function isTodayLA(date: Date | string | number): boolean {
  const d = new Date(date);
  const laDate = formatDateForInputLA(d);
  const laToday = formatDateForInputLA(new Date());
  return laDate === laToday;
}

/**
 * Check if a date is tomorrow in LA timezone
 */
export function isTomorrowLA(date: Date | string | number): boolean {
  const d = new Date(date);
  const laDate = formatDateForInputLA(d);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const laTomorrow = formatDateForInputLA(tomorrow);
  return laDate === laTomorrow;
}

/**
 * Get relative time description in LA timezone
 * Example: "2 hours ago", "in 3 days"
 */
export function getRelativeTimeLA(date: Date | string | number): string {
  const d = new Date(date);
  const now = new Date();
  
  // Convert both to LA timezone for comparison
  const laDate = new Date(d.toLocaleString('en-US', { timeZone: LA_TIMEZONE }));
  const laNow = new Date(now.toLocaleString('en-US', { timeZone: LA_TIMEZONE }));
  
  const diffMs = laDate.getTime() - laNow.getTime();
  const diffSecs = Math.round(diffMs / 1000);
  const diffMins = Math.round(diffSecs / 60);
  const diffHours = Math.round(diffMins / 60);
  const diffDays = Math.round(diffHours / 24);
  
  if (Math.abs(diffSecs) < 60) {
    return diffSecs >= 0 ? 'just now' : 'just now';
  } else if (Math.abs(diffMins) < 60) {
    return diffMins > 0 ? `in ${diffMins} minute${diffMins !== 1 ? 's' : ''}` : `${Math.abs(diffMins)} minute${Math.abs(diffMins) !== 1 ? 's' : ''} ago`;
  } else if (Math.abs(diffHours) < 24) {
    return diffHours > 0 ? `in ${diffHours} hour${diffHours !== 1 ? 's' : ''}` : `${Math.abs(diffHours)} hour${Math.abs(diffHours) !== 1 ? 's' : ''} ago`;
  } else if (Math.abs(diffDays) < 30) {
    return diffDays > 0 ? `in ${diffDays} day${diffDays !== 1 ? 's' : ''}` : `${Math.abs(diffDays)} day${Math.abs(diffDays) !== 1 ? 's' : ''} ago`;
  } else {
    // For longer periods, just show the date
    return formatDateOnlyLA(date);
  }
}

/**
 * Parse a date string and return a Date object in LA timezone context
 * Useful for parsing user input dates
 */
export function parseDateLA(dateString: string): Date | null {
  // Try to parse common formats
  const formats = [
    /^(\d{4})-(\d{2})-(\d{2})$/, // YYYY-MM-DD
    /^(\d{2})\/(\d{2})\/(\d{4})$/, // MM/DD/YYYY
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/, // M/D/YYYY
  ];
  
  for (const format of formats) {
    const match = dateString.match(format);
    if (match) {
      let year: number, month: number, day: number;
      
      if (format === formats[0]) {
        // YYYY-MM-DD
        year = parseInt(match[1]);
        month = parseInt(match[2]) - 1;
        day = parseInt(match[3]);
      } else {
        // MM/DD/YYYY or M/D/YYYY
        month = parseInt(match[1]) - 1;
        day = parseInt(match[2]);
        year = parseInt(match[3]);
      }
      
      // Create date at noon LA time to avoid timezone edge cases
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}T12:00:00`;
      return new Date(dateStr);
    }
  }
  
  // Try native parsing as fallback
  const parsed = new Date(dateString);
  return isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Get the current LA timezone abbreviation (PST or PDT)
 */
export function getLATimezoneAbbr(): string {
  const now = new Date();
  const options: Intl.DateTimeFormatOptions = {
    timeZone: LA_TIMEZONE,
    timeZoneName: 'short',
  };
  const parts = new Intl.DateTimeFormat('en-US', options).formatToParts(now);
  const tzPart = parts.find(part => part.type === 'timeZoneName');
  return tzPart?.value || 'PT';
}

/**
 * Add a timezone indicator to a formatted time string
 * Example: "10:30 AM PST"
 */
export function formatTimeWithTzLA(date: Date | string | number): string {
  return `${formatTimeLA(date)} ${getLATimezoneAbbr()}`;
}

/**
 * Format date and time with timezone indicator
 * Example: "Jan 3, 2026, 10:30 AM PST"
 */
export function formatDateTimeWithTzLA(date: Date | string | number): string {
  return `${formatDateTimeLA(date)} ${getLATimezoneAbbr()}`;
}

/**
 * Calculate difference in days between two dates in LA timezone
 */
export function diffInDaysLA(date1: Date | string | number, date2: Date | string | number): number {
  const d1 = startOfDayLA(date1);
  const d2 = startOfDayLA(date2);
  const diffMs = d2.getTime() - d1.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

/**
 * Add days to a date in LA timezone
 */
export function addDaysLA(date: Date | string | number, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/**
 * Get today's date in YYYY-MM-DD format in LA timezone
 */
export function getTodayLA(): string {
  return formatDateForInputLA(new Date());
}

/**
 * Format time only in LA timezone (alias for formatTimeLA)
 * Example: "10:30 AM"
 */
export function formatTimeOnlyLA(date: Date | string | number): string {
  return formatTimeLA(date);
}

/**
 * Get the LA timezone offset in hours (negative for PST/PDT)
 */
export function getLAOffset(): number {
  const now = new Date();
  const utc = new Date(now.toLocaleString('en-US', { timeZone: 'UTC' }));
  const la = new Date(now.toLocaleString('en-US', { timeZone: LA_TIMEZONE }));
  return (la.getTime() - utc.getTime()) / (1000 * 60 * 60);
}

/**
 * Get Apple-style date separator label for message history
 * Returns: "Today", "Yesterday", day name for past week, or full date for older
 */
export function getDateSeparatorLabelLA(date: Date | string | number): string {
  const d = new Date(date);
  const now = new Date();
  
  // Get dates in LA timezone at start of day for comparison
  const laDate = startOfDayLA(d);
  const laToday = startOfDayLA(now);
  
  const diffDays = Math.round((laToday.getTime() - laDate.getTime()) / (1000 * 60 * 60 * 24));
  
  if (diffDays === 0) {
    return 'Today';
  } else if (diffDays === 1) {
    return 'Yesterday';
  } else if (diffDays > 1 && diffDays <= 6) {
    // Show day name for past week (e.g., "Thursday", "Wednesday")
    return formatDateLA(d, { weekday: 'long' });
  } else {
    // Show full date for older messages (e.g., "December 28, 2025")
    return formatDateLA(d, { month: 'long', day: 'numeric', year: 'numeric' });
  }
}

/**
 * Get date key for grouping messages (YYYY-MM-DD in LA timezone)
 */
export function getDateKeyLA(date: Date | string | number): string {
  return formatDateForInputLA(date);
}
