# 05 — Pagamenti Stripe, Payment Guardrail e Censimento API

> **Fonti di verità verificate**: `portal/pagamento.html`, `portal/pagamento.js`, `api/create-checkout-session.js`, `api/stripe-webhook.js`, `api/*.js`, `api/_utils/*.js`, `vercel.json`.

---

## 1. Flussi Stripe Checkout & Webhook (`portal/pagamento.html/js`)

- **Creazione sessione (`POST /api/create-checkout-session`)**:
  - Richiede Bearer JWT valido (`supabase.auth.getUser(token)`).
  - Legge le tariffe ufficiali lato server da `public.configurazioni_tariffe` e calcola importi/scadenze senza fidarsi dei valori client.
  - Supporta: **prima iscrizione** (Quota Socio + Tessera CSEN), **rinnovo annuale** (`type: 'rinnovo_annuale'`), **corsi/eventi sportivi** (pagamento unico o abbonamento a rate `subscription`) ed **eventi EPIKA**.
  - **Zero maggiorazione commissioni**: su tutti i flussi l'importo addebitato coincide con la quota nominale (nessuna maggiorazione del 2%).
  - Imposta descrizioni parlanti su `payment_intent_data.description` e `subscription_data.description`.
- **Webhook firmato (`POST /api/stripe-webhook`)**:
  - Disabilita il body parser Vercel (`bodyParser: false`) e verifica rigorosamente la firma Stripe con `STRIPE_WEBHOOK_SECRET`.
  - All'evento completato (e `invoice.paid` / `invoice.payment_succeeded` per le rate), registra la quietanza in `public.ricevute_pagamenti` con numero progressivo, sincronizza `PaymentIntent.description`, aggiorna i registri pertinenti (`registro_soci`, `registro_tesserati`, `iscrizioni_eventi`) e invia email via Resend + notifica immediata su Telegram `ADR_BOT`.

---

## 2. Integrità Finanziaria (Payment Guardrail)

- **Blocco su DB (`public.approva_tesserato`)**: solleva un'eccezione bloccante se si tenta di attivare `stato_tesseramento = 'ATTIVO'` quando `utenti.quota_totale > 0` e manca una ricevuta valida in `ricevute_pagamenti` (`evento_id IS NULL`).
- **Transizione guidata da documenti (`public.aggiorna_stato_approvazione`)**: sposta `registro_approvazioni.stato` in `IN_ATTESA_PAGAMENTO` solo dopo la validazione `VERDE` di documento d'identità e certificato medico.
- **Dashboard Anomalie**: i tesserati `ATTIVO` con `quota_totale > 0` senza quietanza mostrano un allarme visibile con azioni direttive `SOLLECITO` (email + Telegram + testo WhatsApp) e `INCASSO` (registrazione incasso manuale contanti/bonifico).

---

## 3. Censimento Completo API Serverless (`api/`)

| Endpoint (`api/`) | Auth / Protezione | Funzione principale |
| :--- | :--- | :--- |
| `api/otp.js` | Bearer JWT + Cloudflare Turnstile | Genera OTP 6 cifre, salva hash SHA-256 in `atti_adesione`, invia email via Resend |
| `api/otp-verify.js` | Bearer JWT + HMAC precheck + SHA-256 file | Verifica OTP e token precheck, diffing 8 campi, genera PDF con `pdf-lib`, salva pratica e notifica `ADR_BOT` |
| `api/validate.js` | Rate limit IP (precheck) / Bearer JWT / `CRON_SECRET` / `SUPABASE_WEBHOOK_SECRET` | OCR/validazione documenti e certificati via Mistral Vision (`pixtral-12b-2409`) |
| `api/create-checkout-session.js` | Bearer JWT | Crea sessioni Stripe Checkout / Subscription con tariffe da DB |
| `api/stripe-webhook.js` | `STRIPE_WEBHOOK_SECRET` (raw body) | Emette ricevute fiscali, aggiorna registri/scadenze, notifica Resend + `ADR_BOT` |
| `api/cron-scadenze.js` | `CRON_SECRET` (fail-closed, cron `0 7 * * *`) | Scadenze certificati/CSEN/soci, pulizia richieste password >7gg, digest giornaliero `#panel-approvazioni` su `ADR_BOT` |
| `api/admin-recovery-link.js` | Bearer JWT (Direttivo) / Rate limit IP (`notify_request`) | Genera link recovery monouso per il Direttivo o registra segnalazioni recupero password |
| `api/nestore-chat.js` | Bearer JWT (gatekeeping corso/ruolo) | Assistente AI multimodale NESTORE su Google Gemini + ricalcolo `nestore_scheda_atleta` |
| `api/csen-status.js` | Bearer JWT (`presidente`, `vice_presidente`, `segretario`) | Restituisce contatori e stato sincronizzazione CSEN da `registro_tesserati` |
| `api/trigger-csen.js` | Bearer JWT (Direttivo) + `GITHUB_PAT_TOKEN` | Avvia il workflow GitHub Actions per la sincronizzazione CSEN |
| `api/events.js` | Pubblico (SOLO lettura) | Espone i prossimi 3 record `tipo = 'evento'` da `public.eventi` |
| `api/get-ip.js` | Pubblico (`GET` IP) / Bearer JWT + Zod (`route=feedback`) | Restituisce IP da `x-forwarded-for`; gestisce `/api/feedback` (via rewrite `vercel.json`) delegando a `_utils/feedback-handler.js` |

*(Edge Function aggiuntiva: `supabase/functions/otp/index.ts` su runtime Deno. Moduli condivisi in `api/_utils/`: `cert-evaluator.js`, `precheck-token.js`, `resend-mail.js`, `telegram-bot.js`, `feedback-handler.js`.)*
