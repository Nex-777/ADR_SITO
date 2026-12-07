---
name: security-audit
description: Procedura COPE 7.0 per eseguire un Audit indipendente di sicurezza e robustezza in sola lettura su una nuova chat pulita per interventi ad Alto Rischio.
---

# Security Audit — Revisione Indipendente (COPE 7.0)

Questa skill guida la modalità **Audit** prevista dallo standard COPE 7.0. Va eseguita idealmente in una **nuova chat pulita** per evitare bias di conferma rispetto alla sessione di sviluppo.

## Regola ferrea: sola lettura

- **Non modificare, creare o eliminare alcun file** del progetto.
- **Non eseguire** `git commit`, `git push`, migrazioni database, chiamate a servizi esterni reali o comandi con effetti collaterali.
- Puoi eseguire esclusivamente letture di file e comandi di sola verifica/ispezione statica (es. `git diff`, `git status`, script di lint/check di sola lettura se presenti nel repo).

## 1. Raccolta del perimetro

1. Leggi `AGENTS.md` (se presente) per conoscere il contesto di dominio e i comandi di check del progetto.
2. Verifica le modifiche oggetto di audit (`git diff`, `git status`, file interessati, eventuali migrazioni e test associati) rispettando la gerarchia delle fonti di verità: **Codice/Migrazioni > Test > ADR > Wiki**.
3. Identifica le aree ad **Alto Rischio** toccate:
   - Autenticazione e gestione sessioni
   - Ruoli, permessi e controlli autorizzativi (RBAC/ABAC)
   - Row-Level Security (**RLS**) e policy SQL
   - Isolamento multi-tenant (`tenant_id`, `organization_id`, `user_id`)
   - Pagamenti, webhook firmati, idempotenza finanziaria
   - Migrazioni DB e gestione dati personali, sanitari o fiscali
   - Logiche di business critiche

## 2. Validazione Avversaria

Per ogni potenziale vulnerabilità o difetto logico individuato, applica questi tre filtri obbligatori prima di riportarlo:

1. **Tentativo di confutazione a monte**: controlla se esiste già una mitigazione efficace prima del punto esaminato (es. middleware/proxy server-side, validazione schema Zod, guardie `requireAuth`/`requireAdmin`, policy RLS attive su tabella, vincoli DB).
2. **Requisito di riproducibilità**: classifica come **vulnerabilità confermata** *solo* i casi in cui riesci a ricostruire un vettore di attacco o scenario di guasto concreto e dimostrabile sui file letti.
3. **Zero allucinazioni**: se mancano elementi certi (es. configurazione esterna non presente nel repo o comportamento di un servizio terzo non verificabile), classifica la voce come **Da verificare** indicando esattamente cosa controllare.

## 3. Checklist minima di controllo

- **Autorizzazione server-side**: ogni endpoint, Server Action o RPC verifica identità, ruolo e proprietà della risorsa lato server (mai fidarsi di parametri client).
- **Multi-tenant & RLS**: nessuna query admin/service-role bypassa i confini del tenant senza filtro esplicito e giustificato; `WITH CHECK` coerente con `USING` nelle policy RLS.
- **Validazione & injection**: input validati e tipizzati; nessuna interpolazione SQL/shell non sanitizzata; nessun segreto o token esposto al client o nei log.
- **Integrità dei dati**: operazioni critiche atomiche (transazioni), gestione errori senza fail-open, assenza di race condition evidenti su pagamenti/quote/stati.
- **Copertura test**: i casi negativi (accesso negato, tenant errato, payload malformato) sono coperti da test o segnalati come mancanti.

## 4. Formato obbligatorio del report di Audit

Presenta il risultato in italiano chiaro con queste sezioni:

1. **Perimetro analizzato e verdetto sintetico** (`Approvato` / `Approvato con riserve` / `Bloccato`).
2. **Vulnerabilità confermate** (ordinate per severità: *Critica / Alta / Media / Bassa*, con file, righe, vettore riproducibile e impatto).
3. **Punti da verificare** (elementi privi di prova certa nel codice letto e come verificarli).
4. **Piano correttivo atomico** (passi ordinati e minimi per risolvere i problemi, senza applicarli).
5. **Test manuali e automatici consigliati** per validare la correzione.
6. **Spiegazione didattica in 6 punti** (Cosa cambia / Perché questa scelta / Alternative scartate / Come funziona ora / Impatti-conseguenze / Come è stato verificato).
