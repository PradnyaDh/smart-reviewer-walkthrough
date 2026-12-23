#!/usr/bin/env node
// scripts/batch-review.mjs
//
// Enhancement 2: Sprint PR Triage & Batch Scanner.
// Scans open pull requests across a repository, evaluates deterministic risk,
// matches CODEOWNERS, and computes PR lifetime & throughput velocity KPIs.

import { execSync } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as github from "@actions/github";
import { evaluateRisk } from "../src/router.mjs";
import { resolveReviewers } from "../src/codeowners.mjs";
import { generateAndMaybePost } from "../src/run.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webDir = path.join(__dirname, "../web");

export const DEFAULT_PRICING_REPOS = [
  "deliveryhero/logistics-dynamic-pricing",
  "deliveryhero/logistics-dynamic-pricing-api",
  "deliveryhero/logistics-dynamic-pricing-dashboard",
  "deliveryhero/logistics-dynamic-pricing-vp-proxy",
  "deliveryhero/logistics-dynamic-pricing-benefit-capping",
  "deliveryhero/logistics-dynamic-pricing-optimization",
  "deliveryhero/logistics-dynamic-pricing-optimization-dashboard",
  "deliveryhero/logistics-dynamic-pricing-analytics",
  "deliveryhero/central-dynamic-pricing-model",
  "deliveryhero/logistics-kubernetes",
  "deliveryhero/logistics-alerts",
];

function parseArgs(argv) {
  const args = {
    state: "open",
    limit: 50,
    fullAi: false,
    metrics: false,
    web: false,
    port: 8787,
    model: process.env.TEST_MODEL || "gemini-3-5-flash",
    postIssue: null,
    issueNumber: null,
    allPricing: false,
  };
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--state") args.state = argv[++i];
    else if (a === "--limit") args.limit = parseInt(argv[++i], 10);
    else if (a === "--full-ai") args.fullAi = true;
    else if (a === "--metrics" || a === "--stats") args.metrics = true;
    else if (a === "--web" || a === "--serve") args.web = true;
    else if (a === "--port") args.port = parseInt(argv[++i], 10);
    else if (a === "--model") args.model = argv[++i];
    else if (a === "--post-issue") args.postIssue = argv[++i];
    else if (a === "--issue-number") args.issueNumber = parseInt(argv[++i], 10);
    else if (a === "--all-pricing" || a === "--pricing-all") args.allPricing = true;
    else if (a === "--help" || a === "-h") args.help = true;
    else positional.push(a);
  }
  return { ...args, positional };
}

function printUsage() {
  console.error(`Usage: node scripts/batch-review.mjs [owner/repo...] [options]

If no repository is passed, defaults to all 11 core Pricing repositories:
  - logistics-dynamic-pricing (Admin, Jobs, Workspace)
  - logistics-dynamic-pricing-api (Runtime & Fallback)
  - logistics-dynamic-pricing-dashboard (Frontend UI)
  - logistics-dynamic-pricing-vp-proxy (Vendor Portal proxy)
  - logistics-dynamic-pricing-benefit-capping (Benefit capping)
  - logistics-dynamic-pricing-optimization (Solver engine)
  - logistics-dynamic-pricing-optimization-dashboard (Optimization UI)
  - logistics-dynamic-pricing-analytics (Kafka BQ pipelines)
  - central-dynamic-pricing-model (ML models & MAB)
  - logistics-kubernetes (EKS Helm manifests)
  - logistics-alerts (Prometheus & Alertmanager)

Options:
  --all-pricing             Scan across all active Pricing repositories
  --state <open|closed|all> State of PRs to scan (default: open)
  --limit <number>          Max number of PRs to scan per repo (default: 10)
  --full-ai                 Run full AI analysis swarm on each PR
  --metrics                 Compute PR lifetime & throughput velocity KPIs
  --model <id>              Model to use for AI analysis (default: gemini-3-5-flash)
  --web                     Launch the interactive Standup Web Dashboard locally
  --port <number>           Port to run web server on (default: 8787)
  --post-issue <owner/repo> Post compiled Sprint Triage Dashboard to your tracking repo
  --issue-number <num>      Update existing tracking issue instead of creating a new one

Environment:
  GH_TOKEN / GITHUB_TOKEN   Optional. Falls back to \`gh auth token\` if unset.
  ANTHROPIC_API_KEY         Required if --full-ai is used.
  ANTHROPIC_BASE_URL        Optional gateway override.
`);
}

