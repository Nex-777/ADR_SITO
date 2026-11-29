/**
 * backup_storage.js — Backup Supabase Storage (locale differenziale o full snapshot CI)
 *
 * Uso locale differenziale:
 *   npm run backup:storage
 *
 * Uso CI Full Snapshot:
 *   node scripts/backup_storage.js --full --out ./storage_monthly_export
 */

import { createClient } from '@supabase/supabase-js';
import { config } from 'dotenv';
import fs from 'fs/promises';
import path from 'path';
import { existsSync, mkdirSync } from 'fs';
import { fileURLToPath } from 'url';

const DEFAULT_BACKUP_DIR = './local_backup/storage';
const DEFAULT_MANIFEST_PATH = './backup_storage_manifest.json';

async function loadManifest(manifestPath) {
  try {
    const raw = await fs.readFile(manifestPath, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

async function saveManifest(manifestPath, manifest) {
  await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2), 'utf-8');
}

function ensureDir(dirPath) {
  if (!existsSync(dirPath)) {
    mkdirSync(dirPath, { recursive: true });
  }
}

/**
 * Risolve in modo sicuro la destinazione su disco verificando che resti confinata
 * dentro outDir (prevenzione path traversal da nomi file esterni).
 */
export function resolveSafeDestPath(outDir, bucketName, filePath) {
  const outRoot = path.resolve(outDir);
  const bucketRoot = path.resolve(outRoot, bucketName);
  if (bucketRoot !== outRoot && !bucketRoot.startsWith(outRoot + path.sep)) {
    throw new Error('Nome bucket non sicuro rilevato (path traversal)');
  }
  const dest = path.resolve(bucketRoot, filePath);
  if (dest !== bucketRoot && !dest.startsWith(bucketRoot + path.sep)) {
    throw new Error('Percorso non sicuro rilevato (path traversal)');
  }
  return dest;
}

/**
 * Lista ricorsivamente tutti i file in un bucket/cartella con paginazione completa (offset).
 * Supabase restituisce "cartelle" come oggetti con id=null — le attraversiamo.
 */
export async function listFilesRecursive(supabaseClient, bucket, folder = '') {
  const limit = 1000;
  let offset = 0;
  const files = [];

  while (true) {
    const { data, error } = await supabaseClient.storage
      .from(bucket)
      .list(folder, { limit, offset, sortBy: { column: 'name', order: 'asc' } });

    if (error) {
      throw new Error(`Errore listing ${bucket}/${folder} (offset=${offset}): ${error.message}`);
    }

    if (!data || data.length === 0) break;

    for (const item of data) {
      if (item.id === null) {
        const subPath = folder ? `${folder}/${item.name}` : item.name;
        const subFiles = await listFilesRecursive(supabaseClient, bucket, subPath);
        files.push(...subFiles);
      } else {
        const filePath = folder ? `${folder}/${item.name}` : item.name;
        files.push({
          path: filePath,
          id: item.id,
          updated_at: item.updated_at,
          size: item.metadata?.size ?? 0,
        });
      }
    }

    if (data.length < limit) break;
    offset += limit;
  }

  return files;
}

/**
 * Scarica un file da Supabase Storage con retry automatico su errori transitori.
 */
export async function downloadWithRetry(supabaseClient, bucket, filePath, maxAttempts = 3) {
  let lastError = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const { data: blob, error } = await supabaseClient.storage
        .from(bucket)
        .download(filePath);
      if (error) throw error;
      if (!blob) throw new Error('Risposta download vuota');
      return Buffer.from(await blob.arrayBuffer());
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        await new Promise(resolve => setTimeout(resolve, 500 * attempt));
      }
    }
  }
  throw lastError;
}

function parseCliArgs(argv) {
  const isFull = argv.includes('--full');
  let outDir = isFull ? './storage_monthly_export' : DEFAULT_BACKUP_DIR;
  const outIdx = argv.indexOf('--out');
  if (outIdx !== -1 && argv[outIdx + 1]) {
    outDir = argv[outIdx + 1];
  }
  return { isFull, outDir };
}

