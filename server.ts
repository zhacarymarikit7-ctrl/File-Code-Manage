import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import http, { type IncomingMessage } from 'node:http';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { transform as esbuildTransform } from 'esbuild';
import { WebSocketServer, WebSocket } from 'ws';

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const TEMP_PREFIX = 'fcm-run-';
const MAX_TEMP_AGE_MS = 10 * 60 * 1000;
const MAX_CONCURRENT_RUNS = 4;
const MAX_WS_CLIENTS = 100;
const MAX_WS_PER_IP = 10;
const WS_MSG_LIMIT = 30;
const WS_MSG_WINDOW_MS = 10_000;
const WS_HEARTBEAT_MS = 30_000;

process.on('unhandledRejection', (reason) => {
  console.error(
    'Recovered from unhandled promise rejection:',
    reason instanceof Error ? reason.message : String(reason)
  );
});

process.on('uncaughtException', (err) => {
  console.error('Recovered from uncaught exception:', err.message);
});

type SupportedLang = 'c' | 'cpp' | 'python' | 'javascript' | 'typescript' | 'sql' | 'shell';

interface ExecResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  timedOut?: boolean;
}

interface WsPresenceClient {
  id: string;
  name: string;
  section: string;
  lastSeen: string;
}

interface WsBroadcastEvent {
  type: 'presence:state' | 'activity:broadcast' | 'workspace:ping';
  clientId?: string;
  onlineCount?: number;
  peers?: WsPresenceClient[];
  activity?: {
    action_type: string;
    file_name: string;
    details: string;
    timestamp: string;
    actor: string;
  };
  timestamp: string;
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maxLen);
}

function getRequestIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function getUpgradeIp(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function isAllowedOrigin(headers: IncomingMessage['headers']): boolean {
  const origin = headers.origin;
  if (origin === undefined) return true;
  if (typeof origin !== 'string' || origin === 'null') return false;
  let originHost = '';
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }
  const forwardedHost = headers['x-forwarded-host'];
  const primaryForwarded =
    typeof forwardedHost === 'string'
      ? forwardedHost.split(',')[0].trim().toLowerCase()
      : '';
  const directHost = typeof headers.host === 'string' ? headers.host.trim().toLowerCase() : '';
  return Boolean(
    (primaryForwarded && originHost === primaryForwarded) ||
      (directHost && originHost === directHost)
  );
}

function createRateLimiter(windowMs: number, max: number) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of buckets.entries()) {
      if (entry.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }, windowMs);
  cleanupTimer.unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = getRequestIp(req);
    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      if (buckets.size >= 5000) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey !== undefined) buckets.delete(oldestKey);
      }
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (existing.count >= max) {
      const retrySec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    existing.count += 1;
    next();
  };
}

async function cleanupOrphanTempDirs(): Promise<void> {
  try {
    const tmpRoot = os.tmpdir();
    const entries = await fs.readdir(tmpRoot);
    const cutoff = Date.now() - MAX_TEMP_AGE_MS;
    await Promise.all(
      entries
        .filter((name) => name.startsWith(TEMP_PREFIX))
        .map(async (name) => {
          const fullPath = path.join(tmpRoot, name);
          try {
            const stat = await fs.stat(fullPath);
            if (stat.isDirectory() && stat.mtimeMs < cutoff) {
              await fs.rm(fullPath, { recursive: true, force: true });
            }
          } catch {
            // Entry may have been cleaned up concurrently.
          }
        })
    );
  } catch {
    // Ignore transient temp directory scan errors.
  }
}

function runProcess(
  command: string,
  args: string[],
  options: { cwd: string; stdin?: string; timeoutMs?: number }
): Promise<ExecResult> {
  return new Promise((resolve) => {
    const child = execFile(
      command,
      args,
      {
        cwd: options.cwd,
        timeout: options.timeoutMs ?? 5000,
        killSignal: 'SIGKILL',
        maxBuffer: 256 * 1024,
        env: {
          PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
          HOME: options.cwd,
          TMPDIR: options.cwd,
          LANG: 'C.UTF-8',
        },
      },
      (error, stdout, stderr) => {
        if (!error) {
          resolve({
            stdout: stdout || '',
            stderr: stderr || '',
            exitCode: 0,
          });
          return;
        }
        const errObj = error as NodeJS.ErrnoException & {
          killed?: boolean;
          code?: number | string;
        };
        resolve({
          stdout: stdout || '',
          stderr: stderr || errObj.message || 'Execution error',
          exitCode: typeof errObj.code === 'number' ? errObj.code : 1,
          timedOut: Boolean(errObj.killed),
        });
      }
    );

    if (child.stdin) {
      child.stdin.on('error', () => undefined);
      if (options.stdin) {
        const payload = options.stdin.endsWith('\n') ? options.stdin : `${options.stdin}\n`;
        child.stdin.write(payload);
      }
      child.stdin.end();
    }
  });
}

