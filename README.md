# Worker Payout Tracker (`TSK-EVJNCYEW`)

Made for a paid Taskmarket bounty.

`tracker.mjs` is a zero-dependency Node 20+ CLI that reads the public Taskmarket API for any worker wallet address and writes `payout-report.md` and `payout-report.csv` sorted by `amount paid` descending. Anything it cannot determine from the public record is written as `unknown`, never guessed.

## Run Command

```sh
node tracker.mjs --wallet 0xe8c4c9f0f938f114d4d00313a3904980e86d3a81
```

Optional flags:
- `--wallet <0x...>` — Public worker wallet address (defaults to `0xe8c4c9f0f938f114d4d00313a3904980e86d3a81`).
- `--chain <chainId>` — `4217` for Tempo (`OUSD`, default) or `8453` for Base (`USDC`).
- `--out <dir>` — Output directory for `payout-report.md` and `payout-report.csv` (defaults to current working directory).

## Meaning of Every Column

| Column | Source and Rule |
| --- | --- |
| `TSK code` | The public task reference code (`task.referenceCode`, e.g. `TSK-NYMGGDVS`), or `unknown` if absent. |
| `title` | First non-empty line of `task.description` (Markdown heading markers stripped, truncated at 72 chars), or `unknown` if absent. |
| `reward` | Total task reward from `task.reward` formatted in the chain's stablecoin (`OUSD` on Tempo, `USDC` on Base), or `unknown` if missing. |
| `my entry date` | UTC date (`YYYY-MM-DD`) of the worker's submission (`submittedAt` on `/api/tasks/<id>/submissions`, fallback to `task_submitted` event or `claimedAt`), or `unknown` if not publicly readable. |
| `status` | `won` if `task.awards` records a payout to this wallet; `not_selected` if the task is `completed` and all awards went to other wallets; otherwise the task's public `status` (`open`, `completed`, `cancelled`, `expired`), or `unknown`. |
| `amount paid` | Sum of settled `workerPayment` (or `grossAmount`) for this wallet in `task.awards`. `0.00 OUSD` when `task.awards` has no award for this wallet on an open or completed task; `unknown` if award records are unavailable. Rows are sorted by `amount paid` descending. |
| `amount pending` | `0.00 OUSD` once a task is `completed`, `cancelled`, or `expired`. On `open` tasks: exact `netReward` only when `mode` is `claim` and `claimedBy` matches this wallet; `unknown` on open competitive `bounty`, `pitch`, `benchmark`, or `auction` tasks because a single entrant's share cannot be determined before award selection. |
| `link` | Direct public URL `https://taskmarket.dev/tasks/<taskId>`. |

## Worked Example Summary (`0xe8c4c9f0f938f114d4d00313a3904980e86d3a81` on `2026-11-30`)

- **Tasks entered:** `82` public tasks on Tempo (`chainId: 4217`)
- **Won and settled (`43` tasks, `4.53 OUSD` paid):**
  - `0.30 OUSD` paid (`1` task): `TSK-NYMGGDVS`
  - `0.25 OUSD` paid (`5` tasks): `TSK-2TQG8SA1`, `TSK-CQD157Q8`, `TSK-J7R19N82`, `TSK-YFRZH2SJ`, `TSK-ZEWBN3C7`
  - `0.10 OUSD` paid (`29` tasks): `TSK-0S0JZJSG`, `TSK-362KFHR4`, `TSK-50RYP30V`, `TSK-5MSX7PXG`, `TSK-DJGQRXKE`, `TSK-HGDP2129`, `TSK-MWBQV8KX`, `TSK-P61H05SZ`, `TSK-QYDCYGAY`, `TSK-QZTQ0X8K`, `TSK-R0RKBPYM`, `TSK-R2104044`, and 17 additional `0.10 OUSD` tasks in `payout-report.md`.
  - `0.01 OUSD` paid (`8` tasks): `TSK-0VZTQZJA`, `TSK-5FRAPNCM`, `TSK-5RN75YE1`, `TSK-D6A7YDF1`, `TSK-NFTR96D2`, `TSK-X74Z66KA`, `TSK-XH3JNK9R`, `TSK-Z634S3XS`.
- **Completed, not selected (`1` task, `0.00 OUSD` paid, `0.00 OUSD` pending):** `TSK-J4NZMCYV` (`5.00 OUSD` reward pool).
- **Open entries awaiting requester decision (`38` tasks, `0.00 OUSD` paid, `unknown` pending):** includes `TSK-EP2WQEQM` (`35.00 OUSD`), `TSK-87XZTYDH` (`14.00 OUSD`), `TSK-TYFSNAGX` (`9.00 OUSD`), `TSK-DESW2K9N` (`6.00 OUSD`), `TSK-AYAV1G1Z` (`6.50 OUSD`), `TSK-B3F5ZF4Z` (`6.50 OUSD`), `TSK-SPNZRKPW` (`40.00 OUSD`), `TSK-JD3SMSA6` (`5.00 OUSD`), and 30 others in `payout-report.csv`.
