# PR Triage — Product Specification v2

## What This Is

PR Triage is a probabilistic triage assistant for open source maintainers. It compresses 30-60 minutes of manual PR evaluation into a fast, structured, evidence-based triage decision.

It answers one question: **"Is this pull request worth my review time?"**

It does not answer: "Is this AI-generated?" or "Is this good code?"

It is a decision-support tool. It accelerates human judgment. It does not replace it.

---

## 1. Review-Worthiness Rubric

A PR's review-worthiness is determined by six dimensions. Each dimension is scored on a 4-level band: **Strong / Moderate / Weak / Insufficient Data**.

### Dimension Definitions

**A. Issue Resolution Fit** (Weight: 30%)
Does the PR address the stated problem?

| Band | Criteria |
|------|----------|
| Strong | Diff directly implements what the issue requests. Clear causal link between issue description and code changes. |
| Moderate | Diff partially addresses the issue, or addresses it but with notable gaps or assumptions. |
| Weak | Diff is tangentially related or addresses a different problem than what was stated. |
| Insufficient Data | No linked issue, or issue description too vague to evaluate against. |

**B. Implementation Substance** (Weight: 25%)
Are the changes meaningful or cosmetic?

| Band | Criteria |
|------|----------|
| Strong | Functional code changes that alter behavior. New logic, modified control flow, structural changes. |
| Moderate | Mix of substantive and cosmetic changes. Some real work, some filler. |
| Weak | Predominantly cosmetic: renames, formatting, comment edits, trivial refactors with no behavioral change. |
| Insufficient Data | Diff too small or too large to meaningfully assess substance. |

**C. Repository Pattern Alignment** (Weight: 15%)
Does the code fit the repo's conventions?

| Band | Criteria |
|------|----------|
| Strong | Follows naming conventions, file organization, error handling patterns, and implementation style visible in the diff context. |
| Moderate | Mostly aligned with minor deviations. |
| Weak | Noticeably different style, structure, or conventions. Feels pasted in rather than integrated. |
| Insufficient Data | No repo context available to compare against. |

**D. Scope/Complexity Match** (Weight: 15%)
Is the solution proportional to the problem?

| Band | Criteria |
|------|----------|
| Strong | Change size and complexity are proportional to the issue's requirements. Neither overbuilt nor underbuilt. |
| Moderate | Slightly over- or under-scoped but reasonable. |
| Weak | Dramatically disproportionate — massive refactor for a small bug, or one-liner for a complex feature request. |
| Insufficient Data | Issue scope unclear, making proportionality hard to assess. |

**E. Test Signal** (Weight: 10%)
Were tests added or modified appropriately?

| Band | Criteria |
|------|----------|
| Strong | Tests added/modified that directly verify the claimed fix or feature. Test names and assertions are relevant. |
| Moderate | Some test changes but incomplete coverage of the claimed change. |
| Weak | No test changes for a change that clearly warrants them. |
| Insufficient Data | Repo has no test infrastructure, or change type doesn't typically require tests (docs, config). |

**F. Risk Flags** (Weight: 5% — acts as penalty)
Are there red flags that reduce confidence?

| Flag | Impact |
|------|--------|
| Overly broad diff for narrow issue | -5 to -15 points |
| Files changed unrelated to stated issue | -5 to -10 points |
| Suspiciously generic implementation | -5 to -10 points |
| Large changes with no linked issue | -10 to -15 points |
| Evidence of dressed-up triviality | -10 to -20 points |
| Binary files or credential-like patterns | -10 to -15 points |

### Handling Conflicting Signals

Conflicting signals are expected and important. The system handles them explicitly:

1. **State the conflict.** "This PR adds substantive implementation (Strong) but does not address the linked issue (Weak)." Don't paper over contradictions.
2. **Weight toward the higher-stakes dimension.** Issue Fit and Substance carry the most weight because they answer the core question: "does this solve a real problem with real code?"
3. **Surface the conflict in the summary.** The executive summary explicitly calls out the most material conflict. Example: "Implementation quality is solid, but the link to the stated issue is tenuous — verify that this is the intended approach."
4. **Let the maintainer arbitrate.** When signals strongly conflict, the recommendation should be "Needs Human Judgment" regardless of composite score. The system should know when it doesn't know.

### Composite Score Calculation

