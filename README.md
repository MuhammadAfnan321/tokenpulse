# TokenPulse — Free AI Developer Tools

Version 4: rebranded to **TokenPulse** (new logo/favicon in
`brand/`, domain `tokenpulse.io` in canonical/OG/sitemap — **not bought
 yet**; localStorage keys migrated `tokenkit:*` → `tokenpulse:*` with
fallback so saved theme/favorites/API keys survive).
Version 3: the Token Counter page is now a **Live Chat Token Meter** — chat
with a real model inside the tool and see exact tokens + cost per message.
Version 2 template: premium SaaS-style (plum/ink + coral→violet→teal aurora,
glass cards, Space Grotesk/Inter/JetBrains Mono, dark/light toggle). Plain
static HTML/CSS/JS — no build step, no backend, no trackers.

### Live Chat Token Meter (v3, `token-counter.html`)

- Chat UI with live draft token estimate while typing; per-exchange badge
  (input ↑ / output ↓ / cost) and running session totals; clear chat, reset
  totals, copy session summary.
- **Bring your own API key** (OpenAI, Anthropic, Google Gemini, DeepSeek,
  xAI): the browser calls the provider's official API directly and reads
  **exact usage** from the response (`usage.prompt_tokens/completion_tokens`,
  Anthropic `usage.input_tokens/output_tokens`, Gemini `usageMetadata`).
  Keys live only in `localStorage` (`tokenpulse:apikey:<provider>`, migrated from the old `tokenkit:` keys), are sent
  only to that provider, and can be forgotten with one click. Anthropic uses
  the `anthropic-dangerous-direct-browser-access` header. A custom model ID
  field overrides the selected model's API id.
- **Demo mode** (no key): simulated keyword-matched replies, estimated
  tokens, clearly labelled.
- Conversation history is re-sent each turn (real API behaviour), so input
  tokens grow per message — the meter shows this honestly.
- The paste-text token counter remains below the chat meter.

> **Domain not bought yet.** Canonical/OG tags, `sitemap.xml` and
> `robots.txt` already point at `https://tokenpulse-tools.pages.dev`, but that domain
> still needs to be purchased and connected. If a different domain is
> chosen instead, find-and-replace `tokenpulse.io` across the folder,
> redeploy, then submit the sitemap in Google Search Console.

## Tools & v2 features

| Page | Tool |
|---|---|
| `index.html` | Homepage: hero, live tool search/filter, favorites (★) + recent tools via localStorage, stat chips |
| `token-counter.html` | **Live Chat Token Meter** (BYOK real-model chat, exact per-message usage/cost, demo mode) + paste-text live counting, reading time, cost table |
| `llm-cost-calculator.html` | Side-by-side comparison of 24 latest models sorted by monthly cost, editable prices, cheapest highlighted |
| `llms-txt-generator.html` | Dynamic add/remove sections, live preview, copy/download |
| `rag-chunk-visualizer.html` | Chunk-size/overlap sliders with live update, avg tokens/chunk stats |
| `mcp-config-generator.html` | Multiple MCP servers (add/remove), live JSON validation indicator |
| `ai-crawler-robots-generator.html` | Presets (allow all / block training only / block all) + per-crawler toggles for 12 AI crawlers |

Site-wide: sticky glass header, dark/light mode toggle persisted in
localStorage, footer with tool links, mobile responsive.

## Latest models & prices (Dec 2026)

`MODELS` in `app.js` covers the newest flagship + budget models per provider:
GPT-6.3 Astra / 6.2 Sol / 6.1 Terra / 6 Luna (OpenAI); Claude Fable 5.2 /
Opus 5.6 / Sonnet 5.6 / Haiku 5.5 (Anthropic); Gemini 4 Carbon / 3.1 Pro /
3.8 Flash / 3.5 Flash-Lite (Google); DeepSeek V4 Pro / V4.1 Flash (peak
rates, off-peak half); Grok 4.7 / 4.3 (xAI); Muse Wonder / Spark 1.3 /
Ember 1.1 + Llama 4 Maverick / Scout at approx. hosted rates (Meta);
Mistral Large 4 / Small 4 / 5 Nano. Prices are USD per 1M tokens,
**last updated Dec 2026 — verify with provider**; notes flag prompt-size
tiers (e.g. Haiku 5.5 ≤100K, Grok <200K) and Gemini 3.8 Flash doubling
1 Jan 2027. Visitors can edit any price in the calculator.

To update prices: edit the `MODELS` array at the top of `app.js`, refresh
the "last updated" notes, redeploy. Check every few months — providers
change prices and model names often.

## SEO / AdSense readiness

Each tool page: unique title/meta description, canonical + Open Graph tags,
tool above the fold, "How it works", worked example, 4-question FAQ, related
tools. Ad slots are marked placeholder `<div class="ad-slot">` elements with
an HTML comment — replace with real ad unit code after AdSense approval.
`sitemap.xml` + `robots.txt` included (pointing at tokenpulse.io, not bought yet).

## Deploy to Cloudflare Pages (free)

1. Create a free Cloudflare account → **Workers & Pages → Create → Pages**.
2. Connect a GitHub repo with this folder, or **Upload assets** and drag it in
   (exclude the `.zip` files).
3. No build command; output directory = this folder (`/`).
4. Deploy for a free `*.pages.dev` URL; add a custom domain later
   (`.com` ≈ $11/yr via Cloudflare Registrar).
5. Buy/connect `tokenpulse.io` (not bought yet), redeploy, submit
   `sitemap.xml` in Google Search Console.

GitHub Pages also works, but Cloudflare Pages is the safer home for
AdSense/commercial use.

## Add a new tool

1. Copy an existing tool page to `your-tool.html`; update title/meta/OG,
   heading, lede, FAQ.
2. Unique element `id`s; add a wiring block in `app.js` guarded by
   `if ($("your-input-id"))`. Keep pure logic in functions above the
   browser-wiring section so it stays Node-testable.
3. Add nav link (every page header), homepage card with `data-tool` +
   `data-search` keywords + favorite button, footer link, and a
   `sitemap.xml` entry.

## Local preview / checks

```bash
cd ai-dev-tools
python3 -m http.server 8000   # http://localhost:8000
node -e "const a=require('./app.js'); console.log(a.compareModels(2000,500,10000)[0])"
```
