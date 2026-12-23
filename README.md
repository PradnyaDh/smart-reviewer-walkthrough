# 🧭 Smart Reviewer Walkthrough

An AI-assisted code review engine, interactive standup command center, and GitHub Action built on a **3-Layer Architecture** (Cascading Team Memory, Analysis Swarm, and Deterministic Risk Routing).

Designed for Engineering Managers, Tech Leads, and Senior Developers across the **Logistics Customer Pricing Domain**, it provides **60-second PR orientation**, maps architectural blast radius across unfamiliar codebases, flags runtime failure modes, and certifies safe paths without replacing human accountability.

```
                          ┌────────────────────────┐
                          │   Pull Request (Diff)  │
                          └───────────┬────────────┘
                                      │
              ┌───────────────────────▼────────────────────────┐
              │  LAYER 3: Risk Router & Deterministic Gate     │
              │  • Diff Size (>500 LoC / >20 files)            │
              │  • Sensitive Deny-List (pricing, auth, schema) │
              │  • CODEOWNERS & Git-Commit Reviewer Routing    │
              │  • Fast-Path vs. Escalate-to-Human Verdict     │
              └───────────────────────┬────────────────────────┘
                                      │
              ┌───────────────────────▼────────────────────────┐
              │  LAYER 1: 3-Tier Cascading Team Memory         │
              │  • Tier 1: Universal Platform Invariants       │
              │  • Tier 2: Domain Memory & Outage Guardrails   │
              │  • Tier 3: 7 Dedicated Catalog Rule Sets       │
              └───────────────────────┬────────────────────────┘
                                      │
              ┌───────────────────────▼────────────────────────┐
              │  LAYER 2: Review Swarm (Analysis Engine)       │
              │  • Architectural Flow (Mermaid Diagram)        │
              │  • Failure Modes (Race conditions, null traps) │
              │  • "Verified" Section (What NOT to re-check)   │
              └───────────────────────┬────────────────────────┘
                                      │
              ┌───────────────────────▼────────────────────────┐
              │  OUTPUT: Structured Verdict & Compounding Loop │
              │  • Blocking / Should Fix / Verified            │
              │  • Live Interactive Standup Dashboard (Web)    │
              │  • Team Tabs (Mechanisms, Subs, Algo, DS)      │
              │  • 1-Click Slack Standup Digest Generator      │
              └────────────────────────────────────────────────┘
```

---

## 🏛️ The Three Architectural Layers

### 1. Layer 1: 3-Tier Cascading Team Memory (`src/context.mjs`)
Rather than relying solely on generic lint advice or dumping monolith rule files into LLM prompts, Layer 1 executes a **3-tier context cascade**:

```
┌─────────────────────────────────────────────────────────────────┐
│ TIER 1: Platform Engineering Invariants                         │
│ File: src/rules/platform-invariants.json                        │
│ • [INV-001]: Concurrency & thread-safe stores (ConcurrentMap).  │
│ • [INV-002]: Feature flag explicit safe fallbacks.              │
│ • [INV-003]: SQL parameterized bind parameters only.            │
│ • [INV-004]: Kafka/Protobuf wire-compatibility (optional tags). │
│ • [INV-005]: Cron & Kafka boundary error handling / metrics.    │
└────────────────────────────────┬────────────────────────────────┘
                                 │
┌────────────────────────────────▼────────────────────────────────┐
│ TIER 2: Domain Memory & Postmortem Guardrails                   │
│ File: src/rules/domain-knowledge.json                           │
│ • Service Catalog across all 11 Pricing microservices           │
│ • [PM-6946]: Assert delivery_fee >= 0 (PH outage guardrail).    │
│ • [PM-6561]: Weather surge multiplier watchdog (Ukraine fail).  │
│ • [PM-6990]: Subscription fee waiver continuity (SG pandapro).  │
│ • [PM-3838]: S3 precomputed dataset path sync (Woowa Korea).    │
│ • [PM-3681]: Audit log zero-throughput watchdogs (Bulgaria).    │
└────────────────────────────────┬────────────────────────────────┘
                                 │
┌────────────────────────────────▼────────────────────────────────┐
│ TIER 3: Scoped Repo Memory (7 Catalog Rule Sets)               │
│ Dynamically mapped to target repository:                        │
│ • api.md · backend.md · dashboard.md · infra.md                 │
│ • optimization.md · analytics.md · proxy-capping.md             │
└─────────────────────────────────────────────────────────────────┘
```

* **Never Runs Blind:** Even if a target repository lacks local `.claude/pr-rules/`, Tiers 1, 2, and 3 provide immediate platform safety, service context, and domain guardrails.
* **Transparent Attribution:** Reviews cite the exact rules evaluated in their footer (e.g. `📚 Evaluated against Team Memory: Platform Invariants • Service Catalog • Incident Guardrails (PM-6990)`).

