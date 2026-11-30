#!/usr/bin/env node
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const API = "https://api.taskmarket.dev/api";
const TOKENS = { 4217: "OUSD", 8453: "USDC" };

function parseArgs(argv) {
  let wallet = "0xe8c4c9f0f938f114d4d00313a3904980e86d3a81";
  let chainId = 4217;
  let outDir = process.cwd();
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--wallet" && argv[i + 1]) wallet = argv[++i];
    else if (argv[i] === "--chain" && argv[i + 1]) chainId = Number(argv[++i]);
    else if (argv[i] === "--out" && argv[i + 1]) outDir = resolve(argv[++i]);
    else if (/^0x[a-fA-F0-9]{40}$/.test(argv[i])) wallet = argv[i];
  }
  if (!/^0x[a-fA-F0-9]{40}$/.test(wallet)) {
    throw new Error("Usage: node tracker.mjs [--wallet 0x...] [--chain 4217] [--out .]");
  }
  return { wallet: wallet.toLowerCase(), chainId, outDir };
}

async function getJson(url) {
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) return null;
  return res.json();
}

function formatAmount(raw, chainId) {
  if (raw === null || raw === undefined || raw === "" || !Number.isFinite(Number(raw))) {
    return "unknown";
  }
  const token = TOKENS[chainId] || "TOKEN";
  return `${(Number(raw) / 1e6).toFixed(2)} ${token}`;
}

