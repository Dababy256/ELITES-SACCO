# Elites SACCO

GitHub Pages serves the member portal. Cloudflare's existing SQLite-backed Durable Object holds the active ledger, accounts, transaction receipts and private backups. JSONBin remains a frozen pre-migration copy after verification.

## Cloudflare operations

- Keep the Worker, namespace, object name, deployed secrets and GitHub origin unchanged. The SQLite mode uses the established installation. Never delete the object or switch back to an older Worker to recover. Keep JSONBin private. Do not edit it after cutover.
- With LEDGER_BACKEND set to sqlite, the first health check or ledger read after the original startup checks compares the pinned revision, an independently read snapshot, staged ledger and a second source read. A pending intent blocks activation. The marker and primary record are committed atomically. Check for sqlite-verified on /health. Once migrated the marker takes precedence over the deployment setting. A missing active record stops reads instead of using stale balances.
- Each posting verifies the current ledger, stages immutable images, saves a pre-write snapshot, then commits the new manifest, revision and duplicate protection together. The portal checks the restored version before confirming. Historical images remain private and are shared between snapshots. Keep separate downloaded backups as they include the images. The JSONBin copy does not include subsequent activity.
- App safety limits are 12 MB for the expanded document and 3 MB for its text and attachment references. The underlying per-object free-plan ceiling is 1 GB including snapshots and history. Monitor both, along with account-level quotas. For growth beyond these app limits use paginated data and on-demand media. Plan ahead if attachments or meeting minutes grow quickly.
- Run daily backups and keep independent private exports. For recovery, use the chair's backup list to verify the date, revision and figures before restoring. During a Cloudflare outage leave the frozen bin untouched and wait for recovery. Never resume posting against both copies.

## Member access