---

### 2. Layer 2: Analysis Swarm & Structured Verdict (`src/prompt.mjs`, `src/format.mjs`)
Replaces flat risk lists with a structured engineering taxonomy:
* **🏛️ Repository & Architectural Context:** Explains what the service does, its platform tier, critical dependencies, and high-level blast radius for reviewers evaluating unfamiliar code.
* **📝 3-Sentence Summary:** Plain-English synthesis: *What changed*, *Why*, and *The single biggest catch for the reviewer*.
* **🗺️ Data Flow Diagram:** Clean, native Mermaid (`flowchart TD`) diagrams with automated syntax sanitization.
* **🚫 Blocking:** Real race conditions, reflection/lambda arity mismatches, or invariant violations that must prevent merging.
* **⚠️ Should Fix:** Code quality issues, missing timeouts, or unhandled errors to address before release.
* **💡 Nice to Have:** Optional polish suggestions (e.g. using `emptyMap()` vs `mutableMapOf()`).
* **✅ Verified (Skip Manual Re-Checking):** **Highest leverage section for human reviewers.** Explicitly certifies what was checked and confirmed safe so the reviewer doesn't waste time re-checking boilerplate.
* **📝 Suggested Rule Additions (Compounding Loop):** When the reviewer catches a new pattern, it drafts a 1-sentence rule to commit to `pr-rules`, compounding team judgment over time.

---

### 3. Layer 3: Deterministic Risk Router & Smart CODEOWNERS (`src/router.mjs`, `src/codeowners.mjs`)
Modeled after PostHog's *StampHog* and Morgan Stanley's *DDRA*:
* Runs **before calling any LLM** to save cost, reduce latency, and enforce hard invariants.
* Evaluates diff size ceilings (<150 lines for fast-path; >500 lines or >20 files for escalation).
* Screens against a sensitive blast-radius deny-list: `pricing`, `fee`, `auth`, `secret`, `migration`, `schema`, `public-api`, `ingress`.
* **Smart Reviewer Routing:** Inspects `CODEOWNERS` (or falls back to git-commit familiarity) to recommend the exact owning squad or senior engineers who should review the PR.
* Outputs a deterministic gate verdict: `🟢 LOW RISK (FAST_PATH)`, `🟡 MEDIUM RISK`, or `🔴 HIGH RISK (ESCALATE_HUMAN)`.

---

## 📚 Codified Rule Catalogs (65 Rules across 11 Repositories)

The engine includes pre-codified rule catalogs extracted from **3,462 real human code reviews and production postmortems across 2025 and 2026**:

| Guideline Catalog | Coverage & Target Repositories | Key Invariants Enforced |
| :--- | :--- | :--- |
| **`.claude/pr-rules/api.md`** | **`logistics-dynamic-pricing-api`**<br>*(15 Rules • Runtime & Fallback)* | • Early feature flag checks before cache lookups (`REV-001`)<br>• Fallback service parity (`REV-002`)<br>• Strict `BigDecimal` precision; no Float/Double (`REV-012`)<br>• Revenue protection on upstream nulls ("free money" bug) (`REV-013`)<br>• Parameterized override test suites (`REV-016`) |
| **`.claude/pr-rules/backend.md`** | **`logistics-dynamic-pricing`**<br>*(16 Rules • Admin & Jobs)* | • Non-nullable JPA primary keys (`BACK-001`)<br>• Liquibase migration immutability & rollback blocks (`BACK-002`)<br>• Soft-deleted entity isolation on rollouts (`BACK-013`)<br>• PostgreSQL `= ANY(?)` array queries over dynamic `IN` (`BACK-006`)<br>• Transactional event publishing (`@TransactionalEventListener`) (`BACK-008`) |
| **`.claude/pr-rules/dashboard.md`** | **`logistics-dynamic-pricing-dashboard`**<br>*(13 Rules • Frontend UI)* | • No float casting on `big_decimal` strings (`DASH-001`)<br>• Explicit `undefined` on form clone ID stripping (`DASH-002`)<br>• Scoped CSS variables in micro-frontends / Cape (`DASH-012`)<br>• Query disabling on rapid GEID switching (`DASH-013`)<br>• Numerical ID nullish checks (`id != null` vs `!!id`) (`DASH-007`) |
| **`.claude/pr-rules/infra.md`** | **`logistics-kubernetes`**<br>**`logistics-alerts`**<br>*(5 Rules • Infra & Observability)* | • Prometheus metric label cardinality banning (`INFRA-001`)<br>• DaemonSet memory headroom & `GOMEMLIMIT` guards (`INFRA-002`)<br>• Alert flapping suppression & `for: 5m` windows (`INFRA-003`)<br>• Ingress & Tier-1 PodDisruptionBudgets (`INFRA-004`) |
| **`.claude/pr-rules/optimization.md`** | **`central-dynamic-pricing-model`**<br>**`logistics-dynamic-pricing-optimization`**<br>**`optimization-dashboard`**<br>*(5 Rules • ML & Solver)* | • Solver timeout (<=30s) & instant baseline fee fallback (`OPT-001`)<br>• Division-by-zero & NaN boundary multiplier clamping (`OPT-002`)<br>• Celery worker memory recycling (`OPT-003`)<br>• Random seed locking for deterministic evaluation (`OPT-004`) |
| **`.claude/pr-rules/analytics.md`** | **`logistics-dynamic-pricing-analytics`**<br>*(4 Rules • BigQuery Pipelines)* | • Dead-Letter Queue (DLQ) on unparseable log payloads (`DATA-001`)<br>• RocksDB state store persistence & checkpoints (`DATA-002`)<br>• BigQuery streaming insert quota exponential retries (`DATA-003`)<br>• Exact S3 precomputed dataset path parity (`DATA-004`) |
| **`.claude/pr-rules/proxy-capping.md`** | **`logistics-dynamic-pricing-vp-proxy`**<br>**`logistics-dynamic-pricing-benefit-capping`**<br>*(4 Rules • VP Proxy & Limits)* | • Local STS sidecar token caching with jitter (`PROXY-001`)<br>• S3 zero-DB resilient fallback (`PROXY-002`)<br>• Idempotent benefit capping deductions on order retries (`PROXY-003`)<br>• Zero negative promotional quota balances (`PROXY-004`) |

