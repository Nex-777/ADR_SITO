import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
    verifyTocTables,
    verifyBackupFreshness,
    verifyBackupSizeAnomaly,
    verifyStorageManifest,
    CRITICAL_TABLES
} from '../scripts/test_backup_restore.js';
import { selectReleasesAndTagsToDelete } from '../scripts/cleanup_old_releases.js';
import { listFilesRecursive, resolveSafeDestPath } from '../scripts/backup_storage.js';

describe('🛡️ Backup Pipeline & Smoke Test Guardrails', () => {
    describe('1. TOC Parser & Table Integrity (verifyTocTables)', () => {
        it('identifica correttamente tutte le 17 tabelle critiche da un dump TOC valido [SCHEMA + DATA]', () => {
            const mockToc = `
;
; Archive created at 2026-11-29 01:00:00 UTC
;
2000; 2615 2200 SCHEMA - public postgres
2001; 2615 2201 SCHEMA - auth supabase_admin
${CRITICAL_TABLES.map((tbl, idx) => `
${3000 + idx}; 1259 ${4000 + idx} TABLE public ${tbl} postgres
${5000 + idx}; 0 ${4000 + idx} TABLE DATA public ${tbl} postgres
`).join('\n')}
`;
            const report = verifyTocTables(mockToc, CRITICAL_TABLES);
            expect(report.missing).toHaveLength(0);
            expect(report.missingData).toHaveLength(0);
            expect(report.verified).toHaveLength(CRITICAL_TABLES.length);
            expect(report.hasPublicSchema).toBe(true);
            expect(report.hasAuthSchema).toBe(true);
            expect(report.verified.every(v => v.hasData && v.hasSchema)).toBe(true);
        });

        it('rifiuta un dump con solo DDL (TABLE senza TABLE DATA)', () => {
            const schemaOnlyToc = `
2000; 2615 2200 SCHEMA - public postgres
3001; 1259 4001 TABLE public utenti postgres
`;
            const report = verifyTocTables(schemaOnlyToc, ['utenti']);
            expect(report.missing).toContain('utenti');
            expect(report.missingData).toContain('utenti');
            expect(report.verified).toHaveLength(0);
        });

        it('segnala come mancante una tabella assente dal dump', () => {
            const incompleteToc = `
2000; 2615 2200 SCHEMA - public postgres
3001; 1259 4001 TABLE public utenti postgres
5001; 0 4001 TABLE DATA public utenti postgres
`;
            const report = verifyTocTables(incompleteToc, CRITICAL_TABLES);
            expect(report.missing).toContain('feedback_reports');
            expect(report.missing).toContain('safeguarding_nomine');
            expect(report.missing).toContain('bilanci');
            expect(report.missing.length).toBe(CRITICAL_TABLES.length - 1);
        });

        it('previene falsi positivi da indici o prefissi parziali', () => {
            const falsePositiveToc = `
2000; 2615 2200 SCHEMA - public postgres
3001; 1259 4001 TABLE public nestore_pasti_extra postgres
5001; 0 4001 TABLE DATA public nestore_pasti_extra postgres
6001; 1259 5001 INDEX public idx_nestore_pasti postgres
`;
            const report = verifyTocTables(falsePositiveToc, ['nestore_pasti']);
            expect(report.missing).toContain('nestore_pasti');
            expect(report.verified).toHaveLength(0);
        });

        it('include tutte le 17 tabelle core e le ultime migrazioni (safeguarding_nomine, feedback_reports)', () => {
            expect(CRITICAL_TABLES).toHaveLength(17);
            for (const expected of [
                'utenti', 'anagrafiche', 'atti_adesione', 'registro_consensi',
                'registro_soci', 'registro_tesserati', 'certificati_medici',
                'registro_approvazioni', 'safeguarding_nomine', 'ricevute_pagamenti',
                'bilanci', 'epika_profili', 'epika_gruppi_storici',
                'nestore_pesi_misure', 'nestore_allenamenti', 'nestore_pasti',
                'feedback_reports'
            ]) {
                expect(CRITICAL_TABLES).toContain(expected);
            }
        });
    });

    describe('2. Freshness & Size Anomaly Checks', () => {
        it('verifyBackupFreshness accetta backup entro la soglia e rifiuta quelli obsoleti', () => {
            const now = new Date('2026-11-29T12:00:00Z');
            const fresh = verifyBackupFreshness('2026-11-29T01:00:00Z', 48, now);
            expect(fresh.ok).toBe(true);
            expect(fresh.ageHours).toBeCloseTo(11, 1);

            const stale = verifyBackupFreshness('2026-11-26T01:00:00Z', 48, now);
            expect(stale.ok).toBe(false);
            expect(stale.ageHours).toBeGreaterThan(48);

            const invalid = verifyBackupFreshness(null, 48, now);
            expect(invalid.ok).toBe(false);
        });

        it('verifyBackupSizeAnomaly tollera cali <= 30% e blocca cali > 30%', () => {
            const skipped = verifyBackupSizeAnomaly(900000, 0, 0.30);
            expect(skipped.ok).toBe(true);
            expect(skipped.skipped).toBe(true);

            const smallDrop = verifyBackupSizeAnomaly(850000, 950000, 0.30);
            expect(smallDrop.ok).toBe(true);

            const severeDrop = verifyBackupSizeAnomaly(600000, 950000, 0.30);
            expect(severeDrop.ok).toBe(false);
            expect(severeDrop.dropRatio).toBeGreaterThan(0.30);
        });

        it('verifyStorageManifest valida manifest full e rifiuta ZIP incompleti o solo-manifest', () => {
            const okRes = verifyStorageManifest(
                { mode: 'full', total_files: 2 },
                [
                    'storage_monthly_export/',
                    'storage_monthly_export/b/',
                    'storage_monthly_export/b/a.pdf',
                    'storage_monthly_export/b/c.pdf',
                    'storage_monthly_export/backup_manifest.json'
                ]
            );
            expect(okRes.ok).toBe(true);
            expect(okRes.dataFiles).toBe(2);

            const onlyManifest = verifyStorageManifest(
                { mode: 'full', total_files: 0 },
                ['storage_monthly_export/', 'storage_monthly_export/backup_manifest.json']
            );
            expect(onlyManifest.ok).toBe(false);

            const mismatch = verifyStorageManifest(
                { mode: 'full', total_files: 3 },
                ['storage_monthly_export/b/a.pdf', 'storage_monthly_export/b/c.pdf', 'storage_monthly_export/backup_manifest.json']
            );
            expect(mismatch.ok).toBe(false);

            const nullManifest = verifyStorageManifest(null, ['storage_monthly_export/b/a.pdf']);
            expect(nullManifest.ok).toBe(false);
        });
    });

    describe('3. Isolamento Retention & Pulizia Tag Orfani (cleanup_old_releases.js)', () => {
        it('mantiene esattamente keepCount release per prefisso, isola storage-backup/ da backup/ e rimuove i tag orfani', () => {
            const releases = [
                { id: 1, tag_name: 'backup/2026-11-29', prerelease: true, published_at: '2026-11-29T08:00:00Z' },
                { id: 2, tag_name: 'backup/2026-11-28', prerelease: true, published_at: '2026-11-28T08:00:00Z' },
                { id: 3, tag_name: 'backup/2026-11-27', prerelease: true, published_at: '2026-11-27T08:00:00Z' },
                { id: 10, tag_name: 'storage-backup/2026-11', prerelease: true, published_at: '2026-11-01T09:00:00Z' },
                { id: 11, tag_name: 'storage-backup/2026-10', prerelease: true, published_at: '2026-10-01T09:00:00Z' },
                { id: 99, tag_name: 'v1.06.44', prerelease: false, published_at: '2026-11-20T09:00:00Z' }
            ];
            const tags = [
                { name: 'backup/2026-11-29' },
                { name: 'backup/2026-11-28' },
                { name: 'backup/2026-11-27' },
                { name: 'backup/2026-09-25' }, // orfano storico
                { name: 'storage-backup/2026-11' },
                { name: 'storage-backup/2026-10' },
                { name: 'v1.06.44' }
            ];

            const resDb = selectReleasesAndTagsToDelete(releases, tags, 'backup/', 2);
            expect(resDb.keptReleases.map(r => r.tag_name)).toEqual(['backup/2026-11-29', 'backup/2026-11-28']);
            expect(resDb.releasesToDelete.map(r => r.tag_name)).toEqual(['backup/2026-11-27']);
            expect(resDb.tagsToDelete.map(t => t.name)).toEqual(['backup/2026-11-27', 'backup/2026-09-25']);
            // Garantisce che nessuna release/tag storage-backup o v1.* venga toccata
            expect(resDb.releasesToDelete.some(r => r.tag_name.startsWith('storage-backup/'))).toBe(false);
            expect(resDb.tagsToDelete.some(t => t.name.startsWith('storage-backup/') || t.name.startsWith('v1'))).toBe(false);
        });

        it('rifiuta prefissi non validi o privi di slash finale (fail-closed)', () => {
            expect(() => selectReleasesAndTagsToDelete([], [], 'backup', 60)).toThrow();
            expect(() => selectReleasesAndTagsToDelete([], [], '', 60)).toThrow();
            expect(() => selectReleasesAndTagsToDelete([], [], 'backup/', 0)).toThrow();
        });

        it('protegge i tag delle release NON prerelease e non cancella alcun tag se keptReleases è vuoto (fail-safe)', () => {
            const releases = [
                { id: 1, tag_name: 'backup/2026-11-29', prerelease: true, published_at: '2026-11-29T08:00:00Z' },
                { id: 2, tag_name: 'backup/2026-11-28', prerelease: true, published_at: '2026-11-28T08:00:00Z' },
                { id: 3, tag_name: 'backup/2026-11-01', prerelease: false, published_at: '2026-11-01T08:00:00Z' }
            ];
            const tags = [
                { name: 'backup/2026-11-29' },
                { name: 'backup/2026-11-28' },
                { name: 'backup/2026-11-01' }, // release promossa a normale: NON va cancellato
                { name: 'backup/2026-09-25' }  // orfano
            ];
            const resProtected = selectReleasesAndTagsToDelete(releases, tags, 'backup/', 1);
            expect(resProtected.releasesToDelete.map(r => r.tag_name)).toEqual(['backup/2026-11-28']);
            expect(resProtected.tagsToDelete.map(t => t.name)).toEqual(['backup/2026-11-28', 'backup/2026-09-25']);
            expect(resProtected.tagsToDelete.some(t => t.name === 'backup/2026-11-01')).toBe(false);

            // Nessuna prerelease -> fail-safe, 0 tag cancellati
            const resEmpty = selectReleasesAndTagsToDelete(
                [{ id: 3, tag_name: 'backup/2026-11-01', prerelease: false }],
                tags,
                'backup/',
                1
            );
            expect(resEmpty.keptReleases).toHaveLength(0);
            expect(resEmpty.tagsToDelete).toHaveLength(0);
        });
    });

    describe('4. Paginazione & Path Traversal Guard (backup_storage.js)', () => {
        it('resolveSafeDestPath accetta path validi e blocca tentativi di path traversal', () => {
            const safe = resolveSafeDestPath('out', 'certificati_medici', 'uid/file.pdf');
            expect(safe).toBe(path.resolve('out', 'certificati_medici', 'uid/file.pdf'));

            expect(() => resolveSafeDestPath('out', 'certificati_medici', 'uid/../../../scripts/notify_alert.sh')).toThrow();
            expect(() => resolveSafeDestPath('out', 'certificati_medici', '../x')).toThrow();
        });

        it('pagina correttamente oltre 1000 elementi tramite offset incrementale', async () => {
            const page1 = Array.from({ length: 1000 }, (_, i) => ({
                id: `id-${i}`,
                name: `file-${i}.pdf`,
                updated_at: '2026-11-01T00:00:00Z',
                metadata: { size: 1024 }
            }));
            const page2 = Array.from({ length: 150 }, (_, i) => ({
                id: `id-${1000 + i}`,
                name: `file-${1000 + i}.pdf`,
                updated_at: '2026-11-02T00:00:00Z',
                metadata: { size: 2048 }
            }));

            const listMock = vi.fn()
                .mockResolvedValueOnce({ data: page1, error: null })
                .mockResolvedValueOnce({ data: page2, error: null });

            const mockSupabase = {
                storage: {
                    from: () => ({ list: listMock })
                }
            };

            const files = await listFilesRecursive(mockSupabase, 'certificati');
            expect(listMock).toHaveBeenCalledTimes(2);
            expect(listMock).toHaveBeenNthCalledWith(1, '', expect.objectContaining({ limit: 1000, offset: 0 }));
            expect(listMock).toHaveBeenNthCalledWith(2, '', expect.objectContaining({ limit: 1000, offset: 1000 }));
            expect(files).toHaveLength(1150);
        });
    });

    describe('5. Verifiche Statiche di Sicurezza su scripts/test_backup_restore.js', () => {
        const scriptContent = fs.readFileSync(path.resolve('scripts/test_backup_restore.js'), 'utf8');

        it('NON deve utilizzare -k con interpolazione shell della passphrase', () => {
            expect(scriptContent).not.toMatch(/-k\s+["']?\$\{passphrase\}["']?/i);
            expect(scriptContent).not.toMatch(/-k\s+["']?\$BACKUP_PASSPHRASE["']?/i);
        });

        it('deve passare la passphrase in modo sicuro tramite env:BACKUP_PASSPHRASE con 100k iterazioni', () => {
            expect(scriptContent).toMatch(/-pass\s+env:BACKUP_PASSPHRASE/);
            expect(scriptContent).toMatch(/-iter\s+100000/);
        });

        it('deve usare pg_restore versione 17 su Linux e verificare lo Storage con unzip -t', () => {
            expect(scriptContent).toMatch(/\/usr\/lib\/postgresql\/17\/bin\/pg_restore/);
            expect(scriptContent).toMatch(/unzip -t/);
        });

        it('scripts/backup_storage.js usa resolveSafeDestPath e package.json definisce security:check', () => {
            const storageScript = fs.readFileSync(path.resolve('scripts/backup_storage.js'), 'utf8');
            const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
            expect(storageScript).toContain('resolveSafeDestPath');
            expect(pkg.scripts).toHaveProperty('security:check');
        });
    });

    describe('6. Verifiche Statiche sui Workflow GitHub Actions', () => {
        const backupDbYaml = fs.readFileSync(path.resolve('.github/workflows/backup_db.yml'), 'utf8');
        const smokeTestYaml = fs.readFileSync(path.resolve('.github/workflows/smoke_test_backup.yml'), 'utf8');
        const storageYaml = fs.readFileSync(path.resolve('.github/workflows/backup_storage_monthly.yml'), 'utf8');

        it('i workflow critici di backup devono avere runner con versione OS fissata (ubuntu-24.04)', () => {
            expect(backupDbYaml).toMatch(/runs-on:\s*ubuntu-24\.04/);
            expect(smokeTestYaml).toMatch(/runs-on:\s*ubuntu-24\.04/);
            expect(storageYaml).toMatch(/runs-on:\s*ubuntu-24\.04/);
        });

        it('backup_db.yml e smoke_test_backup.yml devono utilizzare la composite action setup-pg17', () => {
            expect(backupDbYaml).toMatch(/uses:\s*\.\/\.github\/actions\/setup-pg17/);
            expect(smokeTestYaml).toMatch(/uses:\s*\.\/\.github\/actions\/setup-pg17/);
        });

        it('backup_db.yml non deve interpolare secrets sensibili direttamente nel corpo run', () => {
            const runBlocks = backupDbYaml.split(/run:\s*\|/);
            for (let i = 1; i < runBlocks.length; i++) {
                const block = runBlocks[i].split(/\n\s*-\s+name:/)[0];
                expect(block).not.toContain('${{ secrets.SUPABASE_DB_URL }}');
                expect(block).not.toContain('${{ secrets.BACKUP_PASSPHRASE }}');
            }
        });

        it('tutti i workflow di release devono avere permessi espliciti e usare cleanup_old_releases.js al posto di delete-older-releases', () => {
            expect(backupDbYaml).toMatch(/permissions:\s*\n\s*contents:\s*write/);
            expect(storageYaml).toMatch(/permissions:\s*\n\s*contents:\s*write/);
            expect(smokeTestYaml).toMatch(/permissions:\s*\n\s*contents:\s*read/);

            expect(backupDbYaml).not.toContain('dev-drprasad/delete-older-releases');
            expect(storageYaml).not.toContain('dev-drprasad/delete-older-releases');
            expect(backupDbYaml).toMatch(/cleanup_old_releases\.js\s+--prefix\s+backup\/\s+--keep\s+60/);
            expect(storageYaml).toMatch(/cleanup_old_releases\.js\s+--prefix\s+storage-backup\/\s+--keep\s+12/);
        });

        it('backup_storage_monthly.yml deve usare snapshot completo --full e ripulire i file in chiaro dopo cifratura', () => {
            expect(storageYaml).toMatch(/node scripts\/backup_storage\.js --full --out \.\/storage_monthly_export/);
            expect(storageYaml).toMatch(/rm -rf \.\/storage_monthly_export/);
        });
    });
});
