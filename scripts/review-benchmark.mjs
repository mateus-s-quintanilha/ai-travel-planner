// Benchmark scorer for the in-house AI code review (see .github/review-benchmark/README.md).
//
// Usage:
//   node scripts/review-benchmark.mjs --pr 42
//   node scripts/review-benchmark.mjs --pr 42 --fail-under 0.6
//   node scripts/review-benchmark.mjs --from-file comments.json   (offline, no gh call)
//
// Scores the inline review comments on the fixture files in
// .github/review-benchmark/fixtures against the answer key in
// .github/review-benchmark/expected.json and prints recall and precision.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

// ---------- arguments ----------

const argv = process.argv.slice(2);
const option = (name, fallback = null) => {
  const i = argv.indexOf(name);
  if (i === -1) return fallback;
  const value = argv[i + 1];
  if (value === undefined || value.startsWith("--")) {
    console.error(`Missing value for ${name}`);
    process.exit(2);
  }
  return value;
};
const flag = (name) => argv.includes(name);

const pr = option("--pr");
const failUnder = option("--fail-under");
const repo = option("--repo");
const fromFile = option("--from-file");
const expectedPath = option("--expected", join(repoRoot, ".github", "review-benchmark", "expected.json"));
const asJson = flag("--json");

if (!pr && !fromFile) {
  console.error("Usage: node scripts/review-benchmark.mjs --pr <number> [--repo owner/name] [--fail-under 0.6] [--json]");
  console.error("       node scripts/review-benchmark.mjs --from-file comments.json");
  process.exit(2);
}

// ---------- inputs ----------

const key = JSON.parse(readFileSync(expectedPath, "utf8"));
const findings = key.findings ?? [];
if (findings.length === 0) {
  console.error(`No findings in ${expectedPath}`);
  process.exit(2);
}
const fixturePaths = new Set(findings.map((f) => f.path));
// Control files hold correct code only, so every comment on them is a false positive.
const controlPaths = new Set(key.controls ?? []);
for (const path of controlPaths) fixturePaths.add(path);

function run(command, args) {
  return execFileSync(command, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).trim();
}

function fetchComments() {
  if (fromFile) {
    const parsed = JSON.parse(readFileSync(fromFile, "utf8"));
    return Array.isArray(parsed) ? parsed.flat() : [];
  }
  const slug = repo ?? run("gh", ["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"]);
  const pages = JSON.parse(run("gh", ["api", "--paginate", "--slurp", `repos/${slug}/pulls/${pr}/comments`]));
  return pages.flat();
}

const comments = fetchComments()
  .map((c) => ({
    path: String(c.path ?? ""),
    line: Number(c.line ?? c.original_line ?? 0),
    body: String(c.body ?? ""),
  }))
  .filter((c) => c.path);

// ---------- matching ----------

const hits = (body, keywords) => {
  const text = body.toLowerCase();
  return keywords.filter((k) => text.includes(k.toLowerCase())).length;
};

// A comment claims a finding when it is on the same path and either names two
// distinctive keywords or names one within three lines of the recorded line.
const LINE_WINDOW = 3;

const results = new Map(findings.map((f) => [f.id, { finding: f, comments: [] }]));
const unexpected = [];

for (const comment of comments) {
  if (!fixturePaths.has(comment.path)) continue;

  let best = null;
  for (const finding of findings) {
    if (finding.path !== comment.path) continue;
    const keywordHits = hits(comment.body, finding.keywords);
    const distance = Math.abs(comment.line - finding.line);
    const claimed = keywordHits >= 2 || (keywordHits >= 1 && distance <= LINE_WINDOW);
    if (!claimed) continue;
    // Prefer the finding this comment is closest to line-wise, then the one
    // with the strongest keyword overlap.
    const rank = [distance, -keywordHits];
    if (!best || rank[0] < best.rank[0] || (rank[0] === best.rank[0] && rank[1] < best.rank[1])) {
      best = { finding, rank, keywordHits };
    }
  }

  if (best) results.get(best.finding.id).comments.push(comment);
  else unexpected.push(comment);
}

