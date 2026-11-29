/**
 * cleanup_old_releases.js — Pulizia nativa delle GitHub Releases e dei relativi Git Tag orfani.
 * Zero dipendenze esterne (solo moduli nativi Node 22) per girare anche senza npm ci.
 *
 * Uso: node scripts/cleanup_old_releases.js --prefix backup/ --keep 60
 */

import path from 'path';
import { fileURLToPath } from 'url';

/**
 * Seleziona in modo puro e deterministico le release e i tag da eliminare.
 * Garantisce isolamento assoluto per prefisso (es. `backup/` non tocca mai `storage-backup/`).
 */
export function selectReleasesAndTagsToDelete(releases, tags, prefix, keepCount) {
    if (!prefix || typeof prefix !== 'string' || !prefix.endsWith('/')) {
        throw new Error(`Prefisso non valido ("${prefix}"): deve essere una stringa non vuota terminante con "/".`);
    }
    if (!Number.isInteger(keepCount) || keepCount < 1) {
        throw new Error(`keepCount non valido (${keepCount}): deve essere un intero >= 1.`);
    }

    const matchingAll = (releases || [])
        .filter(r => r && typeof r.tag_name === 'string' && r.tag_name.startsWith(prefix));

    const matchingReleases = matchingAll
        .filter(r => r.prerelease === true)
        .sort((a, b) => {
            const timeA = Date.parse(a.published_at || a.created_at || '') || 0;
            const timeB = Date.parse(b.published_at || b.created_at || '') || 0;
            if (timeB !== timeA) return timeB - timeA;
            return b.tag_name.localeCompare(a.tag_name);
        });

    const keptReleases = matchingReleases.slice(0, keepCount);
    const releasesToDelete = matchingReleases.slice(keepCount);

    // Protegge i tag di TUTTE le release esistenti con quel prefisso (inclusi non-prerelease/draft)
    const deleteIds = new Set(releasesToDelete.map(r => r.id));
    const protectedTagNames = new Set(
        matchingAll.filter(r => !deleteIds.has(r.id)).map(r => r.tag_name)
    );

    // Fail-safe: se non risulta nessuna release prerelease da mantenere, non cancellare alcun tag
    const tagsToDelete = keptReleases.length === 0
        ? []
        : (tags || []).filter(
            t => t && typeof t.name === 'string' && t.name.startsWith(prefix) && !protectedTagNames.has(t.name)
        );

    return {
        keptReleases,
        releasesToDelete,
        tagsToDelete
    };
}

async function fetchAllPaginated(baseUrl, headers) {
    const items = [];
    let page = 1;
    while (true) {
        const sep = baseUrl.includes('?') ? '&' : '?';
        const res = await fetch(`${baseUrl}${sep}per_page=100&page=${page}`, { headers });
        if (!res.ok) {
            throw new Error(`GitHub API GET ${baseUrl} fallita (${res.status}): ${await res.text()}`);
        }
        const batch = await res.json();
        if (!Array.isArray(batch) || batch.length === 0) break;
        items.push(...batch);
        if (batch.length < 100) break;
        page++;
    }
    return items;
}

function parseArgs(argv) {
    let prefix = null;
    let keep = null;
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === '--prefix' && argv[i + 1]) {
            prefix = argv[++i];
        } else if (argv[i] === '--keep' && argv[i + 1]) {
            keep = Number.parseInt(argv[++i], 10);
        }
    }
    return { prefix, keep };
}

async function main() {
    const { prefix, keep } = parseArgs(process.argv.slice(2));
    if (!prefix || !prefix.endsWith('/') || !Number.isInteger(keep) || keep < 1) {
        console.error('Uso: node scripts/cleanup_old_releases.js --prefix <prefix/> --keep <N>');
        process.exit(1);
    }

    const token = process.env.GITHUB_TOKEN || process.env.GITHUB_TOKEN_REPO;
    if (!token) {
        console.error('❌ ERRORE: GITHUB_TOKEN o GITHUB_TOKEN_REPO non definito.');
        process.exit(1);
    }

    const repo = process.env.GITHUB_REPOSITORY || 'Nex-777/ADR_SITO';
    const headers = {
        'User-Agent': 'ADR-Backup-Cleanup',
        'Accept': 'application/vnd.github.v3+json',
        'Authorization': `token ${token}`
    };

    console.log(`🧹 Avvio pulizia release e tag orfani su ${repo} (prefix="${prefix}", keep=${keep})...`);

    const [releases, tags] = await Promise.all([
        fetchAllPaginated(`https://api.github.com/repos/${repo}/releases`, headers),
        fetchAllPaginated(`https://api.github.com/repos/${repo}/tags`, headers)
    ]);

    const { keptReleases, releasesToDelete, tagsToDelete } = selectReleasesAndTagsToDelete(releases, tags, prefix, keep);

    if (keptReleases.length === 0) {
        console.warn(`⚠️ Attenzione: nessuna prerelease trovata per prefix="${prefix}". Pulizia tag saltata per sicurezza (fail-safe).`);
    }
    console.log(`📊 Stato: ${keptReleases.length} release mantenute | ${releasesToDelete.length} release da eliminare | ${tagsToDelete.length} tag da eliminare.`);

    let deletedReleases = 0;
    for (const rel of releasesToDelete) {
        const res = await fetch(`https://api.github.com/repos/${repo}/releases/${rel.id}`, {
            method: 'DELETE',
            headers
        });
        if (res.ok || res.status === 404) {
            deletedReleases++;
            console.log(`  🗑️ Release eliminata: ${rel.tag_name} (id=${rel.id})`);
        } else {
            throw new Error(`Errore eliminazione release ${rel.tag_name} (${res.status}): ${await res.text()}`);
        }
    }

    let deletedTags = 0;
    for (const tag of tagsToDelete) {
        const encodedRef = tag.name.split('/').map(encodeURIComponent).join('/');
        const res = await fetch(`https://api.github.com/repos/${repo}/git/refs/tags/${encodedRef}`, {
            method: 'DELETE',
            headers
        });
        if (res.ok || res.status === 404 || res.status === 422) {
            deletedTags++;
            console.log(`  🏷️ Tag eliminato: ${tag.name}`);
        } else {
            throw new Error(`Errore eliminazione tag ${tag.name} (${res.status}): ${await res.text()}`);
        }
    }

    console.log(`✅ Pulizia completata: ${deletedReleases} release rimosse, ${deletedTags} tag rimossi.`);
}

const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isDirectRun) {
    main().catch(err => {
        console.error('❌ Errore fatale cleanup:', err.message);
        process.exit(1);
    });
}
