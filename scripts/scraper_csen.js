import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import { pathToFileURL } from 'url';

// Configurazione da variabili d'ambiente (GitHub Secrets)
const CSEN_USER = process.env.CSEN_USER;
const CSEN_PASS = process.env.CSEN_PASS;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const MAX_RETRIES = 3;
const RETRY_DELAYS_MS = [5000, 15000];

/**
 * Estrae e valida i contatori residui delle tessere CSEN dall'HTML della pagina tesserati.
 * Solleva un errore se la pagina non contiene i marcatori attesi (es. login fallito o manutenzione),
 * evitando sovrascritture silenziose a 0 su public.csen_status.
 */
export function parseCsenCounters(htmlContent) {
    if (!htmlContent || typeof htmlContent !== 'string') {
        throw new Error('Contenuto HTML CSEN vuoto o non valido.');
    }

    const hasExpectedMarkers = /Ultimo accredito\s+(Base Silver|Base Gold|Integrativa A|Integrativa B)/i.test(htmlContent);
    if (!hasExpectedMarkers) {
        throw new Error("Pagina CSEN non valida o login fallito: contatori 'Ultimo accredito' non trovati.");
    }

    const extractResiduo = (html, type) => {
        const regex = new RegExp(`Ultimo accredito ${type}[\\s\\S]*?Residuo:\\s*<b[^>]*>(\\d+)<\\/b>`, 'i');
        const match = html.match(regex);
        return match ? parseInt(match[1], 10) : 0;
    };

    return {
        silver: extractResiduo(htmlContent, 'Base Silver'),
        gold: extractResiduo(htmlContent, 'Base Gold'),
        intA: extractResiduo(htmlContent, 'Integrativa A'),
        intB: extractResiduo(htmlContent, 'Integrativa B')
    };
}

async function runSingleScrapeAttempt(attemptIndex) {
    const browser = await chromium.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
    });
    const context = await browser.newContext({
        actionTimeout: 20000,
        navigationTimeout: 30000
    });
    const page = await context.newPage();

    page.on('dialog', async dialog => {
        try { await dialog.accept(); } catch (_) { }
    });

    try {
        console.log(`[Tentativo ${attemptIndex}/${MAX_RETRIES}] 1. Navigazione alla pagina di login...`);
        await page.goto('https://www.conceptstudio.it/website/csenascolipiceno/', {
            waitUntil: 'domcontentloaded',
            timeout: 30000
        });

        console.log(`[Tentativo ${attemptIndex}/${MAX_RETRIES}] 2. Inserimento credenziali...`);
        await page.waitForSelector('input[name="affiliazionecsen"]', { timeout: 20000 });
        await page.fill('input[name="affiliazionecsen"]', CSEN_USER);
        await page.fill('input[name="password"]', CSEN_PASS);

        await Promise.all([
            page.waitForLoadState('domcontentloaded', { timeout: 25000 }).catch(() => { }),
            page.click('input[type="submit"]')
        ]);
        await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => { });

        console.log(`[Tentativo ${attemptIndex}/${MAX_RETRIES}] 3. Accesso alla pagina tesserati...`);
        await page.goto('https://www.conceptstudio.it/website/csenascolipiceno/tesserati.asp?what=show', {
            waitUntil: 'domcontentloaded',
            timeout: 30000
        });
        await page.waitForTimeout(2000);

        console.log(`[Tentativo ${attemptIndex}/${MAX_RETRIES}] 4. Estrazione dati tessere...`);
        const htmlContent = await page.content();
        return parseCsenCounters(htmlContent);
    } catch (err) {
        if (attemptIndex === MAX_RETRIES) {
            try {
                await page.screenshot({ path: 'csen_error_scraper.png', fullPage: true });
                const errHtml = await page.content();
                fs.writeFileSync('csen_page_source.html', errHtml, 'utf-8');
                console.log('📸 Artifact diagnostici salvati: csen_error_scraper.png, csen_page_source.html');
            } catch (captureErr) {
                console.warn('⚠️ Impossibile salvare screenshot/HTML di errore:', captureErr.message);
            }
        }
        throw err;
    } finally {
        await browser.close();
    }
}

async function scrapeCsen() {
    console.log("Avvio scraper CSEN...");

    if (!CSEN_USER || !CSEN_PASS || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
        console.error("ERRORE: Variabili d'ambiente mancanti. Verifica i Secrets su GitHub.");
        process.exit(1);
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    let counters = null;
    let lastError = null;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        try {
            counters = await runSingleScrapeAttempt(attempt);
            break;
        } catch (err) {
            lastError = err;
            console.error(`❌ Tentativo ${attempt}/${MAX_RETRIES} fallito:`, err.message);
            if (attempt < MAX_RETRIES) {
                const waitMs = RETRY_DELAYS_MS[attempt - 1] || 10000;
                console.log(`⏳ Attesa ${waitMs / 1000}s prima del prossimo tentativo...`);
                await new Promise(r => setTimeout(r, waitMs));
            }
        }
    }

    if (!counters) {
        console.error("❌ Scraping CSEN fallito definitivamente dopo tutti i tentativi:", lastError);
        process.exit(1);
    }

    const { silver, gold, intA, intB } = counters;
    console.log(`Risultati: Silver=${silver}, Gold=${gold}, IntA=${intA}, IntB=${intB}`);

    console.log("5. Salvataggio su Supabase...");
    const { error } = await supabase
        .from('csen_status')
        .update({
            base_silver: silver,
            base_gold: gold,
            integrativa_a: intA,
            integrativa_b: intB,
            last_updated: new Date().toISOString()
        })
        .eq('id', 1);

    if (error) {
        console.error("❌ Errore salvataggio su Supabase:", error);
        process.exit(1);
    }

    console.log("✅ Scraping completato con successo!");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    scrapeCsen();
}