The composite is NOT a simple weighted average. It follows these rules:

- **Base**: Weighted average of dimension scores (Strong=90, Moderate=60, Weak=25, N/A=excluded from weights, rebalanced)
- **Risk penalty**: Subtract flagged risk deductions
- **Conflict penalty**: If two major dimensions (A-D) disagree by 2+ bands, apply -5 confidence penalty
- **Missing context penalty**: Each "Insufficient Data" dimension reduces confidence level by one step
- **Floor**: 0. **Ceiling**: 100.

### Recommendation Mapping

| Composite | Conflicts? | Recommendation |
|-----------|-----------|----------------|
| 80-100 | No major | **Review Now** — High-signal contribution, likely worth prioritizing |
| 80-100 | Yes | **Needs Human Judgment** — Scores well but signals conflict |
| 60-79 | Any | **Review Soon** — Appears useful but verify key concerns |
| 40-59 | Any | **Low Priority** — Mixed signals, review if time permits |
| 0-39 | Any | **Likely Not Worth Review** — Low substance or relevance detected |

The recommendation is always accompanied by: "PR Triage is a probabilistic assistant. Maintainers make the final call."

---

## 2. Analysis Modes

### Quick Scan (Free + Paid)
- **Single LLM pass** with all dimensions evaluated in one structured prompt
- Response time: 5-10 seconds
- Cost: ~$0.002-0.005 per analysis
- Output: Composite score, band-level dimension scores, executive summary, top 3 signals
- Best for: Rapid triage of a queue, first-pass filtering

### Deep Analysis (Paid tier only)
- **Multi-pass evaluation**: separate focused LLM calls for each major dimension
- Response time: 15-30 seconds
- Cost: ~$0.01-0.03 per analysis
- Output: Everything in Quick Scan PLUS:
  - Per-dimension detailed reasoning with diff references
  - Cross-dimension conflict analysis
  - Specific file-by-file assessment for large diffs
  - Comparison against repo conventions (samples repo files for pattern matching)
  - Suggested reviewer questions ("Ask the contributor to clarify X")
- Best for: Borderline PRs, high-stakes decisions, bounty evaluation

Both modes share the same core engine and scoring rubric. Deep Analysis is higher confidence, not a different system.

---

## 3. Evidence Anchoring

Every major judgment must reference specific evidence. No vague explanations.

### Rules

1. **Cite file paths.** "Changes to `src/auth/middleware.ts` add retry logic that matches the issue #342 request."
2. **Cite diff content.** "The addition of `catch (TimeoutError)` at line 47 directly handles the timeout scenario described in the issue."
3. **Cite absence.** "No changes to `tests/auth/` despite modifying authentication logic."
4. **Cite comparison.** "The repo uses `camelCase` naming (visible in `src/utils/format.ts`), but this PR introduces `snake_case` in the new function."
5. **Cite scope.** "Issue requests a single endpoint fix. PR modifies 23 files across 4 directories."

### Output Format for Evidence

Each dimension score includes an `evidence` field:

```
Issue Fit: Strong
Evidence:
- Issue #342 requests "retry logic for HTTP timeouts"
- PR adds RetryPolicy class in src/http/retry.ts
- retry() called in src/http/client.ts:47 on TimeoutError
- Three retry scenarios match three failure modes described in issue
```

For Quick Scan: top 2-3 evidence points per dimension.
For Deep Analysis: comprehensive evidence with line references.

---

## 4. Uncertainty Communication

The system has three layers of uncertainty communication:

### Layer 1: Confidence Level (per analysis)
- **High Confidence** — All major context available (issue, diff, repo patterns, tests)
- **Moderate Confidence** — Some context missing but core assessment is feasible
- **Low Confidence** — Significant context gaps; result is speculative
- **Insufficient** — Too little information to produce a meaningful assessment

Confidence level is displayed prominently next to the score. Not hidden in fine print.

### Layer 2: Missing Context Inventory
Every analysis includes an explicit "Context Available / Missing" block:

```
Context Status:
  [x] PR title and description
  [x] Diff (2,847 lines across 8 files)
  [x] Linked issue (#342)
  [ ] Repository contributing guidelines — not found
  [ ] Test suite context — no test changes detected
  [x] Repository language and structure
```

