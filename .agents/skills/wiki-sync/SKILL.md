---
name: wiki-sync
description: Procedura COPE 7.0 per aggiornare in modo modulare docs/wiki/ e docs/adr/ rispettando la gerarchia delle fonti di verità e senza commit o push automatici.
---

# Wiki Sync — Consolidamento Documentale Modulare (COPE 7.0)

Attiva questa skill al termine di un intervento di **Sviluppo** (dopo il superamento di build/test) o quando viene richiesto di riallineare la documentazione tecnica allo stato reale del codice.

## Vincoli non negoziabili

- **Nessun automazione git**: **non** eseguire mai `npm run bump`, `git commit` o `git push` al termine dell'aggiornamento documentale. Lascia le modifiche nel working tree locale pronte per la revisione umana.
- **Gerarchia delle fonti di verità**: `1. Codice e migrazioni > 2. Test > 3. ADR > 4. Wiki`. Prima di scrivere nella wiki o negli ADR, verifica direttamente i file di codice, le migrazioni e i test reali. Se rilevi una discrepanza preesistente tra codice e documentazione, segnalala esplicitamente.
- **Storicizzazione non distruttiva**: aggiungi e aggiorna le informazioni integrando lo stato attuale senza cancellare lo storico delle decisioni precedenti.

## 1. Individuazione delle pagine pertinenti

1. Leggi `docs/wiki/00-INDEX.md` (se presente) per capire la mappa modulare della documentazione del progetto.
2. Individua **solo** i file in `docs/wiki/` impattati dalle modifiche effettuate (evita riscritture massive di pagine non toccate).
3. Se il progetto usa `AGENTS.md`, verifica che eventuali nuovi comandi, confini di dominio o aree ad Alto Rischio restino coerenti con la realtà del repository.

## 2. Aggiornamento di `docs/wiki/`

- Aggiorna le sezioni modificate riportando nomi reali di file, simboli, flussi, vincoli e regole di sicurezza verificati nel codice.
- Aggiorna `docs/wiki/00-INDEX.md` (data ultimo aggiornamento ed eventuali nuove pagine aggiunte).
- Mantieni uno stile modulare e leggero: ogni pagina wiki deve descrivere un dominio o componente chiaro senza duplicare intere porzioni di codice sorgente.

## 3. Gestione degli ADR (`docs/adr/`)

Crea un nuovo Architecture Decision Record (`docs/adr/NNNN-titolo-breve.md`, partendo da `templates/docs/adr/0000-template.md` o dal template locale del progetto) quando l'intervento introduce almeno uno di questi casi:

- Cambio di architettura, modello dati o confine tra servizi/moduli
- Scelta o sostituzione di librerie critiche, provider esterni o meccanismi di autenticazione/pagamenti
- Modifica rilevante a policy RLS, isolamento multi-tenant o strategia di migrazione
- Decisione con alternative significative e impatti duraturi sul progetto

Regola di storicizzazione per gli ADR:
- Non riscrivere un vecchio ADR approvato per cambiare la storia: crea un nuovo ADR con stato `Accepted` e aggiorna lo stato del precedente in `Superseded by NNNN`.

## 4. Output finale

Al termine della sincronizzazione:

1. Elenca esattamente i file aggiornati o creati in `docs/wiki/` e `docs/adr/`.
2. Segnala eventuali discrepanze residue riscontrate tra codice, test e documentazione.
3. Fornisci il riepilogo didattico in 6 punti, ricordando esplicitamente che nessun `git commit` o `git push` è stato eseguito.
