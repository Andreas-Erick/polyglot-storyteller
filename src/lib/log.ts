/**
 * The app's diagnostic log.
 *
 * There is no server (ADR 0001), so nothing is ever sent anywhere. Each entry goes to the browser console (on
 * Android, Capacitor forwards it to logcat) and into a short list kept on the device, which Settings can copy for a
 * bug report. Log at boundaries only: a story or cover that finished or failed, storage that failed, a crash.
 *
 * Rules the code here keeps, so call sites need not:
 * - API keys never reach the log: fields whose name says key/token/secret are blanked, and values that look like a
 *   Claude or Google key are masked wherever they appear, error messages and stacks included;
 * - logging never throws, whatever it is given (circular objects, BigInt, odd errors);
 * - the kept list is bounded, so it cannot grow without limit.
 */

export type LogLevel = 'info' | 'warn' | 'error';
export type LogFields = Record<string, unknown>;

export interface LogEntry {
  /** ISO-8601 UTC time. */
  t: string;
  level: LogLevel;
  /** A stable, searchable name such as `story.failed`. */
  event: string;
  fields?: LogFields;
}

const STORAGE_KEY = 'polyglot-storyteller.log';
/** Entries kept on the device; the oldest go first. */
export const MAX_ENTRIES = 200;
const MAX_TEXT = 2000;
const MAX_DEPTH = 5;

// Names of fields that hold a secret. Narrow on purpose: `inputTokens` is a count, not a token.
const SECRET_KEY = /(api[-_]?key|geminikey|^token$|access[-_]?token|secret|password|authorization)/i;
const SECRET_VALUE = /(sk-ant-[A-Za-z0-9_-]{8,}|sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}|Bearer\s+[A-Za-z0-9._~+/=-]{8,})/g;

function scrub(text: string): string {
  const masked = text.replace(SECRET_VALUE, '[REDACTED]');
  return masked.length > MAX_TEXT ? `${masked.slice(0, MAX_TEXT)}…` : masked;
}

/** An error as plain data: type, message, the provider's status and request id when known, stack and causes. */
export function serializeError(error: unknown, depth = 0): unknown {
  if (depth > MAX_DEPTH) return '[cause chain too deep]';
  if (error instanceof Error) {
    const out: LogFields = { type: error.name, message: scrub(error.message) };
    const extra = error as Error & { kind?: unknown; status?: unknown; requestID?: unknown; code?: unknown };
    if (extra.kind !== undefined) out.kind = extra.kind;
    if (extra.status !== undefined) out.status = extra.status;
    if (extra.requestID) out.requestID = extra.requestID;
    if (extra.code !== undefined) out.code = extra.code;
    if (error.stack) out.stack = scrub(error.stack);
    if (error.cause !== undefined) out.cause = serializeError(error.cause, depth + 1);
    return out;
  }
  return normalize(error, new WeakSet(), depth);
}

function normalize(value: unknown, seen: WeakSet<object>, depth: number, key?: string): unknown {
  if (key && SECRET_KEY.test(key)) return value ? '[REDACTED]' : value;
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return scrub(value);
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'function' || typeof value === 'symbol') return String(value);
  if (typeof value !== 'object') return value;
  if (value instanceof Error) return serializeError(value, depth);
  if (depth > MAX_DEPTH) return '[too deep]';
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => normalize(item, seen, depth + 1));
  const out: LogFields = {};
  for (const [k, v] of Object.entries(value)) out[k] = normalize(v, seen, depth + 1, k);
  return out;
}

let entries: LogEntry[] | null = null;

function kept(): LogEntry[] {
  if (entries) return entries;
  entries = [];
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) entries = (parsed as LogEntry[]).slice(-MAX_ENTRIES);
  } catch {
    // An unreadable log is started afresh.
  }
  return entries;
}

function persist(list: LogEntry[]): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Storage full or blocked: the log still works in memory for this session.
  }
}

/** Tests keep the console quiet; they read the kept entries instead. */
const toConsole = import.meta.env?.MODE !== 'test';

function write(level: LogLevel, event: string, fields?: LogFields): void {
  try {
    const entry: LogEntry = { t: new Date().toISOString(), level, event };
    if (fields && Object.keys(fields).length > 0) entry.fields = normalize(fields, new WeakSet(), 0) as LogFields;
    const list = kept();
    list.push(entry);
    if (list.length > MAX_ENTRIES) list.splice(0, list.length - MAX_ENTRIES);
    persist(list);
    if (toConsole) console[level](`[storyteller] ${event}`, entry.fields ?? '');
  } catch {
    // Logging must never break the app.
  }
}

export const log = {
  info: (event: string, fields?: LogFields) => write('info', event, fields),
  warn: (event: string, fields?: LogFields) => write('warn', event, fields),
  /** `error` is any thrown value; it is kept with its stack and causes. */
  error: (event: string, error?: unknown, fields?: LogFields) =>
    write('error', event, error === undefined ? fields : { ...fields, err: serializeError(error) }),
};

/** The kept entries, oldest first. */
export function logEntries(): readonly LogEntry[] {
  return [...kept()];
}

/** The kept entries as text to paste into a bug report: one JSON object per line. */
export function logText(header: LogFields = {}): string {
  const lines = [JSON.stringify(normalize(header, new WeakSet(), 0)), ...kept().map((entry) => JSON.stringify(entry))];
  return lines.join('\n');
}

export function clearLog(): void {
  entries = [];
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to do.
  }
}

/** Logs crashes nothing else catches: uncaught errors and rejected promises nobody handled. Call once at start. */
export function installCrashLogging(target: Pick<Window, 'addEventListener'> = window): void {
  target.addEventListener('error', (event) => {
    const e = event as ErrorEvent;
    log.error('app.uncaught_error', e.error ?? e.message, { source: e.filename, line: e.lineno, column: e.colno });
  });
  target.addEventListener('unhandledrejection', (event) => {
    log.error('app.unhandled_rejection', (event as PromiseRejectionEvent).reason);
  });
}