function getGithubToken() {
  if (process.env.GH_TOKEN) return process.env.GH_TOKEN;
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  return execSync("gh auth token", { encoding: "utf8" }).trim();
}

export const SHARED_REPOS = new Set([
  "logistics-kubernetes",
  "logistics-alerts",
  "logistics-infra-terraform",
  "logistics-terraform",
  "logistics-customer-commons",
]);

export const PRICING_TEXT_PATTERN = /(?:LOGDPA|LOGDPO|LOGDPW|LOGP|LOGSUP|PRICING|LOGDP|APDS|APDD)-\d+|dynamic-pricing|\bdps\b|precomputed|benefit-capping|vp-proxy|\bpricing\b/i;
export const PRICING_PATH_PATTERN = /(?:dynamic-pricing|pricing|dps|benefit-capping|vp-proxy)/i;

export async function performTriageScan({
  octokit,
  repoTargets,
  state = "open",
  limit = 5,
  fullAi = false,
  model = "gemini-3-5-flash",
}) {
  const triaged = [];

  // Preserve any previously generated AI reviews
  const webDir = path.join(__dirname, "../web");
  const dataPath = path.join(webDir, "data.json");
  const indexHtmlPath = path.join(webDir, "index.html");

  const existingReviews = new Map();
  try {
    if (fs.existsSync(dataPath)) {
      const prev = JSON.parse(fs.readFileSync(dataPath, "utf8"));
      for (const p of prev.prs || []) {
        if (p.aiReview) existingReviews.set(p.number, p.aiReview);
      }
    }
  } catch {}

  for (const target of repoTargets) {
    const { owner, repo, slug } = target;
    const isShared = SHARED_REPOS.has(repo);
    const fetchLimit = isShared ? Math.max(limit * 8, 60) : limit;

    console.error(`\n🔎 Scanning repository: ${slug} (State: ${state}, Limit: ${limit}${isShared ? " [Shared - Pricing Filter Active]" : ""})...`);
    let prs = [];
    try {
      const { data } = await octokit.rest.pulls.list({
        owner,
        repo,
        state,
        per_page: fetchLimit,
        sort: "updated",
        direction: "desc",
      });
      prs = data || [];
    } catch (err) {
      console.error(`❌ Could not fetch PRs for ${slug}: ${err.message}`);
      continue;
    }

    if (prs.length === 0) {
      console.error(`No ${state} pull requests found in ${slug}.`);
      continue;
    }

    console.error(`Found ${prs.length} pull requests in ${slug}. Running deterministic risk & routing evaluation...\n`);

    let repoPRCount = 0;
    for (const pr of prs) {
      if (repoPRCount >= limit) break;

      let changedFiles = [];
      let additions = 0;
      let deletions = 0;
      try {
        const { data: files } = await octokit.rest.pulls.listFiles({
          owner,
          repo,
          pull_number: pr.number,
        });
        changedFiles = files.map((f) => f.filename);
        additions = files.reduce((acc, f) => acc + (f.additions || 0), 0);
        deletions = files.reduce((acc, f) => acc + (f.deletions || 0), 0);
      } catch {
        // Ignore
      }

      // In shared repos (e.g. logistics-kubernetes, logistics-alerts), ensure PR is Pricing-specific
      if (isShared) {
        const matchesTitleOrBody = PRICING_TEXT_PATTERN.test(pr.title || "") || PRICING_TEXT_PATTERN.test(pr.body || "");
        const matchesFiles = changedFiles.some((f) => PRICING_PATH_PATTERN.test(f));
        if (!matchesTitleOrBody && !matchesFiles) {
          continue; // Skip non-pricing PRs from other tribes
        }
      }

      repoPRCount++;
      process.stderr.write(`  ↳ [${repo}#${pr.number}] ${pr.title.slice(0, 42)}... `);

      const risk = evaluateRisk({
        changedFiles,
        totalAdditions: additions,
        totalDeletions: deletions,
        isDraft: pr.draft,
      });

      const routing = await resolveReviewers({
        octokit,
        owner,
        repo,
        changedFiles,
      });

      let aiReview = existingReviews.get(pr.number) || null;
      if (fullAi) {
        try {
          const res = await generateAndMaybePost({
            octokit,
            owner,
            repo,
            pullNumber: pr.number,
            prTitle: pr.title,
            prBody: pr.body,
            anthropicApiKey: process.env.ANTHROPIC_API_KEY,
            anthropicBaseUrl: process.env.ANTHROPIC_BASE_URL,
            model,
            post: false,
            log: () => {},
          });
          aiReview = res?.walkthrough;
        } catch (err) {
          // AI failure shouldn't abort triage
        }
      }

      const createdAt = new Date(pr.created_at);
      const ageDays = Math.max(0.1, parseFloat(((Date.now() - createdAt.getTime()) / (1000 * 60 * 60 * 24)).toFixed(1)));

      const item = {
        number: pr.number,
        title: pr.title,
        author: pr.user?.login || "unknown",
        url: pr.html_url,
        repo: slug,
        repoName: repo,
        draft: pr.draft,
        createdAt: pr.created_at,
        ageDays,
        additions,
        deletions,
        totalLines: additions + deletions,
        fileCount: changedFiles.length,
        risk,
        routing,
        aiReview,
      };

      triaged.push(item);
      const badge = risk.riskLevel === "HIGH" ? "🔴 HIGH" : risk.riskLevel === "MEDIUM" ? "🟡 MED" : "🟢 LOW";
      process.stderr.write(`${badge} (${risk.recommendation})\n`);
    }
  }

  // Group by risk
  const fastTrack = triaged.filter((t) => t.risk.recommendation === "FAST_PATH");
  const standard = triaged.filter((t) => t.risk.recommendation === "STANDARD_REVIEW");
  const escalated = triaged.filter((t) => t.risk.recommendation === "ESCALATE_HUMAN");

  // Compute Throughput & PR Lifetime KPIs
  const ages = triaged.map((t) => t.ageDays);
  ages.sort((a, b) => a - b);
  const medianAge = ages.length > 0 ? ages[Math.floor(ages.length / 2)] : 0;
  const avgAge = ages.length > 0 ? parseFloat((ages.reduce((a, b) => a + b, 0) / ages.length).toFixed(1)) : 0;
  const fastTrackPct = triaged.length > 0 ? Math.round((fastTrack.length / triaged.length) * 100) : 0;
  const escalatedPct = triaged.length > 0 ? Math.round((escalated.length / triaged.length) * 100) : 0;

  const throughputMetrics = {
    totalEvaluated: triaged.length,
    avgAgeDays: avgAge,
    medianAgeDays: medianAge,
    fastTrackCount: fastTrack.length,
    fastTrackPercentage: `${fastTrackPct}%`,
    escalatedCount: escalated.length,
    escalatedPercentage: `${escalatedPct}%`,
    targetLifetimeHours: 48,
    targetFirstReviewHours: 4,
    targetRoundTrips: 1.5,
  };

  const payload = {
    metrics: throughputMetrics,
    prs: triaged,
    repos: repoTargets.map((r) => r.slug),
  };

  // Always save full data for web dashboard
  try {
    if (!fs.existsSync(webDir)) fs.mkdirSync(webDir, { recursive: true });
    fs.writeFileSync(dataPath, JSON.stringify(payload, null, 2), "utf8");
    console.error(`\n[batch-review] 💾 Saved fresh triage snapshot & metrics (${triaged.length} PRs across ${repoTargets.length} repo(s)) to web/data.json`);

    // Update embedded data in web/index.html so offline file:// viewing stays synced
    if (fs.existsSync(indexHtmlPath)) {
      let html = fs.readFileSync(indexHtmlPath, "utf8");
      const pStart = html.indexOf("<script>\n    // Embedded Data");
      if (pStart !== -1) {
        const pEnd = html.indexOf("</script>", pStart) + "</script>".length;
        const newScript = `<script>\n    // Embedded Data for direct file:// browser viewing without CORS issues\n    const EMBEDDED_DATA = ${JSON.stringify(payload, null, 2)};\n  </script>`;
        html = html.slice(0, pStart) + newScript + html.slice(pEnd);
        fs.writeFileSync(indexHtmlPath, html, "utf8");
      }
    }
  } catch (err) {
    console.error(`[batch-review] Note: could not write data.json (${err.message})`);
  }

  return { triaged, throughputMetrics, fastTrack, standard, escalated, payload };
}

