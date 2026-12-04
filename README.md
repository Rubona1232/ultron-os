# ULTRON-OS // Autonomous Revenue Factory

**ULTRON-OS** is a full-stack Next.js command center featuring a procedural 2D pixel-art sci-fi "space dungeon" factory viewport that visualizes and controls real, human-gated AI revenue pipelines:

1. **BAYSIGHT B2B BAY (Primary Revenue Bay):** Researches warehouse & manufacturing prospects, drafts hyper-personalized cold outreach pitching **BaySight** (*"3D Warehouse Visibility Without Moving a Single Box"* — $199–$499/mo subscription or $2,500–$5,000 custom build), dispatches approved emails via **Resend**, and tracks deals through an integrated Mini CRM.
2. **ULTRON CORE:** Master orchestrator nexus with wireframe mech diagnostics, system directives, fleet minion statuses, and room pause/dispatch controls.
3. **ETSY COMMERCE BAY:** Synthesizes high-margin Print-on-Demand (POD) vector mockups, SEO tag matrices, and publishes approved listings directly to **Printify**.
4. **VIRAL CLIP FACTORY:** Scores 3-second short-form retention hooks (TikTok / Reels / Shorts) and scripts inbound funnels back to the BaySight 5-minute live demo.

---

## Dual-Mode Architecture (`DEMO` vs `LIVE`)

ULTRON-OS runs immediately out of the box with **zero API keys required**:

- **`MODE: DEMO` (Automatic Default):** Active whenever `NEXT_PUBLIC_SUPABASE_URL` or `OPENAI_API_KEY` are absent. Uses local state + `localStorage` persistence, generates realistic BaySight B2B leads & pitches, renders crisp procedural vector SVG POD mockups, animates robot sprites between workstations, and streams live terminal telemetry.
- **`MODE: LIVE` (Automatic Upgrade):** Activates automatically once `.env.local` is populated. Connects to **Supabase Realtime** across all 5 tables, calls **OpenAI** (`gpt-4o-mini`) for live B2B/POD/Clip generation, dispatches approved outreach via **Resend**, and creates Printify shop drafts via the **Printify REST API**.

---

## 1. Local Development Setup

```bash
# Install dependencies
npm install

# Start the development server (boots immediately in MODE: DEMO if .env.local is not set)
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

- **Pan & Zoom:** Drag anywhere on the space dungeon map or scroll the mouse wheel (`FIT` resets the camera).
- **Enter Any Bay:** Click any glowing room on the canvas, click a room on the bottom-right **Minimap**, or click the bay pills in the top HUD bar (`ESC` closes the active terminal overlay).

---

## 2. Activating `MODE: LIVE`

Copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

Fill in your credentials:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key

OPENAI_API_KEY=sk-proj-...

RESEND_API_KEY=re_...
RESEND_FROM_EMAIL=BaySight Team <outreach@yourdomain.com>

PRINTIFY_API_KEY=your-printify-token
PRINTIFY_SHOP_ID=12345678
```

---

## 3. Supabase Database & Realtime Setup

1. Create a new project at [supabase.com](https://supabase.com).
2. In the Supabase Dashboard, open **SQL Editor** -> **New Query**.
3. Paste the entire contents of [`supabase/schema.sql`](./supabase/schema.sql) and click **Run**.
   - Creates `rooms`, `agents`, `b2b_leads`, `pipeline_items`, and `activity_logs`.
   - Enables Row Level Security policies and adds all 5 tables to the `supabase_realtime` publication.
   - Seeds initial rooms, 9 autonomous agents, BaySight B2B pipeline leads, POD drafts, and terminal logs.
4. Copy your Project URL, `anon` public key, and `service_role` secret from **Project Settings -> API** into `.env.local`.

---

## 4. Resend Domain Verification (B2B Cold Outreach)

1. Sign up at [resend.com](https://resend.com) and generate an API key (`RESEND_API_KEY`).
2. Go to **Domains -> Add Domain** (recommended: use a dedicated outbound subdomain or domain such as `mail.baysight3d.com`).
3. Add the provided **DKIM**, **SPF**, and **DMARC** DNS records at your registrar and click **Verify**.
4. Set `RESEND_FROM_EMAIL` in `.env.local` to match your verified domain (e.g., `BaySight Ops <ops@mail.baysight3d.com>`).
   - *Note:* Every cold email remains strictly human-gated in `needs_approval` until you click **APPROVE & SEND** inside the BaySight B2B Bay terminal.

---

## 5. Printify API Configuration (Etsy POD Bay)

1. In Printify, navigate to **My Profile -> Connections -> Personal Access Tokens** and generate `PRINTIFY_API_KEY`.
2. Connect your Etsy store to Printify, then fetch your numeric `PRINTIFY_SHOP_ID` via:
   ```bash
   curl -H "Authorization: Bearer YOUR_PRINTIFY_API_KEY" https://api.printify.com/v1/shops.json
   ```
3. Add both values to `.env.local`.

---

## 6. Deploying to Vercel

1. Push this repository to GitHub / Cursor Origin.
2. Import the repository at [vercel.com/new](https://vercel.com/new).
3. Add all environment variables from `.env.local` under **Project Settings -> Environment Variables**.
4. Click **Deploy**. Verify production build locally anytime with:

```bash
npm run build
```
# ultron-os
# ultron-os
