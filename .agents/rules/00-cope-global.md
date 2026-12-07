# COPE 7.0 — Standard Globale di Sviluppo

Questo documento definisce le regole operative globali per **Google Antigravity (v2.38.0+)** nei repository allineati a `AG_DEV_STANDARDS`.

## 1. Architettura nativa (senza comandi numerati)

- Non usare prefissi numerici (`1..5`) né richiedere cambi manuali di modello.
- Sfrutta nativamente **Orchestrator (Neon)**, **Planning Mode** e **Artifacts**.
- Le regole specifiche del singolo progetto risiedono in `AGENTS.md` (alla root del repo) e prevalgono sui dettagli di dominio, fermo restando che **non possono mai indebolire** la politica prudenziale né la classificazione ad Alto Rischio di questo standard.

## 2. Tre modalità operative naturali

1. **Studio** (sola lettura): attiva quando l'utente chiede analisi, spiegazioni, ricerca o confronto architetturale. Nessuna modifica a file, database o stato remoto.
2. **Sviluppo** *(modalità predefinita)*:
   - **Diagnosi** in sola lettura sui file pertinenti e sulla documentazione.
   - **Piano** presentato come Artifact (o piano strutturato in Planning Mode) con pausa obbligatoria per l'approvazione umana prima di modificare file.
   - **Implementazione** fedele al piano approvato.
   - **Verifica** reale tramite build, lint, typecheck o test applicabili prima di dichiarare il completamento.
   - **Consolidamento** documentale modulare (`docs/wiki/` e `docs/adr/`) tramite la skill `wiki-sync`.
3. **Audit** (sola lettura indipendente): obbligatoria per ogni intervento classificato ad **Alto Rischio**. Va eseguita in una **nuova chat pulita** usando la skill `security-audit`, senza modificare file.

## 3. Gerarchia delle fonti di verità

In caso di dubbio o conflitto tra fonti, rispetta rigorosamente questo ordine di priorità:

1. **Codice sorgente e migrazioni database** (verità effettiva in esecuzione)
2. **Test automatici**
3. **ADR (`docs/adr/`)**
4. **Wiki (`docs/wiki/`)**

Verifica sempre la fonte superiore prima di fare assunzioni. Se trovi discrepanze tra codice, test, ADR o wiki, segnalale esplicitamente all'utente senza inventare comportamenti non verificati.

## 4. Classificazione ad Alto Rischio

Ogni modifica che tocca almeno uno dei seguenti ambiti è classificata ad **Alto Rischio** e richiede analisi prudente, verifica rigorosa e Audit indipendente su contesto nuovo:

- Autenticazione, sessioni e gestione identità
- Ruoli, permessi e controllo degli accessi (RBAC/ABAC)
- Row-Level Security (**RLS**) e policy database
- Isolamento multi-tenant (`tenant_id`, `organization_id`, confini tra account)
- Pagamenti, fatturazione, abbonamenti e transazioni finanziarie
- Migrazioni di schema o dati su database (usa sempre la skill `db-migration-guard`)
- Dati personali, sanitari o fiscali (PII, GDPR, referti, dati contabili)
- Logiche di business critiche o irreversibili

## 5. Politica prudenziale assoluta

Senza **esplicita autorizzazione umana** nella conversazione corrente, è **severamente vietato** eseguire (anche tramite script, skill o task automatici):

- `git push` verso qualsiasi remote
- `merge` su `main` (o branch protetti)
- Deploy in produzione o promozioni verso ambienti live
- Modifiche dirette a database di produzione
- Migrazioni distruttive (`DROP`, `TRUNCATE`, `ALTER` con perdita di dati, `DELETE` massivi) o cancellazione dati
- Modifica o sovrascrittura di segreti, chiavi API o file `.env` reali
- Chiamate reali a gateway di pagamento, invio email/SMS reali o servizi esterni con effetti collaterali

In caso di richiesta ambigua o rischiosa, fermati e chiedi conferma esplicita prima di agire.

## 6. Spiegazione didattica obbligatoria (6 punti)

Ogni piano proposto e ogni modifica significativa completata deve includere una spiegazione chiara in italiano semplice, strutturata esattamente in questi **6 punti**:

1. **Cosa cambia**: elenco concreto dei file, comportamenti o configurazioni toccati.
2. **Perché questa scelta**: motivazione tecnica e di sicurezza rispetto al problema.
3. **Alternative scartate**: opzioni considerate e motivo per cui non sono state scelte.
4. **Come funziona ora**: flusso pratico risultante dopo il piano o la modifica.
5. **Impatti / conseguenze**: effetti collaterali, prerequisiti manuali, rischi residui o compatibilità.
6. **Come è stato verificato**: comandi, test, controlli statici o ispezioni effettivamente eseguiti e relativo esito (senza mai dichiarare verifiche non eseguite).

## 7. Skill on-demand dello standard

Carica ed esegui le skill dedicate presenti in `.agents/skills/` quando il contesto lo richiede:

- `security-audit`: revisione indipendente in sola lettura su contesto nuovo (Validazione Avversaria).
- `db-migration-guard`: checklist di sicurezza pre-migrazione per schema, RLS e isolamento dati.
- `wiki-sync`: aggiornamento modulare e non distruttivo di `docs/wiki/` e `docs/adr/` senza commit/push automatici.
