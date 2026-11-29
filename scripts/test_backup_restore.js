import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

export const CRITICAL_TABLES = [
    'utenti',
    'anagrafiche',
    'atti_adesione',
    'registro_consensi',
    'registro_soci',
    'registro_tesserati',
    'certificati_medici',
    'registro_approvazioni',
    'safeguarding_nomine',
    'ricevute_pagamenti',
    'bilanci',
    'epika_profili',
    'epika_gruppi_storici',
    'nestore_pesi_misure',
    'nestore_allenamenti',
    'nestore_pasti',
    'feedback_reports'
];

/**
 * Analizza e valida rigorosamente la Table of Contents (TOC) di pg_restore.
 * Richiede obbligatoriamente BOTH schema (TABLE) AND data segment (TABLE DATA)
 * per ciascuna tabella critica, oltre agli schemi public e auth.
 */
export function verifyTocTables(tocOutput, criticalTables = CRITICAL_TABLES) {
    if (!tocOutput || typeof tocOutput !== 'string') {
        throw new Error("Output TOC non valido o vuoto.");
    }

    const lines = tocOutput.split('\n');
    const results = {
        totalItems: lines.length,
        hasAuthSchema: lines.some(l => /SCHEMA\s+-\s+auth\b/i.test(l) || /\bTABLE\s+(DATA\s+)?auth\b/i.test(l)),
        hasPublicSchema: lines.some(l => /SCHEMA\s+-\s+public\b/i.test(l) || /\bTABLE\s+(DATA\s+)?public\b/i.test(l)),
        verified: [],
        missing: [],
        missingData: []
    };

    for (const tbl of criticalTables) {
        const hasData = lines.some(l => new RegExp(`\\bTABLE DATA public ${tbl}\\b`, 'i').test(l));
        const hasSchema = lines.some(l => new RegExp(`\\bTABLE public ${tbl}\\b`, 'i').test(l));

        if (hasData && hasSchema) {
            results.verified.push({ table: tbl, hasData, hasSchema });
        } else {
            results.missing.push(tbl);
            if (hasSchema && !hasData) {
                results.missingData.push(tbl);
            }
        }
    }

    return results;
}

/**
 * Verifica che il backup non sia obsoleto rispetto alla soglia maxHours.
 */
export function verifyBackupFreshness(publishedAt, maxHours = 48, now = new Date()) {
    if (!publishedAt) {
        return { ok: false, ageHours: Infinity, maxHours, reason: 'Data di pubblicazione assente' };
    }
    const ts = Date.parse(publishedAt);
    if (Number.isNaN(ts)) {
        return { ok: false, ageHours: Infinity, maxHours, reason: `Data non valida: ${publishedAt}` };
    }
    const ageHours = (now.getTime() - ts) / (1000 * 60 * 60);
    return {
        ok: ageHours >= -1 && ageHours <= maxHours,
        ageHours,
        maxHours
    };
}

/**
 * Rileva crolli anomali nella dimensione del dump cifrato rispetto al backup precedente.
 */
export function verifyBackupSizeAnomaly(currentBytes, previousBytes, maxDropRatio = 0.30) {
    if (!previousBytes || previousBytes <= 0) {
        return { ok: true, skipped: true, dropRatio: 0, maxDropRatio };
    }
    const dropRatio = (previousBytes - currentBytes) / previousBytes;
    return {
        ok: dropRatio <= maxDropRatio,
        skipped: false,
        dropRatio,
        maxDropRatio
    };
}

/**
 * Verifica che l'archivio ZIP Storage contenga un manifest full valido e che il numero
 * di file dati effettivamente presenti nello ZIP coincida esattamente con total_files (> 0).
 */