function cleanTitle(description) {
  if (typeof description !== "string" || !description.trim()) return "unknown";
  const first = description.split(/\r?\n/).find((line) => line.trim().length > 0) || "";
  const stripped = first.replace(/^#+\s*/, "").trim();
  if (!stripped) return "unknown";
  return stripped.length > 72 ? `${stripped.slice(0, 69)}...` : stripped;
}

function csvCell(value) {
  const str = String(value ?? "unknown");
  return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

function mdCell(value) {
  return String(value ?? "unknown").replace(/\|/g, "\\|");
}

async function collectTaskIds(wallet, chainId) {
  const ids = new Map();
  const [inbox, events, workerTasks] = await Promise.all([
    getJson(`${API}/agents/inbox?address=${wallet}&chainId=${chainId}`),
    getJson(`${API}/ecosystem/events?limit=100&order=newest&address=${wallet}&chainId=${chainId}`),
    getJson(`${API}/tasks?worker=${wallet}&chainId=${chainId}&status=ALL&limit=100`),
  ]);
  for (const t of inbox?.asWorker || []) if (t?.id) ids.set(t.id, null);
  for (const t of workerTasks?.tasks || []) if (t?.id) ids.set(t.id, null);
  for (const ev of events?.items || []) {
    if ((ev?.worker || "").toLowerCase() === wallet && ev?.taskId) {
      if (!ids.get(ev.taskId) && ev.type === "task_submitted" && ev.at) {
        ids.set(ev.taskId, ev.at);
      } else if (!ids.has(ev.taskId)) {
        ids.set(ev.taskId, null);
      }
    }
  }
  return ids;
}

async function buildRow(taskId, fallbackDate, wallet, defaultChainId) {
  const [detail, subsRes] = await Promise.all([
    getJson(`${API}/tasks/${taskId}`),
    getJson(`${API}/tasks/${taskId}/submissions`),
  ]);
  const task = detail?.task || detail;
  if (!task || !task.id) return null;
  const chainId = task.chainId || defaultChainId;
  const code = task.referenceCode || "unknown";
  const title = cleanTitle(task.description);
  const reward = formatAmount(task.reward, chainId);

  const subs = Array.isArray(subsRes) ? subsRes : subsRes?.submissions || [];
  const mySubs = subs.filter((s) => (s?.workerAddress || "").toLowerCase() === wallet);
  const subDate = mySubs.map((s) => s?.submittedAt).find((d) => typeof d === "string" && d.length >= 10);
  const claimDate = (task.claimedBy || "").toLowerCase() === wallet ? task.claimedAt : null;
  const rawDate = subDate || fallbackDate || claimDate || null;
  const entryDate = typeof rawDate === "string" && rawDate.length >= 10 ? rawDate.slice(0, 10) : "unknown";

  const awards = Array.isArray(task.awards) ? task.awards : null;
  const myAwards = awards ? awards.filter((a) => (a?.workerAddress || "").toLowerCase() === wallet) : [];
  let paidRaw = null;
  if (myAwards.length > 0) {
    paidRaw = myAwards.reduce((sum, a) => sum + Number(a.workerPayment ?? a.grossAmount ?? 0), 0);
  } else if (awards !== null || task.status === "open") {
    paidRaw = 0;
  }

  let status = "unknown";
  if (myAwards.length > 0) status = "won";
  else if (task.status === "completed" && awards && awards.length > 0) status = "not_selected";
  else if (typeof task.status === "string" && task.status) status = task.status;

  let pending = "unknown";
  if (task.status === "completed" || task.status === "cancelled" || task.status === "expired") {
    pending = formatAmount(0, chainId);
  } else if (task.status === "open") {
    if (task.mode === "claim" && (task.claimedBy || "").toLowerCase() === wallet) {
      pending = formatAmount(task.netReward ?? task.reward, chainId);
    } else {
      pending = "unknown";
    }
  }

  const link = `https://taskmarket.dev/tasks/${task.id}`;
  return {
    code,
    title,
    reward,
    entryDate,
    status,
    amountPaid: paidRaw !== null ? formatAmount(paidRaw, chainId) : "unknown",
    paidNumeric: paidRaw !== null ? paidRaw : -1,
    amountPending: pending,
    link,
  };
}

const { wallet, chainId, outDir } = parseArgs(process.argv.slice(2));
const taskMap = await collectTaskIds(wallet, chainId);
const entries = [...taskMap.entries()];
const rows = [];
for (let i = 0; i < entries.length; i += 8) {
  const batch = await Promise.all(entries.slice(i, i + 8).map(([id, dt]) => buildRow(id, dt, wallet, chainId)));
  for (const r of batch) if (r) rows.push(r);
}

rows.sort((a, b) => b.paidNumeric - a.paidNumeric || b.entryDate.localeCompare(a.entryDate) || a.code.localeCompare(b.code));

const headers = ["TSK code", "title", "reward", "my entry date", "status", "amount paid", "amount pending", "link"];
const csvLines = [
  headers.join(","),
  ...rows.map((r) => [r.code, r.title, r.reward, r.entryDate, r.status, r.amountPaid, r.amountPending, r.link].map(csvCell).join(",")),
];
await writeFile(resolve(outDir, "payout-report.csv"), `${csvLines.join("\n")}\n`, "utf8");

const totalPaid = rows.reduce((acc, r) => acc + (r.paidNumeric > 0 ? r.paidNumeric : 0), 0);
const wonCount = rows.filter((r) => r.status === "won").length;
const openCount = rows.filter((r) => r.status === "open").length;
const checkedDate = new Date().toISOString().slice(0, 10);

const mdLines = [
  `# Worker Payout Report`,
  ``,
  `- **Wallet:** \`${wallet}\``,
  `- **Chain:** Tempo (\`chainId: ${chainId}\`)`,
  `- **Checked on:** \`${checkedDate}\` (UTC)`,
  `- **Tasks entered:** ${rows.length} (${wonCount} won, ${openCount} open, ${rows.length - wonCount - openCount} other)`,
  `- **Confirmed amount paid:** ${(totalPaid / 1e6).toFixed(2)} ${TOKENS[chainId] || "OUSD"}`,
  `- **Open competitive entries:** shown as \`unknown\` in \`amount pending\` until awards are decided on-chain.`,
  ``,
  `| ${headers.join(" | ")} |`,
  `| --- | --- | --- | --- | --- | --- | --- | --- |`,
  ...rows.map((r) => `| ${[r.code, r.title, r.reward, r.entryDate, r.status, r.amountPaid, r.amountPending, r.link].map(mdCell).join(" | ")} |`),
];
await writeFile(resolve(outDir, "payout-report.md"), `${mdLines.join("\n")}\n`, "utf8");
console.log(`Wrote payout-report.csv and payout-report.md (${rows.length} rows) for ${wallet}`);
