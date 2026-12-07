# 03 — Autenticazione, Matrice Ruoli e Logiche Associative

> **Fonti di verità verificate**: `portal/login.js`, `portal/forgot-password.js`, `portal/reset-password.js`, `api/admin-recovery-link.js`, `supabase/schema_base.sql`, `supabase/migration_csen_policies_and_renewals_2027.sql`, `wiki/logiche.md`.

---

## 1. Flusso di Autenticazione e Recupero Password

- **Login (`portal/login.html/js`)**: autentica via `supabase.auth.signInWithPassword()`, persiste la sessione Supabase e instrada verso `portal/dashboard.html` se il profilo è completo o riprende la registrazione se incompleta.
- **Password Policy**: validata lato client tramite `portal/password-validator.js`.
- **Recupero Password**:
  - Flusso self-service (`portal/forgot-password.html/js` → `portal/reset-password.html/js`) con notifica fail-open ad `api/admin-recovery-link.js` (`action: "notify_request"`, rate-limited e anti-enumeration) che registra la richiesta in `richieste_recupero_password` e avvisa `ADR_BOT`.
  - Assistenza Direttivo: `POST /api/admin-recovery-link` (richiede JWT di ruolo direttivo) genera un `action_link` monouso tramite `supabaseAdmin.auth.admin.generateLink({ type: 'recovery' })`.

---

## 2. Matrice Ruoli (`public.ruolo_utente[]`)

Un utente può possedere più ruoli contemporaneamente nell'array `public.utenti.ruolo` (assegnato esclusivamente lato server/DB):

| Categoria | Ruoli | Ambito di accesso |
| :--- | :--- | :--- |
| **Direttivo (Admin)** | `presidente`, `vice_presidente`, `segretario`, `tesoriere`, `consigliere` | Lettura registri associativi, verbali, approvazioni; scrittura differenziata per ruolo (`presidente`/`vice_presidente` gestione completa e tariffe; `segretario` anagrafiche/verbali; `tesoriere` pagamenti/quote). |
| **Operativo Sportivo** | `istruttore` | Accesso alla sezione corsi assegnati (`istruttori_eventi`), registro presenze e accesso incondizionato a NESTORE. |
| **Associativo / Sportivo** | `socio_in_attesa`, `socio_approvato`, `tesserato` *(e legacy `tesserato_esterno`)* | Accesso al proprio profilo, stato certificato medico, iscrizioni corsi/eventi, ricevute personali e rinnovi. |

---

## 3. Regole di Business: Socio vs Tesserato

- **SOCIO** (`registro_soci`): effettua l'adesione formale all'associazione, viene deliberato dal Consiglio Direttivo a verbale (`S-N/ANNO`) e paga la **Quota Associativa Annuale** (scadenza `31/12`). L'iscrizione è a tempo indeterminato, ma dal `01/01` successivo senza rinnovo (`quota_scadenza < oggi`) lo stato è segnalato `MOROSO / SCADUTO` e il Direttivo può deliberarne la decadenza (`stato_socio = 'DECADUTO'`).
- **TESSERATO** (`registro_tesserati`): richiede tesseramento sportivo e copertura assicurativa **Tessera CSEN** (`BASE` Silver/Gold, `INTEGRATIVA_A`, `INTEGRATIVA_B`), numerazione `T-N/ANNO`. Può partecipare ai corsi previa validità del certificato medico (`stato_validazione = 'VERDE'`).
- Un utente può essere **Solo Socio**, **Solo Tesserato** oppure **Socio + Tesserato** (le due posizioni hanno scadenze e rinnovi indipendenti).

---

## 4. Durate Tessera CSEN, Corsi e Rinnovi 2027

- **Scadenza Tessera CSEN** (calcolata deterministicamente da `public.calcola_scadenza_tessera_csen` lato DB e replicata in `api/create-checkout-session.js` e `scripts/csen_sync_active.js`):
  - Tessere emesse tra `01/09/N` e `31/12/N`: scadono il `31/12/(N+1)` (regola CSEN periodo omaggio).
  - Tessere `BASE` (Silver/Gold) emesse tra `01/01/N` e `31/08/N`: scadono il `31/12/N`.
  - Tessere `INTEGRATIVA_A` / `INTEGRATIVA_B` emesse tra `01/01/N` e `31/08/N`: scadono **365 giorni** dalla data di iscrizione/rinnovo.
  - La sospensione per certificato medico scaduto (`stato_tesseramento = 'SOSPESO'`) blocca l'attività sportiva ma non altera la `data_scadenza_tessera`.
- **Finestre di Rinnovo Online (Dashboard)**:
  - **Quota Socio**: abilitata dal `01/11` dell'anno di scadenza.
  - **Tessera CSEN**: abilitata da `60 giorni` prima di `data_scadenza_tessera` (o se `SCADUTO`), previa validità `VERDE` di Documento d'Identità e Certificato Medico; preserva eventuali giorni residui nei rinnovi anticipati.
  - Il flusso `type: 'rinnovo_annuale'` non altera `utenti.quota_totale`, evitando falsi allarmi di morosità sulle iscrizioni iniziali.
- **Corsi**: la data inizio corso non può precedere la richiesta di tesseramento; la scadenza segue la durata del piano (es. `+N mesi - 1 giorno`), salvo forzatura manuale dell'istruttore.