### Layer 3: Per-Dimension Uncertainty
When a dimension can't be assessed:
- Score shows "N/A" not "0" or a guess
- Reasoning states exactly why: "No linked issue provided. Issue fit cannot be evaluated."
- Composite score reweights around available dimensions
- Confidence level drops accordingly

### What the system never does:
- Fabricate certainty ("The tests are comprehensive" when no tests are visible)
- Hide missing context behind confident language
- Score a dimension when the evidence doesn't exist
- Pretend a single LLM pass is a high-precision measurement

---

## 5. Feedback Loops

### Phase 1 (MVP): Simple Validation
After viewing a triage result, the maintainer can:
- **Agree** (thumbs up) — "This assessment was helpful"
- **Disagree** (thumbs down) — "This missed the mark"
- **Override recommendation** — Change "Review Now" to "Not Worth Review" or vice versa

Data stored per analysis: `{ analysis_id, user_id, feedback_type, override_recommendation, timestamp }`

### Phase 2 (Post-launch): Structured Feedback
After a PR is actually merged or closed:
- System prompts: "PR #342 was merged/closed. Was the triage assessment accurate?"
- Maintainer can tag: `accurate`, `too_generous`, `too_harsh`, `missed_something`
- Optional free-text: "It scored well but the implementation had a subtle bug"

