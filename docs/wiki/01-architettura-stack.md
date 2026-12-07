# 01 — Architettura, Stack Tecnologico e Frontend

> **Fonti di verità verificate**: `package.json`, `vercel.json`, `index.html`, `input.css`, `tailwind.config.js`, `postcss.config.js`, `scripts/bump-version.js`.

---

## 1. Stack Tecnologico Reale

| Livello | Tecnologia | Dettaglio verificato nel codice |
| :--- | :--- | :--- |
| **Runtime** | Node.js `22.x` (`"type": "module"`) | Configurato in `package.json` |
| **Hosting & Routing** | Vercel | Sito statico + 12 Serverless Functions in `api/` + cron `vercel.json` |
| **Frontend** | HTML5, Vanilla JS (`portal/*.js`) | Nessun framework SPA/SSR; moduli dedicati per portale |
| **Styling** | Tailwind CSS v4 (`@tailwindcss/cli` + `postcss`) | Compilazione locale `input.css` -> `output.css` (non CDN) |
| **Database / Auth / Storage** | Supabase | PostgreSQL con RLS, Supabase Auth JWT, Storage privati + Edge Function (`supabase/functions/otp/index.ts`) |
| **Pagamenti** | Stripe (`stripe`) | Checkout Session, Subscription e Webhook firmato |
| **AI & OCR** | `@mistralai/mistralai`, Google Gemini | Mistral Vision (`pixtral-12b-2409`) per OCR; Gemini per NESTORE |
| **Email & Notifiche** | `resend`, Telegram Bot API | Email transazionali via Resend; alert direttivo su `ADR_BOT` |
| **Documenti PDF** | `pdf-lib` | Generazione/aggiornamento PDF contratto lato server in `api/otp-verify.js` |
| **Test & Qualità** | `vitest`, `knip`, `playwright`, `zod` | 31 suite in `tests/`, static analysis con `knip.json`, validazione payload Zod |

*(Nota: rispetto alla vecchia documentazione in `wiki/project_overview.md`, il progetto non usa Tailwind CDN né jsPDF come motore principale del contratto firmato, bensì `@tailwindcss/cli` -> `output.css` e `pdf-lib` lato server.)*

---

## 2. Struttura Frontend e Routing (`vercel.json`)

- **Landing page pubblica**: `index.html` (estetica dark/red Kinetic Brutalism, sezioni discipline, sponsor ufficiali in `assets/sponsors/`, animazioni GSAP/ScrollTrigger + Lenis).
- **Pagine legali e trasparenza**: `privacy.html`, `cookie-policy.html`, `legal.html`, `safeguarding.html` (esposta anche via rewrite `/safeguarding` e `/trasparenza` in `vercel.json`).
- **Portali applicativi (`portal/`)**:
  - Autenticazione & iscrizione: `login.html/js`, `forgot-password.html/js`, `reset-password.html/js`, `password-validator.js`, `registrazione.html/js`, `pagamento.html/js`.
  - Operatività associativa: `dashboard.html/js`, `dashboard-safeguarding.js`, `dashboard-feedback.js`, `safeguarding-docs.js`, `safeguarding-public.js`, `feedback-widget.js`.
  - Sottoportali specializzati: `epika.html/js/css` (rievocazione storica) e `nestore.html/js/css` + `timer-dock.js` (assistente fitness/nutrizione).
- **Configurazione client Supabase**: `portal/config.js` (template `portal/config.example.js`, contiene solo URL e `SUPABASE_ANON_KEY`).

---

## 3. Sicurezza HTTP, CSP e Caching (`vercel.json`)

- **Headers globali (`/(.*)`)**:
  - `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `X-XSS-Protection: 1; mode=block`, `Referrer-Policy: strict-origin-when-cross-origin`, `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`.
  - `Permissions-Policy: camera=(self), microphone=(self), geolocation=()`.
  - `Content-Security-Policy`: limita `script-src`, `style-src`, `font-src`, `img-src`, `connect-src` e `frame-src` alle sole origini autorizzate (Supabase, Stripe, Google Fonts, Gemini, Cloudflare Turnstile e CDN consentite).
- **Cache-Control**: `.html`, `.js` e `.css` serviti con `public, max-age=0, must-revalidate`.
- **Rewrites e Functions**:
  - `/api/feedback` → `/api/get-ip?route=feedback`
  - `api/otp-verify.js` include `{CSEN_moduli/**,assets/**,portal/comuni.json,portal/stati.json}`
  - `api/validate.js` imposta `maxDuration: 30`

---

## 4. Versionamento Globale (`scripts/bump-version.js`)

- `package.json` mantiene la versione corrente (es. `1.06.47`).
- `npm run bump` (`node scripts/bump-version.js`) incrementa automaticamente la patch (`X.YY.ZZ`) e propaga la versione nei file HTML/JS/JSON per cache-busting e badge UI.
- **Regola COPE 7.0**: non eseguire `npm run bump` automaticamente; lanciarlo solo su autorizzazione esplicita dell'utente prima di un commit/rilascio.
