# Backup System — ADR_SITO

Documentazione del sistema di backup automatico per il progetto Adrenalina Club, comprensivo di EPIKA e NESTORE.

---

## 1. Panoramica Architetturale

Il sistema di backup si articola su **due layer distinti**:

| Layer | Cosa copre | Frequenza | Formato | Retention |
|:---|:---|:---:|:---:|:---:|
| **Database** | Schema `public` intero (Core + EPIKA + NESTORE) + Schema `auth` | Ogni notte `01:00 UTC` (`02:00` IT CET / `03:00` IT CEST) | `.dump.enc` AES-256 | 60 giorni |
| **Storage** | Snapshot Completo di tutti i bucket (PDF certificati medici, ricevute, documenti + `backup_manifest.json`) | 1° di ogni mese | `.zip.enc` AES-256 | 12 mesi (~300 MB/mese) |
| **Storage locale** | Stessi file (download differenziale sul PC) | On-demand manuale | File raw | Illimitata |

> **Nota importante**: I database di Adrenalina Core, EPIKA e NESTORE NON sono istanze separate. Risiedono tutti nello stesso schema `public` della stessa istanza PostgreSQL Supabase. Un singolo `pg_dump` cattura l'intero ecosistema in modo atomico.

---

## 2. Database Backup — Workflow Notturno

**File**: [`.github/workflows/backup_db.yml`](../.github/workflows/backup_db.yml)

### 2.1 Trigger
- **Automatico**: ogni notte alle `01:00 UTC` (`02:00` ora italiana CET in inverno / `03:00` CEST in estate), dopo il CSEN sync
- **Manuale**: Actions → `🛡️ Backup Database Notturno` → `Run workflow`

### 2.2 Flusso di esecuzione
```
1. ubuntu-24.04 runner
2. Composite Action ./.github/actions/setup-pg17 (postgresql-client-17)
3. pg_dump su Session Pooler Supabase (porta 5432, SUPABASE_DB_URL in env:)
   → backup_YYYY-MM-DD.dump (formato custom, compresso)
4. openssl enc -aes-256-cbc -pbkdf2 -iter 100000
   → backup_YYYY-MM-DD.dump.enc (cifrato con BACKUP_PASSPHRASE)
5. Elimina dump in chiaro dalla memoria del runner
6. Crea GitHub Release: tag backup/YYYY-MM-DD
7. Allega .dump.enc come release asset
8. cleanup_old_releases.js --prefix backup/ --keep 60
   (elimina release + tag Git orfani > 60; protegge i tag di tutte le release esistenti e non cancella tag se non c'è alcuna prerelease da mantenere)
```

### 2.3 GitHub Secrets richiesti
| Secret | Descrizione |
|:---|:---|
| `SUPABASE_DB_URL` | Connection string Session Pooler (porta 5432): `postgresql://postgres.[ref]:[pwd]@aws-0-[region].pooler.supabase.com:5432/postgres` |
| `BACKUP_PASSPHRASE` | Passphrase AES-256 per la cifratura (min 32 caratteri) |

> ⚠️ **CRITICO**: Se perdi `BACKUP_PASSPHRASE`, i backup esistenti sono matematicamente irrecuperabili. Conserva la passphrase offline su carta o in un password manager fisico separato dal PC.

### 2.4 Dove trovare i backup
GitHub → Repo `ADR_SITO` → **Releases** → Filtra per tag `backup/`

---

## 3. Storage Backup — Workflow Mensile

**File**: [`.github/workflows/backup_storage_monthly.yml`](../.github/workflows/backup_storage_monthly.yml)

### 3.1 Trigger
- **Automatico**: il 1° di ogni mese alle `02:00 UTC`
- **Manuale**: Actions → `🗄️ Backup Storage Mensile` → `Run workflow`

### 3.2 Flusso di esecuzione
```
1. ubuntu-24.04 runner + Node.js 22
2. npm ci
3. scripts/backup_storage.js --full --out ./storage_monthly_export
   (paginazione offset illimitata, 3 retry, fail-closed, protezione path traversal,
    log solo con totali per bucket senza PII/nomi file, genera backup_manifest.json)
4. Crea storage_backup_YYYY-MM.zip
5. Cifra con AES-256-CBC → storage_backup_YYYY-MM.zip.enc
6. Elimina immediatamente ZIP e directory in chiaro ./storage_monthly_export
7. GitHub Release: tag storage-backup/YYYY-MM (Snapshot Completo Autosufficiente)
8. cleanup_old_releases.js --prefix storage-backup/ --keep 12
   (protegge tutti i tag di release esistenti; fail-safe se nessuna prerelease è presente)
```
> **Dato reale di riferimento**: il primo snapshot completo (`29/11/2026`) ha archiviato **845 file (~300 MB / 288.25 MB cifrati)** in ~16 minuti (timeout job 60 minuti). Con retention 12 mesi l'occupazione stimata su GitHub Releases è ~12 × 300 MB (~3.6 GB).

