---
name: db-migration-guard
description: Checklist COPE 7.0 di sicurezza e integrità per progettare, revisionare e verificare migrazioni database, policy RLS e isolamento multi-tenant.
---

# DB Migration Guard — Checklist di Sicurezza (COPE 7.0)

Attiva questa skill prima di scrivere, modificare o approvare qualsiasi migrazione di database, modifica di schema SQL/ORM o policy di accesso ai dati.

## 1. Blocco preventivo su azioni distruttive e produzione

- **Divieto assoluto senza esplicita autorizzazione umana**:
  - Eseguire migrazioni su **database di produzione**.
  - Inserire istruzioni distruttive o potenzialmente distruttive: `DROP TABLE`, `DROP COLUMN`, `TRUNCATE`, `DELETE` senza clausola rigorosamente delimitata, `ALTER COLUMN ... TYPE` con possibile perdita o troncamento dati, rimozione di vincoli `NOT NULL`/chiavi senza piano di migrazione dati.
- Se un intervento richiede un'operazione distruttiva: **fermati**, spiega il rischio in italiano semplice, proponi un percorso sicuro (*expand-and-contract* in più fasi o backup verificato + script di rollback) e attendi autorizzazione esplicita.

## 2. Checklist Row-Level Security (RLS) e Isolamento Dati

Per ogni nuova tabella o tabella modificata (in particolare su PostgreSQL / Supabase):

1. **RLS abilitata**: verifica che `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` sia presente (o già attiva sulla tabella). Evita tabelle esposte allo schema pubblico senza RLS salvo motivazione esplicita e documentata.
2. **Policy complete ed esplicite**: controlla separatamente le operazioni `SELECT`, `INSERT`, `UPDATE`, `DELETE`:
   - `SELECT` / `DELETE`: verifica la clausola `USING (...)`.
   - `INSERT`: verifica la clausola `WITH CHECK (...)`.
   - `UPDATE`: verifica **sia** `USING (...)` **sia** `WITH CHECK (...)` per impedire che un utente sposti un record verso un altro tenant/proprietario.
3. **Isolamento multi-tenant**:
   - Ogni tabella di dominio multi-tenant deve avere un ancoraggio chiaro (`tenant_id`, `organization_id`, `user_id` o join verificabile tramite FK) e policy coerenti con i claim/sessione autenticati (`auth.uid()`, helper di appartenenza al tenant).
   - Evita policy permissive (`USING (true)`) su ruoli non privilegiati o `anon`.
4. **Dati personali, sanitari o fiscali**:
   - Applica il principio del minimo privilegio: separa eventuali colonne sensibili o limita le viste/colonne esposte ai soli ruoli autorizzati.

## 3. Checklist di Qualità Tecnica della Migrazione

- **Idempotenza e determinismo**: evita dipendenze implicite dall'ordine o dallo stato casuale dei dati; gestisci in modo esplicito eventuali valori preesistenti quando aggiungi `NOT NULL` o `UNIQUE`.
- **Retrocompatibilità (*Zero-Downtime*)**: per modifiche su sistemi già attivi, preferisci il pattern *expand-and-contract* (aggiungi nuova colonna nullable → backfill → aggiorna codice → aggiungi vincoli/rimuovi vecchia colonna in rilascio successivo).
- **Indici e performance**: aggiungi indici sulle chiavi esterne (`FK`) e sulle colonne usate frequentemente nelle policy RLS (`tenant_id`, `user_id`) per evitare full-scan e lock prolungati.
- **Piano di rollback**: documenta sempre come annullare la migrazione in sicurezza (o perché non è reversibile automaticamente).

## 4. Verifica locale obbligatoria

Prima di considerare pronta la migrazione:

1. Controlla il diff SQL/schema riga per riga confrontandolo con la gerarchia `Codice/Migrazioni > Test > ADR > Wiki`.
2. Esegui la migrazione e i test applicabili **solo in ambiente locale o staging di test** (mai produzione), verificando anche i casi negativi di RLS (utente A non legge/scrive dati di tenant B).
3. Documenta lo stato nel riepilogo didattico a 6 punti, evidenziando eventuali rischi o prerequisiti prima dell'applicazione.
