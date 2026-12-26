# Elites SACCO

GitHub Pages serves the member portal. The Cloudflare Worker accesses JSONBin using private runtime secrets. Private snapshots and transaction receipts use the Worker’s SQLite-backed Durable Object.

## Member access

Open the [Elites SACCO portal](https://dababy256.github.io/ELITES-SACCO/). Use the personal access code issued privately by the chairperson. Old PINs no longer work. If you used the old site, close all old tabs before signing in. Keep personal codes and account exports private.

The chairperson activates access with a single-use invitation, saves a new personal code, then uses **Members** to issue or replace each member’s code. Use **Settings** to review backups. A confirmed entry has a receipt. If a save was interrupted, keep the same tab open, refresh the ledger and check the result before attempting another entry.

## Try it privately

Use Node.js 24. From the repository root run `node scripts/demo.mjs`. Open the loopback URL printed in your terminal. Copy the synthetic chair or member code shown there. All changes stay in memory. Stop with Ctrl+C. This demo never reads actual accounts.

## Checklist for a new deployment

### Protect the original

- [ ] Sign in directly to JSONBin. Match the source bin ID and verify the five-member roster. Pause entries and preserve an unmodified dashboard export privately. Record the latest timestamp, member balances and transaction counts. Check that the bin is private.
- [ ] Treat all keys previously delivered to a browser and legacy PINs as compromised. Replace/revoke those credentials from the provider account, including any outstanding delegated access that should no longer work. Inspect versions and other bins for unexpected changes. Coordinate the maintenance window with any other application relying on those credentials. This will interrupt the legacy client.
- [ ] Keep raw files outside all repositories, shared drives and Pages folders. On an encrypted personal device run `node scripts/prepare.mjs "path-to-export.json"`. It preserves the original bytes, checks a second copy, strips legacy member PINs, validates the ledger and writes a summary in a new private folder under your home directory. No network access. It removes PINs from empty inactive accounts too, preserving their other fields. An unlisted balance or incomplete account stops the import for manual review. Confirm folder permissions on Windows.
- [ ] Compare the prepared summary and each member's contributions, loan numbers, balances, fines and membership fees to verified statements. Check all name variants and the target from July 2026 explicitly. The old client silently changed one stored target on load. This version retains an explicit target. Missing settings use the existing defaults. Resolve discrepancies privately before proceeding. Do not silently merge names, change amounts or erase malformed rows.
- [ ] Use a **fresh private bin** for the prepared ledger in JSONBin. Only the contents of `ledger.json` belong in it. Original files may contain old PINs. Use a fresh Access Key with Bins Read and Update only. Check its scope. If permissions apply to every bin in the account, use a dedicated account for isolation or explicitly accept that scope. The Worker always uses one configured bin ID. Never place a master key in source, terminal arguments, build logs or the browser. Verify size limits, including space for future proofs and the audit log.

### Configure Cloudflare

Start with a separate synthetic deployment when testing remotely. Never reuse the same Durable Object for two bins. Confirm Cloudflare account, costs and storage location before uploading financial data. Use a unique Worker name for staging if a production service already exists.

1. Check `APP_ORIGIN` in `wrangler.toml`. This is the exact origin, without the repository path or trailing slash. The default is the GitHub Pages origin for this account. Set `BIN_LIMIT_BYTES` to the verified account allowance, capped at 1,000,000 bytes by this implementation. Set `WRITE_ENABLED` to `"no"` before the first deployment to a new account.
2. In a private terminal run `node scripts/owner.mjs`. Save the generated chairperson code in a password manager. Only the digest goes into OWNER_HASH. To replace it, generate a fresh code and update the secret.
   The Worker also supports a single-use chairperson invitation. Generate 24 cryptographically random bytes as 48 lowercase hexadecimal characters on a private device. Set the OWNER_HASH secret to `invite-v1:<expiry in epoch milliseconds>:<SHA-256 of elites-invite-v1: followed immediately by the invitation, in lowercase hex>`. Send the invitation privately to the chair. The invitation can only register the first personal code. The chair must save and confirm the new code before activation. A new invitation digest invalidates the previous chair code. Never store or publish invitation codes in the repository.

3. From this folder run the following commands. Paste each value privately at the corresponding prompt. Use the new bin ID, fresh restricted Access Key and owner digest. To check the initial import against a verified backup, set the optional EXPECTED_IMPORT_HASH secret to the revision from the import summary before adding the three connection secrets. This check applies when the Worker first accepts the ledger. Keep the summary private.

```sh
npx wrangler@4.177.0 login
npx wrangler@4.177.0 deploy
npx wrangler@4.177.0 secret put JSONBIN_ID
npx wrangler@4.177.0 secret put JSONBIN_ACCESS_KEY
npx wrangler@4.177.0 secret put OWNER_HASH
```

4. Verify the assigned workers.dev URL in the dashboard and run `node scripts/connect.mjs https://elites-ledger.YOUR-SUBDOMAIN.workers.dev` with your actual hostname. Review the single public origin in config.js. Deploy the portal through the intended GitHub Pages branch only after review. A different staging origin requires matching APP_ORIGIN. A dedicated origin is preferable if other projects on the account are untrusted.
5. With EXPECTED_IMPORT_HASH set, check the Worker at `/health` before the first posting. The first check in each mode compares the private ledger with the expected initial revision, saves a copy and verifies it. The public status remembers that startup result only. Check Settings for current backup health. Sign in as chairperson in read-only mode. In Settings create an online backup, download it, compare totals and confirm that the scheduled copy appears after 00:15 East Africa time. Test rollback with synthetic records before any real recovery. The database must not be writable through an older client.
6. From Members, issue individual codes and share privately. Chairperson and finance roles match the original exact account names in worker/ledger.mjs. Confirm them first. The chair controls backups, period locks, onboarding, access and optional minutes-only assignments. Finance can manage financial entries and requests. Members get their own records and group totals, minutes and payment instructions. Codes are revocable bearer credentials. Do not reuse PINs or share codes in a group. Rotate a code to change minutes access. Disable access to retain a departing member's records.
7. After reconciliation and approval, set WRITE_ENABLED to `"yes"` and redeploy the Worker. Visit `/health` again. A deployment with a pinned import will refuse financial entries until the active backup check passes. Confirm `mode` is `active` and `initialBackup` is `verified` before posting. Keep the Worker as the only writer. Sign out and sign in again after role changes. The browser locks after 15 minutes of inactivity. A downloaded or copied code stays valid until replaced or revoked.

## Operating notes

- The browser sends one command with a random reference and the version it read. One Durable Object serializes updates. Each write checks the current content, snapshots it privately and records a pending intent before PUT. Only an exact fresh read-back confirms a write. Retrying the same command checks its durable receipt. JSONBin versioning is also requested. There is no cross-provider atomic transaction. Direct writes outside this Worker can race it and are unsupported.
- Only one draft per signed-in tab can be pending. It is encrypted with a key derived from the member's random code. Reconnect in that tab. A refresh needs the same code. Closing the tab, clearing browser data or replacing the code may lose the draft. On a conflict, compare the draft to refreshed records and clear it before manually re-entering any missing transaction. No background posting from a closed browser.
- Equal amounts on the same date with matching identifying fields are blocked as potential duplicates. Review genuine matches manually. Membership fees are one per member. Corrections and reversals require reasons. A reversal removes the active entry while retaining its prior value in the journal. Linked loans cannot be removed if that would shift repayment references. Closing a period blocks affected dated entries and waivers. The chair can reopen it and that change is logged.
- The most recent 500 changes appear in the bin. Export the separate journal from Settings for older receipts and access events. The Excel XML workbook is for analysis. Only verified private snapshots can be restored from the portal. Cash reconciliation compares a manually counted amount to recorded cash. No bank or mobile-money feed is connected.
- The portal uses the Kampala calendar for accounting dates, anniversaries and month-end projections. Daily copies run at 21:15 UTC. Retention covers the most recent 31 recorded days, 12 months and 5 years plus 20 recent manual or pre-write copies. These are stored separately from JSONBin in the Worker's private SQLite storage. Preserve additional encrypted offline copies. Monitor scheduled failures, remaining JSONBin requests, Worker storage and size. The displayed capacity is a configured byte ceiling, not account telemetry. Images still consume bin space.
- This Worker uses `BIN_COMPRESSION="gzip"`. Once the ledger reaches 80% of the configured ceiling, the Worker tries a lossless gzip copy and checks it against the original before each write. It stores the smaller representation in the same bin. Compressed records contain `format`, `bytes` and `payload`. Compression provides no secrecy. The portal, private snapshots and downloaded JSON remain plain ledger data. For offline recovery of either format, use `scripts/prepare.mjs` on a trusted computer. The raw ledger must fit within 1,000,000 bytes.
- Crop new receipt images to just the transaction details and verify legibility before submitting. Images are resized locally and uploads that would consume the final 8,000 bytes are blocked. Existing images stay intact. Plan additional capacity before the bin fills. Keep an independent private copy even if compression saves space.
- If verification is interrupted, refresh first. An exact match completes the receipt. For an unchanged bin, verify its latest content and history independently. Only after checking that no PUT remains in flight and the update is absent should the chair use Review and release. The two-minute delay alone is not proof. Unexpected external changes stop writes. Never clear the Durable Object to bypass that check.
- For an outage, put the Worker in read-only mode. Run `node scripts/recover.mjs https://elites-ledger.YOUR-SUBDOMAIN.workers.dev` using the verified private service address. It can list and download copies even when JSONBin is inaccessible. For a damaged bin or changed roster, reconcile the selected snapshot, preserve the existing Worker and journal, then provision a fresh private bin and separate Worker with new credentials. A normal in-app restore requires matching membership and open periods. The restored record receives a new audit event. Never roll back to a browser with embedded credentials.

## Checks

```sh
node --test tests/*.test.mjs
npm install --no-save --package-lock=false playwright@1.62.1 miniflare@5.20261217.1 wrangler@4.177.0
npx playwright install chromium
node tests/browser.cjs
npx wrangler deploy --dry-run --outdir dist
node tests/runtime.cjs
```

Tests use synthetic records, simulated network failures and a mock JSONBin adapter. The runtime test runs the bundled Worker with SQLite-backed Durable Objects. None of these tests proves that a live account has the right credentials, quota, schedule or historical data.
