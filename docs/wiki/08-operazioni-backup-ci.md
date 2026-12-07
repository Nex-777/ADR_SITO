# 08 — Operazioni, Backup Cifrati, CSEN Sync e Qualità Codice

> **Fonti di verità verificate**: `.github/workflows/*.yml`, `scripts/backup_storage.js`, `scripts/test_backup_restore.js`, `scripts/cleanup_old_releases.js`, `scripts/knip_report.js`, `scripts/csen_sync_active.js`, `knip.json`, `package.json`, `api/_utils/telegram-bot.js`.

---

## 1. Sistema di Backup Cifrati & Disaster Recovery

Il sistema protegge in modo atomico l'intero ecosistema (Adrenalina Core, EPIKA e NESTORE, condivisi sullo stesso database PostgreSQL Supabase):

- **Backup Database Notturno (`.github/workflows/backup_db.yml`)**:
  - Eseguito ogni notte alle `01:00 UTC` via PostgreSQL 17 (`pg_dump` su Session Pooler `SUPABASE_DB_URL`).
  - Cifratura simmetrica **AES-256-CBC** (`openssl enc -aes-256-cbc -pbkdf2 -iter 100000`) con `BACKUP_PASSPHRASE` e pubblicazione su GitHub Releases con tag `backup/YYYY-MM-DD` (retention 60 giorni gestita da `scripts/cleanup_old_releases.js`).
- **Backup Storage Mensile (`.github/workflows/backup_storage_monthly.yml`)**:
  - Eseguito il 1° di ogni mese alle `02:00 UTC` tramite `scripts/backup_storage.js --full` (log privi di PII, manifest JSON, protezione path traversal).
  - Archiviazione cifrata `.zip.enc` su GitHub Releases `storage-backup/YYYY-MM` (retention 12 mesi).
  - Disponibile anche in locale on-demand (`npm run backup:storage`, salvato in cartelle ignorate da `.gitignore`).
- **Smoke Test Settimanale (`.github/workflows/smoke_test_backup.yml` & `scripts/test_backup_restore.js`)**:
  - Verifica decifratura e integrità del dump; notifiche guasti gestite tramite `scripts/notify_alert.sh` / `scripts/test_alert.js`.

---

## 2. Sincronizzazione CSEN

- **Automazione Playwright (`scripts/csen_sync_active.js`)**: allineamento tesserati e tessere con il portale CSEN, orchestrata dai workflow `.github/workflows/csen.yml` e `.github/workflows/csen_sync.yml`.
- **Integrazione Portale**: il Direttivo monitora lo stato tramite `GET /api/csen-status` e può avviare il workflow via `POST /api/trigger-csen` (`GITHUB_PAT_TOKEN`).
- La logica preserva sempre le scadenze più favorevoli calcolate secondo la regola CSEN di settembre (`01/09/N` → `31/12/(N+1)`).

---

## 3. Qualità, Sicurezza CI e Test (`package.json`, `.github/workflows/`)

- **Test Unitari (`npm test`)**: **31 file di test Vitest** in `tests/*.test.js` (coprono OTP verify, precheck token, cert evaluator, payment guardrail, notifiche approvazioni, backup pipeline, knip report, CSEN policies/scraper, feedback, safeguarding, NESTORE chat/coach/workout/timer). Tutti i test operano su mock/fixture sintetiche.
- **Analisi Codice Morto (`npm run knip`, `.github/workflows/knip_scan.yml`)**:
  - Configurata in `knip.json` su `api/*.js`, `portal/*.js`, `scripts/*.js`, `supabase/functions/*/index.ts`, `tests/**/*.js`.
  - `scripts/knip_report.js` pubblica il riepilogo su `$GITHUB_STEP_SUMMARY` e notifica `ADR_BOT` su anomalie o heartbeat mensile.
- **Analisi Statiche di Sicurezza**:
  - `.github/workflows/semgrep.yml` per SAST su GitHub Actions.
  - `npm run security:check` (`npm audit --omit=dev --audit-level=high`).
- **Alert Telegram (`api/_utils/telegram-bot.js`)**: invia notifiche HTML sanificate con `escapeTelegramHtml` su `ADR_BOT` per pratiche in revisione, pagamenti Stripe, recupero password, feedback utenti, digest mattutino e report KNIP.
