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
