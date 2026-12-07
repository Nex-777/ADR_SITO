# ADR-NNNN: <Titolo breve della decisione>

- **Data**: `YYYY-MM-DD`
- **Stato**: `Proposed` | `Accepted` | `Deprecated` | `Superseded by ADR-XXXX`
- **Ambito / Rischio**: `<Standard | Alto Rischio (Auth / RLS / Multi-tenant / Pagamenti / Migrazioni / Dati sensibili)>`

## Contesto

Descrivi il problema tecnico o di business da risolvere, i vincoli esistenti e il motivo per cui è necessaria una decisione esplicita.

## Decisione

Descrivi in modo chiaro e verificabile la soluzione scelta.

## Alternative scartate

1. **<Alternativa A>**: perché è stata scartata (limiti tecnici, costi, rischi di sicurezza o manutenzione).
2. **<Alternativa B>**: perché è stata scartata.

## Conseguenze

### Positive
- `<es. Migliore isolamento dei dati per tenant tramite RLS nativa>`

### Negative / Compromessi / Rischi residui
- `<es. Richiede test dedicati sulle policy prima di ogni deploy>`

## Riferimenti (Fonti di verità superiori)

- **Codice / Moduli**: `<percorsi file rilevanti>`
- **Migrazioni DB**: `<percorsi file migrazione>`
- **Test di verifica**: `<percorsi test automatici o checklist manuale>`