const matched = [...results.values()].filter((r) => r.comments.length > 0);
const missing = [...results.values()].filter((r) => r.comments.length === 0);
const duplicates = matched.reduce((sum, r) => sum + r.comments.length - 1, 0);
// Comments on fixture or control files, scored against the key.
const scoredComments = comments.filter((c) => fixturePaths.has(c.path)).length;
const matchedComments = matched.reduce((sum, r) => sum + r.comments.length, 0);
// Comments on paths outside the benchmark. Not judged for correctness, but counted.
const otherComments = comments.length - scoredComments;
// False positives: fixture or control comments that match no seeded finding.
const falsePositives = unexpected.length;
const controlComments = comments.filter((c) => controlPaths.has(c.path)).length;

const recall = matched.length / findings.length;
// Precision over the comments the key can judge (seeded fixtures plus controls).
const precision = scoredComments === 0 ? 0 : matchedComments / scoredComments;
// Precision including comments outside the benchmark files, which the key cannot judge.
const allPrecision = comments.length === 0 ? 0 : matchedComments / comments.length;
const pct = (n) => `${Math.round(n * 100)}%`;

// ---------- output ----------

if (asJson) {
  console.log(
    JSON.stringify(
      {
        pr: pr ?? null,
        findings: findings.length,
        matched: matched.length,
        missing: missing.map((r) => r.finding.id),
        recall,
        precision,
        commentsOnFixtures: scoredComments,
        unexpected: unexpected.map((c) => ({ path: c.path, line: c.line, body: c.body.slice(0, 200) })),
        duplicates,
        falsePositives,
        controlComments,
        commentsOnOtherFiles: otherComments,
        precisionIncludingOtherFiles: allPrecision,
      },
      null,
      2,
    ),
  );
} else {
  const header = pr ? `AI review benchmark - PR #${pr}` : `AI review benchmark - ${fromFile}`;
  console.log(header);
  console.log(`${findings.length} seeded findings across ${fixturePaths.size} fixture files\n`);
  console.log(`Recall     ${pct(recall).padStart(4)}   ${matched.length}/${findings.length} findings caught`);
  console.log(
    `Precision  ${pct(precision).padStart(4)}   ${matchedComments}/${scoredComments} fixture comments matched a seeded finding` +
      (duplicates > 0 ? `, ${duplicates} duplicate(s)` : ""),
  );
  console.log(`False pos   ${String(falsePositives).padStart(4)}   comments on fixtures or controls that match no seeded finding (${controlComments} on controls)`);
  if (otherComments > 0) {
    console.log(`           ${otherComments} comment(s) on other files were not judged; precision over all comments: ${pct(allPrecision)}`);
  }
  if (matchedComments + unexpected.length === 0) {
    console.log("           no comments on the fixture files at all - the review saw nothing here");
  }

  if (missing.length > 0) {
    console.log("\nMissed:");
    for (const { finding } of missing) {
      console.log(`  x ${finding.id}  ${finding.path.split("/").pop()}:${finding.line}  ${finding.summary}`);
    }
  }
  if (unexpected.length > 0) {
    console.log("\nNot in the answer key:");
    for (const c of unexpected) {
      console.log(`  ? ${c.path.split("/").pop()}:${c.line}  ${c.body.split("\n")[0].slice(0, 140)}`);
    }
  }
}

if (failUnder !== null) {
  const threshold = Number(failUnder);
  if (Number.isNaN(threshold)) {
    console.error("--fail-under expects a number between 0 and 1");
    process.exit(2);
  }
  if (recall < threshold) {
    console.error(`\nRecall ${pct(recall)} is below the ${pct(threshold)} threshold`);
    process.exit(1);
  }
}
