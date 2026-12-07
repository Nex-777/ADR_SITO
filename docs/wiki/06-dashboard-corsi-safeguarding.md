# 06 — Portal Dashboard, Corsi, Cron Scadenze, Safeguarding e Feedback

> **Fonti di verità verificate**: `portal/dashboard.html`, `portal/dashboard.js`, `portal/dashboard-safeguarding.js`, `portal/dashboard-feedback.js`, `portal/safeguarding-docs.js`, `portal/safeguarding-public.js`, `portal/feedback-widget.js`, `safeguarding.html`, `api/cron-scadenze.js`.

---

## 1. Dashboard Multi-Ruolo (`portal/dashboard.html/js`)

L'interfaccia si adatta dinamicamente al ruolo (`public.utenti.ruolo`):

- **Area Socio / Tesserato**:
  - **Panoramica**: stato Socio (indeterminato) vs scadenza Tessera CSEN, box rinnovo annuale (`#user-renewal-container`), stato certificato medico (`VERDE`/`GIALLO`/`ROSSO`/`IN_ATTESA`), bacheca `comunicazioni`, documenti scaricabili e partner ufficiali.
  - **Il Mio Profilo**: aggiornamento contatti/residenza, avatar in bucket privato, cambio password, toggle consensi (`registro_consensi`).
  - **Certificato Medico**: upload nuovo certificato e storico caricamenti.
  - **Corsi ed Eventi**: catalogo attività con piani tariffari multipli e checkout Stripe.
  - **Pagamenti e Ricevute**: elenco ricevute e stampa quietanza.
- **Area Direttivo (`presidente`, `vice_presidente`, `segretario`, `tesoriere`, `consigliere`)**:
  - **Registro Soci**, **Registro Tesserati** (con badge morosità `MOROSO / SCADUTO` e decadenza `dichiara_socio_decaduto`) e **Storico Approvazioni**.
  - **Pannello Approvazioni (`#panel-approvazioni`)**: code certificate/documenti filtrati per `revisionato_manualmente = false`, deduplicati per `anagrafica_id` ed esclusi per candidati respinti; box diff anagrafico (`renderDocModificheBox`) su tab soci, tesserati, pagamenti e dossier.
  - **Registrazioni Incomplete**: elenco da `vw_registrazioni_incomplete` con pulizia sicura tramite `elimina_utente_fantasma` / `elimina_utente_completo`.
  - **Gestione Tariffe (`#presidenza-tariffe-panel`)**: configurazione `configurazioni_tariffe` riservata a Presidente e Vice Presidente con audit trail.
  - **Gestione Corsi & Contabilità**: CRUD `eventi` (`orari_settimanali`, `piani_abbonamento`), assegnazione `istruttori_eventi` e vista contabilità annuale/mensile del corso.
- **Area Istruttore (`istruttore`)**: tab *I Miei Corsi* e registro presenze (`presenze_eventi`) con facoltà di forzatura manuale scadenza corso.

---

## 2. Cron Scadenze & Digest Giornaliero (`api/cron-scadenze.js`)

- Eseguito ogni giorno alle `07:00 UTC` via Vercel Cron (`vercel.json`), protetto fail-closed da `CRON_SECRET`.
- Scansiona scadenze certificati medici, tessere CSEN (`-60g`, `-30g`, `-15g`, scaduti) e rinnovi quote sociali inviando avvisi via Resend.
- Archivia le richieste di recupero password più vecchie di 7 giorni.
- Invia ad `ADR_BOT` il digest giornaliero unificato (`buildDailyApprovalDigestMessage` + `filterVisibleApprovalItems`) allineato alle 7 card di `#panel-approvazioni`.

---

## 3. Safeguarding e Feedback Utenti

- **Safeguarding (`safeguarding.html`, `/safeguarding`, `/trasparenza`)**: pagina pubblica di trasparenza e nomine (`safeguarding_nomine`), alimentata da `portal/safeguarding-public.js` e `portal/safeguarding-docs.js`, gestita in dashboard tramite `portal/dashboard-safeguarding.js`.
- **Feedback & Segnalazioni (`portal/feedback-widget.js`, `portal/dashboard-feedback.js`, `api/_utils/feedback-handler.js`)**:
  - Esposto su `/api/feedback` (rewrite verso `/api/get-ip?route=feedback`).
  - Protetto da Bearer JWT, validazione rigorosa Zod (`category`, `title`, `message`, diagnostica client), rate limiting e inoltro fail-open ad `ADR_BOT` su Telegram con supporto allegati compressi.
