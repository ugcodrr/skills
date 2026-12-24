#!/usr/bin/env node
// Checks agent skills against docs/STYLE.md: frontmatter, description length and triggers, body length,
// links to files that don't exist, TODOs, private names and paths, British spelling and filler. Also the
// repo's README and marketplace.json: skills they leave out, and skills they list that don't exist.
// Read-only. Prints `LEVEL  file:line  message`; exits 1 on any ERROR, 2 when it couldn't check, 0 otherwise.
//
//   node skill-lint.mjs                     every skill under ./skills (or ./ if it is one)
//   node skill-lint.mjs skills/settle ...   just these skill folders, or folders of skills
//   node skill-lint.mjs --deny 'acme|my-name' ...      extra private patterns (regex, case-insensitive)
//
// Extra deny patterns also come from `.agents/skill-lint.json` in the current directory or the main checkout:
//   { "deny": ["my-name", "my-employer"] }
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";

// Exit 1 means findings, so a bad flag or settings file must not end that way
process.on("uncaughtException", (error) => {
  console.error(`skill-lint: ${error.message}`);
  process.exit(2);
});

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { deny: { type: "string", multiple: true, default: [] } },
});

const MAX_DESCRIPTION = 1024;
const SOFT_DESCRIPTION = 500;
const MAX_BODY_LINES = 150;

// The deny list stays out of git, so a worktree finds it only in the main checkout
const commonDir = spawnSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { encoding: "utf8" }).stdout?.trim();
const configPath = [".", ...(commonDir ? [dirname(commonDir)] : [])].map((folder) => join(folder, ".agents", "skill-lint.json")).find((path) => existsSync(path));
const config = configPath ? JSON.parse(readFileSync(configPath, "utf8")) : {};
// A home path, but not a URL or an API route such as example.com/home/page or /users/me
const HOME_PATH = /(?<![\w.-])\/(?:Users|home)\/[A-Za-z]/;
const denyPatterns = [HOME_PATH, ...[...(config.deny ?? []), ...options.deny].map((pattern) => new RegExp(pattern, "i"))];

const BRITISH = {
  colour: "color",
  colours: "colors",
  centre: "center",
  centred: "centered",
  centring: "centering",
  centres: "centers",
  behaviour: "behavior",
  behaviours: "behaviors",
  cancelled: "canceled",
  cancelling: "canceling",
  grey: "gray",
  favourite: "favorite",
  favourites: "favorites",
  organise: "organize",
  organised: "organized",
  prioritise: "prioritize",
  recognise: "recognize",
  summarise: "summarize",
  optimise: "optimize",
  normalise: "normalize",
  initialise: "initialize",
  realise: "realize",
  analyse: "analyze",
  licence: "license",
  labelled: "labeled",
  modelling: "modeling",
  travelled: "traveled",
  judgement: "judgment",
};
const FILLER = /\b(robust|seamless(ly)?|leverag(e|es|ing)|delve|I hope this helps|the assistant should)\b/i;

const findings = [];
const report = (level, file, line, message) =>
  findings.push({ level, where: line ? `${relative(".", file)}:${line}` : relative(".", file), message });

const roots = positionals.length ? positionals : [existsSync("skills") ? "skills" : "."];
const found = roots.map((root) => findSkills(resolve(root)));
const empty = roots.filter((_, index) => found[index].length === 0);
if (empty.length > 0) {
  console.error(`skill-lint: no SKILL.md under ${empty.join(", ")}`);
  process.exit(2);
}
const skills = found.flat();

const repoRoot = findRepoRoot(skills[0]);
const readme = repoRoot && existsSync(join(repoRoot, "README.md")) ? readFileSync(join(repoRoot, "README.md"), "utf8") : undefined;
const marketplacePath = repoRoot && join(repoRoot, ".claude-plugin", "marketplace.json");
const marketplace = marketplacePath && existsSync(marketplacePath) ? JSON.parse(readFileSync(marketplacePath, "utf8")) : undefined;

