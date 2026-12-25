"use strict";
/* TokenPulse v2 shared logic. Pure functions first (unit-testable in Node), DOM wiring below. */

/* Latest model prices, USD per 1M tokens, standard tier.
   Prices last updated Dec 2026 — verify with provider before relying on them.
   "note" flags tier conditions (prompt-size limits, peak pricing, hosted rates). */
var MODELS = [
  /* OpenAI */
  { id:"gpt-6.3-astra", name:"GPT-6.3 Astra", provider:"OpenAI", input:8.00, output:40.00, note:"Flagship" },
  { id:"gpt-6.2-sol",   name:"GPT-6.2 Sol",   provider:"OpenAI", input:2.00, output:10.00 },
  { id:"gpt-6.1-terra", name:"GPT-6.1 Terra", provider:"OpenAI", input:1.00, output:5.00 },
  { id:"gpt-6-luna",    name:"GPT-6 Luna",    provider:"OpenAI", input:0.10, output:0.50, note:"Budget" },
  /* Anthropic */
  { id:"claude-fable-5.2",  name:"Claude Fable 5.2",  provider:"Anthropic", input:8.00, output:40.00, note:"Flagship" },
  { id:"claude-opus-5.6",   name:"Claude Opus 5.6",   provider:"Anthropic", input:4.00, output:20.00 },
  { id:"claude-sonnet-5.6", name:"Claude Sonnet 5.6", provider:"Anthropic", input:2.00, output:10.00 },
  { id:"claude-haiku-5.5",  name:"Claude Haiku 5.5",  provider:"Anthropic", input:0.10, output:0.50, note:"Prompts ≤100K tokens; $0.50/$2.50 above" },
  /* Google */
  { id:"gemini-4-carbon",    name:"Gemini 4 Carbon",    provider:"Google", input:4.00, output:20.00, note:"Flagship" },
  { id:"gemini-3.1-pro",     name:"Gemini 3.1 Pro",     provider:"Google", input:2.00, output:12.00, note:"Prompts ≤200K tokens" },
  { id:"gemini-3.8-flash",   name:"Gemini 3.8 Flash",   provider:"Google", input:0.75, output:3.75, note:"Intro price to 31 Dec 2026, doubles 1 Jan 2027" },
  { id:"gemini-3.5-flash-lite", name:"Gemini 3.5 Flash-Lite", provider:"Google", input:0.30, output:2.50, note:"Budget" },
  /* DeepSeek (peak-hour rates; off-peak is half) */
  { id:"deepseek-v4-pro",   name:"DeepSeek V4 Pro",   provider:"DeepSeek", input:1.32, output:3.96, note:"Peak rate; off-peak half" },
  { id:"deepseek-v4.1-flash", name:"DeepSeek V4.1 Flash", provider:"DeepSeek", input:0.30, output:1.20, note:"Peak rate; off-peak half" },
  /* xAI */
  { id:"grok-4.7", name:"Grok 4.7", provider:"xAI", input:2.00, output:6.00, note:"Prompts <200K tokens" },
  { id:"grok-4.3", name:"Grok 4.3", provider:"xAI", input:1.25, output:2.50, note:"Prompts <200K tokens" },
  /* Meta (Muse = Meta Model API list prices; Llama = typical hosted rate, varies by host) */
  { id:"muse-wonder",   name:"Muse Wonder",   provider:"Meta", input:4.00, output:20.00, note:"Flagship" },
  { id:"muse-spark-1.3", name:"Muse Spark 1.3", provider:"Meta", input:1.25, output:4.25 },
  { id:"muse-ember-1.1", name:"Muse Ember 1.1", provider:"Meta", input:0.07, output:0.35, note:"Budget" },
  { id:"llama-4-maverick", name:"Llama 4 Maverick", provider:"Meta", input:0.35, output:1.00, note:"Approx. hosted rate, varies by provider" },
  { id:"llama-4-scout",    name:"Llama 4 Scout",    provider:"Meta", input:0.10, output:0.30, note:"Approx. hosted rate, varies by provider" },
  /* Mistral */
  { id:"mistral-large-4", name:"Mistral Large 4", provider:"Mistral", input:0.70, output:2.10 },
  { id:"mistral-small-4", name:"Mistral Small 4", provider:"Mistral", input:0.15, output:0.60 },
  { id:"mistral-5-nano",  name:"Mistral 5 Nano",  provider:"Mistral", input:0.105, output:0.30, note:"Budget" },
  { id:"custom", name:"Custom prices…", provider:"Custom", input:1.00, output:3.00 }
];

/* AI crawlers: type "training" | "search" | "user" (user-triggered fetch). */
var CRAWLERS = [
  { ua:"GPTBot",           owner:"OpenAI",     type:"training", desc:"Trains OpenAI models" },
  { ua:"OAI-SearchBot",    owner:"OpenAI",     type:"search",   desc:"Powers ChatGPT search citations" },
  { ua:"ChatGPT-User",     owner:"OpenAI",     type:"user",     desc:"Fetches pages when a user asks" },
  { ua:"ClaudeBot",        owner:"Anthropic",  type:"training", desc:"Trains Claude models" },
  { ua:"Claude-User",      owner:"Anthropic",  type:"user",     desc:"Fetches pages when a user asks" },
  { ua:"Google-Extended",  owner:"Google",     type:"training", desc:"Trains Gemini / Vertex AI" },
  { ua:"PerplexityBot",    owner:"Perplexity", type:"search",   desc:"Powers Perplexity answers" },
  { ua:"CCBot",            owner:"Common Crawl", type:"training", desc:"Common Crawl dataset, used for training" },
  { ua:"Bytespider",       owner:"ByteDance",  type:"training", desc:"Trains ByteDance models" },
  { ua:"Amazonbot",        owner:"Amazon",     type:"training", desc:"Trains Amazon AI models" },
  { ua:"Applebot-Extended", owner:"Apple",     type:"training", desc:"Trains Apple Intelligence" },
  { ua:"Meta-ExternalAgent", owner:"Meta",     type:"training", desc:"Trains Meta AI models" }
];

