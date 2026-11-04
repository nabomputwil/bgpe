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
export class PipelineLogger {
  private readonly entries: PipelineLogEntry[] = [];
  private readonly timestamp: string;
  private readonly threshold: number;
  private readonly collect: boolean;

  constructor(options: PipelineLoggerOptions = {}) {
    this.timestamp = options.timestamp ?? new Date().toISOString();
    this.threshold = LEVEL_ORDER[options.level ?? 'debug'];
    this.collect = options.collect ?? true;
  }

  /** Record a structured event; returns the emitted entry or null when filtered out. */
  log(level: LogLevel, event: string, message: string, context: Record<string, unknown> = {}): PipelineLogEntry | null {
    if (LEVEL_ORDER[level] < this.threshold) {
      return null;
    }
    const entry: PipelineLogEntry = {
      timestamp: this.timestamp,
      level,
      event,
      message,
      ...context,
    };
    if (this.collect) {
      this.entries.push(entry);
    }
    return entry;
  }

  debug(event: string, message: string, context?: Record<string, unknown>): PipelineLogEntry | null {
    return this.log('debug', event, message, context);
  }

  info(event: string, message: string, context?: Record<string, unknown>): PipelineLogEntry | null {
    return this.log('info', event, message, context);
  }

  warn(event: string, message: string, context?: Record<string, unknown>): PipelineLogEntry | null {
    return this.log('warn', event, message, context);
  }

  error(event: string, message: string, context?: Record<string, unknown>): PipelineLogEntry | null {
    return this.log('error', event, message, context);
  }

  /** Snapshot of collected entries in emission order. */
  getEntries(): readonly PipelineLogEntry[] {
    return [...this.entries];
  }

  /** Serialize collected entries as newline-delimited JSON ending with a trailing newline. */
  toJSONLines(): string {
    if (this.entries.length === 0) {
      return '';
    }
    return `${this.entries.map((entry) => JSON.stringify(entry)).join('\n')}\n`;
  }
}

/** Write structured log events to a JSON-lines file (creates parent directories). */
export async function writeLogFile(absolutePath: string, logger: PipelineLogger): Promise<boolean> {
  const content = logger.toJSONLines();
  const existing = await import('node:fs/promises').then((fs) => fs.readFile(absolutePath, 'utf-8').catch(() => null));
  if (existing === content) {
    return false;
  }
  await mkdir(dirname(resolve(absolutePath)), { recursive: true });
  await writeFile(absolutePath, content, 'utf-8');
  return true;
}
