# AGENTS.md — Regole di Progetto (ADR_SITO — Adrenalina Club)

> Questo file definisce il contesto operativo e le regole specifiche di **ADR_SITO** (sito pubblico e portale associativo/sportivo di Adrenalina Club).
> Integra (e **non sostituisce né indebolisce**) lo standard globale COPE 7.0 in `.agents/rules/00-cope-global.md` e le regole di dominio in `.agents/rules/10-adr-sito.md`.

---

## 1. Panoramica e Stack Tecnologico

- **Scopo del progetto**: sito istituzionale, portale iscrizioni paperless con firma OTP e OCR documenti, gestione soci/tesserati CSEN, corsi/istruttori, pagamenti Stripe, portale di rievocazione storica **EPIKA** e assistente fitness/nutrizione AI **NESTORE**.
- **Runtime e Hosting**: Node.js `22.x` (ESM `"type": "module"`), deploy su **Vercel** (frontend statico + 12 Serverless Functions in `api/` + cron giornaliero `/api/cron-scadenze`).
- **Frontend**: HTML5, Vanilla JavaScript (`portal/*.js`), **Tailwind CSS v4** (`@tailwindcss/cli` -> `output.css`), animazioni GSAP/ScrollTrigger + Lenis su `index.html`.
- **Database, Auth & Storage**: **Supabase** (PostgreSQL con Row-Level Security a ruoli array `public.ruolo_utente[]`, Supabase Auth JWT, Storage bucket privati, 1 Edge Function Deno in `supabase/functions/otp/index.ts`).
- **Servizi esterni / Integrazioni**:
  - **Stripe** (`stripe`): Checkout unico, abbonamenti a rate, rinnovi annuali, Webhook firmato.
  - **Resend** (`resend`): email transazionali (OTP, conferme, ricevute, solleciti, scadenze).
  - **Mistral AI Vision** (`@mistralai/mistralai`, `pixtral-12b-2409`): validazione OCR EU-hosted di certificati medici e documenti d'identità.
  - **Google Gemini** (`GEMINI_API_KEY`): assistente AI multimodale in `api/nestore-chat.js`.
  - **Cloudflare Turnstile**: protezione anti-bot su `api/otp.js`.
  - **Telegram (`ADR_BOT`)**: alert operativi per il Consiglio Direttivo, ricevute e feedback.
  - **CSEN Sync**: automazione Playwright (`scripts/csen_sync_active.js`) via GitHub Actions.
  - **PDF**: `pdf-lib` lato server (`api/otp-verify.js`).

---

## 2. Comandi di Verifica e Sviluppo

Comandi locali sicuri da eseguire per verificare le modifiche prima di dichiarare il completamento:

```text
Test unitari (31 suite):  npm test
Analisi codice morto:     npm run knip
Audit dipendenze:         npm run security:check
Build CSS (Tailwind v4):  npx @tailwindcss/cli -i input.css -o output.css
```

*(Nota prudenziale: **non** eseguire mai `npm run backup:storage`, `npm run test:db`, `npm run test:alert`, `npm run bump`, `git commit` o `git push` senza esplicita autorizzazione umana nella conversazione corrente.)*

---

## 3. Confini di Dominio e Aree ad Alto Rischio

Ogni modifica che tocca le seguenti aree attiva automaticamente la classificazione ad **Alto Rischio** (obbligo di `db-migration-guard` per il database e di Audit indipendente in una nuova chat pulita tramite la skill `security-audit`):

- **Autenticazione, OTP, recupero password e ruoli**: `api/otp.js`, `api/otp-verify.js`, `api/admin-recovery-link.js`, `supabase/functions/otp/index.ts`, `portal/login.js`, `portal/forgot-password.js`, `portal/reset-password.js`, `portal/registrazione.js`.
- **RLS, migrazioni e RPC privilegiate**: `supabase/schema_base.sql`, `supabase/migration_*.sql` (es. `approva_tesserato`, `elimina_utente_completo`, `get_user_role`).
- **Dati sanitari e personali (GDPR Art. 9 / PII)**: `api/validate.js`, `api/_utils/cert-evaluator.js`, `api/_utils/precheck-token.js`, bucket Storage privati, tabelle `certificati_medici`, `documenti_identita`, `anagrafiche`, `contatti`, `indirizzi_residenza`.
- **Pagamenti e ricevute (Payment Guardrail)**: `api/create-checkout-session.js`, `api/stripe-webhook.js`, `portal/pagamento.js`, tabelle `ricevute_pagamenti`, `configurazioni_tariffe`.
- **Dashboard direttiva, cron e moduli complessi**: `api/cron-scadenze.js`, `portal/dashboard.js`, `portal/dashboard-safeguarding.js`, `portal/epika.js`, `portal/nestore.js`, `api/nestore-chat.js`.

---

## 4. Documentazione e Fonti di Verità

- **Indice Wiki attivo (COPE 7.0)**: `docs/wiki/00-INDEX.md`
- **Decisioni Architetturali (ADR)**: `docs/adr/` (`docs/adr/0000-template.md`, `docs/adr/0001-architettura-iniziale.md`)
- **Normativa di Sicurezza tecnica**: `SECURITY.md`
- **Archivio Wiki storico (deprecato, sola lettura)**: `wiki/`
- **Gerarchia obbligatoria**: `1. Codice e migrazioni > 2. Test > 3. ADR > 4. Wiki`

---

## 5. Convenzioni Specifiche del Progetto

- **Regole di dominio e sicurezza**: rispettare integralmente `.agents/rules/10-adr-sito.md` e `SECURITY.md`.
- **Storicizzazione**: in EPIKA e nei registri associativi usare soft delete (`attivo`) e tabelle storiche (`data_inizio`/`data_fine`), evitando sovrascritture o `DELETE` fisici.
- **Testi UI**: tutta l'interfaccia rivolta a soci, tesserati e direttivo è in **italiano**.
- **Versionamento**: `npm run bump` va eseguito **solo** su richiesta esplicita dell'utente al momento di preparare un commit/rilascio, mai automaticamente.
