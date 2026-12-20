/**
 * Minimal dependency-free structured logger.
 *
 * Why not pino/winston: the API needs reliable, levelled, structured output and
 * nothing else. Keeping it in-repo means one fewer dependency to audit and it
 * works identically on Render and locally.
 *
 *   development → human-readable single line
 *   production  → one JSON object per line (Render log drains parse this)
 */

type Level = "debug" | "info" | "warn" | "error";

const LEVEL_ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

export type LogContext = Record<string, unknown>;

const configuredLevel = (process.env.LOG_LEVEL ?? "").trim().toLowerCase();
const minLevel: Level =
  configuredLevel in LEVEL_ORDER ? (configuredLevel as Level) : "info";

const isPretty = process.env.NODE_ENV !== "production";

function write(level: Level, scope: string | undefined, message: string, context?: LogContext) {
  if (LEVEL_ORDER[level] < LEVEL_ORDER[minLevel]) return;

  const time = new Date().toISOString();
  const prefix = scope ? `${scope}: ` : "";
  const text = `${prefix}${message}`;

  if (isPretty) {
    const extra = context && Object.keys(context).length > 0 ? ` ${JSON.stringify(context)}` : "";
    const line = `[${time}] ${level.toUpperCase().padEnd(5)} ${text}${extra}`;
    if (level === "error") console.error(line);
    else if (level === "warn") console.warn(line);
    else console.log(line);
    return;
  }

  const payload = JSON.stringify({ time, level, scope, message, ...context });
  if (level === "error") console.error(payload);
  else if (level === "warn") console.warn(payload);
  else console.log(payload);
}

export type Logger = {
  debug(message: string, context?: LogContext): void;
  info(message: string, context?: LogContext): void;
  warn(message: string, context?: LogContext): void;
  error(message: string, context?: LogContext): void;
  /** Derive a logger that prefixes every line with `scope` (e.g. a module name). */
  child(scope: string): Logger;
};

function create(scope?: string): Logger {
  return {
    debug: (message, context) => write("debug", scope, message, context),
    info: (message, context) => write("info", scope, message, context),
    warn: (message, context) => write("warn", scope, message, context),
    error: (message, context) => write("error", scope, message, context),
    child: (childScope) => create(scope ? `${scope}.${childScope}` : childScope),
  };
}

export const logger: Logger = create();