### 3.3 GitHub Secrets richiesti
| Secret | Descrizione |
|:---|:---|
| `SUPABASE_URL` | URL API Supabase (già esistente) |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key (già esistente) |
| `BACKUP_PASSPHRASE` | Stessa usata per il backup DB |

---

## 4. Storage Backup — Script Locale On-Demand

**File**: [`scripts/backup_storage.js`](../scripts/backup_storage.js)

### 4.1 Utilizzo
```bash
npm run backup:storage
```

### 4.2 Prerequisiti
- File `.env` con `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`

### 4.3 Comportamento
- Primo avvio: scarica **tutti** i file presenti nei bucket
- Avvii successivi: scarica solo file **nuovi o modificati** (backup differenziale)
- I file vengono salvati in `./local_backup/storage/[bucket]/[path]`
- Il manifest `backup_storage_manifest.json` tiene traccia di ciò che è già stato scaricato
- Entrambi `local_backup/` e `backup_storage_manifest.json` sono in `.gitignore` — non vengono mai committati

---

## 5. Procedura di Ripristino Database (Disaster Recovery)

In caso di perdita totale o corruzione del database:

### 5.1 Prerequisiti locali
```bash
# Su Ubuntu/Debian (PostgreSQL 17 PGDG repository):
sudo apt-get install postgresql-client-17 openssl

# Su macOS (Homebrew):
brew install postgresql@17 openssl
```

### 5.2 Step di ripristino
```bash
# 1. Scarica il file .dump.enc dall'ultima GitHub Release backup/YYYY-MM-DD
#    (GitHub → Repo → Releases → filtra per tag backup/)

# 2. Decifra il dump:
openssl enc -aes-256-cbc -pbkdf2 -iter 100000 -d \
  -in backup_2026-09-24.dump.enc \
  -out backup_2026-09-24.dump \
  -pass pass:"LA_TUA_BACKUP_PASSPHRASE"

# 3. Verifica che il dump sia valido:
pg_restore --list backup_2026-09-24.dump | head -30

# 4. Ripristina sul nuovo progetto Supabase:
#    (usa la Session Pooler connection string del NUOVO progetto)
pg_restore \
  --no-owner \
  --no-privileges \
  --schema=public \
  -d "postgresql://postgres.[new-ref]:[new-pwd]@aws-0-[region].pooler.supabase.com:5432/postgres" \
  backup_2026-09-24.dump

# 5. Ripristina anche auth (utenti autenticati):
pg_restore \
  --no-owner \
  --no-privileges \
  --schema=auth \
  -d "postgresql://postgres.[new-ref]:[new-pwd]@aws-0-[region].pooler.supabase.com:5432/postgres" \
  backup_2026-09-24.dump

# 6. Pulisci i file locali temporanei:
rm -f backup_2026-09-24.dump
```

### 5.3 Ripristino file Storage
```bash
# 1. Scarica storage_backup_YYYY-MM.zip.enc dalla GitHub Release storage-backup/YYYY-MM
# 2. Decifra:
openssl enc -aes-256-cbc -pbkdf2 -iter 100000 -d \
  -in storage_backup_2026-09.zip.enc \
  -out storage_backup_2026-09.zip \
  -pass pass:"LA_TUA_BACKUP_PASSPHRASE"

# 3. Estrai e ri-carica manualmente i file nel nuovo bucket Storage Supabase
unzip storage_backup_2026-09.zip
```

---

## 6. GitHub Releases — Struttura dei Tag

| Tipo | Pattern tag | Esempio |
|:---|:---|:---|
| Backup DB giornaliero | `backup/YYYY-MM-DD` | `backup/2026-09-24` |
| Backup Storage mensile | `storage-backup/YYYY-MM` | `storage-backup/2026-09` |

Tutti i backup sono creati come **pre-release** (non interferiscono con le release di codice).

---

## 7. Sicurezza e GDPR

Il sistema è conforme alle direttive [SECURITY.md](../SECURITY.md) e al GDPR (Art. 6 & 9):

- ✅ **Crittografia AES-256-CBC** con PBKDF2 (100.000 iterazioni) — standard NIST/FIPS
- ✅ **Nessun dato in chiaro** su GitHub — il dump viene eliminato dal runner immediatamente dopo la cifratura
- ✅ **Secrets esclusivamente in GitHub Secrets** — mai nel codice sorgente
- ✅ **Repository privato** — i release assets non sono accessibili pubblicamente
- ✅ **Backup locale escluso da git** — `local_backup/` e manifest in `.gitignore`

---

## 8. Smoke Test & Validazione Integrità (Disaster Recovery Drill)