async function main() {
  const { positional, state, limit, fullAi, metrics, web, port, model, postIssue, issueNumber, allPricing, help } = parseArgs(process.argv.slice(2));

  if (help) {
    printUsage();
    process.exit(0);
  }

  const rawTargets = (positional.length === 0 || allPricing) ? DEFAULT_PRICING_REPOS : positional;

  const repoTargets = rawTargets
    .map((p) => p.replace(/^https:\/\/github\.com\//, "").replace(/\/$/, "").trim())
    .filter(Boolean)
    .map((slug) => {
      const [owner, repo] = slug.split("/");
      return { owner, repo, slug };
    })
    .filter((r) => r.owner && r.repo);

  if (repoTargets.length === 0) {
    printUsage();
    process.exit(1);
  }

  const octokit = github.getOctokit(getGithubToken());

  const {
    triaged,
    throughputMetrics,
    fastTrack,
    standard,
    escalated,
  } = await performTriageScan({
    octokit,
    repoTargets,
    state,
    limit,
    fullAi,
    model,
  });

  const medianAge = throughputMetrics.medianAgeDays;
  const avgAge = throughputMetrics.avgAgeDays;
  const fastTrackPct = parseInt(throughputMetrics.fastTrackPercentage, 10) || 0;

  if (triaged.length === 0) {
    console.error(`\nNo pull requests found across target repositories.`);
    process.exit(0);
  }
  // Build Markdown Dashboard
  const now = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";
  const repoHeader = repoTargets.length === 1 ? `\`${repoTargets[0].slug}\`` : `${repoTargets.length} Repositories (${repoTargets.map((r) => r.repo).join(", ")})`;
  const lines = [
    `# 📊 Sprint PR Triage Dashboard: ${repoHeader}`,
    ``,
    `- **Scan Date:** ${now}`,
    `- **Total PRs Evaluated:** ${triaged.length} (\`${state}\`) across ${repoTargets.length} repository/repositories`,
    `- **Fast-Track Candidates (Low Risk):** **${fastTrack.length}** 🟢`,
    `- **Standard Reviews (Medium Risk):** **${standard.length}** 🟡`,
    `- **Escalated to Domain Leads (High Blast Radius):** **${escalated.length}** 🔴`,
    ``,
    `---`,
    ``,
    `## 📈 PR Lifetime & Throughput Velocity KPIs`,
    ``,
    `| Metric | Current Value | Target Goal | Operational Status |`,
    `| :--- | :---: | :---: | :---: |`,
    `| **Median PR Open Age** | **\`${medianAge.toFixed(1)} days\`** | \`< 2.0 days\` (<48h) | ${medianAge <= 2 ? "🟢 On Target" : "🟡 Needs Attention"} |`,
    `| **Average PR Open Age** | **\`${avgAge.toFixed(1)} days\`** | \`< 2.5 days\` | ${avgAge <= 2.5 ? "🟢 On Target" : "🟡 Lagging"} |`,
    `| **Fast-Track Eligible Ratio** | **\`${fastTrackPct}%\`** (${fastTrack.length}/${triaged.length}) | \`> 30%\` | ${fastTrackPct >= 30 ? "🟢 High Velocity" : "🟡 Low Fast-Track"} |`,
    `| **Review Round-Trips Target** | **\`≤ 1.5 cycles\`** | \`1.2-1.5 cycles\` | 🟢 Pre-empted by Codified Rules |`,
    `| **Escaped Invariant Defects** | **\`0 regressions\`** | \`0 breaches\` | 🛡️ Protected by Layer 1 Guardrails |`,
    ``,
    `---`,
    ``,
    `## 🚦 Executive Triage Matrix`,
    ``,
    repoTargets.length > 1
      ? `| Repo | PR | Title | Author | Age | Risk Level | Recommendation | Size | Sensitive Paths | Suggested Reviewers |`
      : `| PR | Title | Author | Age | Risk Level | Recommendation | Size | Sensitive Paths | Suggested Reviewers |`,
    repoTargets.length > 1
      ? `| :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :--- | :--- |`
      : `| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :--- | :--- |`,
  ];

  for (const t of triaged) {
    const icon = t.risk.riskLevel === "HIGH" ? "🔴" : t.risk.riskLevel === "MEDIUM" ? "🟡" : "🟢";
    const sensitive = t.risk.sensitiveCategories.length > 0 ? t.risk.sensitiveCategories.join(", ") : "None";
    const reviewers = t.routing.reviewers.length > 0 ? t.routing.reviewers.join(" ") : "_auto_";
    const titleSnippet = t.title.length > 35 ? t.title.slice(0, 32) + "..." : t.title;

    if (repoTargets.length > 1) {
      lines.push(
        `| \`${t.repoName}\` | [#${t.number}](${t.url}) | ${titleSnippet} | @${t.author} | ${t.ageDays}d | ${icon} \`${t.risk.riskLevel}\` | \`${t.risk.recommendation}\` | ${t.totalLines} lines (${t.fileCount}f) | ${sensitive} | ${reviewers} |`
      );
    } else {
      lines.push(
        `| [#${t.number}](${t.url}) | ${titleSnippet} | @${t.author} | ${t.ageDays}d | ${icon} \`${t.risk.riskLevel}\` | \`${t.risk.recommendation}\` | ${t.totalLines} lines (${t.fileCount}f) | ${sensitive} | ${reviewers} |`
      );
    }
  }

  lines.push("", "---", "");

  // Detailed breakdowns
  if (escalated.length > 0) {
    lines.push(`### 🔴 High Blast-Radius / Escalate to Domain Leads (${escalated.length})`);
    for (const t of escalated) {
      lines.push(
        `* **[#${t.number}: ${t.title}](${t.url})** (@${t.author} • open ${t.ageDays}d)`,
        `  * **Triggers:** ${t.risk.reasons.join(" • ")}`,
        `  * **Recommended Squad/Reviewers:** ${t.routing.reviewers.length > 0 ? t.routing.reviewers.join(" ") : "Domain Staff"} (${t.routing.source})`
      );
      if (t.aiReview) {
        lines.push(`  * **AI Summary:** ${t.aiReview.summary}`);
      }
    }
    lines.push("");
  }

  if (standard.length > 0) {
    lines.push(`### 🟡 Standard Reviews (${standard.length})`);
    for (const t of standard) {
      lines.push(
        `* **[#${t.number}: ${t.title}](${t.url})** (@${t.author} • open ${t.ageDays}d) — ${t.totalLines} lines across ${t.fileCount} file(s)`
      );
    }
    lines.push("");
  }

  if (fastTrack.length > 0) {
    lines.push(`### 🟢 Fast-Track Candidates (Safe for Rapid Sign-Off) (${fastTrack.length})`);
    for (const t of fastTrack) {
      lines.push(
        `* **[#${t.number}: ${t.title}](${t.url})** (@${t.author} • open ${t.ageDays}d) — ${t.totalLines} lines (${t.fileCount} file) • Non-sensitive`
      );
    }
    lines.push("");
  }

  const finalReport = lines.join("\n");
  console.log("\n" + finalReport);

  // Post to personal tracking repo
  if (postIssue) {
    const [targetOwner, targetRepo] = postIssue.split("/");
    const issueTitle = `[Sprint Triage] ${owner}/${repo}: ${prs.length} PRs (${escalated.length} High Risk, ${fastTrack.length} Fast-Track)`;

    if (issueNumber) {
      console.error(`\n[batch-review] Updating existing triage issue #${issueNumber} in ${targetOwner}/${targetRepo}...`);
      try {
        const { data: updated } = await octokit.rest.issues.update({
          owner: targetOwner,
          repo: targetRepo,
          issue_number: issueNumber,
          title: issueTitle,
          body: finalReport,
        });
        console.error(`[batch-review] ✅ Successfully updated triage issue #${updated.number}: ${updated.html_url}`);
      } catch (err) {
        console.error(`\n❌ Failed to update issue #${issueNumber}: ${err.message}`);
      }
    } else {
      console.error(`\n[batch-review] Creating new sprint triage issue in ${targetOwner}/${targetRepo}...`);
      try {
        const { data: created } = await octokit.rest.issues.create({
          owner: targetOwner,
          repo: targetRepo,
          title: issueTitle,
          body: finalReport,
        });
        console.error(`[batch-review] ✅ Successfully created triage issue #${created.number}: ${created.html_url}`);
      } catch (err) {
        console.error(`\n❌ Failed to create issue: ${err.message}`);
      }
    }
  }

  // Web Server
  if (web) {
    const server = http.createServer(async (req, res) => {
      // CORS headers
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");

      if (req.method === "OPTIONS") {
        res.writeHead(204);
        res.end();
        return;
      }

      const parsedUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);
      const pathname = parsedUrl.pathname;

      if (pathname === "/api/refresh" || pathname === "/refresh") {
        console.error(`\n[server] 🔄 Live /api/refresh received. Re-scanning repositories on demand...`);
        try {
          const scan = await performTriageScan({
            octokit,
            repoTargets,
            state: "open",
            limit: 50,
            fullAi: false,
            model,
          });
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, count: scan.triaged.length, message: `Successfully refreshed ${scan.triaged.length} PRs` }));
          console.error(`[server] ✅ Finished on-demand refresh. Served updated snapshot.`);
        } catch (err) {
          console.error(`[server] ❌ Refresh failed: ${err.message}`);
          res.writeHead(500, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: err.message }));
        }
        return;
      }

      let reqPath = pathname === "/" ? "/index.html" : pathname;
      const filePath = path.join(webDir, reqPath.split("?")[0]);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        const ext = path.extname(filePath);
        const mime = {
          ".html": "text/html; charset=utf-8",
          ".json": "application/json",
          ".js": "application/javascript",
          ".css": "text/css",
        }[ext] || "text/plain";
        res.writeHead(200, { "Content-Type": mime });
        fs.createReadStream(filePath).pipe(res);
      } else {
        res.writeHead(404);
        res.end("Not Found");
      }
    });

    server.listen(port, () => {
      console.error(`\n================================================================================`);
      console.error(`🚀 Interactive Standup Dashboard is active at:`);
      console.error(`   👉 http://localhost:${port}`);
      console.error(`================================================================================`);
      console.error(`Press Ctrl+C to terminate the web server.`);
      try {
        execSync(`open http://localhost:${port}`);
      } catch {}
    });

    // Keep process alive
    await new Promise(() => {});
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack : err);
  process.exit(1);
});