async function main() {
  config();

  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    console.error('❌ ERRORE: SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY devono essere definiti nelle variabili d\'ambiente.');
    process.exit(1);
  }

  const { isFull, outDir } = parseCliArgs(process.argv.slice(2));
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  console.log(`🛡️  Backup Storage Supabase — Avvio (${isFull ? 'SNAPSHOT COMPLETO' : 'DIFFERENZIALE LOCALE'})`);
  console.log(`📂  Directory destinazione: ${path.resolve(outDir)}\n`);

  let totalDownloaded = 0;
  let totalSkipped = 0;
  let totalErrors = 0;
  let totalBytes = 0;
  const bucketStats = [];

  const localManifest = isFull ? {} : await loadManifest(DEFAULT_MANIFEST_PATH);

  const { data: buckets, error: bucketsError } = await supabase.storage.listBuckets();
  if (bucketsError) {
    console.error(`❌ Impossibile listare i bucket: ${bucketsError.message}`);
    process.exit(1);
  }

  if (!buckets || buckets.length === 0) {
    console.log('ℹ️  Nessun bucket trovato nel progetto Supabase.');
    if (isFull) {
      ensureDir(outDir);
      await fs.writeFile(
        path.join(outDir, 'backup_manifest.json'),
        JSON.stringify({ generated_at: new Date().toISOString(), mode: 'full', buckets: [], total_files: 0, total_bytes: 0 }, null, 2),
        'utf-8'
      );
    }
    return;
  }

  console.log(`🪣  Trovati ${buckets.length} bucket(s): ${buckets.map(b => b.name).join(', ')}\n`);

  for (const bucket of buckets) {
    console.log(`\n📦  Bucket: ${bucket.name} (${bucket.public ? 'pubblico' : 'privato'})`);
    let files = [];
    try {
      files = await listFilesRecursive(supabase, bucket.name);
    } catch (listErr) {
      totalErrors++;
      console.error(`    ❌ ${listErr.message}`);
      continue;
    }

    console.log(`    File trovati: ${files.length}`);
    let bucketFilesCount = 0;
    let bucketBytes = 0;
    let bucketErrors = 0;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const manifestKey = `${bucket.name}/${file.path}`;
      const existing = localManifest[manifestKey];

      if (!isFull && existing && existing.updated_at === file.updated_at) {
        totalSkipped++;
        continue;
      }

      try {
        const destPath = resolveSafeDestPath(outDir, bucket.name, file.path);
        ensureDir(path.dirname(destPath));

        const buffer = await downloadWithRetry(supabase, bucket.name, file.path, 3);
        await fs.writeFile(destPath, buffer);

        totalDownloaded++;
        totalBytes += buffer.length;
        bucketFilesCount++;
        bucketBytes += buffer.length;

        if (!isFull) {
          localManifest[manifestKey] = {
            updated_at: file.updated_at,
            size: file.size,
            downloaded_at: new Date().toISOString(),
            local_path: destPath,
          };
          const label = existing ? '♻️  aggiornato' : '✅ nuovo';
          console.log(`    ${label}: ${file.path} (${(buffer.length / 1024).toFixed(1)} KB)`);
        }
      } catch (err) {
        totalErrors++;
        bucketErrors++;
        if (isFull) {
          console.error(`    ❌ Errore file #${i + 1} nel bucket ${bucket.name}: ${err.message}`);
        } else {
          console.error(`    ❌ Errore scaricando ${file.path}: ${err.message}`);
        }
      }
    }

    if (isFull) {
      console.log(`📦 ${bucket.name}: ${bucketFilesCount}/${files.length} file, ${(bucketBytes / (1024 * 1024)).toFixed(2)} MB, ${bucketErrors} errori`);
    }

    bucketStats.push({
      name: bucket.name,
      public: Boolean(bucket.public),
      files_total: files.length,
      files_saved: bucketFilesCount,
      bytes: bucketBytes
    });
  }

  if (isFull) {
    ensureDir(outDir);
    const fullManifest = {
      generated_at: new Date().toISOString(),
      mode: 'full',
      buckets: bucketStats,
      total_files: totalDownloaded,
      total_bytes: totalBytes
    };
    await fs.writeFile(path.join(outDir, 'backup_manifest.json'), JSON.stringify(fullManifest, null, 2), 'utf-8');
  } else {
    await saveManifest(DEFAULT_MANIFEST_PATH, localManifest);
  }

  console.log('\n' + '─'.repeat(50));
  console.log('📊  REPORT BACKUP STORAGE');
  console.log('─'.repeat(50));
  console.log(`  ✅  File scaricati          : ${totalDownloaded} (${(totalBytes / (1024 * 1024)).toFixed(2)} MB)`);
  if (!isFull) {
    console.log(`  ⏭️   Già presenti (saltati)  : ${totalSkipped}`);
  }
  console.log(`  ❌  Errori                  : ${totalErrors}`);
  console.log(`  📂  Destinazione            : ${path.resolve(outDir)}`);
  console.log('─'.repeat(50));

  if (totalErrors > 0) {
    console.error('\n❌ Backup incompleto (fail-closed): alcuni file non sono stati scaricati o listati.');
    process.exit(1);
  } else {
    console.log('\n🎉  Backup Storage completato con successo!');
  }
}

const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isDirectRun) {
  main().catch(err => {
    console.error('❌ Errore fatale:', err.message);
    process.exit(1);
  });
}
