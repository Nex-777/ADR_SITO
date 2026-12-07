# 04 — Iscrizione, Firma Digitale OTP e Validazione Documenti

> **Fonti di verità verificate**: `portal/registrazione.html`, `portal/registrazione.js`, `api/otp.js`, `api/otp-verify.js`, `api/validate.js`, `api/_utils/precheck-token.js`, `api/_utils/cert-evaluator.js`, `supabase/functions/otp/index.ts`.

---

## 1. Wizard di Iscrizione (`portal/registrazione.html/js`)

Il portale adotta un wizard a **6 passaggi** (con Passo 5 condizionale per minorenni):
1. **Passo 1 — Documento di Riconoscimento & AI Precheck**: upload fronte/retro (o file unico) analizzato in memoria via `POST /api/validate` (`target_type: "precheck_doc"`) prima della persistenza definitiva. Estrae `nome`, `cognome`, `codice_fiscale`, `tipo_documento`, `data_scadenza`, `indirizzo_residenza`, `comune_residenza` e rilascia un token firmato HMAC-SHA256 (`api/_utils/precheck-token.js`).
2. **Passo 2 — Dati Anagrafici & Credenziali**: autofill da documento + decodifica automatica del Codice Fiscale (`comuni.json`, `stati.json`). I campi anagrafici sono bloccati in sola lettura; lo sblocco volontario (*"MODIFICA DATI A MANO"*) imposta `doc_modificato_manualmente` e forza la revisione direttiva (`GIALLO`).
3. **Passo 3 — Residenza & Contatti**: residenza modificabile liberamente (es. patenti senza indirizzo), cellulare obbligatorio.
4. **Passo 4 — Adesione, Quote & Certificato Medico**: scelta tipologia (*Tesserato*, *Socio + Tesserato*, *Socio*), copertura CSEN e precheck AI del certificato medico (`target_type: "precheck_cert"`).
5. **Passo 5 — Genitore / Tutore Legale** *(solo se età < 18)*: dati legali e precheck documento del tutore (`tutore_token`).
6. **Passo 6 — Firma Digitale OTP & Consensi**: accettazione privacy/consensi, verifica Turnstile/OTP, generazione PDF firmato e invio conferma.

---

## 2. Motore OCR e Guardrail Deterministici (`api/validate.js`, `api/_utils/cert-evaluator.js`)

- **Provider GDPR/UE**: utilizza **Mistral AI Vision** (`pixtral-12b-2409`) tramite `@mistralai/mistralai` per garantire trattamento su infrastruttura europea (Art. 9/28 GDPR).
- **Precheck anonimo protetto**: gli endpoint `precheck_cert` e `precheck_doc` in `api/validate.js` sono protetti da rate limit per IP (`rate_limits`). Post-auth o da webhook Supabase richiedono Bearer JWT o `CRON_SECRET` / `SUPABASE_WEBHOOK_SECRET`.
- **Guardrail su Certificati Medici (`cert-evaluator.js`)**:
  - Distingue idoneità **Agonistica / Non Agonistica** dall'attività **Ludico-Motoria** (blocco `ROSSO` immediato).
  - Riconosce documenti **FACSIMILE / SPECIMEN** (`ROSSO`).
  - Applica euristiche anti-confusione giorno/anno sui formati `GG/MM/AAAA` e calcola la scadenza annuale (`+1 anno`) quando mancante ma con rilascio valido.
  - In caso di errore/timeout AI effettua fallback sicuro a `GIALLO` (revisione manuale).
- **Politica di Notifica a Singola Email**: le valutazioni AI automatiche (`isManual: false`) notificano solo il Direttivo su `ADR_BOT`, mai l'utente; l'email ufficiale di esito/rifiuto parte solo su delibera manuale dell'amministratore.

---

## 3. Firma Digitale OTP e Anti-Bypass Server-Side (`api/otp.js`, `api/otp-verify.js`)

1. **Generazione OTP (`POST /api/otp`, speculare a `supabase/functions/otp/index.ts`)**:
   - Verifica Bearer JWT (`supabase.auth.getUser(token)`) e token **Cloudflare Turnstile** (quando attivo).
   - Genera un codice a 6 cifre crittograficamente sicuro, salva solo l'hash **SHA-256** in `public.atti_adesione` (`stato = 'in_attesa_otp'`, TTL 15 min) e invia il codice via **Resend**.
2. **Verifica e Finalizzazione (`POST /api/otp-verify`)**:
   - Verifica Bearer JWT, confronta l'hash SHA-256 dell'OTP e valida i token HMAC (`cert_token`, `doc_token`, `tutore_token`), verificando l'integrità `sha256_file` dei file pre-caricati su Storage.
   - Esegue il **motore di diffing anagrafico a 8 campi** tra dati inseriti e dati estratti dal documento: eventuali discrepanze vengono salvate nel formato `- Campo: Nuovo [doc: Originale]` e notificate su Telegram `ADR_BOT` (protette con `escapeTelegramHtml`).
   - Genera/aggiorna il PDF dell'atto di adesione con `pdf-lib` includendo l'audit trail dell'hash OTP.
   - Usa pattern sicuro `delete` + `insert` su `registro_approvazioni` (rispettando l'indice univoco parziale).
   - Se documento e certificato risultano `VERDE`, invia email di conferma con link diretto al pagamento Stripe.

---

## 4. Protezione Storage (GDPR Art. 9)

- Tutti i bucket (`certificati_medici`, `documenti_identita`, `documenti_adesione`, `documenti_tutori`) sono **privati** (`public: false`).
- I file sono salvati con prefisso `${userId}/...` e accessibili esclusivamente tramite `createSignedUrl()` a scadenza breve.
