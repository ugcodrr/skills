#!/usr/bin/env node
// Sizes what fills agent context, from the Claude Code and Codex session logs changed since a time: tokens sent, the
// first request's size, connectors listed but hardly called, tool-result bytes per session, tool and shell command, the
// largest results, files read three or more times in a session, and the same command five or more times in a row (likely
// polling). It prints sizes, tool and connector names, paths and the first two words of shell commands only, never
// message text, tool output or whole command lines, since logs can hold keys.
// Read-only.
//
//   node context-audit.mjs [--since 24h | 7d | 2026-01-31T09:00Z] [--project <path substring>] [--sessions 25]
//
// Reads ~/.claude/projects/**/*.jsonl (with Agent subagents) and ~/.codex/sessions/**/rollout-*.jsonl.
// --project keeps sessions whose working directory contains the substring, and also takes a folder name from
// ~/.claude/projects (as --project=-Users-..., since it starts with a dash). Exits 0, or 2 on bad arguments,
// when neither log folder exists, or when no session matched.
import { createReadStream, existsSync, readdirSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";

function fail(message) {
  console.error(`context-audit: ${message}`);
  process.exit(2);
}

let values;
try {
  ({ values } = parseArgs({
    options: {
      since: { type: "string", default: "24h" },
      project: { type: "string" },
      sessions: { type: "string", default: "25" },
    },
  }));
} catch (error) {
  fail(error.message);
}
const relative = /^(\d+)([hd])$/.exec(values.since);
const since = relative ? Date.now() - Number(relative[1]) * (relative[2] === "h" ? 3_600_000 : 86_400_000) : Date.parse(values.since);
if (Number.isNaN(since)) fail("--since takes 24h, 7d or a time like 2026-01-31T09:00Z");
const sessionLimit = Number(values.sessions);
if (!Number.isInteger(sessionLimit) || sessionLimit < 0) fail("--sessions takes a whole number");
const project = values.project;

const home = homedir();
const claudeRoot = join(home, ".claude", "projects");
const codexRoot = join(home, ".codex", "sessions");
if (!existsSync(claudeRoot) && !existsSync(codexRoot)) fail(`no logs in ${claudeRoot} or ${codexRoot}`);

const changed = (path) => statSync(path).mtimeMs >= since;
const list = (dir) => {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
};
const tilde = (path) => (path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path);
const toolName = (name) => name.replace(/^mcp__(.+?)__(.+)$/, "$1:$2");
const connectorOf = (tool) => tool.split(":")[0];

// Claude names a project folder after its working directory with every other character than [A-Za-z0-9] as "-".
// Sessions are <project>/<id>.jsonl, and their Agent subagents <project>/<id>/subagents/agent-<id>.jsonl.
const encode = (path) => path.replace(/[^A-Za-z0-9]/g, "-");
function claudeLogs() {
  const encoded = project && encode(project);
  const logs = [];
  for (const folder of list(claudeRoot).filter((entry) => entry.isDirectory())) {
    if (encoded && !folder.name.includes(encoded)) continue;
    const dir = join(claudeRoot, folder.name);
    for (const entry of list(dir)) {
      if (entry.isFile() && entry.name.endsWith(".jsonl")) logs.push({ path: join(dir, entry.name), id: entry.name.slice(0, 8), thread: "main threads" });
      if (!entry.isDirectory()) continue;
      for (const sub of list(join(dir, entry.name, "subagents")).filter((file) => file.name.endsWith(".jsonl"))) {
        logs.push({ path: join(dir, entry.name, "subagents", sub.name), id: `${entry.name.slice(0, 8)}/${sub.name.replace(/^agent-/, "").slice(0, 6)}`, thread: "subagents" });
      }
    }
  }
  return logs.filter((log) => changed(log.path)).map((log) => ({ ...log, kind: "claude" }));
}

function codexLogs() {
  const logs = [];
  const walk = (dir) => {
    for (const entry of list(dir)) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/^rollout-.*\.jsonl$/.test(entry.name) && changed(path)) logs.push({ path, id: entry.name.replace(/\.jsonl$/, "").slice(-8), kind: "codex", thread: "Codex threads" });
    }
  };
  walk(codexRoot);
  return logs;
}

