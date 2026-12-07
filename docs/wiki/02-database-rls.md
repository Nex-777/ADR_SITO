# 02 — Database, Schema Supabase, RLS e Migrazioni

> **Fonti di verità verificate**: `supabase/schema_base.sql`, `supabase/schema_exported.sql`, `supabase/migration_*.sql`, `supabase/tests/01_rls_test.sql`.

---

## 1. Architettura Dati Unificata

Adrenalina Core, **EPIKA** (`epika_*`) e **NESTORE** (`nestore_*`) condividono la stessa istanza PostgreSQL Supabase nello schema `public` (più `auth` per le identità). Questo consente backup atomici e integrità referenziale tramite FK verso `public.utenti(id)`.

---

## 2. Tabelle Principali per Dominio

- **Identità, Anagrafica e Consensi**:
  - `public.utenti` (id FK `auth.users`, `ruolo` array `public.ruolo_utente[]`, `quota_totale`, `data_nascita`, `codice_fiscale`).
  - `public.anagrafiche`, `public.indirizzi_residenza`, `public.contatti`.
  - `public.atti_adesione` (stati firma OTP: `in_attesa_otp`, `approvato`, `scaduto`, hash SHA-256 OTP, IP, `versione_privacy`).
  - `public.registro_consensi` (audit append-only consensi marketing/audiovisivi con IP e versione policy).
- **Registri Associativi, Documenti e Approvazioni**:
  - `public.registro_soci` (`stato_socio`: `ATTIVO`, `DECADUTO`, numerazione progressiva `S-N/ANNO`, `quota_scadenza`).
  - `public.registro_tesserati` (`stato_tesseramento`: `ATTIVO`, `SCADUTO`, `SOSPESO`, `livello_copertura`: `BASE`, `INTEGRATIVA_A`, `INTEGRATIVA_B`, `sync_csen_status`, `data_scadenza_tessera`, numerazione `T-N/ANNO`).
  - `public.certificati_medici` (`AGONISTICO` / `NON_AGONISTICO`, `stato_validazione`: `VERDE`, `GIALLO`, `ROSSO`, `IN_ATTESA`, `revisionato_manualmente`, `note_ai`).
  - `public.documenti_identita` (`stato_validazione`, `revisionato_manualmente`, note di diff anagrafico).
  - `public.registro_approvazioni` (staging approvazioni, indice univoco parziale su `(anagrafica_id, tipo) WHERE stato = 'IN_ATTESA'`).
- **Contabilità, Corsi e Governance**:
  - `public.ricevute_pagamenti`, `public.configurazioni_tariffe`, `public.registro_spese`.
  - `public.eventi` (`tipo`: `corso` | `evento`, `orari_settimanali` JSONB, `piani_abbonamento` JSONB), `public.iscrizioni_eventi`, `public.istruttori_eventi`, `public.presenze_eventi`.
  - `public.verbali_consiglio`, `public.verbali_assemblea`, `public.riunioni_consiglio`, `public.presenze_riunione`, `public.punti_odg`, `public.votazioni_odg`, `public.bilanci`, `public.comunicazioni`.
- **Sicurezza, Operatività e Trasparenza**:
  - `public.rate_limits` (RLS attiva senza policy pubbliche: bloccata al client).
  - `public.richieste_recupero_password`, `public.registro_audit_operazioni`, `public.feedback_reports`, `public.safeguarding_nomine`.
- **Moduli isolati**: `epika_*` e `nestore_*` (dettagliati in `07-moduli-epika-nestore.md`).

---

## 3. Viste, Trigger e Funzioni RPC Critiche

- **Viste principali**:
  - `public.vw_registrazioni_incomplete`: individua gli utenti "fantasma" in attesa senza record completi in `registro_approvazioni`, `registro_soci` o `registro_tesserati`.
  - `public.vw_stato_atleta_corso`: vista operativa per corsi, scadenze e presenze.
- **Funzioni `SECURITY DEFINER` e Guardrail**:
  - `public.get_user_role(user_id UUID) RETURNS public.ruolo_utente[]`: helper centrale per le policy RLS.
  - `public.approva_tesserato(p_anagrafica_id, p_deciso_da)`: verifica ruolo direttivo e impone il **Payment Guardrail** (eccezione bloccante se `quota_totale > 0` senza ricevuta in `ricevute_pagamenti` con `evento_id IS NULL`); assegna il numero progressivo tramite `next_registro_number`.
  - `public.elimina_utente_fantasma(p_utente_id)` e `public.elimina_utente_completo(target_anagrafica_id)`: pulizia atomica riservata al Direttivo con guardrail fiscale (blocca la cancellazione se esistono ricevute, verbali, soci/tesserati attivi o storico Epika consolidato).
  - `public.salva_verbale_relazionale`: delibere del Consiglio Direttivo con aggiornamento in cascata di eventuali candidati respinti.
- **Trigger principali**:
  - `on_auth_user_created` (`public.handle_new_user()`): sincronizza `auth.users` → `public.utenti`.
  - `trg_validate_ricevuta_evento_id`: validazione cross-table di `ricevute_pagamenti.evento_id` su `public.eventi` o `public.epika_eventi`.
  - `trg_auto_resolve_password_recovery`: chiude le richieste pendenti al login/reset password.

---

## 4. Modello RLS e Migrazioni

- **Pattern RLS su array di ruoli** (`migration_fix_rls_array.sql`, `migration_rls_security_hardening.sql`, `migration_security_hardening_v2.sql`):
  - Le policy usano l'operatore array (`&& ARRAY[...]::public.ruolo_utente[]` o `'ruolo' = ANY(public.get_user_role(auth.uid()))`) rispetto alle versioni iniziali in `schema_base.sql`.
  - `utenti.ruolo` è protetto da modifiche client (`migration_fix_immutabilita_ruolo.sql`).
  - Accesso ai file in Storage esclusivamente via bucket privati + `createSignedUrl()`.
- **Migrazioni**: presenti 87 file `supabase/migration_*.sql` + 1 file storico alla root (`migration_recupero_password_anti_spam.sql`). Per ogni nuova migrazione è obbligatorio applicare la skill `.agents/skills/db-migration-guard/SKILL.md`.