for (const dir of skills) lintSkill(dir);
lintListings();

for (const { level, where, message } of findings) console.log(`${level.padEnd(5)}  ${where}  ${message}`);
const errors = findings.filter((finding) => finding.level === "ERROR").length;
const warnings = findings.length - errors;
console.log(`\ndeny list: ${configPath ?? "none, so only home paths count as private"}`);
console.log(`${skills.length} skill(s), ${errors} error(s), ${warnings} warning(s)`);
process.exit(errors ? 1 : 0);

function findSkills(dir) {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return [];
  if (existsSync(join(dir, "SKILL.md"))) return [dir];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .flatMap((entry) => findSkills(join(dir, entry.name)));
}

function findRepoRoot(from) {
  for (let dir = from; dir !== dirname(dir); dir = dirname(dir)) {
    if (existsSync(join(dir, ".git")) || existsSync(join(dir, ".claude-plugin"))) return dir;
  }
}

function lintSkill(dir) {
  const file = join(dir, "SKILL.md");
  const lines = readLines(file);
  const folder = basename(dir);

  if (lines[0] !== "---") return report("ERROR", file, 1, "no frontmatter: the file must start with ---");
  const end = lines.indexOf("---", 1);
  if (end === -1) return report("ERROR", file, 1, "frontmatter never closes with ---");
  const meta = parseFrontmatter(lines.slice(1, end));
  const bodyStart = end + 1;

  if (!meta.name) report("ERROR", file, 2, "frontmatter has no name");
  else {
    if (meta.name !== folder) report("ERROR", file, 2, `name "${meta.name}" doesn't match the folder "${folder}"`);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(meta.name) || meta.name.length > 64)
      report("ERROR", file, 2, "name must be kebab-case, at most 64 characters");
  }

  const description = meta.description ?? "";
  const rawIndex = lines.slice(0, end).findIndex((line) => line.startsWith("description:"));
  const raw = rawIndex === -1 ? "" : lines[rawIndex].slice("description:".length).trim();
  if (raw && !/^["'>|]/.test(raw) && /: | #/.test(raw))
    report("ERROR", file, rawIndex + 1, 'unquoted description has ": " or " #", which YAML misreads, so the skill won\'t load. Quote it or reword');
  if (!description) report("ERROR", file, 2, "frontmatter has no description");
  else {
    if (description.length > MAX_DESCRIPTION)
      report("ERROR", file, 2, `description is ${description.length} characters, the limit is ${MAX_DESCRIPTION}`);
    else if (description.length > SOFT_DESCRIPTION)
      report("WARN", file, 2, `description is ${description.length} characters; it loads in every session, so aim for ${SOFT_DESCRIPTION} or less`);
    if (!/\buse (it|this|when|for)\b/i.test(description))
      report("WARN", file, 2, 'description has no "Use it when/for ..." trigger list');
    if (!/["“]/.test(description)) report("WARN", file, 2, "description quotes no trigger phrases");
  }

  const bodyLines = lines.length - bodyStart;
  if (bodyLines > MAX_BODY_LINES)
    report("WARN", file, bodyStart, `body is ${bodyLines} lines, aim for under about ${MAX_BODY_LINES}; move detail to references/`);

  for (const textFile of listFiles(dir).filter((path) => /\.(md|mjs|js|ts|sh|py|json)$/.test(path))) {
    lintText(textFile, textFile === file ? bodyStart : 0, dir);
  }

  // A project's own .claude/skills aren't published, so nothing has to list them
  const isHidden = repoRoot && relative(repoRoot, dir).split(sep).some((part) => part.startsWith("."));
  if (basename(dirname(dir)) !== "skills" || isHidden) return;
  if (readme && !readme.includes(`skills/${folder}/`)) report("WARN", file, 0, "no row in README.md's skills table");
  if (marketplace) {
    const listed = marketplace.plugins?.some((plugin) =>
      (plugin.skills ?? []).some((path) => path.replace(/\/$/, "").endsWith(`skills/${folder}`)),
    );
    if (!listed) report("WARN", file, 0, "not listed in any plugin in .claude-plugin/marketplace.json");
  }
}

/** Rows and plugin entries that outlived their skill */
function lintListings() {
  const listings = [
    ["README.md", [...(readme ?? "").matchAll(/\]\((skills\/[^)#\s]+)(?:#[^)\s]*)?\)/g)].map(([, path]) => path)],
    [join(".claude-plugin", "marketplace.json"), (marketplace?.plugins ?? []).flatMap((plugin) => plugin.skills ?? []).map((path) => join(path, "SKILL.md"))],
  ];
  for (const [name, paths] of listings) {
    for (const path of paths) {
      if (!existsSync(join(repoRoot, path))) report("ERROR", join(repoRoot, name), 0, `lists ${path}, which doesn't exist`);
    }
  }
}

/** Without the empty string a final newline leaves, or the \r of a CRLF file */
function readLines(file) {
  return readFileSync(file, "utf8").replace(/\r?\n$/, "").split(/\r?\n/);
}

function lintText(file, firstLine, skillDir) {
  const isMarkdown = file.endsWith(".md");
  const lines = readLines(file);
  let inFence = false;
  lines.forEach((line, index) => {
    const at = index + 1;
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    if (/\b(T[O]DO|F[I]XME)\b(?!\.md)/.test(line)) report("ERROR", file, at, "to-do or fix-me marker");
    for (const pattern of denyPatterns) {
      if (pattern.test(line)) report("ERROR", file, at, `private name or path (${pattern.source})`);
    }
    const prose = isMarkdown && !inFence ? line.replace(/`[^`]*`/g, "") : "";
    for (const word of prose.match(/[A-Za-z]+/g) ?? []) {
      const lower = word.toLowerCase();
      if (!Object.hasOwn(BRITISH, lower)) continue;
      const american = BRITISH[lower];
      report("WARN", file, at, `British spelling "${word}", use "${american}"`);
    }
    if (index < firstLine && file.endsWith("SKILL.md")) return;
    if (!isMarkdown) return;
    if (prose.includes("—")) report("WARN", file, at, "em dash; use a comma, colon or period");
    if (FILLER.test(prose)) report("WARN", file, at, `filler: "${prose.match(FILLER)[0]}"`);
    for (const target of linkedPaths(line)) {
      if (!existsSync(join(skillDir, target)) && !existsSync(join(dirname(file), target)))
        report("ERROR", file, at, `links to ${target}, which doesn't exist in the skill folder`);
    }
  });
}

function linkedPaths(line) {
  const paths = new Set();
  for (const [, target] of line.matchAll(/\]\(([^)#\s]+)(?:#[^)\s]*)?\)/g)) {
    if (!/^[a-z][a-z0-9+.-]*:/i.test(target) && !target.startsWith("/") && !target.startsWith("~")) paths.add(target);
  }
  for (const [, target] of line.matchAll(/`((?:references|scripts|assets|hooks)\/[^`\s*<>]+)`/g)) paths.add(target);
  return [...paths];
}

function listFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith(".") || entry.name === "node_modules") return [];
    const path = join(dir, entry.name);
    return entry.isDirectory() ? listFiles(path) : [path];
  });
}

function parseFrontmatter(lines) {
  const meta = {};
  for (let index = 0; index < lines.length; index++) {
    const match = lines[index].match(/^([a-zA-Z_-]+):\s*(.*)$/);
    if (!match) continue;
    let [, key, value] = match;
    if (/^[>|][-+]?$/.test(value)) {
      const block = [];
      while (index + 1 < lines.length && /^\s+\S|^\s*$/.test(lines[index + 1])) block.push(lines[++index].trim());
      value = block.join(value.startsWith(">") ? " " : "\n").trim();
    } else if (/^(["']).*\1$/.test(value)) {
      value = value.slice(1, -1);
    }
    meta[key] = value;
  }
  return meta;
}