async function checkBinary(bin: string): Promise<boolean> {
  try {
    await execFileAsync('which', [bin]);
    return true;
  } catch {
    return false;
  }
}

async function startServer() {
  void cleanupOrphanTempDirs();
  const tempSweepTimer = setInterval(() => {
    void cleanupOrphanTempDirs();
  }, MAX_TEMP_AGE_MS);
  tempSweepTimer.unref();

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  // Security headers (compatible with iframe preview and Google sign-in popups)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ ok: true });
  });

  const apiLimiter = createRateLimiter(60_000, 60);
  const compileLimiter = createRateLimiter(60_000, 20);
  let activeRuns = 0;

  app.use('/api', apiLimiter, (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
      if (!isAllowedOrigin(req.headers)) {
        res.status(403).json({ error: 'Cross-origin request blocked.' });
        return;
      }
    }
    next();
  });

  app.get('/api/capabilities', async (_req, res, next) => {
    try {
      const [gcc, gpp, python3, bash] = await Promise.all([
        checkBinary('gcc'),
        checkBinary('g++'),
        checkBinary('python3'),
        checkBinary('bash'),
      ]);
      res.json({
        gcc,
        gpp,
        python3,
        bash,
        sql: python3,
        typescript: true,
        node: true,
        websocket: true,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/compile-run', compileLimiter, async (req, res, next) => {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      res.status(400).json({ error: 'Invalid request body.' });
      return;
    }
    const { language, code, stdin = '' } = req.body as {
      language?: unknown;
      code?: unknown;
      stdin?: unknown;
    };

    if (typeof code !== 'string' || code.length > 100_000) {
      res.status(400).json({ error: 'Invalid or oversized source code (max 100 KB).' });
      return;
    }

    const allowed: SupportedLang[] = ['c', 'cpp', 'python', 'javascript', 'typescript', 'sql', 'shell'];
    if (typeof language !== 'string' || !allowed.includes(language as SupportedLang)) {
      res.status(400).json({ error: 'Unsupported server execution language.' });
      return;
    }

    if (activeRuns >= MAX_CONCURRENT_RUNS) {
      res.status(429).json({ error: 'Compiler is busy. Please try again in a few seconds.' });
      return;
    }

    const safeStdin = typeof stdin === 'string' ? stdin.slice(0, 16_000) : '';
    const startTime = Date.now();
    let tmpDir = '';
    activeRuns += 1;

    try {
      tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), TEMP_PREFIX));
      if (language === 'c' || language === 'cpp') {
        const compiler = language === 'c' ? 'gcc' : 'g++';
        const srcName = language === 'c' ? 'main.c' : 'main.cpp';
        const srcPath = path.join(tmpDir, srcName);
        const binPath = path.join(tmpDir, 'program');
        await fs.writeFile(srcPath, code, 'utf8');

        const compileArgs =
          language === 'c'
            ? ['-Wall', '-Wextra', srcPath, '-o', binPath, '-lm']
            : ['-Wall', '-Wextra', srcPath, '-o', binPath];
        const compileRes = await runProcess(compiler, compileArgs, {
          cwd: tmpDir,
          timeoutMs: 8000,
        });

        const compilerOutput = [compileRes.stdout, compileRes.stderr]
          .filter(Boolean)
          .join('\n')
          .trim();

        if (compileRes.exitCode !== 0) {
          res.json({
            compiled: false,
            compiler,
            compilerOutput: compilerOutput || 'Compilation failed.',
            stdout: '',
            stderr: '',
            exitCode: compileRes.exitCode,
            durationMs: Date.now() - startTime,
          });
          return;
        }

        const runRes = await runProcess(binPath, [], {
          cwd: tmpDir,
          stdin: safeStdin,
          timeoutMs: 5000,
        });

        res.json({
          compiled: true,
          compiler,
          compilerOutput,
          stdout: runRes.stdout,
          stderr: runRes.stderr,
          exitCode: runRes.exitCode,
          timedOut: Boolean(runRes.timedOut),
          durationMs: Date.now() - startTime,
        });
        return;
      }

      if (language === 'python') {
        const srcPath = path.join(tmpDir, 'main.py');
        await fs.writeFile(srcPath, code, 'utf8');
        const runRes = await runProcess('python3', [srcPath], {
          cwd: tmpDir,
          stdin: safeStdin,
          timeoutMs: 5000,
        });

        res.json({
          compiled: true,
          compiler: 'python3',
          compilerOutput: '',
          stdout: runRes.stdout,
          stderr: runRes.stderr,
          exitCode: runRes.exitCode,
          timedOut: Boolean(runRes.timedOut),
          durationMs: Date.now() - startTime,
        });
        return;
      }

      if (language === 'sql') {
        const sqlPath = path.join(tmpDir, 'query.sql');
        const runnerPath = path.join(tmpDir, 'run_sql.py');
        await fs.writeFile(sqlPath, code, 'utf8');
        const pyRunner = `import sqlite3, sys
with open("query.sql", "r", encoding="utf-8") as f:
    raw = f.read()
conn = sqlite3.connect(":memory:")
def _auth(action, arg1, arg2, dbname, source):
    if action in (sqlite3.SQLITE_ATTACH, sqlite3.SQLITE_DETACH):
        return sqlite3.SQLITE_DENY
    return sqlite3.SQLITE_OK
conn.set_authorizer(_auth)
cur = conn.cursor()

def split_sql_statements(text):
    stmts = []
    buf = []
    in_sq = False
    in_dq = False
    in_line_cmt = False
    in_block_cmt = False
    i = 0
    n = len(text)
    while i < n:
        ch = text[i]
        nxt = text[i + 1] if i + 1 < n else ""
        if in_line_cmt:
            buf.append(ch)
            if ch == "\\n":
                in_line_cmt = False
            i += 1
            continue
        if in_block_cmt:
            buf.append(ch)
            if ch == "*" and nxt == "/":
                buf.append("/")
                in_block_cmt = False
                i += 2
                continue
            i += 1
            continue
        if in_sq:
            buf.append(ch)
            if ch == "'" and nxt == "'":
                buf.append("'")
                i += 2
                continue
            if ch == "'":
                in_sq = False
            i += 1
            continue
        if in_dq:
            buf.append(ch)
            if ch == '"' and nxt == '"':
                buf.append('"')
                i += 2
                continue
            if ch == '"':
                in_dq = False
            i += 1
            continue
        if ch == "-" and nxt == "-":
            buf.extend(["-", "-"])
            in_line_cmt = True
            i += 2
            continue
        if ch == "/" and nxt == "*":
            buf.extend(["/", "*"])
            in_block_cmt = True
            i += 2
            continue
        if ch == "'":
            in_sq = True
            buf.append(ch)
            i += 1
            continue
        if ch == '"':
            in_dq = True
            buf.append(ch)
            i += 1
            continue
        buf.append(ch)
        if ch == ";":
            candidate = "".join(buf).strip()
            if candidate and sqlite3.complete_statement(candidate):
                stmts.append(candidate)
                buf = []
        i += 1
    rem = "".join(buf).strip()
    if rem:
        stmts.append(rem)
    return stmts

for stmt in split_sql_statements(raw):
    try:
        cur.execute(stmt)
        if cur.description:
            cols = [d[0] for d in cur.description]
            rows = cur.fetchall()
            print(" | ".join(cols))
            print("-" * max(len(" | ".join(cols)), 12))
            for r in rows:
                print(" | ".join("NULL" if v is None else str(v) for v in r))
            print(f"({len(rows)} row(s))\\n")
        else:
            conn.commit()
            if cur.rowcount >= 0:
                print(f"OK ({cur.rowcount} row(s) affected)")
    except Exception as exc:
        print(f"SQL Error: {exc}", file=sys.stderr)
        sys.exit(1)
conn.close()
`;
        await fs.writeFile(runnerPath, pyRunner, 'utf8');
        const runRes = await runProcess('python3', [runnerPath], {
          cwd: tmpDir,
          stdin: safeStdin,
          timeoutMs: 5000,
        });
        res.json({
          compiled: true,
          compiler: 'sqlite3',
          compilerOutput: '',
          stdout: runRes.stdout,
          stderr: runRes.stderr,
          exitCode: runRes.exitCode,
          timedOut: Boolean(runRes.timedOut),
          durationMs: Date.now() - startTime,
        });
        return;
      }

      if (language === 'shell') {
        const shPath = path.join(tmpDir, 'main.sh');
        await fs.writeFile(shPath, code, 'utf8');
        const runRes = await runProcess('bash', [shPath], {
          cwd: tmpDir,
          stdin: safeStdin,
          timeoutMs: 5000,
        });
        res.json({
          compiled: true,
          compiler: 'bash',
          compilerOutput: '',
          stdout: runRes.stdout,
          stderr: runRes.stderr,
          exitCode: runRes.exitCode,
          timedOut: Boolean(runRes.timedOut),
          durationMs: Date.now() - startTime,
        });
        return;
      }

      if (language === 'typescript') {
        let jsCode = '';
        try {
          const transformed = await esbuildTransform(code, {
            loader: 'ts',
            format: 'esm',
            target: 'es2022',
          });
          jsCode = transformed.code;
        } catch (err) {
          res.json({
            compiled: false,
            compiler: 'typescript',
            compilerOutput: err instanceof Error ? err.message : 'TypeScript transpile failed.',
            stdout: '',
            stderr: '',
            exitCode: 1,
            durationMs: Date.now() - startTime,
          });
          return;
        }
        const srcPath = path.join(tmpDir, 'main.mjs');
        await fs.writeFile(srcPath, jsCode, 'utf8');
        const runRes = await runProcess(process.execPath, [srcPath], {
          cwd: tmpDir,
          stdin: safeStdin,
          timeoutMs: 5000,
        });
        res.json({
          compiled: true,
          compiler: 'node + ts',
          compilerOutput: '',
          stdout: runRes.stdout,
          stderr: runRes.stderr,
          exitCode: runRes.exitCode,
          timedOut: Boolean(runRes.timedOut),
          durationMs: Date.now() - startTime,
        });
        return;
      }

      // javascript via node
      const srcPath = path.join(tmpDir, 'main.mjs');
      await fs.writeFile(srcPath, code, 'utf8');
      const runRes = await runProcess(process.execPath, [srcPath], {
        cwd: tmpDir,
        stdin: safeStdin,
        timeoutMs: 5000,
      });
      res.json({
        compiled: true,
        compiler: 'node',
        compilerOutput: '',
        stdout: runRes.stdout,
        stderr: runRes.stderr,
        exitCode: runRes.exitCode,
        timedOut: Boolean(runRes.timedOut),
        durationMs: Date.now() - startTime,
      });
    } catch (err) {
      next(err);
    } finally {
      activeRuns = Math.max(0, activeRuns - 1);
      if (tmpDir) {
        await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
      }
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Central error handler (prevents raw stack traces or HTML error dumps)
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const errObj = err as { status?: number; type?: string; message?: string } | null;
    if (err instanceof SyntaxError && errObj?.status === 400) {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    if (errObj?.type === 'entity.too.large' || errObj?.status === 413) {
      res.status(413).json({ error: 'Request payload is too large.' });
      return;
    }
    console.error('Server error on', req.path, err instanceof Error ? err.message : 'Unknown error');
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  // Create HTTP server & attach real-time WebSocket server on /ws
  const server = http.createServer(app);
  const wsCountByIp = new Map<string, number>();

  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 64 * 1024,
    verifyClient: (info, done) => {
      if (!isAllowedOrigin(info.req.headers)) {
        done(false, 403, 'Forbidden');
        return;
      }
      if (wss.clients.size >= MAX_WS_CLIENTS) {
        done(false, 503, 'Server busy');
        return;
      }
      const ip = getUpgradeIp(info.req);
      if ((wsCountByIp.get(ip) || 0) >= MAX_WS_PER_IP) {
        done(false, 429, 'Too many connections');
        return;
      }
      done(true);
    },
  });

  interface SocketMeta {
    client: WsPresenceClient;
    ip: string;
    alive: boolean;
    msgCount: number;
    msgResetAt: number;
  }

  const connectedClients = new Map<WebSocket, SocketMeta>();

  const safeSend = (socket: WebSocket, payload: string) => {
    if (socket.readyState !== WebSocket.OPEN) return;
    try {
      socket.send(payload);
    } catch {
      // Ignore broken socket write; heartbeat/close handler will prune it.
    }
  };

  const broadcastPresence = () => {
    const peers = Array.from(connectedClients.values())
      .map((m) => m.client)
      .slice(0, 30);
    const payload: WsBroadcastEvent = {
      type: 'presence:state',
      onlineCount: connectedClients.size,
      peers,
      timestamp: new Date().toISOString(),
    };
    const raw = JSON.stringify(payload);
    for (const client of wss.clients) {
      safeSend(client, raw);
    }
  };

  const heartbeatTimer = setInterval(() => {
    for (const [socket, meta] of connectedClients.entries()) {
      if (!meta.alive) {
        socket.terminate();
        continue;
      }
      meta.alive = false;
      try {
        socket.ping();
      } catch {
        socket.terminate();
      }
    }
  }, WS_HEARTBEAT_MS);
  heartbeatTimer.unref();

  wss.on('close', () => {
    clearInterval(heartbeatTimer);
  });

  wss.on('connection', (socket, req) => {
    const ip = getUpgradeIp(req);
    wsCountByIp.set(ip, (wsCountByIp.get(ip) || 0) + 1);
    const clientId = `stu-${crypto.randomBytes(6).toString('hex')}`;
    const meta: SocketMeta = {
      client: {
        id: clientId,
        name: 'Student',
        section: 'Dashboard',
        lastSeen: new Date().toISOString(),
      },
      ip,
      alive: true,
      msgCount: 0,
      msgResetAt: Date.now() + WS_MSG_WINDOW_MS,
    };
    connectedClients.set(socket, meta);
    broadcastPresence();

    socket.on('pong', () => {
      meta.alive = true;
    });

    socket.on('message', (data) => {
      const now = Date.now();
      if (now > meta.msgResetAt) {
        meta.msgCount = 0;
        meta.msgResetAt = now + WS_MSG_WINDOW_MS;
      }
      meta.msgCount += 1;
      if (meta.msgCount > WS_MSG_LIMIT) return;

      try {
        const parsed = JSON.parse(data.toString('utf8')) as {
          type?: string;
          name?: unknown;
          section?: unknown;
          activity?: {
            action_type?: unknown;
            file_name?: unknown;
            details?: unknown;
          };
        };
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;

        if (parsed.type === 'presence:hello') {
          meta.client.name = sanitizeText(parsed.name, 48) || 'Student';
          meta.client.section = sanitizeText(parsed.section, 32) || 'Dashboard';
          meta.client.lastSeen = new Date().toISOString();
          broadcastPresence();
          return;
        }

        if (
          parsed.type === 'activity:publish' &&
          parsed.activity &&
          typeof parsed.activity === 'object' &&
          !Array.isArray(parsed.activity)
        ) {
          const actor = meta.client.name || 'Student';
          const broadcastMsg: WsBroadcastEvent = {
            type: 'activity:broadcast',
            clientId,
            activity: {
              action_type: sanitizeText(parsed.activity.action_type, 24) || 'updated',
              file_name: sanitizeText(parsed.activity.file_name, 120) || 'file',
              details: sanitizeText(parsed.activity.details, 140),
              timestamp: new Date().toISOString(),
              actor,
            },
            timestamp: new Date().toISOString(),
          };
          const serialized = JSON.stringify(broadcastMsg);
          for (const client of wss.clients) {
            if (client !== socket) {
              safeSend(client, serialized);
            }
          }
          return;
        }

        if (parsed.type === 'ping') {
          meta.alive = true;
          safeSend(
            socket,
            JSON.stringify({
              type: 'workspace:ping',
              timestamp: new Date().toISOString(),
            } satisfies WsBroadcastEvent)
          );
        }
      } catch {
        // Ignore malformed client messages safely
      }
    });

    let cleanedUp = false;
    const cleanup = (shouldBroadcast: boolean) => {
      if (cleanedUp) return;
      cleanedUp = true;
      connectedClients.delete(socket);
      const nextCount = (wsCountByIp.get(ip) || 1) - 1;
      if (nextCount <= 0) {
        wsCountByIp.delete(ip);
      } else {
        wsCountByIp.set(ip, nextCount);
      }
      if (shouldBroadcast) broadcastPresence();
    };

    socket.on('close', () => cleanup(true));
    socket.on('error', () => cleanup(false));
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Studyspace HTTP + WebSocket server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