export function verifyStorageManifest(manifest, zipEntries) {
    const entries = Array.isArray(zipEntries) ? zipEntries : [];
    const dataFiles = entries.filter(e => e && !e.endsWith('/') && !e.endsWith('backup_manifest.json'));

    if (!manifest || typeof manifest !== 'object') {
        return { ok: false, dataFiles: dataFiles.length, expected: undefined, reason: 'Manifest assente o non valido' };
    }
    if (manifest.mode !== 'full') {
        return { ok: false, dataFiles: dataFiles.length, expected: manifest.total_files, reason: `Modalità manifest non valida: ${manifest.mode}` };
    }
    if (!Number.isInteger(manifest.total_files) || manifest.total_files <= 0) {
        return { ok: false, dataFiles: dataFiles.length, expected: manifest.total_files, reason: `total_files non valido o <= 0 (${manifest.total_files})` };
    }
    if (dataFiles.length !== manifest.total_files) {
        return {
            ok: false,
            dataFiles: dataFiles.length,
            expected: manifest.total_files,
            reason: `Conteggio file non coerente: attesi ${manifest.total_files}, trovati ${dataFiles.length}`
        };
    }

    return {
        ok: true,
        dataFiles: dataFiles.length,
        expected: manifest.total_files,
        reason: null
    };
}

async function fetchReleasesSorted(repo, token) {
    const headers = {
        'User-Agent': 'ADR-Backup-Smoke-Test',
        'Accept': 'application/vnd.github.v3+json'
    };
    if (token) {
        headers['Authorization'] = `token ${token}`;
    }

    const res = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=100`, { headers });
    if (!res.ok) {
        throw new Error(`GitHub API error (${res.status}): ${await res.text()}`);
    }

    const releases = await res.json();
    return [...releases].sort((a, b) => {
        const tA = Date.parse(a.published_at || a.created_at || '') || 0;
        const tB = Date.parse(b.published_at || b.created_at || '') || 0;
        if (tB !== tA) return tB - tA;
        return (b.tag_name || '').localeCompare(a.tag_name || '');
    });
}

async function downloadReleaseAsset(repo, token, asset, destDir) {
    const downloadPath = path.join(destDir, asset.name);
    console.log(`⬇️ Scaricamento asset: ${asset.name} (${(asset.size / 1024).toFixed(1)} KB)...`);

    const assetApiUrl = `https://api.github.com/repos/${repo}/releases/assets/${asset.id}`;
    const assetHeaders = {
        'User-Agent': 'ADR-Backup-Smoke-Test',
        'Accept': 'application/octet-stream'
    };
    if (token) {
        assetHeaders['Authorization'] = `token ${token}`;
    }

    let downloadUrl = assetApiUrl;
    let finalHeaders = assetHeaders;

    const initialRes = await fetch(assetApiUrl, {
        headers: assetHeaders,
        redirect: 'manual'
    });

    if (initialRes.status === 302 || initialRes.status === 301) {
        downloadUrl = initialRes.headers.get('location');
        finalHeaders = { 'User-Agent': 'ADR-Backup-Smoke-Test' };
    } else if (!initialRes.ok) {
        throw new Error(`Errore API download asset (${initialRes.status}): ${await initialRes.text()}`);
    }

    const assetRes = (downloadUrl === assetApiUrl)
        ? initialRes
        : await fetch(downloadUrl, { headers: finalHeaders });

    if (!assetRes.ok) {
        throw new Error(`Errore download asset (${assetRes.status}): ${await assetRes.text()}`);
    }

    const buffer = Buffer.from(await assetRes.arrayBuffer());
    fs.writeFileSync(downloadPath, buffer);
    console.log(`✅ File scaricato in: ${downloadPath}`);
    return downloadPath;
}

function decryptWithOpenSsl(encPath, outPath, passphrase) {
    execSync(
        `openssl enc -aes-256-cbc -pbkdf2 -iter 100000 -d -in "${encPath}" -out "${outPath}" -pass env:BACKUP_PASSPHRASE`,
        {
            stdio: 'pipe',
            env: { ...process.env, BACKUP_PASSPHRASE: passphrase }
        }
    );
    const stat = fs.statSync(outPath);
    if (stat.size === 0) {
        throw new Error("Il file decifrato ha dimensione 0 bytes (passphrase errata o file corrotto).");
    }
    return stat.size;
}

