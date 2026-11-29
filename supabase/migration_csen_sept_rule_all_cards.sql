-- ==============================================================================
-- Migrazione: migration_csen_sept_rule_all_cards.sql
-- Scopo:
-- 1. Estendere la regola CSEN 01/09/N - 31/12/N -> 31/12/(N+1) a TUTTE le tessere
--    (BASE, INTEGRATIVA_A, INTEGRATIVA_B) in public.calcola_scadenza_tessera_csen
-- 2. Ricalcolare data_scadenza_tessera per tutti gli iscritti con mese >= 9
--    (inclusi i 12 iscritti 01/09/2025 - 31/12/2025 -> 2026-12-31, indipendentemente
--    dalla sospensione per certificato medico)
-- 3. Ripristinare stato_tesseramento = 'ATTIVO' solo per i record marcati 'SCADUTO'
--    la cui nuova data_scadenza_tessera e' >= CURRENT_DATE
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.calcola_scadenza_tessera_csen(
    p_data_iscrizione DATE,
    p_livello_copertura VARCHAR
)
RETURNS DATE
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    v_data DATE := COALESCE(p_data_iscrizione, CURRENT_DATE);
    v_livello VARCHAR := UPPER(COALESCE(p_livello_copertura, 'BASE'));
    v_anno INTEGER;
    v_mese INTEGER;
BEGIN
    v_anno := EXTRACT(YEAR FROM v_data)::INTEGER;
    v_mese := EXTRACT(MONTH FROM v_data)::INTEGER;

    -- Regola CSEN unificata: qualsiasi tessera (Base, Integrativa A/B) fatta dal 01/09 al 31/12
    -- beneficia del periodo omaggio fino al 31/12 dell'anno successivo.
    IF v_mese >= 9 THEN
        RETURN MAKE_DATE(v_anno + 1, 12, 31);
    END IF;

    -- Dal 01/01 al 31/08: Integrativa A/B durano 365 giorni, Base scade il 31/12 dell'anno corrente.
    IF v_livello IN ('INTEGRATIVA_A', 'INTEGRATIVA_B') THEN
        RETURN (v_data + 365);
    END IF;

    RETURN MAKE_DATE(v_anno, 12, 31);
END;
$$;

-- Ricalcolo data_scadenza_tessera per tutti i tesserati iscritti tra 01/09 e 31/12
UPDATE public.registro_tesserati
SET data_scadenza_tessera = public.calcola_scadenza_tessera_csen(data_richiesta_tesseramento, livello_copertura)
WHERE data_richiesta_tesseramento IS NOT NULL
  AND EXTRACT(MONTH FROM data_richiesta_tesseramento) >= 9
  AND (
      data_scadenza_tessera IS NULL
      OR data_scadenza_tessera < public.calcola_scadenza_tessera_csen(data_richiesta_tesseramento, livello_copertura)
  );

-- Ripristina ad ATTIVO i soli record precedentemente marcati SCADUTO che ora risultano validi
-- (NON tocca i record SOSPESO per certificato medico)
UPDATE public.registro_tesserati
SET stato_tesseramento = 'ATTIVO'
WHERE stato_tesseramento = 'SCADUTO'
  AND data_scadenza_tessera IS NOT NULL
  AND data_scadenza_tessera >= CURRENT_DATE;