/* Heuristic BPE-style token estimate. English prose averages ~4 chars/token.
   Estimate only, typically within ~15% of a real tokenizer. */
function estimateTokens(text) {
  if (!text) return 0;
  var parts = text.match(/[A-Za-z]+|[0-9]+|[^\sA-Za-z0-9]|\s+/g) || [];
  var tokens = 0;
  for (var i = 0; i < parts.length; i++) {
    var p = parts[i];
    if (/^\s+$/.test(p)) {
      var newlines = (p.match(/\n/g) || []).length;
      tokens += newlines > 1 ? newlines - 1 : 0;
      if (p.length > 4 && newlines === 0) tokens += Math.floor(p.length / 8);
    } else if (/^[A-Za-z]+$/.test(p)) {
      tokens += p.length <= 6 ? 1 : 1 + Math.ceil((p.length - 6) / 4);
    } else if (/^[0-9]+$/.test(p)) {
      tokens += Math.ceil(p.length / 3);
    } else tokens += 1;
  }
  return tokens;
}

function textStats(text) {
  var words = text.trim() ? (text.trim().match(/\S+/g) || []).length : 0;
  var sentences = (text.match(/[.!?]+(\s|$)/g) || []).length;
  return {
    characters: text.length,
    charactersNoSpaces: text.replace(/\s/g, "").length,
    words: words,
    lines: text ? text.split(/\n/).length : 0,
    sentences: sentences,
    tokens: estimateTokens(text),
    readingMinutes: words / 200,
    speakingMinutes: words / 130
  };
}

function calcCost(inputTokensPerReq, outputTokensPerReq, requestsPerDay, inputPrice, outputPrice) {
  var perRequest = (inputTokensPerReq * inputPrice + outputTokensPerReq * outputPrice) / 1e6;
  var daily = perRequest * requestsPerDay;
  return { perRequest: perRequest, daily: daily, monthly: daily * 30, yearly: daily * 365 };
}

/* Compare every model for the same workload, cheapest monthly first.
   priceOverrides: optional { modelId: {input, output} } for edited prices. */
function compareModels(inputTokensPerReq, outputTokensPerReq, requestsPerDay, priceOverrides) {
  return MODELS.filter(function (m) { return m.id !== "custom"; }).map(function (m) {
    var o = (priceOverrides && priceOverrides[m.id]) || {};
    var input = (o.input !== undefined && !isNaN(o.input)) ? o.input : m.input;
    var output = (o.output !== undefined && !isNaN(o.output)) ? o.output : m.output;
    var c = calcCost(inputTokensPerReq, outputTokensPerReq, requestsPerDay, input, output);
    return { id: m.id, name: m.name, provider: m.provider, note: m.note || "",
             input: input, output: output, perRequest: c.perRequest,
             daily: c.daily, monthly: c.monthly, yearly: c.yearly };
  }).sort(function (a, b) { return a.monthly - b.monthly; });
}

function fmtUSD(n) {
  if (n === 0) return "$0.00";
  if (n < 0.01) return "$" + n.toFixed(5);
  if (n < 1) return "$" + n.toFixed(4);
  return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function fmtDuration(minutes) {
  if (!minutes) return "0 sec";
  if (minutes < 1) return Math.max(1, Math.round(minutes * 60)) + " sec";
  if (minutes < 60) return (Math.round(minutes * 10) / 10) + " min";
  return (Math.round(minutes / 6) / 10) + " hrs";
}

function chunkText(text, chunkSize, overlap) {
  chunkSize = Math.max(1, Math.floor(chunkSize) || 1);
  overlap = Math.min(Math.max(0, Math.floor(overlap) || 0), chunkSize - 1);
  var chunks = [], start = 0;
  while (start < text.length) {
    var end = Math.min(start + chunkSize, text.length);
    chunks.push({ start: start, end: end, text: text.slice(start, end) });
    if (end === text.length) break;
    start = end - overlap;
  }
  return chunks;
}

/* sections: [{title, links:[{title,url,note}]}] */
function buildLlmsTxt(name, description, sections) {
  var out = "# " + (name || "My Website") + "\n";
  if (description) out += "\n> " + description + "\n";
  (sections || []).forEach(function (s) {
    if (!s.title && !(s.links || []).length) return;
    out += "\n## " + (s.title || "Links") + "\n\n";
    (s.links || []).forEach(function (l) {
      if (!l.url && !l.title) return;
      if (l.url) out += "- [" + (l.title || l.url) + "](" + l.url + ")" + (l.note ? ": " + l.note : "") + "\n";
      else out += "- " + l.title + "\n";
    });
  });
  return out;
}

/* servers: [{name, command, args:[], env:{}}] → mcpServers config object */
function buildMcpConfig(servers) {
  var config = { mcpServers: {} };
  (servers || []).forEach(function (s, i) {
    var name = (s.name || ("server-" + (i + 1))).trim().replace(/\s+/g, "-") || ("server-" + (i + 1));
    var server = { command: (s.command || "npx").trim() || "npx", args: s.args || [] };
    if (s.env && Object.keys(s.env).length) server.env = s.env;
    config.mcpServers[name] = server;
  });
  return config;
}

/* rules: { userAgent: "allow" | "block" } */
function buildRobots(rules) {
  var entries = Object.keys(rules || {});
  if (!entries.length) return "# Select at least one crawler above.\n";
  var out = "# AI crawler rules generated with TokenPulse\n";
  entries.forEach(function (ua) {
    out += "\nUser-agent: " + ua + "\n" + (rules[ua] === "block" ? "Disallow: /\n" : "Allow: /\n");
  });
  return out;
}

/* ---------- Live Chat Token Meter (BYOK) ----------
   The browser talks DIRECTLY to the provider's official API with the user's
   own key. TokenPulse has no server; the key is stored only in localStorage. */
var PROVIDERS = {
  "OpenAI":    { label: "OpenAI",    kind: "openai",    url: "https://api.openai.com/v1/chat/completions",
                 keyHint: "sk-… key from platform.openai.com" },
  "Anthropic": { label: "Anthropic", kind: "anthropic", url: "https://api.anthropic.com/v1/messages",
                 keyHint: "sk-ant-… key from console.anthropic.com" },
  "Google":    { label: "Google Gemini", kind: "gemini",
                 url: "https://generativelanguage.googleapis.com/v1beta/models/",
                 keyHint: "API key from Google AI Studio" },
  "DeepSeek":  { label: "DeepSeek",  kind: "openai",    url: "https://api.deepseek.com/chat/completions",
                 keyHint: "sk-… key from platform.deepseek.com" },
  "xAI":       { label: "xAI (Grok)", kind: "openai",   url: "https://api.x.ai/v1/chat/completions",
                 keyHint: "xai-… key from console.x.ai" }
};
function modelsForProvider(provider) {
  return MODELS.filter(function (m) { return m.provider === provider; });
}
function modelById(id) {
  for (var i = 0; i < MODELS.length; i++) if (MODELS[i].id === id) return MODELS[i];
  return null;
}
/* messages: [{role:"user"|"assistant", content:"…"}] → fetch-ready request */
function buildChatRequest(provider, modelId, apiKey, messages) {
  var p = PROVIDERS[provider];
  if (!p) throw new Error("Unknown provider: " + provider);
  if (p.kind === "anthropic") {
    return { url: p.url, method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey,
                 "anthropic-version": "2023-06-01",
                 "anthropic-dangerous-direct-browser-access": "true" },
      body: { model: modelId, max_tokens: 1024, messages: messages } };
  }
  if (p.kind === "gemini") {
    return { url: p.url + encodeURIComponent(modelId) + ":generateContent", method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: { contents: messages.map(function (m) {
        return { role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] };
      }) } };
  }
  /* OpenAI-compatible: OpenAI, DeepSeek, xAI */
  return { url: p.url, method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + apiKey },
    body: { model: modelId, messages: messages } };
}
/* Exact usage from each provider's response shape. Returns
   { text, inputTokens, outputTokens } or throws with the provider's message. */