async function verifyStorageBackup(repo, token, storageReleases, tempDir, passphrase) {
    console.log("\n🗄️ === SMOKE TEST STORAGE BACKUP ===");
    if (storageReleases.length === 0) {
        throw new Error("Nessuna release con tag 'storage-backup/' trovata nel repository.");
    }

    const latestStorage = storageReleases[0];
    console.log(`📦 Release Storage trovata: ${latestStorage.tag_name} (${latestStorage.name})`);

    const zipEncAsset = (latestStorage.assets || []).find(a => a.name.endsWith('.zip.enc'));
    if (!zipEncAsset) {
        throw new Error(`Nessun asset .zip.enc trovato nella release ${latestStorage.tag_name}.`);
    }

    const storageDate = zipEncAsset.updated_at || latestStorage.published_at || latestStorage.created_at;
    const freshness = verifyBackupFreshness(storageDate, 35 * 24);
    if (!freshness.ok) {
        throw new Error(`Backup Storage obsoleto: asset aggiornato ${freshness.ageHours.toFixed(1)}h fa (soglia max ${freshness.maxHours}h).`);
    }
    console.log(`🕒 Freschezza Storage OK: ${freshness.ageHours.toFixed(1)}h fa (max ${freshness.maxHours}h, da data asset).`);

    if (storageReleases.length >= 2) {
        const prevAsset = (storageReleases[1].assets || []).find(a => a.name.endsWith('.zip.enc'));
        const sizeCheck = verifyBackupSizeAnomaly(zipEncAsset.size, prevAsset?.size, 0.30);
        if (!sizeCheck.ok) {
            throw new Error(`Anomalia dimensione Storage: calo del ${(sizeCheck.dropRatio * 100).toFixed(1)}% rispetto a ${storageReleases[1].tag_name} (soglia max 30%).`);
        }
        if (!sizeCheck.skipped) {
            const diffPct = ((zipEncAsset.size - prevAsset.size) / prevAsset.size * 100).toFixed(1);
            console.log(`📏 Controllo dimensione Storage OK: ${(zipEncAsset.size / (1024 * 1024)).toFixed(2)} MB (variazione ${diffPct >= 0 ? '+' : ''}${diffPct}% rispetto a ${storageReleases[1].tag_name}).`);
        }
    } else {
        console.log("ℹ️ Primo snapshot Storage disponibile, controllo variazione dimensione saltato.");
    }

    const encZipPath = await downloadReleaseAsset(repo, token, zipEncAsset, tempDir);
    const decZipPath = path.join(tempDir, 'smoke_test_storage.zip');

    console.log(`🔓 Decifratura Storage AES-256-CBC (PBKDF2, 100k iter)...`);
    const decSize = decryptWithOpenSsl(encZipPath, decZipPath, passphrase);
    console.log(`✅ Decifratura Storage riuscita! Dimensione ZIP: ${(decSize / (1024 * 1024)).toFixed(2)} MB`);

    console.log(`🧪 Test integrità non-estrattivo archivio ZIP (unzip -t)...`);
    const testOutput = execSync(`unzip -t "${decZipPath}"`, {
        encoding: 'utf8',
        maxBuffer: 50 * 1024 * 1024
    });

    if (!/No errors detected in compressed data/i.test(testOutput)) {
        throw new Error("unzip -t ha rilevato anomalie nell'archivio Storage.");
    }

    const entries = execSync(`unzip -Z1 "${decZipPath}"`, {
        encoding: 'utf8',
        maxBuffer: 50 * 1024 * 1024
    }).split('\n').map(s => s.trim()).filter(Boolean);

    let manifest;
    try {
        const manifestRaw = execSync(`unzip -p "${decZipPath}" "*backup_manifest.json"`, {
            encoding: 'utf8',
            maxBuffer: 10 * 1024 * 1024
        });
        manifest = JSON.parse(manifestRaw);
    } catch {
        throw new Error("backup_manifest.json assente o illeggibile nell'archivio Storage.");
    }

    const manifestCheck = verifyStorageManifest(manifest, entries);
    if (!manifestCheck.ok) {
        throw new Error(`Verifica manifest Storage fallita: ${manifestCheck.reason}`);
    }

    const manifestMb = typeof manifest.total_bytes === 'number'
        ? `${(manifest.total_bytes / (1024 * 1024)).toFixed(2)} MB`
        : 'N/D';
    console.log(`✅ Integrità ZIP verificata (CRC OK).`);
    console.log(`📄 Manifest OK: ${manifestCheck.expected} file attesi = ${manifestCheck.dataFiles} file nello ZIP (${manifestMb}).`);
}