// An env assignment, a flag's value, a URL's credentials, path and query, or a long token can carry a key, so none is printed.
const SECRETISH = /^[\w-]*[0-9a-f]{8}-[0-9a-f]{4}-|^[A-Za-z0-9_+=-]{32,}$/i;
function safeWord(word) {
  if (/^[\w-]+=/.test(word)) return `${word.split("=")[0]}=…`;
  if (/^-[pu]./.test(word)) return `${word.slice(0, 2)}…`; // mysql and curl take credentials attached to -p and -u
  const url = /^["']?\w+:\/\/(?:[^/?#\s"']*@)?([^/?#@\s"']+)(.?)/.exec(word);
  if (url) return `${url[1]}${url[2] ? "/…" : ""}`;
  return SECRETISH.test(word) ? "…" : word;
}

const SETUP = new Set(["cd", "export", "set", "source", "."]);

/** The program and script path of a shell command: its first two words, after any leading cd, export and the like. */
function commandLabel(command) {
  // Quoted strings stay whole, so a value with spaces or separators in it never shows up as a word of its own
  const parts = command.match(/(?:"(?:\\.|[^"\\])*"|'[^']*'|\\.|[^\s;|&"'])+|\n|&&|[;|&]/g) ?? [];
  const segments = [[]];
  for (const part of parts) {
    if (/^(\n|&&?|[;|])$/.test(part)) segments.push([]);
    else if (segments.at(-1).length > 0 || !/^\w+=/.test(part)) segments.at(-1).push(part);
  }
  const words = segments.find((segment) => segment.length > 0 && !SETUP.has(segment[0])) ?? segments[0];
  // What echo and printf print can be a password on its way into a pipe
  return words.slice(0, /^(echo|printf)$/.test(words[0]) ? 1 : 2).map(safeWord).join(" ");
}

const READERS = new Set(["cat", "head", "tail", "sed", "less", "wc", "grep", "nl"]);
const PATHLIKE = /^[~\w@][\w./@~-]*$/;

/** Files a shell command prints with cat, head, tail, sed and the like, as paths. */
function shellReads(command) {
  const paths = [];
  for (const segment of command.split(/\n|&&|;|\|/)) {
    const words = segment.trim().split(/\s+/);
    if (!READERS.has(words[0])) continue;
    const operands = words.slice(1);
    if (words[0] === "grep") operands.splice(operands.findIndex((word) => !word.startsWith("-")), 1);
    for (const word of operands) {
      if (word.startsWith("-") || !PATHLIKE.test(word) || !/[/.]/.test(word) || /^\d/.test(word)) continue;
      paths.push(word);
    }
  }
  return paths;
}

/** A Codex shell call's command: exec_command's cmd, shell_command's string, or shell's argv (bash -lc <script>). */
function codexCommand(name, args) {
  if (name === "exec_command" && typeof args.cmd === "string") return args.cmd;
  if (name === "shell_command" && typeof args.command === "string") return args.command;
  if (name === "shell" && Array.isArray(args.command)) {
    const argv = args.command.map(String);
    return /^(ba|z)?sh$/.test(basename(argv[0] ?? "")) && /^-l?c$/.test(argv[1] ?? "") ? argv.slice(2).join(" ") : argv.join(" ");
  }
}