**File script**: [`scripts/test_backup_restore.js`](../scripts/test_backup_restore.js)  
**File workflow**: [`.github/workflows/smoke_test_backup.yml`](../.github/workflows/smoke_test_backup.yml)

Per evitare che i backup rimangano solo un'illusione non verificata, il sistema include una suite di Smoke Test:

### 8.1 Esecuzione Locale On-Demand
```bash
# Test su un file specifico scaricato:
npm run test:backup path/to/backup_2026-09-24.dump.enc

# Oppure test automatico scaricando l'ultima Release da GitHub:
npm run test:backup -- --latest
```

### 8.2 Validazioni Eseguite dallo Script
1. **Freshness & Size Anomaly (modalità `--latest`)**: calcola la freschezza dalla **data dell'asset** (`asset.updated_at`, con fallback su release): verifica `<= 48h` per il DB e un eventuale calo di dimensione `<= 30%` rispetto alla release immediatamente precedente.
2. Decifra il file `.dump.enc` in directory temporanea `.tmp_smoke_test/` con OpenSSL (`-pass env:BACKUP_PASSPHRASE` e `-iter 100000`).
3. Esegue `pg_restore --list` sul dump per ispezionare il catalogo TOC (Table of Contents) tramite [`verifyTocTables`](../scripts/test_backup_restore.js).
4. Verifica obbligatoriamente entrambi gli schemi `public` e `auth`, e controlla in modo stretto (`TABLE` + `TABLE DATA`) tutte le **17 tabelle critiche**:
   - `utenti`, `anagrafiche`, `atti_adesione`, `registro_consensi`
   - `registro_soci`, `registro_tesserati`, `certificati_medici`
   - `registro_approvazioni`, `safeguarding_nomine`
   - `ricevute_pagamenti`, `bilanci`
   - `epika_profili`, `epika_gruppi_storici`
   - `nestore_pesi_misure`, `nestore_allenamenti`, `nestore_pasti`
   - `feedback_reports`
5. **Smoke Test Storage Automatico (`--latest`)**: verifica freschezza sulla **data dell'asset** (`<= 35 giorni`) e calo di dimensione (`<= 30%` se presente uno snapshot precedente); decifra `.zip.enc` scrivendo temporaneamente lo ZIP in `.tmp_smoke_test/` sul runner effimero per eseguire `unzip -t` (integrità CRC), `unzip -Z1` e `unzip -p "*backup_manifest.json"` — **nessun singolo file viene estratto** su disco — verificando tramite `verifyStorageManifest` che `mode === 'full'` e `total_files > 0` coincida esattamente con il numero di file nello ZIP.
6. Rimuove immediatamente l'intera directory temporanea `.tmp_smoke_test/` nel blocco `finally` al termine della verifica.

### 8.3 Smoke Test Settimanale Automatico
Ogni domenica alle `04:00 UTC` (`06:00 IT`), GitHub Actions scarica l'ultima release e valida la consistenza del catalogo. In caso di esito negativo o dump non leggibile, parte un'allerta immediata su Telegram ed Email.

### 8.4 Regola di Estensione Architetturale
> [!IMPORTANT]
> **Nuove Tabelle nel Database**: Qualora venga aggiunta una nuova entità o tabella essenziale per il funzionamento del portale (es. nuove migrazioni in `supabase/`), lo sviluppatore o l'agente AI ha l'obbligo di inserire il nome della tabella nell'array `CRITICAL_TABLES` di [`scripts/test_backup_restore.js`](../scripts/test_backup_restore.js) e aggiornare la presente lista. Il test di guardia in `tests/backup-pipeline.test.js` verificherà staticamente la coerenza del parser.

---

## 9. Sistema di Allerta Guasti su Telegram ed Email

**File script**: [`scripts/notify_alert.sh`](../scripts/notify_alert.sh)

Tutti i workflow critici (`backup_db.yml`, `csen_sync.yml`, `backup_storage_monthly.yml`, `smoke_test_backup.yml`) implementano lo step terminale `if: failure()`.

### 9.1 Canali di Notifica
1. **Push Telegram**: Notifica istantanea su smartphone inviata al bot admin con link diretto al run GitHub Actions e identificativo del workflow fallito.
2. **Email Resend**: Email HTML inviata all'indirizzo dell'amministratore/presidente per tracciabilità formale.

### 9.2 Secrets Richiesti per le Allerte
| Secret | Descrizione |
|:---|:---|
| `TELEGRAM_BOT_TOKEN` | Token del bot Telegram creato tramite @BotFather |
| `TELEGRAM_CHAT_ID` | ID della chat o del gruppo Telegram ricevente |
| `ALERT_EMAIL_TO` | Email di destinazione per le notifiche di errore |
| `RESEND_API_KEY` | Chiave API Resend (già configurata per il portale) |

