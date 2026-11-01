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
export interface DocumentOutcome {
  /** POSIX path of the source file relative to the workspace root. */
  path: string;
  /** `accepted` documents were processed; `quarantined` documents were isolated. */
  status: 'accepted' | 'quarantined' | 'skipped';
  /** Size of the source file in bytes. */
  bytes: number;
  /** SHA-256 of the source bytes. */
  sha256: string;
  /** Deterministic destination path when accepted, else null. */
  destination: string | null;
  /** Deterministic quarantine path when quarantined, else null. */
  quarantinePath: string | null;
  /** Validation issues attached to this document (empty when accepted). */
  issues: ValidationIssue[];
  /** True when an identical accepted/quarantined output already existed. */
  unchanged: boolean;
}

/** Full, repeatable report produced by a pipeline run. */
export interface PipelineReport {
  version: number;
  generatedAt: string;
  root: string;
  /** True when no files were written (preview mode). */
  dryRun: boolean;
  /** True only when every discovered document was accepted and outputs were written. */
  ok: boolean;
  /** Exit code the CLI should return for this report. */
  exitCode: ExitCode;
  counts: {
    discovered: number;
    accepted: number;
    quarantined: number;
    skipped: number;
    unchanged: number;
    written: number;
    issues: number;
  };
  /** Absolute-path-free, sorted outcomes for every discovered document. */
  outcomes: DocumentOutcome[];
  /** All validation issues across all documents, sorted by path and code. */
  issues: ValidationIssue[];
}

/** Options controlling a pipeline execution. */
export interface PipelineOptions {
  /** Workspace root (default: process.cwd()). */
  root?: string;
  /** Source directory relative to root (default: 'content/corpus'). */
  sourceDir?: string;
  /** Destination directory for accepted documents relative to root (default: 'content/processed'). */
  destinationDir?: string;
  /** Quarantine directory for invalid documents relative to root (default: 'content/quarantine'). */
  quarantineDir?: string;
  /** Report output directory relative to root (default: 'data/reports'). */
  reportsDir?: string;
  /** Only process `.md` files whose basename starts with this prefix (default: ''). */
  sourcePrefix?: string;
  /** Fixed ISO timestamp for deterministic reports and logs. */
  generatedAt?: string;
  /** Preview work without writing files, reports or logs. */
  dryRun?: boolean;
  /** Collect structured log entries in memory (default true). */
  collectLogs?: boolean;
  /** Do not write structured JSON-lines log files (default false). */
  disableLogFile?: boolean;
}
