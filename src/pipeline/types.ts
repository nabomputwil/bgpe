import type { ValidationIssue } from '../validators/metadata-validator.ts';

/** Explicit, stable process exit codes for pipeline CLI invocations. */
export const EXIT_CODES = {
  /** All discovered documents passed validation and processing succeeded. */
  OK: 0,
  /** Pipeline completed, but at least one document was invalid and quarantined. */
  PARTIAL_FAILURE: 1,
  /** Invalid CLI arguments, missing root, or unrecoverable configuration error. */
  USAGE_ERROR: 2,
  /** Fatal I/O or internal error that prevented the batch from completing. */
  FATAL_ERROR: 3,
} as const;

export type ExitCode = (typeof EXIT_CODES)[keyof typeof EXIT_CODES];

/** Severity levels used in structured pipeline logs. */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

/** One structured log event emitted during a pipeline run. */
export interface PipelineLogEntry {
  /** Fixed ISO-8601 timestamp (injectable for deterministic output). */
  timestamp: string;
  level: LogLevel;
  /** Machine-readable event name, e.g. `document.accepted`. */
  event: string;
  message: string;
  /** Contextual fields such as path, code, counters or durations. */
  [key: string]: unknown;
}

/** Outcome of processing exactly one source document. */
