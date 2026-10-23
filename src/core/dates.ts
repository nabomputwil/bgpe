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
