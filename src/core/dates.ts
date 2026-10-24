import { DocumentValidationError } from '../errors/validation-errors.ts';

export interface ParsedDatePrefix {
  /** Calendar date in ISO `YYYY-MM-DD` form. */
  date: string;
  /** Remainder of the title after the date prefix (cleaned). */
  rest: string;
  /** Length of the raw date prefix, including trailing separator. */
  prefixLength: number;
}

const DATE_PREFIX = /^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?(?:[\s：:_—-]+|$)/;

/** Determine whether a year is a leap year in the Gregorian calendar. */
export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Number of days in a given month (1-based). */
export function daysInMonth(year: number, month: number): number {
  if (month < 1 || month > 12) {
    return 0;
  }
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28;
  }
  return [1, 3, 5, 7, 8, 10, 12].includes(month) ? 31 : 30;
}

/** Validate a Gregorian calendar date and return its ISO form. */
export function validateCalendarDate(year: number, month: number, day: number, path = '<document>'): string {
  if (year < 1000 || year > 9999) {
    throw new DocumentValidationError('INVALID_DATE', `Date year out of supported range: ${year}`, {
      path,
      year,
      month,
      day,
    });
  }
  if (month < 1 || month > 12) {
    throw new DocumentValidationError('INVALID_DATE', `Date month out of range: ${month}`, {
      path,
      year,
      month,
      day,
    });
  }
  const maxDay = daysInMonth(year, month);
  if (day < 1 || day > maxDay) {
    throw new DocumentValidationError('INVALID_DATE', `Date day out of range: ${year}-${month}-${day}`, {
      path,
      year,
      month,
      day,
      maxDay,
    });
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Parse an ISO-like `YYYY-MM-DD` date string with strict calendar validation. */
export function parseIsoDate(value: string, path = '<document>'): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    throw new DocumentValidationError('INVALID_DATE', `Invalid ISO date: ${value}`, { path, value });
  }
  return validateCalendarDate(Number(match[1]), Number(match[2]), Number(match[3]), path);
}

/**
 * Extract a leading `YYYY-MM-DD` / `YYYY年M月D日` date prefix from a title.
 * Returns null when the title does not start with a date-like pattern.
 */
export function parseDatePrefix(title: string, path = '<document>'): ParsedDatePrefix | null {
  const match = DATE_PREFIX.exec(title);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = validateCalendarDate(year, month, day, path);
  return {
    date,
    rest: title.slice(match[0].length).trim(),
    prefixLength: match[0].length,
  };
}
