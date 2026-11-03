import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { LogLevel, PipelineLogEntry } from './types.ts';

export interface PipelineLoggerOptions {
  /** Fixed ISO timestamp applied to every entry for deterministic logs. */
  timestamp?: string;
  /** Minimum severity to record (default: 'debug'). */
  level?: LogLevel;
  /** Collect entries in memory (default: true). */
  collect?: boolean;
}

const LEVEL_ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

/** Structured JSON-lines logger with deterministic timestamps and optional file sink. */