---

## 🎨 Interactive Standup Command Center (`web/index.html`)

The repository includes a standalone web dashboard designed for **Engineering Managers** and **Tech Leads** during morning standup triage:

```bash
# Launch the web server locally (defaults to all 11 Pricing repositories):
node scripts/batch-review.mjs --all-pricing --web
```
Server runs at **`http://localhost:8787`** *(or double-click `web/index.html` to run 100% offline via `file://`)*.

### 🌟 Dashboard Features:
1. **Modern Light & Dark Themes:** Elegant executive UI with Plus Jakarta Sans typography, high-contrast risk badges, and a 1-click theme toggle (`☀️ Light` / `🌙 Dark`).
2. **Team Tabs Navigation Bar:**
   * **`🏢 All Teams (69)`** — Full Pricing domain overview
   * **`⚙️ Mechanisms (15)`** — Pricing Mechanisms squad (`LOGDPA`, Config Overview, Pricing Zones, Fluent Bit)
   * **`🎟️ Subscribers (6)`** — Subscribers & Offers squad (`LOGDPW`, Benefit Capping, subscription waivers)
   * **`🧪 Algo & Experiments (30)`** — Algorithmic Pricing squad (`LOGDPO`, ToD, MAB, Solvers)
   * **`📊 Data Science (12)`** — Data Science ML models (`central-dynamic-pricing-model`)
   * **`🌐 Other (6)`** — Infrastructure maintenance, Dependabot, and chores
3. **Jira Project Filter:** One-click filter for `LOGDPA`, `LOGDPO`, `LOGDPW`, `LOGSUP`, or `Other`.
4. **Live In-UI `🔄 Refresh` Button:** Triggers an on-demand re-scan via `/api/refresh`, preserving previously generated AI reviews while pulling the latest PRs from GitHub.
5. **Interactive PR Detail Drawer:** Click any PR card to inspect its 3-sentence architectural summary, interactive Mermaid sequence flowchart, blocking issues, and verified safe checklist.
6. **1-Click Slack Standup Digest:** Click **"📋 Copy Slack Standup Digest"** to copy pre-formatted Slack markdown ready to drop into squad channels.

---

## 👥 Customer Pricing Squad Roster & Engineering Ownership

The system maps pull requests to squads based on official organizational ownership:

| Squad | Owning Repositories & Focus | Core Engineers & Leads |
| :--- | :--- | :--- |
| **⚙️ Pricing Mechanisms** (`LOGDPA`) | • `logistics-dynamic-pricing` (Admin/WS)<br>• `logistics-dynamic-pricing-api`<br>• `logistics-dynamic-pricing-dashboard`<br>• `logistics-dynamic-pricing-vp-proxy` | • **Pradnya Shelar** (EM), **Omri Bendor** (PM)<br>• Dahyeong Lee, Mukhammedali Shakhan ("Ali"), Davood Khoshfetrat, Hayk Jhangiryan, Pawel Wyrwinski, Poonam Badgujar, Marcelo Cordeiro, Loveth Ugochukwu Oti |
| **🎟️ Subscribers & Offers** (`LOGDPW`) | • `logistics-dynamic-pricing-benefit-capping`<br>• Subscription discounts & campaign quotas | • Mohsen Jahanshahi, Onur Özel, Leila Planisi, Hyunsang Han |
| **🧪 Algo & Experiments** (`LOGDPO`) | • `logistics-dynamic-pricing-optimization`<br>• `optimization-dashboard`<br>• Experimentation platform (FwL/Eppo) | • Andrew Wilkes (Tech Lead), Fernando Camargo Del Buono (FE Lead), Senpeng Li, Ira Karpova, Ilja Avanasjev, Abdou Melhaoui, Laura Tort Alsina |
| **📊 Data Science** | • `central-dynamic-pricing-model`<br>• ML inference, MAB, and elasticity models | • Marc Borras, Viktoria Gagua, Luis Gonzalez, David Gallo |
| **🏛️ Staff / Architecture** | Cross-squad RFC reviews & incident defense | • Evgenii Ishutin (Staff Engineer) |
| **🌐 Platform Infra / Other** | `logistics-kubernetes`, `logistics-alerts` | • Kamil Patryk Kozakowski, Platform SRE |

---

## 💻 CLI Usage Guide

You can run reviews against any GitHub repository your `gh` CLI has access to without modifying the target repository.

### Prerequisites
```bash
npm install
```

### 1. Single Model Review (Dry Run)
Prints the review directly to your terminal:
```bash
export ANTHROPIC_API_KEY="cloudflare"
export ANTHROPIC_BASE_URL="http://localhost:36253"

node scripts/cli.mjs deliveryhero/logistics-dynamic-pricing 3403 --model gemini-3-5-flash
```

### 2. Multi-Model Benchmark Comparison (`--compare`)
Evaluates the PR simultaneously across **GPT-5**, **Gemini 2.5 Pro**, and **Gemini 3.5 Flash**:
```bash
node scripts/cli.mjs deliveryhero/logistics-dynamic-pricing 3403 --compare
```

### 3. Post to Your Personal Review Tracker (`--post-issue`)
Instead of commenting on the author's PR, save the review as an **Issue in your tracking repo**:
```bash
node scripts/cli.mjs deliveryhero/logistics-dynamic-pricing 3403 \
  --compare \
  --post-issue PradnyaDh/smart-reviewer-walkthrough
```

### 4. Batch Triage across Pricing Domain (`scripts/batch-review.mjs`)
```bash
# Triage all 11 Pricing repos:
node scripts/batch-review.mjs --all-pricing

# Triage and launch the interactive Web Dashboard at http://localhost:8787:
node scripts/batch-review.mjs --all-pricing --web
```

---

## 📈 Velocity KPIs & Target Impact

| Metric | Target Goal | Expected Improvement | Why It Improves |
| :--- | :---: | :---: | :--- |
| **PR Cycle Time** | **`< 48 hours`** | **↓ ~55%** (from ~5 days) | Small, non-sensitive PRs are fast-tracked within hours; complex PRs are unblocked by instant architectural orientation. |
| **Time to First Review (TTFR)** | **`< 4 hours`** | **↓ ~70%** (from 24–48h) | 60-second plain-English summaries and Mermaid diagrams eliminate the cognitive dread of opening large diffs cold. |
| **Review Round-Trips** | **`≤ 1.5 cycles`** | **↓ ~50%** (from ~2.8 cycles) | Pre-codified rules catch missing tests, reflection errors, and flag leaks *before* human reviewers leave comments. |
| **Escaped Invariant Defects** | **`0 regressions`** | **100% Protection** | Codified postmortem rules (`PM-6946`, `PM-6561`, `PM-6990`) prevent recurring historical production outages. |

---

## 🛠️ GitHub Action Setup

To run automatically in CI on pull requests:

```yaml
name: Smart Reviewer Walkthrough

on:
  pull_request:
    types: [opened, synchronize, reopened]

jobs:
  walkthrough:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: write
    steps:
      - name: Run Smart Reviewer
        uses: PradnyaDh/smart-reviewer-walkthrough@main
        with:
          anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}
          model: "gemini-3-5-flash"
```

---

## 🛡️ Non-Negotiable Core Invariants

1. **AI Never Has Final Approval:** The tool provides first-pass analysis, verified safe lists, and risk ratings; a human engineer is always accountable for approving and merging code.
2. **Fail Closed:** Any API timeout or syntax ambiguity results in an escalation recommendation, never silent approval.
3. **The Compounding Habit:** Every time a human reviewer catches a defect missed by the tool, it is converted into a 1-sentence bullet in `pr-rules`, ensuring the team's judgment compounds over time.
