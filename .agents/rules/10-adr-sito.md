# Regole Specifiche di Progetto — ADR_SITO (Adrenalina Club)

> Questo file integra lo standard globale COPE 7.0 (`.agents/rules/00-cope-global.md`) con i vincoli di dominio specifici di `ADR_SITO`. Non duplica le regole globali e **non può mai indebolirle**.
> Per i pattern operativi dettagliati (Bearer token, XSS `escapeHtml()`, CORS, rate limiting, SRI, crittografia), fare sempre riferimento a `SECURITY.md`.

---

## 1. Protezione Dati Sanitari e Personali (GDPR Art. 9 e PII)

- **Bucket privati e Signed URL**: i certificati medici (`certificati_medici`) e i documenti d'identità (`documenti_identita`, `documenti_tutori`, `documenti_adesione`) devono risiedere esclusivamente in bucket Supabase Storage privati (`public: false`). L'accesso in lettura deve avvenire solo tramite `createSignedUrl()` a scadenza breve, **mai** tramite `getPublicUrl()`.
- **OCR / AI Vision vincolato in UE**: la validazione automatica dei certificati medici e dei documenti d'identità in `api/validate.js` deve utilizzare esclusivamente provider conformi GDPR/UE (Mistral AI Vision `pixtral-12b-2409`), con fallback sicuro allo stato `GIALLO` (revisione umana) in caso di errore o incertezza.
- **Divieto di `SELECT *` su dati sensibili**: le query su `anagrafiche`, `contatti`, `indirizzi_residenza`, `certificati_medici`, `documenti_identita` e `utenti` devono selezionare esplicitamente solo le colonne necessarie.
- **Tracciabilità e IP**: non inviare l'IP dell'utente a servizi esterni per la geolocalizzazione/logging; usare gli header di richiesta lato server (`x-forwarded-for`) e registrare le operazioni critiche su `registro_audit_operazioni`.

---

## 2. Isolamento RLS per Socio e Ruolo

- **Identità e ruoli solo lato server/DB**:
  - Ogni endpoint in `api/` che accede a dati utente o funzioni riservate deve verificare il JWT Bearer con `supabase.auth.getUser(token)` e usare `user.id` verificato, mai un `utente_id` passato dal client.
  - Il campo `utenti.ruolo` (tipo array `public.ruolo_utente[]`) non è modificabile dal client; ogni controllo di autorizzazione RLS e `SECURITY DEFINER` deve verificare `auth.uid()` e `public.get_user_role(auth.uid())`.
- **RLS obbligatoria**: ogni tabella applicativa su Supabase Postgres deve avere `ROW LEVEL SECURITY` abilitata con policy di minimo privilegio (socio/tesserato vede solo i propri record; ruoli direttivi `presidente`, `vice_presidente`, `segretario`, `tesoriere`, `consigliere` secondo competenza; istruttori limitati ai propri corsi).
- **Nessun bypass**: sono vietati parametri URL o flag di debug (`?dev=true`, `?skip_auth=true`, OTP mock) e qualsiasi downgrade silenzioso da `SUPABASE_SERVICE_ROLE_KEY` ad anon key.

---

## 3. Integrità dei Pagamenti (Payment Guardrail)

- **Nessuna attivazione senza quietanza**: è severamente vietato attivare `stato_tesseramento = 'ATTIVO'` o invocare con successo `public.approva_tesserato` quando `utenti.quota_totale > 0` e manca una ricevuta valida in `public.ricevute_pagamenti` (`evento_id IS NULL`).
- **Calcoli e tariffe lato server**: quote associative, tessere CSEN, corsi e rinnovi (`configurazioni_tariffe`, `calcola_quota_utente`, `calcola_scadenza_tessera_csen`) vanno calcolati e letti esclusivamente lato server/database, mai dal payload client.
- **Webhook firmati**: `api/stripe-webhook.js` deve verificare rigorosamente la firma Stripe tramite `STRIPE_WEBHOOK_SECRET` prima di emettere ricevute o inviare notifiche Telegram/Resend.

---

## 4. Divieto Assoluto di Test con Dati Reali

- **Solo dati sintetici e mock**: la suite Vitest (`tests/*.test.js`) e qualsiasi verifica manuale locale devono usare esclusivamente fixture fittizie, stub e mock in memoria.
- **Zero effetti su produzione**: è vietato eseguire test contro utenti reali, email reali, numeri di telefono reali, certificati medici reali, Stripe live, Resend live, Telegram `ADR_BOT` live o il database Supabase di produzione (inclusi gli script `backup:storage`, `test:db`, `test:alert`, salvo esplicita autorizzazione umana).

---

## 5. Storicizzazione Dati (EPIKA & Associativa)

*(Preservata da `.agents/AGENTS.md`)*

In **EPIKA** e nelle entità associative storiche preferire **sempre** la storicizzazione rispetto alla sovrascrittura distruttiva:
- **Ruoli di gruppo**: usare tabelle con `data_inizio` / `data_fine` (non sovrascrivere lo storico).
- **Entità**: usare il flag `attivo` (soft delete) invece di `DELETE` fisici.
- **Audit**: registrare le modifiche rilevanti nei registri di audit (`epika_registro_modifiche`, `registro_audit_operazioni`), poiché l'evento e la vita associativa evolvono negli anni e lo storico è fondamentale.

---

## 6. Versionamento e Rilasci

- `npm run bump` (`scripts/bump-version.js`) aggiorna la versione globale su `package.json`, HTML, JS e JSON.
- In conformità con COPE 7.0 (`00-cope-global.md` §5 e skill `wiki-sync`), **non eseguire mai** `npm run bump`, `git commit` o `git push` in automatico: eseguili solo quando l'utente autorizza esplicitamente la preparazione di un commit o rilascio.
