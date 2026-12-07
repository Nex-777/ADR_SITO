# ADR-0001: Architettura Iniziale di ADR_SITO (Adrenalina Club)

- **Data**: `2026-12-07`
- **Stato**: `Accepted`
- **Ambito / Rischio**: `Alto Rischio (Auth / RLS / Pagamenti / Dati sanitari GDPR Art. 9 / Migrazioni)`

## Contesto

Adrenalina Club necessita di un ecosistema digitale unico per gestire:
- Sito istituzionale pubblico ad alte prestazioni (`index.html`, pagine legali e safeguarding);
- Iscrizione paperless con verifica documenti d'identità e certificati medici (dati sanitari ex Art. 9 GDPR);
- Gestione associativa e sportiva separata (Soci vs Tesserati CSEN), corsi, presenze, verbali e ricevute fiscali;
- Pagamenti online e ricorrenti con blocco rigoroso delle attivazioni prive di saldo;
- Moduli specializzati isolati logicamente nello stesso ecosistema (**EPIKA** per rievocazione storica e **NESTORE** per tracking fitness/nutrizione AI).

## Decisione

Si adotta la seguente architettura verificata nel codebase corrente:

1. **Frontend Statico + Serverless Functions su Vercel**:
   - Interfacce modulari in HTML5 + Vanilla JS (`portal/*.js`) con **Tailwind CSS v4** compilato in locale (`@tailwindcss/cli` -> `output.css`) e header CSP/HSTS restrittivi in `vercel.json`.
   - Logica sensibile, segreti e integrazioni esterne confinati in Vercel Serverless Functions (`api/*.js`, Node.js `22.x` ESM) e `supabase/functions/otp/index.ts`.
2. **Backbone Unificato su Supabase (PostgreSQL + Auth + Storage Privati)**:
   - Un'unica istanza PostgreSQL nello schema `public` ospita Core associativo, EPIKA (`epika_*`) e NESTORE (`nestore_*`), consentendo FK dirette su `public.utenti(id)` e backup atomici cifrati.
   - Autorizzazione basata su **Row-Level Security (RLS)** e array di ruoli `public.ruolo_utente[]` via `public.get_user_role(auth.uid())`, con verifica Bearer JWT lato API (`supabase.auth.getUser(token)`).
   - Bucket Storage rigorosamente privati (`public: false`) accessibili solo tramite `createSignedUrl()`.
3. **Onboarding Paperless con OCR EU-Hosted e Firma OTP**:
   - Precheck documenti e certificati medici affidato a **Mistral AI Vision** (`pixtral-12b-2409`, infrastruttura UE per conformità GDPR Art. 9/28) con guardrail deterministici (`api/_utils/cert-evaluator.js`), token firmati HMAC-SHA256 (`api/_utils/precheck-token.js`) e fallback sicuro allo stato `GIALLO`.
   - Firma elettronica basata su OTP a 6 cifre (hash SHA-256 in `atti_adesione`, invio via Resend, protezione anti-bot Turnstile) e generazione PDF lato server con `pdf-lib` (`api/otp-verify.js`).
4. **Pagamenti Stripe con Payment Guardrail su Database**:
   - Tariffe lette esclusivamente lato server (`configurazioni_tariffe`) in `api/create-checkout-session.js` e quietanze emesse solo dal webhook firmato `api/stripe-webhook.js`.
   - Impossibilità fisica a livello DB di attivare un tesserato (`public.approva_tesserato`) se `quota_totale > 0` e manca la ricevuta in `ricevute_pagamenti`.
5. **Storicizzazione Non Distruttiva e Auditabilità**:
   - Uso di soft delete (`attivo = false`), tabelle storiche (`data_inizio`/`data_fine` in EPIKA) e registri append-only (`registro_audit_operazioni`, `registro_consensi`, `epika_registro_modifiche`) per tutti i soggetti consolidati; eliminazione fisica consentita solo per registrazioni incomplete/fantasma prive di atti o ricevute.

## Alternative scartate

1. **Framework SSR/SPA pesante (es. Next.js / React) con stato distribuito**: scartata in fase iniziale per mantenere deploy statico immediato, zero dipendenze di runtime frontend complesse e controllo diretto su ogni pagina del portale.
2. **Database separati per Core, EPIKA e NESTORE**: scartata per evitare duplicazione dell'autenticazione, sincronizzazioni distribuite dei soci/tesserati e backup non atomici.
3. **Provider OCR extra-UE o controlli solo lato client**: scartati per rischi di conformità GDPR su documenti sanitari e bypass di validazioni/tariffe dal browser.

## Conseguenze

### Positive
- Isolamento netto tra UI pubblica, API privilegiate e vincoli hard-enforced su PostgreSQL (RLS + `SECURITY DEFINER` + Payment Guardrail).
- Backup notturni atomici cifrati AES-256 sull'intero ecosistema.
- Facile verifica tramite suite Vitest unitarie (`tests/`) senza dipendere da build complessi.

### Negative / Compromessi / Rischi residui
- Alcuni moduli frontend Vanilla JS (`portal/dashboard.js`, `portal/epika.js`, `portal/nestore.js`) hanno dimensioni elevate e richiedono attenzione ai confini tra stato UI e sicurezza server-side.
- Le 87+ migrazioni incrementali in `supabase/` richiedono verifica rigorosa tramite `db-migration-guard` prima di ogni modifica di schema o RLS.

## Riferimenti (Fonti di verità superiori)

- **Codice / Moduli**: `vercel.json`, `package.json`, `api/`, `portal/`, `api/_utils/`
- **Migrazioni DB**: `supabase/schema_base.sql`, `supabase/migration_rls_security_hardening.sql`, `supabase/migration_security_hardening_v2.sql`, `supabase/migration_payment_guardrail_and_triggers.sql`
- **Test di verifica**: `tests/*.test.js` (31 suite Vitest), `supabase/tests/01_rls_test.sql`