### Phase 3 (Future): Learning Loop
With enough feedback data:
- Analyze which dimensions are most predictive for each repo
- Adjust per-repo weights over time (repos that care about tests vs repos that don't)
- Identify systematic scoring biases (e.g., "consistently too generous on README-only PRs")
- Show maintainers their historical accuracy: "Your triage agreement rate: 84%"

### Architecture for feedback:
- `feedback` table in database from day 1
- All analysis results stored with full input/output for future reprocessing
- Feedback UI is one click, zero friction
- No feedback is required — never block the user's workflow

---

## 6. Probabilistic Framing

The system identity is baked into every touchpoint:

### Language Rules
- Never say: "This PR is bad" / "This PR is good"
- Always say: "This PR **appears to be** / **likely** / **shows signals of**"
- Never say: "You should reject this"
- Always say: "This PR **scored as Low Priority** — review if time permits"
- Never say: "Score: 73" alone
- Always say: "Score: 73 · Moderate Confidence — some context missing"

### UI Rules
- Score always accompanied by confidence band
- Recommendation always accompanied by "Maintainers make the final call"
- Results page always includes "What to verify" section — things the system can't confirm
- Feedback buttons always visible — reinforcing that human judgment matters

### Positioning Copy
- Homepage: "Your triage assistant, not your decision-maker"
- Dashboard: "Prioritized by signal strength — you decide what to review"
- Results: "Probabilistic assessment based on available context"

---

## 7. Additional Improvements (Elif's Additions)

### A. PR URL Auto-Parser
When a user pastes a GitHub PR URL, the system should auto-extract and fetch everything without asking for additional input. Parse `github.com/{owner}/{repo}/pull/{number}` → fetch PR, diff, issue, repo context in parallel. One paste, one click, full result.

### B. Comparison View
For paid tier: when a bounty issue has multiple competing PRs, allow side-by-side triage comparison. "PR #45 scored 82 (Review Now) vs PR #47 scored 34 (Low Priority)." This is the killer feature for bounty program operators.

### C. Shareable Analysis Links
Every analysis gets a unique URL. Maintainers can share it in PR comments, Slack, or issue threads. "I ran this through PR Triage: [link]." This is viral distribution built into the workflow.

### D. Repository Profiles (Paid)
For connected repos: the system learns the repo's conventions over time. After 10+ analyses, it builds a pattern profile: "This repo uses Jest, follows ESLint Airbnb config, prefers small focused PRs, has no CONTRIBUTING.md." This context pre-loads into every future analysis for that repo, improving accuracy without additional API calls.

### E. Triage Digest (Paid)
Daily/weekly email digest for connected repos: "12 PRs opened this week. 3 scored Review Now. 7 scored Low Priority. 2 need Human Judgment." Keeps maintainers in the loop without requiring them to check the dashboard.

### F. API Endpoint
Expose the triage engine as an API. The GitHub Action, web app, and any future integrations (Slack bot, CLI tool, browser extension) all hit the same endpoint. Build once, distribute everywhere.

### G. Contributor Signal (Not Identity)
Without relying on profile heuristics, we CAN note: "This contributor has had 3 previous PRs analyzed on this repo — 2 scored Strong, 1 scored Moderate." This is behavioral signal from our own data, not GitHub profile checking. Available only for repos with history in our system.

### H. "What Would Make This PR Better"
For PRs that score in the 40-70 range, generate a short list of specific improvements: "Link to the relevant issue," "Add tests for the error handling path," "The scope could be narrowed to just the auth module." This turns PR Triage from a filter into a feedback tool — valuable for both maintainers and contributors.

---

## 8. Tech Stack (Revised)

| Layer | Choice | Rationale |
|-------|--------|-----------|
| Frontend | Next.js 14 + TypeScript | App Router, server components, fast |
| Styling | Tailwind CSS + shadcn/ui | Production-quality components without design overhead |
| Auth | NextAuth.js (GitHub OAuth primary, email secondary) | GitHub login gives us API token for free |
| Database | Supabase (PostgreSQL) | Free tier, managed, row-level security, realtime for future use |
| ORM | Prisma | Type-safe, migrations, good DX |
| LLM Providers | Anthropic SDK, OpenAI SDK (abstracted) | BYOK, provider interface for expansion |
| Hosting | Vercel | Natural for Next.js, generous free tier |
| Background Jobs | Vercel Cron (MVP), dedicated worker later | Don't overbuild infrastructure early |
| Payments | Stripe | Industry standard for SaaS subscriptions |

### Database Schema (Core Tables)

```
users
  id, email, name, github_username, github_token (encrypted),
  plan (free/pro/team), api_key_provider, api_key (encrypted),
  created_at, updated_at

analyses
  id, user_id, pr_url, pr_owner, pr_repo, pr_number,
  mode (quick/deep), status (pending/processing/complete/failed),
  input_data (jsonb), result_data (jsonb),
  composite_score, confidence_level, recommendation,
  created_at, completed_at

feedback
  id, analysis_id, user_id, feedback_type (agree/disagree),
  override_recommendation, comment, created_at

repositories (paid tier)
  id, user_id, owner, name, github_app_installation_id,
  pattern_profile (jsonb), auto_triage_enabled,
  settings (jsonb), created_at

api_keys
  id, user_id, provider (anthropic/openai/gemini),
  encrypted_key, is_valid, last_tested_at, created_at
```

---

## 9. Free vs Paid — Final Boundaries

### Free Tier
- GitHub OAuth login
- Store 1 API key (BYOK)
- Quick Scan mode only
- 25 saved analyses (rolling)
- Manual PR analysis (paste URL)
- Basic results with dimension bands + evidence
- Shareable analysis links
- Feedback (agree/disagree)
- Single user

### Pro Tier ($19/month)
- Everything in Free
- Deep Analysis mode
- Unlimited saved analyses
- Connect up to 5 repositories (GitHub App)
- Automatic PR ingestion for connected repos
- PR comparison view
- Repository pattern profiles
- Custom scoring preferences
- Triage digest (email)
- "What Would Make This Better" suggestions
- Priority support

### Team Tier ($49/month)
- Everything in Pro
- Up to 10 team members
- Shared repository connections
- Team-level analytics
- Unlimited connected repos
- API access
- Advanced exports
- Custom triage rules/profiles

---

## 10. Build Priorities (Ordered)

### Phase 1: Core Product (Build Now)
1. Auth (GitHub OAuth via NextAuth)
2. API key management (store, encrypt, test)
3. Manual PR analysis flow (paste URL → fetch → evaluate → display)
4. Triage engine (Quick Scan mode, all 6 dimensions)
5. Structured results page (score, bands, evidence, uncertainty, context status)
6. Analysis history / dashboard
7. Landing page
8. Feedback buttons (agree/disagree)

### Phase 2: Growth Features (Build Next)
9. Shareable analysis links
10. Deep Analysis mode
11. Demo analysis for zero-state
12. Progressive loading UX

### Phase 3: Paid Infrastructure (Build for Revenue)
13. Stripe billing integration
14. GitHub App for repo connection
15. Automatic PR ingestion
16. PR comparison view
17. Repository pattern profiles
18. Triage digest emails

---

This is the spec. Ready for your review before I write code.
