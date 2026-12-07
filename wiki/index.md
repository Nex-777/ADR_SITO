> **⚠️ ARCHIVIO STORICO DEPRECATO (COPE 7.0)**  
> Questa cartella `wiki/` è conservata esclusivamente come archivio storico in sola lettura.  
> La documentazione attiva e modulare del progetto si trova in **[`docs/wiki/00-INDEX.md`](../docs/wiki/00-INDEX.md)** (con ADR in [`docs/adr/`](../docs/adr/)).

# Wiki Index - Table of Contents

Welcome to the **Adrenalina Club (ADR_SITO)** LLM Wiki. This is a persistent knowledge base documenting the architecture, workflows, and integrations of the Adrenalina Club ecosystem.

---

## 📂 Wiki Directory

### 🗺️ System Overview
*   **[Project Overview](project_overview.md)** – High-level goals, training disciplines, and technology stack of Adrenalina Club.
*   **[Database Schema](database_schema.md)** – Database tables, views (e.g. `vw_registrazioni_incomplete`), RPCs (`elimina_utente_fantasma`), states, and RLS policies on Supabase.
*   **[System Logics](logiche.md)** – Detailed rules and workflows for Member (Socio) vs Cardholder (Tesserato) interactions.

### 🎨 Frontend Architecture
*   **[Frontend Architecture](frontend_architecture.md)** – Landing page structure, styling tokens, GSAP animations, and Lenis smooth scrolling.
*   **[Registration Flow](registration_flow.md)** – Multi-step registration wizard (`portal/registrazione.html`), Italian tax code validation, municipal lookup cascade, date validation, and jsPDF document generation.
*   **[Portal Dashboard](portal_dashboard.md)** – Athlete, President, and Vice President dashboards (`portal/dashboard.html`), management grids, and incomplete registrations resolution panel.
*   **[Auth & Payments](auth_and_payments.md)** – Login processing (`portal/login.html`) and fee routing checkout (`portal/pagamento.html`).

### ⚙️ Backend & API Integrations
*   **[API Endpoints](api_endpoints.md)** – API endpoints for OTP request and verification (Vercel serverless + Supabase Edge Functions).
*   **[OTP Signature System](otp_signature_system.md)** – Secure paperless digital signature process, from generation to validation.

### 🎭 EPIKA Historical Portal
*   **[EPIKA Portal Architecture](epika_portal.md)** – Overview of the classical antiquity historical re-enactment portal (300 BC - 0 AD), including its database schema, authentication flow, and administrative tools.

### 🤖 NESTORE AI Assistant
*   **[NESTORE Portal Architecture](nestore_portal.md)** – Overview of the AI fitness, nutrition, and training assistant for active course athletes, including multimodal chat, voice speech-to-text, Cronometro, Tabata & interval timer with cross-page floating dock, and gatekeeping rules.

---

## 🛡️ Operations & Maintenance
*   **[Backup System](backup_system.md)** – Architettura del sistema di backup automatico DB (notturno) e Storage (mensile), GitHub Secrets richiesti, procedura di Disaster Recovery e comandi di ripristino.
*   **[Code Quality & KNIP](code_quality_knip.md)** – Sistema di analisi statica automatica con KNIP, report su GitHub Step Summary e notifiche intelligenti su ADR_BOT.

---

## 🪵 Changelog & History
*   **[Wiki Log](log.md)** – Append-only history of ingestion, updates, and maintenance passes on this wiki.
