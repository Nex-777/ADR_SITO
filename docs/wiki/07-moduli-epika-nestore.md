# 07 — Moduli Specializzati: EPIKA e NESTORE

> **Fonti di verità verificate**: `portal/epika.html/js/css`, `portal/nestore.html/js/css`, `portal/timer-dock.js`, `api/nestore-chat.js`, `supabase/migration_epika_*.sql`, `supabase/migration_nestore_*.sql`, `wiki/epika_portal.md`, `wiki/nestore_portal.md`.

---

## 1. Portale Storico EPIKA (`portal/epika.html/js/css`)

EPIKA gestisce il comparto di rievocazione storica antica (300 a.C. - 0) in tabelle isolate prefissate `epika_*` nello schema `public`:

- **Tabelle principali**: `epika_gruppi_storici`, `epika_gruppi_lavoro`, `epika_opzioni`, `epika_profili` (nome di battaglia, ruolo combattimento, popolo, gruppo storico, allenatore), `epika_eventi`, `epika_iscrizioni_eventi`, `epika_presenze_eventi`, `epika_registro_modifiche_profilo` / `epika_registro_modifiche`, `epika_scab_abilitazioni` e tabelle correlate (eserciti, tornei/palmares, richiami/encomi, contabilità eventi, storico ruoli).
- **Workflow SCAB (`epika_scab_abilitazioni`)**: gestisce le abilitazioni annuali al combattimento tra allenatore, validatore, partecipazione a Campo Marzio e scadenza annuale, con policy RLS dedicate per capigruppo e validatori.
- **Regola di Storicizzazione (`.agents/rules/10-adr-sito.md`)**: nessuna sovrascrittura distruttiva su ruoli di gruppo o entità storiche; uso obbligatorio di tabelle storiche (`data_inizio`/`data_fine`), flag `attivo` (soft delete) e log su `epika_registro_modifiche`.

---

## 2. Assistente AI NESTORE (`portal/nestore.html/js/css`, `api/nestore-chat.js`)

NESTORE è l'assistente digitale di allenamento, biometria e nutrizione riservato ad atleti con corso attivo, istruttori e Direttivo:

- **Gatekeeping e Modalità Assistenza**:
  - Richiede iscrizione approvata, certificato medico valido e iscrizione attiva a un corso (`eventi.tipo = 'corso'`); i membri del Direttivo e gli istruttori in `registro_istruttori` hanno accesso incondizionato.
  - Supporta la modalità assistenza/impersonazione (`?impersonate_id=...`) ricalcolando i permessi esclusivamente sull'utente assistito senza fuga di privilegi.
- **Motore AI (`api/nestore-chat.js`)**:
  - Richiede Bearer JWT e interroga **Google Gemini** (`GEMINI_API_KEY`) in modalità multimodale (testo, dettatura vocale, foto pasti) con ancoraggio temporale server-side (`Europe/Rome`) ed estrazione multi-evento JSON.
  - Aggiorna la memoria sintetica **Wiki Atleta** (`calcolaSchedaAtleta` su `nestore_scheda_atleta`) aggregando pesi/misure, allenamenti e pasti degli ultimi giorni senza esporre dati identificativi non necessari nel contesto sintetico.
- **Tabelle `nestore_*` e Storicizzazione**:
  - `nestore_preferenze`, `nestore_pesi_misure`, `nestore_allenamenti` (con JSONB `scheda_dati` e calcolo Record Personali), `nestore_pasti`, `nestore_chat_messaggi`, `nestore_scheda_atleta`, più tabelle libreria programmi/schede (`migration_nestore_libreria_programmi.sql`, `migration_nestore_schede_allenamento.sql`).
  - Tutte le eliminazioni metriche usano **soft delete** (`attivo = false`) con RLS stretta per `utente_id`.
- **Timer Cross-Page (`portal/timer-dock.js`)**: gestisce Cronometro, Tabata e Timer intervalli persistendo lo stato tra le pagine del portale tramite dock flottante.