// Codex code mode sends one JavaScript cell per call that calls tools.<name>(...), with shell commands as cmd: "...".
function codeCellCommands(source) {
  const unescape = (text) => text.replace(/\\(.)/g, (_, char) => (char === "n" ? "\n" : char));
  return [...source.matchAll(/\bcmd\s*:\s*(["'`])((?:\\.|(?!\1)[^\\])*)\1/g)].map((match) => unescape(match[2]));
}
const codeCellTools = (source) => [...new Set([...source.matchAll(/\btools\.(\w+)/g)].map((match) => toolName(match[1])))];

const digest = (value) => createHash("sha1").update(typeof value === "string" ? value : JSON.stringify(value ?? null)).digest("hex");

// Images count apart from text: their base64 size says little about their token cost, which follows their pixels.
function resultSize(content) {
  const size = { text: 0, images: 0 };
  if (typeof content === "string") size.text = Buffer.byteLength(content);
  else if (!Array.isArray(content)) size.text = content == null ? 0 : Buffer.byteLength(JSON.stringify(content));
  else {
    for (const block of content) {
      if (block?.type === "image" || block?.type === "input_image") size.images++;
      else size.text += Buffer.byteLength(block?.text ?? JSON.stringify(block));
    }
  }
  return size;
}

/** The model request a record gives usage for, if any. Both agents log one request several times, always with the same id here. */
function requestOf(record, log) {
  const usage = record.message?.usage;
  if (usage) {
    const cached = usage.cache_read_input_tokens ?? 0;
    return { id: record.message.id, tokens: (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + cached, cached };
  }
  const info = record.payload?.type === "token_count" && record.payload.info;
  // Codex gives no request id, but its running total only grows with a new request
  if (info) return { id: `${log.path} ${info.total_token_usage.input_tokens}`, tokens: info.last_token_usage.input_tokens, cached: info.last_token_usage.cached_input_tokens };
}

const described = (result) => (result.label && result.label !== result.tool ? `${result.tool}: ${result.label}` : result.tool);
const EDITS = new Set(["Edit", "MultiEdit", "Write", "NotebookEdit", "apply_patch"]);
const sessions = [];
const largest = [];
const commands = new Map();
// Both by request id, since a resumed session's log starts with a copy of the earlier one
const requests = new Map();
const firstRequests = new Map();

// Claude Code also logs each API request, which repeats every message in it and would count results twice
const API_REQUEST = Buffer.from('{"type":"api-request');

/** A log's lines, without API requests. Not readline, which also breaks a line at the U+2028 a JSON string can hold. */
async function* logLines(path) {
  let parts = [];
  const finishLine = () => {
    const line = parts.length === 1 ? parts[0] : Buffer.concat(parts);
    parts = [];
    return line.subarray(0, API_REQUEST.length).equals(API_REQUEST) ? "" : line.toString();
  };
  for await (const chunk of createReadStream(path)) {
    let start = 0;
    for (let end = chunk.indexOf("\n"); end !== -1; end = chunk.indexOf("\n", start)) {
      parts.push(chunk.subarray(start, end));
      start = end + 1;
      const line = finishLine();
      if (line) yield line;
    }
    parts.push(chunk.subarray(start));
  }
  const last = finishLine();
  if (last) yield last;
}

async function audit(log) {
  const session = { ...log, place: "", total: 0, images: 0, byTool: new Map(), imagesByTool: new Map(), reads: new Map(), runs: [], listed: new Set() };
  const calls = new Map();
  let run = null;
  let skip = false;
  let started = false;
  const called = (id, turn, tool, label, key, readPaths, shell = false) => {
    calls.set(id, { tool, label, shell });
    for (const path of readPaths) session.reads.set(path, (session.reads.get(path) ?? 0) + 1);
    // Polling varies its input (a thread id, a pid), so a run is the same tool and label; a Codex code cell must match
    // exactly. Parallel calls from one message are a fan-out, not polling, so they count once.
    const fingerprint = digest([tool, key]);
    const runKey = tool === "exec" ? fingerprint : `${tool}\0${label}`;
    if (run?.runKey === runKey) {
      if (turn === undefined || turn !== run.turn) run.count++;
      run.turn = turn;
      run.identical &&= run.fingerprint === fingerprint;
    } else {
      if (run?.count >= 5) session.runs.push(run);
      run = { runKey, fingerprint, tool, label, turn, count: 1, identical: true };
    }
  };
  const answered = (id, { text: bytes, images }) => {
    const call = calls.get(id) ?? { tool: "unknown", label: "unknown" };
    calls.delete(id);
    session.total += bytes;
    session.images += images;
    session.byTool.set(call.tool, (session.byTool.get(call.tool) ?? 0) + bytes);
    if (images) session.imagesByTool.set(call.tool, (session.imagesByTool.get(call.tool) ?? 0) + images);
    largest.push({ tool: call.tool, label: call.label, bytes, session: session.id });
    if (call.shell) {
      const command = commands.get(described(call)) ?? { bytes: 0, count: 0 };
      commands.set(described(call), { bytes: command.bytes + bytes, count: command.count + 1 });
    }
    if (largest.length > 200) largest.sort((a, b) => b.bytes - a.bytes).splice(20);
  };
  const placed = (cwd) => {
    if (session.place || !cwd) return;
    session.place = basename(cwd);
    if (project && !encode(cwd).includes(encode(project))) skip = true;
  };

  for await (const line of logLines(log.path)) {
    if (!line.includes("tool_use") && !line.includes("tool_result") && !line.includes("_call") && !line.includes("session_meta") && !line.includes('usage":') && !line.includes("deferred_tools_delta")) continue;
    let record;
    try {
      record = JSON.parse(line);
    } catch {
      continue;
    }

    if (log.kind === "claude") placed(record.cwd);
    else if (record.type === "session_meta") placed(record.payload?.cwd ?? "");
    if (skip) break;
    if (record.timestamp && Date.parse(record.timestamp) < since) {
      started = true;
      continue;
    }

    const request = requestOf(record, log);
    if (request?.tokens > 0) {
      requests.set(request.id, request);
      if (!started) firstRequests.set(request.id, { tokens: request.tokens, thread: log.thread });
      started = true;
    }
    if (record.attachment?.type === "deferred_tools_delta") {
      for (const name of record.attachment.addedNames) if (name.startsWith("mcp__")) session.listed.add(connectorOf(toolName(name)));
    }

    if (log.kind === "claude") {
      for (const block of Array.isArray(record.message?.content) ? record.message.content : []) {
        if (block.type === "tool_use") {
          const input = block.input ?? {};
          const tool = toolName(block.name);
          const turn = record.message.id;
          const file = typeof input.file_path === "string" ? tilde(input.file_path) : undefined;
          if (block.name === "Bash") called(block.id, turn, tool, commandLabel(input.command ?? ""), input.command, shellReads(input.command ?? ""), true);
          else called(block.id, turn, tool, file ?? tool, input, block.name === "Read" && file ? [file] : []);
        } else if (block.type === "tool_result") answered(block.tool_use_id, resultSize(block.content));
      }
      continue;
    }

    const payload = record.payload ?? {};
    if (payload.type === "function_call") {
      let args = {};
      try {
        args = JSON.parse(payload.arguments ?? "{}") ?? {};
      } catch {}
      const command = codexCommand(payload.name, args);
      const tool = toolName(payload.name);
      if (command === undefined) called(payload.call_id, undefined, tool, tool, payload.arguments, []);
      else called(payload.call_id, undefined, tool, commandLabel(command), command, shellReads(command), true);
    } else if (payload.type === "custom_tool_call") {
      const input = String(payload.input ?? "");
      const cellCommands = payload.name === "exec" ? codeCellCommands(input) : [];
      const label = cellCommands.length ? commandLabel(cellCommands[0]) : payload.name === "exec" ? codeCellTools(input).join("+") || "exec" : toolName(payload.name);
      called(payload.call_id, undefined, toolName(payload.name), label, input, cellCommands.flatMap(shellReads), cellCommands.length > 0);
    } else if (payload.type === "function_call_output" || payload.type === "custom_tool_call_output") {
      answered(payload.call_id, resultSize(payload.output));
    }
  }
  if (skip) return;
  if (run?.count >= 5) session.runs.push(run);
  sessions.push(session);
}

// Reading waits on the disk more than the CPU, so a few logs at once is much faster than one by one
const PARALLEL_LOGS = 8;
const queue = [...claudeLogs(), ...codexLogs()].values();
await Promise.all(
  Array.from({ length: PARALLEL_LOGS }, async () => {
    for (const log of queue) await audit(log);
  }),
);

const kb = (bytes) => `${(bytes / 1024).toFixed(0)} KB`;
const share = (part, whole) => `${whole ? Math.round((part / whole) * 100) : 0}%`;
const grand = sessions.reduce((sum, session) => sum + session.total, 0);
const imageTotal = sessions.reduce((sum, session) => sum + session.images, 0);
const ranked = sessions.filter((session) => session.total).sort((a, b) => b.total - a.total);

const scope = project ? ` in ${project}` : "";
if (sessions.length === 0) fail(`no sessions${scope} changed since ${new Date(since).toISOString()} (widen --since, or check --project)`);
console.log(`${sessions.length} sessions${scope} changed since ${new Date(since).toISOString()}: ${kb(grand)} of tool-result text and ${imageTotal} images\n`);

const count = (number) => number.toLocaleString("en-US");
if (requests.size === 0) console.log("Tokens sent: unknown, since these logs hold no usage records\n");
else {
  let sent = 0;
  let cached = 0;
  for (const request of requests.values()) {
    sent += request.tokens;
    cached += request.cached;
  }
  console.log(`Tokens sent, all sessions: ${count(requests.size)} requests, ${count(sent)} tokens, ${share(cached, sent)} of them cache reads, which are cheap, so this isn't cost\n`);
  console.log("Median first request: system prompt, tool and skill lists, instruction files and first message (tokens, threads):");
  for (const thread of ["main threads", "subagents", "Codex threads"]) {
    const sizes = [...firstRequests.values()].filter((request) => request.thread === thread).map((request) => request.tokens).sort((a, b) => a - b);
    if (sizes.length > 0) console.log(`  ${thread.padEnd(36)} ${count(sizes[Math.floor(sizes.length / 2)]).padStart(9)} tokens  ${count(sizes.length).padStart(6)}`);
  }
  console.log();
}

const RARELY_CALLED_SHARE = 0.05;
const connectors = new Map();
for (const session of sessions) {
  const called = new Set([...session.byTool.keys()].map(connectorOf));
  for (const name of session.listed) {
    const connector = connectors.get(name) ?? { listed: 0, called: 0 };
    connectors.set(name, { listed: connector.listed + 1, called: connector.called + (called.has(name) ? 1 : 0) });
  }
}
const idle = [...connectors].filter(([, { listed, called }]) => called < listed * RARELY_CALLED_SHARE);
if (idle.length > 0) {
  console.log(`Connectors called in under ${share(RARELY_CALLED_SHARE, 1)} of the Claude Code sessions that list them (listed, called):`);
  for (const [name, { listed, called }] of idle.sort((a, b) => b[1].listed - a[1].listed || a[1].called - b[1].called)) {
    console.log(`  ${name.padEnd(36)} ${String(listed).padStart(6)}  ${String(called).padStart(6)}`);
  }
  console.log();
}

const allTools = new Map();
const allImages = new Map();
for (const session of sessions) {
  for (const [tool, bytes] of session.byTool) allTools.set(tool, (allTools.get(tool) ?? 0) + bytes);
  for (const [tool, images] of session.imagesByTool) allImages.set(tool, (allImages.get(tool) ?? 0) + images);
}
console.log("By tool, all sessions (text, share, images):");
for (const [tool, bytes] of [...allTools].sort((a, b) => b[1] - a[1]).slice(0, 15)) {
  console.log(`  ${tool.padEnd(36)} ${kb(bytes).padStart(9)}  ${share(bytes, grand).padStart(4)}${allImages.get(tool) ? `  ${allImages.get(tool)} images` : ""}`);
}

console.log(`\nPer session (top ${sessionLimit} by tool-result text): id, kind, place, text, images, then each tool's share of the text`);
for (const session of ranked.slice(0, sessionLimit)) {
  const tools = [...session.byTool].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([tool, bytes]) => `${tool} ${share(bytes, session.total)}`);
  console.log(`  ${session.id.padEnd(15)} ${session.kind.padEnd(6)} ${(session.place || "-").slice(0, 36).padEnd(36)} ${kb(session.total).padStart(8)} ${String(session.images).padStart(4)}  ${tools.join(", ")}`);
}

console.log("\nLargest 20 tool results:");
for (const result of largest.sort((a, b) => b.bytes - a.bytes).slice(0, 20)) {
  console.log(`  ${kb(result.bytes).padStart(9)}  ${result.session.padEnd(15)} ${described(result)}`);
}

console.log("\nShell commands by total text, all sessions (first two words, calls, text):");
for (const [label, { bytes, count }] of [...commands].sort((a, b) => b[1].bytes - a[1].bytes).slice(0, 15)) {
  console.log(`  ${label.padEnd(40)} ${String(count).padStart(6)}  ${kb(bytes).padStart(9)}`);
}

const LIST_LIMIT = 20;
function printTop(title, items, row) {
  console.log(`\n${title}:`);
  for (const item of items.slice(0, LIST_LIMIT)) console.log(`  ${row(item)}`);
  if (items.length > LIST_LIMIT) console.log(`  … ${items.length - LIST_LIMIT} more`);
}
const times = (count) => `${String(count).padStart(4)}x`;
const inSessions = (count) => `${String(count).padStart(4)} ${count === 1 ? "session " : "sessions"}`;

const rereads = new Map();
for (const session of ranked) {
  for (const [path, count] of [...session.reads].filter(([, count]) => count >= 3)) {
    const file = rereads.get(tilde(path)) ?? { reads: 0, sessions: 0 };
    rereads.set(tilde(path), { reads: file.reads + count, sessions: file.sessions + 1 });
  }
}
printTop(
  "Files read three or more times in one session (reads, sessions)",
  [...rereads].sort((a, b) => b[1].reads - a[1].reads),
  ([path, { reads, sessions: count }]) => `${times(reads)} ${inSessions(count)}  ${path}`,
);

const repeats = new Map();
for (const session of ranked) {
  for (const run of session.runs.filter((run) => !EDITS.has(run.tool))) {
    const repeat = repeats.get(described(run)) ?? { calls: 0, longest: 0, sessions: new Set(), identical: true };
    repeat.calls += run.count;
    repeat.longest = Math.max(repeat.longest, run.count);
    repeat.sessions.add(session.id);
    repeat.identical &&= run.identical;
    repeats.set(described(run), repeat);
  }
}
printTop(
  'The same tool and command five or more times in a row, edits left out (calls, sessions, longest run; "same input" when every input matched)',
  [...repeats].sort((a, b) => b[1].calls - a[1].calls),
  ([label, repeat]) => `${times(repeat.calls)} ${inSessions(repeat.sessions.size)} ${times(repeat.longest)}  ${label}${repeat.identical ? "  same input" : ""}`,
);