function parseChatResponse(provider, json) {
  var p = PROVIDERS[provider];
  if (!p) throw new Error("Unknown provider: " + provider);
  if (!json || typeof json !== "object") throw new Error("Empty response from provider.");
  if (json.error) {
    var msg = (json.error && json.error.message) || JSON.stringify(json.error);
    throw new Error(msg);
  }
  if (p.kind === "anthropic") {
    var text = (json.content || []).filter(function (b) { return b.type === "text"; })
      .map(function (b) { return b.text; }).join("");
    if (!json.usage) throw new Error("Anthropic response had no usage data.");
    return { text: text, inputTokens: json.usage.input_tokens || 0,
             outputTokens: json.usage.output_tokens || 0 };
  }
  if (p.kind === "gemini") {
    var cand = (json.candidates || [])[0] || {};
    var gtext = (((cand.content || {}).parts) || []).map(function (x) { return x.text || ""; }).join("");
    var u = json.usageMetadata || {};
    if (u.promptTokenCount === undefined && u.totalTokenCount === undefined)
      throw new Error("Gemini response had no usageMetadata.");
    var gin = u.promptTokenCount || 0;
    var gout = u.candidatesTokenCount !== undefined ? u.candidatesTokenCount
             : Math.max(0, (u.totalTokenCount || 0) - gin);
    return { text: gtext, inputTokens: gin, outputTokens: gout };
  }
  var choice = (json.choices || [])[0] || {};
  var otext = (choice.message && choice.message.content) || "";
  if (!json.usage) throw new Error("Response had no usage data.");
  return { text: otext, inputTokens: json.usage.prompt_tokens || 0,
           outputTokens: json.usage.completion_tokens || 0 };
}
function exchangeCost(model, inputTokens, outputTokens) {
  return (inputTokens * model.input + outputTokens * model.output) / 1e6;
}
/* Demo mode: canned replies, keyword-matched. Clearly simulated, never a real model. */
function demoReply(userText, turn) {
  var t = String(userText || "").toLowerCase();
  if (/\b(hi|hello|hey|salam|assalam)\b/.test(t))
    return "Hello! I'm the TokenPulse demo assistant — a simulated reply, not a real model. Watch the meter under this message: it shows how many tokens your message and this reply used, and what that exchange would cost. Add your own API key above and the same meter will show exact usage from a real model.";
  if (t.indexOf("cost") !== -1 || t.indexOf("price") !== -1 || t.indexOf("cheap") !== -1)
    return "Token pricing has two sides: input tokens (everything you send, including the whole conversation history each turn) and output tokens (the reply), which usually cost 4–5× more. That's why long chats get expensive — every new message re-sends all the previous ones as input. Try sending a few more messages here and watch the input count grow each turn.";
  if (t.indexOf("token") !== -1)
    return "A token is a sub-word chunk — roughly four characters or three quarters of a word in English. Models read and write tokens, and you pay per token. This demo estimates tokens with a heuristic; with your own API key, the provider returns the exact input and output counts and the meter shows those instead.";
  if (t.indexOf("context") !== -1 || t.indexOf("window") !== -1)
    return "The context window is how many tokens a model can hold at once — the latest flagships reach about 1M tokens. But a big window isn't free: you pay for every input token you actually send, and chat history counts again on every turn. The running total above shows exactly how that adds up.";
  if (t.indexOf("key") !== -1 || t.indexOf("api") !== -1)
    return "Bring your own key: paste an OpenAI, Anthropic, Gemini, DeepSeek or xAI API key above and this chat talks directly from your browser to that provider — TokenPulse has no server, so your key never passes through us. It's stored only in your browser's local storage, and you can forget it with one click.";
  var defaults = [
    "This is a simulated demo reply so you can see the meter work without a key. Notice the badge below: input tokens include your message plus the conversation so far, output tokens are this reply, and the cost uses the selected model's prices. Add your API key above for a real model with exact counts.",
    "Still demo mode — but the metering is real. Each turn, the input side grows because the full history is re-sent as context, exactly like a real chat API. That's the hidden cost most people miss. Clear the chat and compare the first message's input count with this one.",
    "Good question to test with. In demo mode my replies are canned and tokens are estimated; with your own key you'd get a real answer plus the provider's exact usage numbers. Either way, the session total at the top keeps score of every exchange."
  ];
  return defaults[Math.abs(turn || 0) % defaults.length];
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { MODELS: MODELS, CRAWLERS: CRAWLERS, estimateTokens: estimateTokens,
    textStats: textStats, calcCost: calcCost, compareModels: compareModels, fmtUSD: fmtUSD,
    fmtDuration: fmtDuration, chunkText: chunkText, buildLlmsTxt: buildLlmsTxt,
    buildMcpConfig: buildMcpConfig, buildRobots: buildRobots,
    PROVIDERS: PROVIDERS, modelsForProvider: modelsForProvider, modelById: modelById,
    buildChatRequest: buildChatRequest, parseChatResponse: parseChatResponse,
    exchangeCost: exchangeCost, demoReply: demoReply };
}

