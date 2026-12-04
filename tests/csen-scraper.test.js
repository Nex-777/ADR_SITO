import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { parseCsenCounters } from '../scripts/scraper_csen.js';

describe('CSEN Scraper & Step-Level Failure Alerts', () => {
    describe('parseCsenCounters (scripts/scraper_csen.js)', () => {
        it('estrae correttamente i 4 contatori residui da HTML CSEN valido (anche su piu righe)', () => {
            const sampleHtml = `
                <html><body>
                    <div class="box">Ultimo accredito Base Silver - Totale: 50 - Residuo: <b>20</b></div>
                    <div class="box">Ultimo accredito Base Gold
                        - Residuo: <b class="num">10</b></div>
                    <div class="box">Ultimo accredito Integrativa A - Residuo: <b>20</b></div>
                    <div class="box">Ultimo accredito Integrativa B - Residuo: <b>7</b></div>
                </body></html>
            `;
            expect(parseCsenCounters(sampleHtml)).toEqual({
                silver: 20,
                gold: 10,
                intA: 20,
                intB: 7
            });
        });

        it('lancia eccezione anti-zeri su HTML vuoto, pagina di login o manutenzione', () => {
            expect(() => parseCsenCounters('')).toThrow();
            expect(() => parseCsenCounters('<form><input name="affiliazionecsen"><input name="password"></form>')).toThrow(/login fallito|non trovati/i);
            expect(() => parseCsenCounters('<html><body><h1>Servizio in manutenzione</h1></body></html>')).toThrow();
        });
    });

    describe('Workflow & Alert Script (csen_sync.yml & notify_alert.sh)', () => {
        it('configura gli id degli step e passa DETAIL_MSG a notify_alert.sh', () => {
            const yml = fs.readFileSync(path.resolve(process.cwd(), '.github/workflows/csen_sync.yml'), 'utf-8');
            expect(yml).toContain('id: sync_active');
            expect(yml).toContain('id: reconciliation');
            expect(yml).toContain('id: scraper');
            expect(yml).toContain('OUTCOME_SYNC: ${{ steps.sync_active.outcome }}');
            expect(yml).toContain('OUTCOME_REC: ${{ steps.reconciliation.outcome }}');
            expect(yml).toContain('OUTCOME_SCRAPER: ${{ steps.scraper.outcome }}');
            expect(yml).toContain('"$DETAIL_MSG"');
        });

        it('supporta il 4° parametro opzionale DETAIL_MSG in scripts/notify_alert.sh', () => {
            const script = fs.readFileSync(path.resolve(process.cwd(), 'scripts/notify_alert.sh'), 'utf-8');
            expect(script).toContain('DETAIL_MSG="${4:-}"');
            expect(script).toContain('*Dettaglio:*');
            expect(script).toContain('<strong>Dettaglio:</strong>');
        });
    });
});
