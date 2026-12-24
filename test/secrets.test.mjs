import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const home = mkdtempSync(join(tmpdir(), "secrets-"));
after(() => rmSync(home, { recursive: true, force: true }));

const COMMANDS = [
  "curl -uadmin:hunter2 https://example.com",
  "curl -u admin:hunter2 https://example.com",
  "echo hunter2 | docker login --password-stdin",
  "printf hunter2 | gh auth login --with-token",
  "mysql -phunter2 shop",
  "deploy --token hunter2",
  'curl -H "Authorization: Bearer hunter2" https://example.com',
  "API_KEY=hunter2 npm start",
  "curl https://example.com -d api_key=hunter2",
  "deploy --password=hunter2",
  "deploy --client-secret hunter2",
  "curl --user admin:hunter2 https://example.com",
  "curl -H 'X-Api-Key: hunter2' https://example.com",
  "curl -H 'authorization: bearer hunter2' https://example.com",
  "curl -H 'Authorization: hunter2' https://example.com",
  "curl -b x -H 'Cookie: session=1; id=hunter2' https://example.com",
  "docker login -u admin -p hunter2",
  "sshpass -p hunter2 ssh host",
  "redis-cli -a hunter2 ping",
  "redis-cli -p 6379 -a hunter2 ping",
  "deploy --accessToken hunter2",
  "keytool -list -storepass hunter2 -keypass hunter2",
  "openssl rsa -passin pass:hunter2 -passout pass:hunter2",
  "aws secretsmanager create-secret --secret-string hunter2",
  "deploy --dbpass hunter2 --secretKey hunter2 --privateKey hunter2 --secretAccessKey hunter2",
];
const HARMLESS = "vitest --passWithNoTests a.test.ts --max-tokens 100 --monkey banana";

const project = join(home, ".claude", "projects", "-x");
const log = join(project, "session.jsonl");
mkdirSync(project, { recursive: true });
const records = [...COMMANDS, HARMLESS].flatMap((command, i) => [
  { type: "assistant", cwd: "/x", message: { id: `m${i}`, content: [{ type: "tool_use", id: `t${i}`, name: "Bash", input: { command } }] } },
  { type: "user", cwd: "/x", message: { content: [{ type: "tool_result", tool_use_id: `t${i}`, content: "ok" }] } },
]);
writeFileSync(log, records.map((record) => JSON.stringify(record)).join("\n"));

const run = (script, ...args) =>
  spawnSync(process.execPath, [fileURLToPath(new URL(`../skills/${script}`, import.meta.url)), ...args], { env: { ...process.env, HOME: home }, encoding: "utf8" });

test("context-audit prints no password from a command", () => {
  const { status, stdout, stderr } = run("context-audit/scripts/context-audit.mjs");
  assert.equal(status, 0, stderr);
  assert.match(stdout, /curl/);
  assert.doesNotMatch(stdout, /hunter2/);
});

test("thread-digest masks a password given to a flag, a header or a key", () => {
  const { status, stdout, stderr } = run("skill-from-thread/scripts/thread-digest.mjs", log);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /deploy --token …/);
  assert.ok(stdout.includes(HARMLESS), stdout);
  // SKILL.md says a password piped from echo or printf still shows
  const leaks = stdout.split("\n").filter((line) => line.includes("hunter2") && !/\b(echo|printf) hunter2/.test(line));
  assert.deepEqual(leaks, []);
});
