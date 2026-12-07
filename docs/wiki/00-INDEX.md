# Wiki di Progetto — Indice (`ADR_SITO` — Adrenalina Club)

> **Gerarchia delle fonti di verità (COPE 7.0)**: `1. Codice e migrazioni > 2. Test > 3. ADR > 4. Wiki`.
> Se una pagina wiki diverge dal codice reale, fa fede il codice e la discrepanza va segnalata e riallineata tramite la skill `wiki-sync`.
> *(Le vecchie note in `wiki/` sono archivio storico deprecato in sola lettura.)*

## Mappa dei Moduli (`docs/wiki/`)

| File | Ambito / Dominio | Ultimo aggiornamento | Note |
| :--- | :--- | :--- | :--- |
| `00-INDEX.md` | Indice generale e mappa moduli | `2026-12-07` | Questo file |
| `01-architettura-stack.md` | Stack reale, frontend, CSP (`vercel.json`) e versionamento | `2026-12-07` | Statico + Vercel Serverless |
| `02-database-rls.md` | Schema DB Supabase, viste, RPC critiche, RLS e migrazioni | `2026-12-07` | Postgres + RLS array |
| `03-auth-ruoli-logiche.md` | Auth, matrice ruoli, Socio vs Tesserato, CSEN e rinnovi | `2026-12-07` | Regole associative/sportive |
| `04-iscrizione-otp-documenti.md` | Wizard iscrizione, firma OTP (`pdf-lib`) e OCR Mistral Vision | `2026-12-07` | GDPR Art. 9 e precheck HMAC |
| `05-pagamenti-stripe-api.md` | Stripe Checkout/Webhook, Payment Guardrail e censimento 12 API | `2026-12-07` | Tutte le rotte `api/` |
| `06-dashboard-corsi-safeguarding.md` | Dashboard soci/direttivo/istruttori, corsi, cron, safeguarding | `2026-12-07` | Area operativa `portal/` |
| `07-moduli-epika-nestore.md` | Portale storico EPIKA (SCAB) e assistente AI NESTORE (Gemini) | `2026-12-07` | Sottoportali isolati |
| `08-operazioni-backup-ci.md` | Backup cifrati DB/Storage, DR, KNIP, Semgrep, CSEN sync, Telegram | `2026-12-07` | CI/CD e manutenzione |

## Architecture Decision Records (`docs/adr/`)

Le decisioni architetturali rilevanti e storicizzate sono raccolte in `docs/adr/`.

- Template per nuovi ADR: `docs/adr/0000-template.md`
- ADR attivi:
  - `docs/adr/0001-architettura-iniziale.md` (`Accepted`) — Stack Vanilla/Vercel, Supabase RLS, firma OTP + Mistral OCR, Stripe Payment Guardrail, storicizzazione dati.

## Riferimenti Normativi e Regole

- **Standard globale**: `.agents/rules/00-cope-global.md` (COPE `7.0.0`)
- **Regole di progetto**: `AGENTS.md` e `.agents/rules/10-adr-sito.md`
- **Sicurezza tecnica dettagliata**: `SECURITY.md`