/* ---------- Browser wiring ---------- */
if (typeof document !== "undefined") {
  var $ = function (id) { return document.getElementById(id); };
  var $$ = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  /* localStorage keys moved tokenkit:* -> tokenpulse:* in the rebrand;
     reads fall back to (and migrate) the old key so saved theme,
     favorites and API keys survive. Writes clear the old key. */
  var store = {
    get: function (k, d) { try {
      var v = localStorage.getItem("tokenpulse:" + k);
      if (v === null) {
        v = localStorage.getItem("tokenkit:" + k);
        if (v !== null) { try { localStorage.setItem("tokenpulse:" + k, v); localStorage.removeItem("tokenkit:" + k); } catch (e) {} }
      }
      return v ? JSON.parse(v) : d;
    } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem("tokenpulse:" + k, JSON.stringify(v)); localStorage.removeItem("tokenkit:" + k); } catch (e) {} }
  };

  /* Theme toggle (initial theme set by inline head script to avoid flash) */
  var themeBtn = $("theme-toggle");
  if (themeBtn) themeBtn.addEventListener("click", function () {
    var next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", next);
    store.set("theme", next);
  });

  function toast(msg) {
    var t = document.createElement("div"); t.className = "toast"; t.textContent = msg;
    document.body.appendChild(t);
    requestAnimationFrame(function () { t.classList.add("show"); });
    setTimeout(function () { t.classList.remove("show"); setTimeout(function () { t.remove(); }, 300); }, 1800);
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast("Copied to clipboard"); }, function () { fallbackCopy(text); });
    } else fallbackCopy(text);
  }
  function fallbackCopy(text) {
    var ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta);
    ta.select(); try { document.execCommand("copy"); toast("Copied to clipboard"); }
    catch (e) { toast("Copy failed — select and copy manually"); }
    ta.remove();
  }
  function download(filename, text) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    a.download = filename; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 500);
  }
  $$("[data-copy-target]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var el = $(btn.getAttribute("data-copy-target"));
      copyText(el.tagName === "TEXTAREA" || el.tagName === "INPUT" ? el.value : el.textContent);
    });
  });
  $$("[data-download-target]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var el = $(btn.getAttribute("data-download-target"));
      download(btn.getAttribute("data-filename") || "download.txt",
        el.tagName === "TEXTAREA" || el.tagName === "INPUT" ? el.value : el.textContent);
    });
  });

  /* Track recent tools (any page with data-tool on <body>) */
  var pageTool = document.body.getAttribute("data-tool");
  if (pageTool) {
    var recent = store.get("recent", []).filter(function (t) { return t !== pageTool; });
    recent.unshift(pageTool); store.set("recent", recent.slice(0, 4));
  }

  /* Homepage: search/filter + favorites + recent */
  if ($("tool-search")) {
    var cards = $$(".card[data-tool]");
    var favs = store.get("favorites", []);
    var paintFavs = function () {
      $$(".fav-btn").forEach(function (b) {
        b.classList.toggle("active", favs.indexOf(b.getAttribute("data-fav")) !== -1);
      });
    };
    $$(".fav-btn").forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.getAttribute("data-fav"), i = favs.indexOf(id);
        if (i === -1) { favs.push(id); toast("Added to favorites"); } else favs.splice(i, 1);
        store.set("favorites", favs); paintFavs(); renderRecent();
      });
    });
    var byId = {}; cards.forEach(function (c) { byId[c.getAttribute("data-tool")] = c; });
    var renderRecent = function () {
      var box = $("recent-row"); if (!box) return;
      var ids = store.get("favorites", []).concat(store.get("recent", []))
        .filter(function (v, i, a) { return a.indexOf(v) === i; }).slice(0, 4);
      var wrap = $("recent-section");
      if (!ids.length) { wrap.style.display = "none"; return; }
      wrap.style.display = "";
      box.innerHTML = ids.map(function (id) {
        var c = byId[id]; if (!c) return "";
        var title = c.querySelector("h3").textContent;
        var href = c.querySelector("h3 a").getAttribute("href");
        var star = favs.indexOf(id) !== -1 ? "★ " : "";
        return '<a href="' + href + '">' + star + esc(title) + "<small>" +
          esc(c.querySelector("p").textContent) + "</small></a>";
      }).join("");
    };
    $("tool-search").addEventListener("input", function () {
      var q = this.value.trim().toLowerCase(), visible = 0;
      cards.forEach(function (c) {
        var hit = !q || c.getAttribute("data-search").toLowerCase().indexOf(q) !== -1;
        c.style.display = hit ? "" : "none"; if (hit) visible++;
      });
      $("no-results").classList.toggle("show", visible === 0);
    });
    paintFavs(); renderRecent();
  }

  /* 1. Token Counter — live counting */
  if ($("tc-input")) {
    var renderTC = function () {
      var s = textStats($("tc-input").value);
      $("tc-tokens").textContent = s.tokens.toLocaleString();
      $("tc-words").textContent = s.words.toLocaleString();
      $("tc-chars").textContent = s.characters.toLocaleString();
      $("tc-lines").textContent = s.lines.toLocaleString();
      $("tc-reading").textContent = fmtDuration(s.readingMinutes);
      $("tc-costs").innerHTML = compareModels(s.tokens, s.tokens, 1).map(function (m) {
        return "<tr><td>" + esc(m.name) + ' <span class="note">(' + esc(m.provider) + ")</span></td>" +
          '<td class="num">' + fmtUSD(s.tokens * m.input / 1e6) + '</td><td class="num">' +
          fmtUSD(s.tokens * m.output / 1e6) + "</td></tr>";
      }).join("");
    };
    $("tc-input").addEventListener("input", renderTC);
    $("tc-copy").addEventListener("click", function () {
      var s = textStats($("tc-input").value);
      copyText("Tokens (est.): " + s.tokens + "\nWords: " + s.words + "\nCharacters: " +
        s.characters + "\nLines: " + s.lines + "\nReading time: " + fmtDuration(s.readingMinutes));
    });
    $("tc-clear").addEventListener("click", function () { $("tc-input").value = ""; renderTC(); $("tc-input").focus(); });
    $("tc-sample").addEventListener("click", function () {
      $("tc-input").value = "Large language models read and write text in tokens, not characters. " +
        "A token is roughly three quarters of a word in English, so a 1,000-word article is about " +
        "1,333 tokens. Knowing your token count before you call an API helps you predict cost, " +
        "stay inside context limits, and design better prompts.";
      renderTC();
    });
    renderTC();
  }

  /* 1b. Live Chat Token Meter — chat with a real model (BYOK) or demo mode,
         exact per-message token usage + cost, running session total. */
  if ($("lm-messages")) {
    var lm = { history: [], exchanges: 0, inTok: 0, outTok: 0, cost: 0, busy: false };
    var lmProvider = function () { return $("lm-provider").value; };
    var lmModel = function () { return modelById($("lm-model").value) || modelsForProvider(lmProvider())[0]; };
    var lmKey = function () { return $("lm-key").value.trim(); };
    var lmHistoryTokens = function () {
      return lm.history.reduce(function (a, m) { return a + estimateTokens(m.content) + 4; }, 0);
    };
    var lmRenderModels = function () {
      var prev = store.get("lm-model:" + lmProvider(), "");
      $("lm-model").innerHTML = modelsForProvider(lmProvider()).map(function (m) {
        return '<option value="' + m.id + '"' + (m.id === prev ? " selected" : "") + ">" +
          esc(m.name) + " — $" + m.input + " / $" + m.output + " per 1M</option>";
      }).join("");
      $("lm-key").placeholder = PROVIDERS[lmProvider()].keyHint;
      $("lm-key").value = store.get("apikey:" + lmProvider(), "");
      lmRenderMode(); lmRenderDraft();
    };
    var lmRenderMode = function () {
      var demo = !lmKey();
      $("lm-mode").innerHTML = demo
        ? '<span class="pill pill-demo">Demo mode</span> Simulated reply, tokens estimated. Add your API key for a real model with exact usage.'
        : '<span class="pill">Live</span> Real model — exact usage from ' + esc(PROVIDERS[lmProvider()].label) + ".";
    };
    var lmRenderTotals = function () {
      $("lm-total-exchanges").textContent = lm.exchanges.toLocaleString();
      $("lm-total-in").textContent = lm.inTok.toLocaleString();
      $("lm-total-out").textContent = lm.outTok.toLocaleString();
      $("lm-total-cost").textContent = fmtUSD(lm.cost);
    };
    var lmRenderDraft = function () {
      var draft = estimateTokens($("lm-input").value);
      var ctx = lmHistoryTokens();
      $("lm-draft").textContent = "Draft ≈ " + draft.toLocaleString() + " tokens" +
        (ctx ? " · with chat history, next send ≈ " + (draft + ctx).toLocaleString() + " input tokens" : "") +
        " · " + esc(lmModel().name) + " at $" + lmModel().input + "/$" + lmModel().output + " per 1M";
    };
    var lmScroll = function () { var b = $("lm-messages"); b.scrollTop = b.scrollHeight; };
    var lmBubble = function (role, text) {
      var wrap = document.createElement("div");
      wrap.className = "lm-msg lm-" + role;
      wrap.innerHTML = '<div class="lm-bubble">' + esc(text).replace(/\n/g, "<br>") + "</div>";
      $("lm-messages").appendChild(wrap); lmScroll();
      return wrap;
    };
    var lmBadge = function (inTok, outTok, cost, exact) {
      var d = document.createElement("div"); d.className = "lm-badge";
      d.innerHTML = (exact ? "" : "≈ ") + "↑ " + inTok.toLocaleString() + " input · ↓ " +
        outTok.toLocaleString() + " output · <strong>" + fmtUSD(cost) + "</strong> this exchange" +
        " · session " + fmtUSD(lm.cost) + (exact ? " (exact usage)" : " (estimated)");
      $("lm-messages").appendChild(d); lmScroll();
    };
    var lmError = function (msg, hint) {
      var d = document.createElement("div"); d.className = "lm-msg lm-error";
      d.innerHTML = '<div class="lm-bubble"><strong>Couldn\'t get a reply.</strong> ' + esc(msg) +
        (hint ? "<br><span class=\"note\">" + esc(hint) + "</span>" : "") + "</div>";
      $("lm-messages").appendChild(d); lmScroll();
    };
    var lmFinish = function (replyText, inTok, outTok, exact) {
      var cost = exchangeCost(lmModel(), inTok, outTok);
      lm.exchanges++; lm.inTok += inTok; lm.outTok += outTok; lm.cost += cost;
      lmBubble("assistant", replyText);
      lmBadge(inTok, outTok, cost, exact);
      lmRenderTotals(); lmRenderDraft();
    };
    var lmSend = function () {
      var text = $("lm-input").value.trim();
      if (!text || lm.busy) return;
      lm.busy = true; $("lm-send").disabled = true;
      $("lm-input").value = ""; lmRenderDraft();
      lmBubble("user", text);
      var typing = document.createElement("div");
      typing.className = "lm-msg lm-assistant lm-typing";
      typing.innerHTML = '<div class="lm-bubble"><span class="lm-dots"><i></i><i></i><i></i></span></div>';
      $("lm-messages").appendChild(typing); lmScroll();
      var done = function () { typing.remove(); lm.busy = false; $("lm-send").disabled = false; $("lm-input").focus(); };
      var sentHistory = lm.history.concat([{ role: "user", content: text }]);
      if (!lmKey()) { /* Demo mode */
        setTimeout(function () {
          var reply = demoReply(text, lm.exchanges);
          var inTok = sentHistory.reduce(function (a, m) { return a + estimateTokens(m.content) + 4; }, 0);
          lm.history = sentHistory.concat([{ role: "assistant", content: reply }]);
          done(); lmFinish(reply, inTok, estimateTokens(reply), false);
        }, 750);
        return;
      }
      var modelId = $("lm-model-custom").value.trim() || lmModel().id;
      var req;
      try { req = buildChatRequest(lmProvider(), modelId, lmKey(), sentHistory); }
      catch (e) { done(); lmError(e.message); return; }
      fetch(req.url, { method: req.method, headers: req.headers, body: JSON.stringify(req.body) })
        .then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (json) {
            if (!res.ok) {
              var m = (json.error && json.error.message) || ("HTTP " + res.status);
              var hint = res.status === 401 || res.status === 403
                ? "That usually means the API key is invalid or lacks access. Check the key for " + PROVIDERS[lmProvider()].label + "."
                : res.status === 429 ? "Rate limit or quota hit — wait a moment, or check your provider billing."
                : res.status === 404 ? "Model not found — the model ID sent was \"" + modelId + "\". Try the custom model ID field if your provider uses a different ID."
                : "Your message was not counted in the totals. You can send it again.";
              throw { message: m, hint: hint };
            }
            return parseChatResponse(lmProvider(), json);
          });
        })
        .then(function (r) {
          lm.history = sentHistory.concat([{ role: "assistant", content: r.text }]);
          done(); lmFinish(r.text || "(empty reply)", r.inputTokens, r.outputTokens, true);
        })
        .catch(function (err) {
          done();
          if (err && err.hint) lmError(err.message, err.hint);
          else if (err instanceof TypeError)
            lmError("Network or CORS error — the browser couldn't reach " + PROVIDERS[lmProvider()].label + ".",
              "Check your connection. Some providers or networks block direct browser calls; demo mode still works without a key.");
          else lmError((err && err.message) || String(err),
            "Your message was not counted in the totals. You can send it again.");
        });
    };
    $("lm-provider").innerHTML = Object.keys(PROVIDERS).map(function (k) {
      return '<option value="' + k + '">' + esc(PROVIDERS[k].label) + "</option>";
    }).join("");
    $("lm-provider").value = store.get("lm-provider", "OpenAI");
    if (!PROVIDERS[$("lm-provider").value]) $("lm-provider").value = "OpenAI";
    $("lm-provider").addEventListener("change", function () {
      store.set("lm-provider", lmProvider()); lmRenderModels();
    });
    $("lm-model").addEventListener("change", function () {
      store.set("lm-model:" + lmProvider(), $("lm-model").value); lmRenderDraft();
    });
    $("lm-key").addEventListener("input", function () {
      store.set("apikey:" + lmProvider(), lmKey()); lmRenderMode();
    });
    $("lm-key-toggle").addEventListener("click", function () {
      var k = $("lm-key");
      k.type = k.type === "password" ? "text" : "password";
      this.textContent = k.type === "password" ? "Show" : "Hide";
    });
    $("lm-forget-key").addEventListener("click", function () {
      store.set("apikey:" + lmProvider(), ""); $("lm-key").value = "";
      lmRenderMode(); toast("API key forgotten on this device");
    });
    $("lm-input").addEventListener("input", lmRenderDraft);
    $("lm-input").addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); lmSend(); }
    });
    $("lm-send").addEventListener("click", lmSend);
    $("lm-clear").addEventListener("click", function () {
      lm.history = []; $("lm-messages").innerHTML = "";
      lmWelcome(); lmRenderDraft(); toast("Chat cleared — totals kept");
    });
    $("lm-reset").addEventListener("click", function () {
      lm.exchanges = 0; lm.inTok = 0; lm.outTok = 0; lm.cost = 0;
      lmRenderTotals(); toast("Session totals reset");
    });
    $("lm-copy-summary").addEventListener("click", function () {
      copyText("TokenPulse Live Chat Token Meter — session summary\n" +
        "Model: " + lmModel().name + " (" + PROVIDERS[lmProvider()].label + ")" +
        (lmKey() ? ", exact provider usage" : ", demo mode (estimated)") + "\n" +
        "Exchanges: " + lm.exchanges + "\nInput tokens: " + lm.inTok.toLocaleString() +
        "\nOutput tokens: " + lm.outTok.toLocaleString() +
        "\nTotal tokens: " + (lm.inTok + lm.outTok).toLocaleString() +
        "\nEstimated cost: " + fmtUSD(lm.cost) +
        " (at $" + lmModel().input + "/$" + lmModel().output + " per 1M, Dec 2026 list prices)");
    });
    var lmWelcome = function () {
      lmBubble("assistant", "Send a message and watch the meter: you'll see exactly how many tokens it used and what it cost. " +
        "No key? You're in demo mode with estimated tokens. Paste your own API key above to chat with a real model and get exact usage.");
    };
    lmRenderModels(); lmRenderTotals(); lmWelcome();
  }

  /* 2. LLM Cost Calculator — side-by-side comparison, editable prices */
  if ($("cc-compare")) {
    var overrides = {};
    var renderCC = function () {
      var inTok = +$("cc-in").value || 0, outTok = +$("cc-out").value || 0, req = +$("cc-req").value || 0;
      var rows = compareModels(inTok, outTok, req, overrides);
      $("cc-compare").innerHTML = rows.map(function (m, i) {
        return '<tr' + (i === 0 ? ' class="cheapest"' : "") + "><td>" + esc(m.name) +
          (i === 0 ? '<span class="pill">Cheapest</span>' : "") +
          ' <span class="note">' + esc(m.provider) + (m.note ? " · " + esc(m.note) : "") + "</span></td>" +
          '<td class="num"><input type="number" step="0.01" min="0" style="width:92px;padding:6px 8px" ' +
          'data-price-in="' + m.id + '" value="' + m.input + '" aria-label="' + esc(m.name) + ' input price per 1M tokens"></td>' +
          '<td class="num"><input type="number" step="0.01" min="0" style="width:92px;padding:6px 8px" ' +
          'data-price-out="' + m.id + '" value="' + m.output + '" aria-label="' + esc(m.name) + ' output price per 1M tokens"></td>' +
          '<td class="num">' + fmtUSD(m.perRequest) + '</td><td class="num">' + fmtUSD(m.daily) +
          '</td><td class="num">' + fmtUSD(m.monthly) + '</td><td class="num">' + fmtUSD(m.yearly) + "</td></tr>";
      }).join("");
      $$("[data-price-in],[data-price-out]").forEach(function (inp) {
        inp.addEventListener("change", function () {
          var id = inp.getAttribute("data-price-in") || inp.getAttribute("data-price-out");
          overrides[id] = overrides[id] || {};
          overrides[id][inp.hasAttribute("data-price-in") ? "input" : "output"] = parseFloat(inp.value);
          renderCC();
        });
      });
      var best = rows[0], worst = rows[rows.length - 1];
      $("cc-summary").textContent = req && (inTok || outTok)
        ? "Cheapest: " + best.name + " at " + fmtUSD(best.monthly) + "/month. Most expensive: " +
          worst.name + " at " + fmtUSD(worst.monthly) + "/month" +
          (best.monthly > 0 ? " — a " + (Math.round(worst.monthly / best.monthly * 10) / 10) + "× difference for the same workload." : ".")
        : "Enter your workload above to compare every model.";
    };
    ["cc-in", "cc-out", "cc-req"].forEach(function (id) { $(id).addEventListener("input", renderCC); });
    $("cc-reset-prices").addEventListener("click", function () { overrides = {}; renderCC(); toast("Prices reset to Dec 2026 list prices"); });
    renderCC();
  }

  /* 3. llms.txt Generator — dynamic sections, live preview */
  if ($("lt-sections")) {
    var sectionBlock = function (title, links) {
      var div = document.createElement("div"); div.className = "section-block";
      div.innerHTML = '<div class="block-head"><b>Section</b>' +
        '<button type="button" class="btn small danger lt-remove">Remove</button></div>' +
        '<div class="field"><label>Section title</label>' +
        '<input type="text" class="lt-sec-title" placeholder="e.g. Docs" value="' + esc(title || "") + '"></div>' +
        '<div class="field" style="margin:0"><label>Links <span class="hint">— one per line: Title - https://… - optional note</span></label>' +
        '<textarea class="lt-sec-links" style="min-height:92px" placeholder="Getting started - https://example.com/start - Quick setup guide">' +
        esc(links || "") + "</textarea></div>";
      div.querySelector(".lt-remove").addEventListener("click", function () { div.remove(); renderLT(); });
      div.querySelectorAll("input,textarea").forEach(function (el) { el.addEventListener("input", renderLT); });
      return div;
    };
    var parseLinks = function (text) {
      return text.split("\n").map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) {
        var m = l.match(/^(.*?)\s*[-–—]\s*(https?:\/\/\S+)\s*(?:[-–—]\s*(.*))?$/);
        if (m) return { title: m[1].trim(), url: m[2], note: (m[3] || "").trim() };
        if (/^https?:\/\//.test(l)) return { title: l, url: l, note: "" };
        return { title: l, url: "", note: "" };
      });
    };
    var renderLT = function () {
      var sections = $$("#lt-sections .section-block").map(function (b) {
        return { title: b.querySelector(".lt-sec-title").value.trim(),
                 links: parseLinks(b.querySelector(".lt-sec-links").value) };
      });
      $("lt-output").textContent = buildLlmsTxt($("lt-name").value.trim(), $("lt-desc").value.trim(), sections);
    };
    $("lt-sections").appendChild(sectionBlock("Docs",
      "Getting started - https://example.com/start - Quick setup guide\nAPI reference - https://example.com/api - Full endpoint documentation"));
    $("lt-sections").appendChild(sectionBlock("Blog",
      "Latest post - https://example.com/blog/latest - Our newest article"));
    $("lt-add").addEventListener("click", function () {
      $("lt-sections").appendChild(sectionBlock("", "")); renderLT();
    });
    ["lt-name", "lt-desc"].forEach(function (id) { $(id).addEventListener("input", renderLT); });
    renderLT();
  }

  /* 4. RAG Chunk Visualizer — sliders, live update */
  if ($("rc-input")) {
    var renderRC = function () {
      var text = $("rc-input").value;
      var size = +$("rc-size").value, overlap = Math.min(+$("rc-overlap").value, size - 1);
      $("rc-size-out").textContent = size + " chars";
      $("rc-overlap-out").textContent = overlap + " chars";
      var chunks = text ? chunkText(text, size, overlap) : [];
      $("rc-count").textContent = chunks.length.toLocaleString();
      $("rc-tokens").textContent = estimateTokens(text).toLocaleString();
      $("rc-avg").textContent = chunks.length
        ? Math.round(chunks.reduce(function (a, c) { return a + c.text.length; }, 0) / chunks.length).toLocaleString() : "0";
      $("rc-avg-tokens").textContent = chunks.length
        ? Math.round(chunks.reduce(function (a, c) { return a + estimateTokens(c.text); }, 0) / chunks.length).toLocaleString() : "0";
      if (!chunks.length) { $("rc-output").textContent = "Paste some text to see how it will be chunked."; return; }
      var html = "", pos = 0;
      chunks.forEach(function (c, i) {
        if (i > 0 && c.start < chunks[i - 1].end) {
          html += '<span class="overlap" title="Overlap with previous chunk">' +
            esc(text.slice(c.start, Math.min(chunks[i - 1].end, c.end))) + "</span>";
          pos = Math.min(chunks[i - 1].end, c.end);
        } else pos = c.start;
        html += '<span class="chunk ' + (i % 2 ? "chunk-b" : "chunk-a") + '" title="Chunk ' + (i + 1) + '">' +
          esc(text.slice(pos, c.end)) + "</span>";
        pos = c.end;
      });
      $("rc-output").innerHTML = html;
    };
    ["rc-input", "rc-size", "rc-overlap"].forEach(function (id) { $(id).addEventListener("input", renderRC); });
    renderRC();
  }

  /* 5. MCP Config Generator — multiple servers, JSON validation */
  if ($("mcp-servers")) {
    var serverBlock = function (name, command, args, env) {
      var div = document.createElement("div"); div.className = "server-block";
      div.innerHTML = '<div class="block-head"><b>MCP server</b>' +
        '<button type="button" class="btn small danger mcp-remove">Remove</button></div>' +
        '<div class="row"><div class="field"><label>Server name</label>' +
        '<input type="text" class="mcp-name" placeholder="filesystem" value="' + esc(name || "") + '"></div>' +
        '<div class="field"><label>Command</label>' +
        '<input type="text" class="mcp-command" placeholder="npx" value="' + esc(command || "npx") + '"></div></div>' +
        '<div class="field"><label>Arguments <span class="hint">— one per line</span></label>' +
        '<textarea class="mcp-args" style="min-height:76px" placeholder="-y&#10;@modelcontextprotocol/server-filesystem&#10;/path/to/folder">' +
        esc(args || "") + "</textarea></div>" +
        '<div class="field" style="margin:0"><label>Environment variables <span class="hint">— KEY=value, one per line (optional)</span></label>' +
        '<textarea class="mcp-env" style="min-height:56px" placeholder="API_KEY=your-key-here">' + esc(env || "") + "</textarea></div>";
      div.querySelector(".mcp-remove").addEventListener("click", function () { div.remove(); renderMCP(); });
      div.querySelectorAll("input,textarea").forEach(function (el) { el.addEventListener("input", renderMCP); });
      return div;
    };
    var renderMCP = function () {
      var servers = $$("#mcp-servers .server-block").map(function (b) {
        var env = {};
        b.querySelector(".mcp-env").value.split("\n").forEach(function (l) {
          var i = l.indexOf("="); if (i > 0) env[l.slice(0, i).trim()] = l.slice(i + 1).trim();
        });
        return { name: b.querySelector(".mcp-name").value,
                 command: b.querySelector(".mcp-command").value,
                 args: b.querySelector(".mcp-args").value.split("\n").map(function (l) { return l.trim(); }).filter(Boolean),
                 env: env };
      });
      var json = JSON.stringify(buildMcpConfig(servers), null, 2);
      $("mcp-output").textContent = json;
      var status = $("mcp-valid");
      try { JSON.parse(json); status.textContent = "✓ Valid JSON — " + servers.length + " server" + (servers.length === 1 ? "" : "s");
            status.className = "valid-ok"; }
      catch (e) { status.textContent = "✗ Invalid JSON: " + e.message; status.className = "valid-bad"; }
    };
    $("mcp-servers").appendChild(serverBlock("filesystem", "npx",
      "-y\n@modelcontextprotocol/server-filesystem\n/path/to/folder", ""));
    $("mcp-add").addEventListener("click", function () {
      $("mcp-servers").appendChild(serverBlock("", "npx", "", "")); renderMCP();
    });
    renderMCP();
  }

  /* 6. AI Crawler robots.txt Generator — presets + per-crawler toggles */
  if ($("rb-list")) {
    var state = {}; /* ua -> "allow" | "block" */
    CRAWLERS.forEach(function (c) { state[c.ua] = "block"; });
    $("rb-list").innerHTML = CRAWLERS.map(function (c) {
      return '<label class="check"><input type="checkbox" class="rb-bot" value="' + esc(c.ua) + '" checked>' +
        "<span><strong>" + esc(c.ua) + "</strong> <span class=\"note\">" + esc(c.owner) + " · " + esc(c.type) +
        "</span><small>" + esc(c.desc) + "</small></span></label>";
    }).join("");
    var renderRB = function () {
      var rules = {};
      $$(".rb-bot").forEach(function (cb) { if (cb.checked) rules[cb.value] = state[cb.value]; });
      $("rb-output").textContent = buildRobots(rules);
      var blocked = Object.keys(rules).filter(function (k) { return rules[k] === "block"; }).length;
      var allowed = Object.keys(rules).length - blocked;
      $("rb-summary").textContent = blocked + " blocked · " + allowed + " allowed";
    };
    var setPreset = function (name) {
      CRAWLERS.forEach(function (c) {
        state[c.ua] = name === "allow-all" ? "allow"
          : name === "block-all" ? "block"
          : (c.type === "training" ? "block" : "allow"); /* block-training */
      });
      $$(".rb-bot").forEach(function (cb) { cb.checked = true; });
      $$("[data-preset]").forEach(function (b) {
        b.classList.toggle("active", b.getAttribute("data-preset") === name);
      });
      renderRB();
    };
    $$("[data-preset]").forEach(function (b) {
      b.addEventListener("click", function () { setPreset(b.getAttribute("data-preset")); });
    });
    $$(".rb-bot").forEach(function (cb) { cb.addEventListener("change", renderRB); });
    setPreset("block-training");
  }
}