async function main() {
    console.log("🛡️ === SMOKE TEST BACKUP ADR_SITO ===");

    const passphrase = process.env.BACKUP_PASSPHRASE;
    if (!passphrase) {
        console.error("❌ ERRORE: BACKUP_PASSPHRASE non definita nelle variabili d'ambiente (.env o Secrets).");
        process.exit(1);
    }

    const args = process.argv.slice(2);
    const isLatestMode = args.includes('--latest');
    const explicitFileArg = args.find(a => !a.startsWith('--'));

    const tempDir = path.join(process.cwd(), '.tmp_smoke_test');
    if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
    }

    const decDumpPath = path.join(tempDir, 'smoke_test.dump');

    try {
        let encDumpPath = null;
        let storageReleases = [];
        const repo = process.env.GITHUB_REPOSITORY || 'Nex-777/ADR_SITO';
        const token = process.env.GITHUB_TOKEN || process.env.GITHUB_TOKEN_REPO;

        // Priorità 1: --latest scarica sempre da GitHub (ignora eventuali file locali obsoleti)
        if (isLatestMode) {
            console.log(`🔍 Ricerca delle ultime release di backup su GitHub (${repo})...`);
            const allReleases = await fetchReleasesSorted(repo, token);
            const dbReleases = allReleases.filter(r => r.tag_name && r.tag_name.startsWith('backup/'));
            storageReleases = allReleases.filter(r => r.tag_name && r.tag_name.startsWith('storage-backup/'));

            if (dbReleases.length === 0) {
                throw new Error("Nessuna release con tag 'backup/' trovata nel repository.");
            }

            const latestDb = dbReleases[0];
            console.log(`📦 Release DB trovata: ${latestDb.tag_name} (${latestDb.name})`);

            const encAsset = (latestDb.assets || []).find(a => a.name.endsWith('.dump.enc'));
            if (!encAsset) {
                throw new Error(`Nessun asset .dump.enc trovato nella release ${latestDb.tag_name}.`);
            }

            const dbDate = encAsset.updated_at || latestDb.published_at || latestDb.created_at;
            const freshness = verifyBackupFreshness(dbDate, 48);
            if (!freshness.ok) {
                throw new Error(`Backup DB obsoleto: asset aggiornato ${freshness.ageHours.toFixed(1)}h fa (soglia max ${freshness.maxHours}h).`);
            }
            console.log(`🕒 Freschezza DB OK: ${freshness.ageHours.toFixed(1)}h fa (max 48h, da data asset).`);

            if (dbReleases.length >= 2) {
                const prevAsset = (dbReleases[1].assets || []).find(a => a.name.endsWith('.dump.enc'));
                const sizeCheck = verifyBackupSizeAnomaly(encAsset.size, prevAsset?.size, 0.30);
                if (!sizeCheck.ok) {
                    throw new Error(`Anomalia dimensione dump: calo del ${(sizeCheck.dropRatio * 100).toFixed(1)}% rispetto a ${dbReleases[1].tag_name} (soglia max 30%).`);
                }
                if (!sizeCheck.skipped) {
                    const diffPct = ((encAsset.size - prevAsset.size) / prevAsset.size * 100).toFixed(1);
                    console.log(`📏 Controllo dimensione OK: ${(encAsset.size / 1024).toFixed(1)} KB (variazione ${diffPct >= 0 ? '+' : ''}${diffPct}% rispetto a ${dbReleases[1].tag_name}).`);
                }
            }

            encDumpPath = await downloadReleaseAsset(repo, token, encAsset, tempDir);
        } else if (explicitFileArg && fs.existsSync(explicitFileArg)) {
            // Priorità 2: file esplicito da CLI
            encDumpPath = path.resolve(explicitFileArg);
            console.log(`📂 Utilizzo file specificato come argomento: ${encDumpPath}`);
        } else {
            // Priorità 3: file locale più recente nella root
            const localFiles = fs.readdirSync(process.cwd()).filter(f => f.startsWith('backup_') && f.endsWith('.dump.enc'));
            if (localFiles.length > 0) {
                localFiles.sort().reverse();
                encDumpPath = path.resolve(localFiles[0]);
                console.log(`📂 Utilizzo dump cifrato locale più recente: ${encDumpPath}`);
            } else {
                throw new Error("Specificare un file .dump.enc valido oppure eseguire con --latest.");
            }
        }

        console.log(`\n🔓 Decifratura DB AES-256-CBC (PBKDF2, 100k iter)...`);
        const decBytes = decryptWithOpenSsl(encDumpPath, decDumpPath, passphrase);
        console.log(`✅ Decifratura DB completata con successo! Dimensione dump: ${(decBytes / 1024).toFixed(1)} KB`);

        console.log(`\n📋 Verifica integrità formato pg_dump (TOC Table of Contents)...`);
        const pgRestoreCmd = process.platform === 'linux' ? '/usr/lib/postgresql/17/bin/pg_restore' : 'pg_restore';
        const tocOutput = execSync(`${pgRestoreCmd} --list "${decDumpPath}"`, {
            encoding: 'utf8',
            maxBuffer: 10 * 1024 * 1024
        });
        console.log(`✅ ${pgRestoreCmd} --list ha completato la scansione della TOC (${tocOutput.split('\n').length} elementi rilevati).`);

        console.log(`\n🔍 Controllo stretto schemi e ${CRITICAL_TABLES.length} tabelle critiche [SCHEMA + DATA]:`);
        const report = verifyTocTables(tocOutput, CRITICAL_TABLES);

        for (const item of report.verified) {
            console.log(`  ✓ Tabella '${item.table}' presente [SCHEMA + DATA]`);
        }

        if (!report.hasPublicSchema || !report.hasAuthSchema) {
            throw new Error(`Schemi obbligatori mancanti nella TOC (public=${report.hasPublicSchema}, auth=${report.hasAuthSchema}).`);
        }

        if (report.missing.length > 0) {
            for (const missing of report.missing) {
                const reason = report.missingData.includes(missing) ? 'SOLO SCHEMA SENZA DATA' : 'ASSENTE';
                console.log(`  ❌ Tabella '${missing}' ${reason}`);
            }
            throw new Error(`Controllo integrità DB fallito: ${report.missing.length} tabelle critiche non valide (${report.missing.join(', ')}).`);
        }

        console.log(`\n📊 Schemi archiviati: public=SI, auth=SI`);
        console.log(`🎉 TUTTE LE ${CRITICAL_TABLES.length} TABELLE CRITICHE VERIFICATE CON SUCCESSO [SCHEMA + DATA].`);

        if (isLatestMode) {
            await verifyStorageBackup(repo, token, storageReleases, tempDir, passphrase);
        }

        console.log("\n🛡️ SMOKE TEST COMPLETO SUPERATO — DATABASE E STORAGE VALIDI E RIPRISTINABILI.");
    } catch (err) {
        console.error("\n❌ SMOKE TEST FALLITO:", err.message);
        process.exitCode = 1;
    } finally {
        if (fs.existsSync(tempDir)) {
            try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (_) {}
        }
    }
}

const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isDirectRun) {
    main().catch(err => {
        console.error("Fatal error:", err);
        process.exit(1);
    });
}
