# AI review benchmark

A fixed set of small modules with known bugs, used to measure how much the AI
review in `.github/workflows/ai-review.yml` actually catches.

Each fixture under `fixtures/` is ordinary, lint-clean, type-checking TypeScript
with a handful of deliberate defects (division by zero, off-by-one, path
traversal, open redirect, unchecked HTTP status, swallowed errors, a no-op
authorization check, and so on). Nothing in the fixtures hints at where the
bugs are, so a reviewer has the same information it would have on real code.
`expected.json` is the answer key: one entry per seeded bug with its file, the
line the bug sits on, and the keywords a review comment would use to describe
it.

The fixtures are not imported by the app; they exist only for this benchmark.

## Running it

The review workflow already ran on the PR (or comment `/review` to re-run it),
then score the comments it posted:

```bash
node scripts/review-benchmark.mjs --pr 42
```

Useful variations:

```bash
# Machine-readable output
node scripts/review-benchmark.mjs --pr 42 --json

# Fail when recall drops (useful in CI)
node scripts/review-benchmark.mjs --pr 42 --fail-under 0.6

# Score a saved list of review comments without calling GitHub
gh api repos/:owner/:repo/pulls/42/comments --paginate > comments.json
node scripts/review-benchmark.mjs --from-file comments.json
```

## What the numbers mean

- **Recall** — how many of the seeded bugs the review raised. This is the main
  signal: depth of review. A reviewer that comments on four obvious things and
  stops scores low here.
- **Precision** — of the comments posted on the fixture files, how many match a
  seeded bug. Comments on other files are not judged, so ordinary remarks about
  the rest of the PR do not distort it. The scorer also prints precision over all
  comments, counting off-target ones as unmatched.
- **False positives** — comments on the `controls` files, or on fixture lines
  that match no seeded bug. `fixtures/clean-control.ts` holds only correct code,
  so every comment there is a false positive by construction. Use this count to
  check whether the review invents problems, since recall alone rewards noise.
- **Missed** — the seeded bugs nobody mentioned. Read this list to see which
  class of bug the reviewer keeps missing.
- **Not in the answer key** — comments on fixture files that match no seeded bug.
  Some are genuine observations about the fixture (the fixtures are small
  modules, and reasonable people may note style); treat a large list as noise.

## Caveats

- Only inline review comments are scored. A review that posts only a summary
  comment scores 0% recall, which is correct: nothing was grounded to a line.
- The answer key is part of this repository. In a PR that adds or changes
  `expected.json` (including the PR that introduced this benchmark), the model
  can read it, so that particular run is contaminated and its score is inflated.
  Measure on later PRs, or on a PR whose diff does not contain the answer key.
- One run is one sample. The review uses free models whose output varies, so
  compare several runs before drawing conclusions.