Open the [Elites SACCO portal](https://dababy256.github.io/ELITES-SACCO/). Keep your credentials private. Old PINs no longer work.

1. Choose **Use a code**. Existing users should enter their saved personal code. An invitation already redeemed to obtain a personal code cannot be reused. If there is an unconfirmed transaction in an old tab, finish checking it there before switching.
2. Check the full member name shown, then choose and confirm your own password of 8–128 characters. Use a unique passphrase. Save it in a password manager. The code expires on successful setup.
3. Sign in with your registered name and password. **Remember my name** saves the name on this device. Leave it unchecked on shared devices. To replace a password, open **Settings → Change password**.
4. For a forgotten password the chairperson verifies the member’s identity, then uses **Members → Reset password**. This invalidates the old sign-in and sessions immediately. Share the new single-use code privately. A member without access can be invited from the same screen. New member setup codes expire after 48 hours. Confirm the minutes permission deliberately.
5. Returning devices hide setup. Use **Forgot password? → Enter reset or invitation code** to recover or set up another member. Change your own password in Settings.
6. Confirm the spelling in Settings or request a correction. The chairperson reviews requests or edits names under Members. The original name remains the account key in backups and is still accepted alongside the approved spelling. Historical journal entries keep their original attribution.

Each account has its own salt and scrypt password hash in private Worker storage. Never put credentials in Git, ledger data or reports. A password change revokes other sessions. A reset also replaces the private draft key. Sessions expire after 15 minutes idle or eight hours overall. Several failed attempts trigger a 15-minute limit. The chairperson can recover access with a fresh owner invitation in Cloudflare, as described below.

## Annual reports and member statements

- Open **Reports** for the whole SACCO or choose a member. Standard members see **My statement** with their own records. Choose a year, quarter, month, the full history or two inclusive dates and **Apply**. An unfinished year is labelled interim. All dates use the Kampala calendar.
- **Print / Save PDF** opens the printer dialog with a cover, tables, review notes and signature fields. Choose A4 and save as PDF or print. **Excel workbook** downloads a local .xlsx file with individual worksheets, literal text cells and numeric amounts. Both exports include all sections for the chosen account. Store financial exports privately.
- Review receipts, payments, savings balances, outstanding targets and age bands, loans, fees, charges, expenses, investments, requests, recent changes and a running cashbook. The reporting period covers receipts by date. Savings targets are selected by the 10th of each month. Advance and late deposits are applied to the credited month up to the report cutoff.
- The opening balance includes earlier movements. Loan estimates use the existing interest rules and ignore later receipts. The principal portion of a repayment is separated from interest received. Interest is already included in receipts. Frozen totals and manual closures can affect the loan estimate without changing cash.
- Reports reconstruct the selected dates from current records. They cannot undo subsequent corrections, deleted entries or changes to undated settings. An older manual adjustment without a date is flagged. Preserve the reviewed exports and a verified snapshot at each year end.
- Check **Review** before signing. Reconcile the closing balance to independent bank and mobile-money statements and physical cash. The operating result depends on the income and expense classifications. Investment outlays do not establish current market value. The interest illustration does not approve a dividend.


## Try it privately

Use Node.js 24. From the repository root run `node scripts/demo.mjs`. Open the loopback URL printed in your terminal. Use the synthetic chair or member code with **Use a code** to set a test password. All changes stay in memory. Stop with Ctrl+C. This demo never reads actual accounts.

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
   The Worker also supports a single-use chairperson invitation. Generate 24 cryptographically random bytes as 48 lowercase hexadecimal characters on a private device. Set the OWNER_HASH secret to `invite-v1:<expiry in epoch milliseconds>:<SHA-256 of elites-invite-v1: followed immediately by the invitation, in lowercase hex>`. Send the invitation privately to the chair. The chairperson chooses **Use a code** and sets a password. Replacing OWNER_HASH invalidates the previous chair password and active sessions. Verify the replacement invitation format and expiry first. Never store or publish invitation codes in the repository.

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

### Legacy JSONBin mode and shared portal behaviour

The JSONBin write path, compression, reserve and pending-intent instructions below apply only before cutover.

- The browser sends one command with a random reference and the version it read. One Durable Object serializes updates. Each write checks the current content, snapshots it privately and records a pending intent before PUT. Only an exact fresh read-back confirms a write. Retrying the same command checks its durable receipt. JSONBin versioning is also requested. There is no cross-provider atomic transaction. Direct writes outside this Worker can race it and are unsupported.
- Only one draft per signed-in tab can be pending. It is encrypted with an account-specific random key. Reconnect and sign in to the same account in that tab. Closing the tab, clearing browser data or resetting access may lose the draft. On a conflict, compare the draft to refreshed records and clear it before manually re-entering any missing transaction. No background posting from a closed browser.
- Equal amounts on the same date with matching identifying fields are blocked as potential duplicates. Review genuine matches manually. Membership fees are one per member. Corrections and reversals require reasons. A reversal removes the active entry while retaining its prior value in the journal. Linked loans cannot be removed if that would shift repayment references. Closing a period blocks affected dated entries and waivers. The chair can reopen it and that change is logged.
- The most recent 500 changes appear in the bin. Export the separate journal from Settings for older receipts and access events. Settings retains the original XML export for analysis. Reports creates a date-specific Excel workbook. Only verified private snapshots can be restored from the portal. Cash reconciliation compares a manually counted amount to recorded cash. No bank or mobile-money feed is connected.
- The portal uses the Kampala calendar for accounting dates, anniversaries and month-end projections. Daily copies run at 21:15 UTC. Retention covers the most recent 31 recorded days, 12 months and 5 years plus 20 recent manual or pre-write copies. These are stored separately from JSONBin in the Worker's private SQLite storage. Preserve additional encrypted offline copies. Monitor scheduled failures, remaining JSONBin requests, Worker storage and size. The displayed capacity is a configured byte ceiling, not account telemetry. Images still consume bin space.
- This Worker uses `BIN_COMPRESSION="gzip"`. Once the ledger reaches 80% of the configured ceiling, the Worker tries a lossless gzip copy and checks it against the original before each write. It stores the smaller representation in the same bin. Compressed records contain `format`, `bytes` and `payload`. Compression provides no secrecy. The portal, private snapshots and downloaded JSON remain plain ledger data. For offline recovery of either format, use `scripts/prepare.mjs` on a trusted computer. The raw ledger must fit within 1,000,000 bytes.
- Crop new receipt images to just the transaction details and verify legibility before submitting. Images are resized locally and uploads that would consume the final 8,000 bytes are blocked. Existing images stay intact. Plan additional capacity before the bin fills. Keep an independent private copy even if compression saves space.
- If verification is interrupted, refresh first. An exact match completes the receipt. For an unchanged bin, verify its latest content and history independently. Only after checking that no PUT remains in flight and the update is absent should the chair use Review and release. The two-minute delay alone is not proof. Unexpected external changes stop writes. Never clear the Durable Object to bypass that check.
- For an outage, put the Worker in read-only mode. Run `node scripts/recover.mjs https://elites-ledger.YOUR-SUBDOMAIN.workers.dev` using the verified private service address and chair password. Append `--legacy` only for an unconverted personal code. It can list and download copies even when JSONBin is inaccessible. For a damaged bin or changed roster, reconcile the selected snapshot, preserve the existing Worker and journal, then provision a fresh private bin and separate Worker with new credentials. A normal in-app restore requires matching membership and open periods. The restored record receives a new audit event. Never roll back to a browser with embedded credentials.

## Checks

```sh
node --test tests/*.test.mjs
npm install --no-save --package-lock=false playwright@1.62.1 miniflare@5.20261217.1 wrangler@4.177.0
npx playwright install chromium
node tests/browser.cjs
node tests/profile.cjs
node tests/tables.cjs
npx wrangler deploy --dry-run --outdir dist
node tests/runtime.cjs
node tests/cloud-runtime.cjs
```

Tests use synthetic records, simulated network failures and a mock JSONBin adapter. The runtime test runs the bundled Worker with SQLite-backed Durable Objects. None of these tests proves that a live account has the right credentials, quota, schedule or historical data.
