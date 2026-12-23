"use client";

import React, { useCallback, useEffect, useState } from "react";
import { adminFetch } from "../lib/apiClient";
import { inboxAction } from "./useInbox";

// The assistant's settings for WhatsApp, Messenger and Instagram, shown in
// the "AI ასისტენტი" tab: mode and channels, today's usage of the free
// models, the owner's rules and forwarding to the manager
// (lib/server/inboxAi.js). Learning from the team's replies is paused.

const CHANNELS = {
  whatsapp: { label: "WhatsApp" },
  messenger: { label: "Messenger" },
  instagram: { label: "Instagram" },
  email: { label: "E-mail" },
};

const AI_MODES = [
  ["off", "გამორთული"],
  ["suggest", "მონახაზი"],
  ["auto", "ავტომატური"],
];

export default function AiChannelSettings() {
  const [ai, setAi] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      const res = await adminFetch("/api/admin/inbox?ai=1");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setAi(data.ai);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const change = async (body) => {
    try {
      setAi(await inboxAction(body));
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <section className="pqm-card">
      <h3>💬 WhatsApp, Messenger, Instagram, E-mail</h3>
      {error && <p className="wa-warn">{error}</p>}
      {ai ? <AiBar ai={ai} onChange={change} /> : !error && <p className="admin-hint">იტვირთება...</p>}
    </section>
  );
}

// The inbox assistant's mode and channels (lib/server/inboxAi.js).
function AiBar({ ai, onChange }) {
  const save = (patch) => onChange({ action: "ai-settings", mode: ai.mode, channels: ai.channels, ...patch });
  return (
    <div className="inbox-ai-bar">
      <strong>🤖 AI პასუხები:</strong>
      <div className="inbox-filters" role="group" aria-label="AI რეჟიმი">
        {AI_MODES.map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            className={`inbox-filter${ai.mode === mode ? " is-active" : ""}`}
            onClick={() => save({ mode })}
            disabled={(!ai.ready && mode !== "off") || (ai.pilot && mode === "auto")}
            title={ai.pilot && mode === "auto" ? "სატესტო რეჟიმში გამორთულია" : ""}
          >
            {label}
          </button>
        ))}
      </div>
      {ai.mode !== "off" &&
        Object.entries(CHANNELS).map(([key, info]) => (
          <label key={key} className="inbox-ai-channel">
            <input
              type="checkbox"
              checked={ai.channels[key] !== false}
              onChange={(e) => save({ channels: { ...ai.channels, [key]: e.target.checked } })}
            />
            {info.label}
          </label>
        ))}
      {ai.mode !== "off" && ai.channels.email !== false && (
        <label className="inbox-ai-channel">
          <input type="checkbox" checked={ai.emailAuto === true} onChange={(e) => save({ emailAuto: e.target.checked })} />
          📧 მეილზე AI პასუხს თვითონ აგზავნის (სატესტო რეჟიმშიც; მზა შეკვეთას მენეჯერსაც თვითონ უგზავნის)
        </label>
      )}
      {!ai.ready && <small className="wa-warn">ჩასართავად Vercel-ში საჭიროა GEMINI_API_KEY, GROQ_API_KEY ან OPENROUTER_API_KEY.</small>}
      {ai.pilot && (
        <small className="wa-warn">
          🧪 სატესტო (პილოტ) რეჟიმი: AI კლიენტს არაფერს უგზავნის. ყველა პასუხი და მენეჯერისთვის მზა მოთხოვნა
          მონახაზია, რომელსაც თქვენ ამოწმებთ და აგზავნით.
          {ai.savedMode === "auto" && " (არჩეული იყო „ავტომატური“: პილოტში ის მონახაზად მუშაობს.)"}
        </small>
      )}
      {ai.mode === "suggest" && <small>AI წერს მონახაზს, თქვენ აგზავნით.</small>}
      {ai.mode === "auto" && <small>AI თვითონ პასუხობს; ჩატში თქვენ თუ დაწერეთ, იქ 3 საათი ჩუმადაა.</small>}
      {ai.ready && ai.usage && <AiUsage usage={ai.usage} />}
      {ai.ready && ai.chatLearn && <AiChatLearn learn={ai.chatLearn} onChange={onChange} />}
      {ai.ready && <AiInstructions saved={ai.instructions || ""} />}
      {ai.ready && ai.forward && <AiForward forward={ai.forward} />}
    </div>
  );
}


const formatClock = (ms) => new Date(ms).toLocaleString("ka-GE", { hour: "2-digit", minute: "2-digit" });

// Today's Gemini requests per model, the daily reset and the last error.
// Google does not report what is left, so the limit shows once a 429 has
// named it (it is also on aistudio.google.com/rate-limit).
function AiUsage({ usage }) {
  const [test, setTest] = useState(null);
  const [question, setQuestion] = useState("");

  const runTest = async () => {
    setTest({ busy: true });
    try {
      const { reply, ms, model, compact, briefMs, examples, requestReady, requestSummary, offer } = await inboxAction({ action: "ai-test", question });
      setTest({
        ok:
          `✓ მუშაობს (${(ms / 1000).toFixed(1)} წმ, ${model.replace("gemini-", "")}${compact ? ", მოკლე ინსტრუქციით" : ""}, ინფორმაცია ${(briefMs / 1000).toFixed(1)} წმ, თქვენი ${examples} მაგალითი): „${reply}“` +
          (requestReady ? ` 📨 მზა მოთხოვნაა — გადაეგზავნებოდა მენეჯერს: ${requestSummary}` : "") +
          (offer ? ` 💰 ფასის შეთავაზება საიტიდან: ${offer.total} ₾ — „${offer.text.replace("{PRICE}", `${offer.total} ₾`)}“` : ""),
      });
    } catch (err) {
      setTest({ error: err.message });
    }
  };

  const allSpent = usage.models.every((m) => m.exhausted);
  return (
    <div className="inbox-ai-usage">
      <span>
        დღეს გამოყენებული:{" "}
        {usage.models.map((m, i) => (
          <span key={m.name} className={m.exhausted ? "wa-warn" : ""}>
            {i > 0 && " · "}
            {m.name.replace("gemini-", "")}: <strong>{m.used}</strong>
            {m.limit ? ` / ${m.limit}` : ""}
            {m.exhausted && " (ამოიწურა)"}
          </span>
        ))}
      </span>
      {usage.keys?.length > 0 && <AiKeys keys={usage.keys} resetAt={usage.resetAt} />}
      <span>
        ლიმიტი განახლდება: <strong>{formatClock(usage.resetAt)}</strong>
        {allSpent && <span className="wa-warn"> — მანამდე AI ვერ უპასუხებს</span>}
      </span>
      {usage.lastOkAt && <span>ბოლო წარმატებული პასუხი: {formatClock(usage.lastOkAt)}</span>}
      {usage.lastError && (!usage.lastOkAt || usage.lastError.at > usage.lastOkAt) && (
        <span className="wa-warn">
          ბოლო შეცდომა ({formatClock(usage.lastError.at)}, {usage.lastError.model}, {usage.lastError.status}): {usage.lastError.message}
        </span>
      )}
      <span className="inbox-ai-test">
        <textarea
          className="tpl-input"
          rows={question.includes("\n") ? 6 : 1}
          placeholder="სატესტო კითხვა (ცარიელი — „ტურები გაქვთ საქართველოში?“). მთელი ჩატისთვის: შეტყობინებები --- ხაზით გამოყავით, AI-ს პასუხი დაიწყეთ „AI:“-ით."
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button type="button" className="admin-btn-ghost wa-reconnect" onClick={runTest} disabled={test?.busy}>
          {test?.busy ? "..." : "შემოწმება"}
        </button>
      </span>
      {test?.ok && <span className="wa-connected">{test.ok}</span>}
      {test?.error && <span className="wa-warn">{test.error}</span>}
    </div>
  );
}

// Learning from chats (lib/server/chatLearning.js): the team's replies with
// prices and conditions become knowledge-base entries by themselves, every
// 20 minutes; text the admin selects in a chat ("🧠 ასწავლე AI-ს") at once.
function AiChatLearn({ learn, onChange }) {
  const [run, setRun] = useState(null);
  const now = async () => {
    setRun({ busy: true });
    try {
      const res = await inboxAction({ action: "ai-chat-learn-now" });
      const r = res.run || {};
      setRun({ ok: r.busy ? "ახლა უკვე სწავლობს, ცოტა ხანში სცადეთ." : `წაიკითხა ${r.read || 0} პასუხი, ისწავლა ${r.saved || 0}${r.titles?.length ? `: ${r.titles.join(" · ")}` : ""}` });
    } catch (err) {
      setRun({ error: err.message });
    }
  };
  return (
    <div className="inbox-ai-usage">
      <label className="inbox-ai-channel">
        <input type="checkbox" checked={learn.on} onChange={(e) => onChange({ action: "ai-chat-learn-settings", on: e.target.checked })} />
        🧠 AI თვითონ სწავლობს გუნდის პასუხებიდან (ფასები, პირობები, სერვისები → ცოდნის ბაზა)
      </label>
      <span>
        ნასწავლი ჩანაწერები: <strong>{learn.saved}</strong>
        {learn.at && ` · ბოლოს წაიკითხა ${formatClock(learn.at)}-ზე`}
        {learn.last?.length > 0 && ` · ბოლოს ისწავლა: ${learn.last.join(" · ")}`}
      </span>
      <small className="admin-hint">
        ყველა ნასწავლი ჩანაწერი ჩანს ქვემოთ, ცოდნის ბაზაში (ავტორი „🤖 AI · ჩატიდან“): შეგიძლიათ შეასწოროთ ან დაარქივოთ. ჩატში ხელით
        ასასწავლად მონიშნეთ ტექსტი და დააჭირეთ „🧠 ასწავლე AI-ს“.
      </small>
      {learn.on && (
        <span>
          <button type="button" className="admin-btn-ghost wa-reconnect" onClick={now} disabled={run?.busy}>
            {run?.busy ? "..." : "ახლავე წაიკითხე ახალი პასუხები"}
          </button>
        </span>
      )}
      {run?.ok && <span className="wa-connected">{run.ok}</span>}
      {run?.error && <span className="wa-warn">{run.error}</span>}
    </div>
  );
}

// Every Gemini / Groq / OpenRouter account (API key in Vercel: GEMINI_API_KEY,
// GEMINI_API_KEY_2 ...) with today's requests. When one account's quota is
// spent, the next one answers by itself (lib/ai/keys.ts).
function AiKeys({ keys, resetAt }) {
  const [check, setCheck] = useState(null);
  const runCheck = async () => {
    setCheck({ busy: true });
    try {
      setCheck({ list: (await inboxAction({ action: "ai-keys-check" })).keys || [] });
    } catch (err) {
      setCheck({ error: err.message });
    }
  };
  const checked = (k) => check?.list?.find((c) => c.provider === k.provider && c.index === k.index);
  const count = (p) => keys.filter((k) => k.provider === p).length;
  const label = { gemini: "Gemini", groq: "Groq", openrouter: "OpenRouter" };
  const status = (k) => {
    if (k.exhausted) return [`დღის ლიმიტი ამოიწურა, ჩაირთვება ${formatClock(resetAt)}-ზე`, "wa-warn"];
    if (k.lastStatus === 429) return ["წუთის ლიმიტი, 1 წუთში ისევ ჩაირთვება", "wa-warn"];
    if (k.lastStatus === 401 || k.lastStatus === 403) return ["გასაღები არასწორია ან გაუქმებულია", "wa-warn"];
    if (k.lastStatus === "ok") return ["✓ მუშაობს", "wa-connected"];
    if (k.lastStatus) return [`ბოლოს შეცდომა: ${k.lastStatus}`, ""];
    return ["დღეს ჯერ არ გამოყენებულა", ""];
  };
  return (
    <span>
      ანგარიშები: Gemini <strong>{count("gemini")}</strong> · Groq <strong>{count("groq")}</strong> · OpenRouter <strong>{count("openrouter")}</strong>
      {keys.map((k) => {
        const [text, cls] = status(k);
        return (
          <span key={`${k.provider}${k.index}`} style={{ display: "block" }}>
            {label[k.provider]} {k.index + 1} (…{k.end}): დღეს <strong>{k.used}</strong> მოთხოვნა
            {k.limit ? ` / ლიმიტი ${k.limit}` : ""}
            {k.failed ? `, ${k.failed} უარი` : ""} — <span className={cls}>{text}</span>
            {checked(k) &&
              (checked(k).ok ? (
                <span className="wa-connected"> · გასაღები სწორია ✓</span>
              ) : (
                <span className="wa-warn"> · გასაღები არ მუშაობს ({checked(k).status || "ქსელი"}): {checked(k).message}</span>
              ))}
          </span>
        );
      })}
      <button type="button" className="admin-btn-ghost wa-reconnect" onClick={runCheck} disabled={check?.busy}>
        {check?.busy ? "..." : "გასაღებების შემოწმება"}
      </button>
      {check?.error && <span className="wa-warn"> {check.error}</span>}
    </span>
  );
}

const TEMPLATE_STATUS = {
  APPROVED: ["✅ დამტკიცებულია", "wa-connected"],
  PENDING: ["⏳ Meta ამოწმებს (ჩვეულებრივ რამდენიმე წუთი)", ""],
  REJECTED: ["❌ Meta-მ უარყო", "wa-warn"],
};

// Where ready tour requests are forwarded (lib/server/tourRequests.js), and
// the WhatsApp template used when the manager has not written in 24 hours.
function AiForward({ forward }) {
  const [form, setForm] = useState(forward);
  const [template, setTemplate] = useState(undefined);
  const [status, setStatus] = useState(null);
  const savedKey = JSON.stringify(forward);
  useEffect(() => setForm(JSON.parse(savedKey)), [savedKey]);
  const changed = JSON.stringify(form) !== savedKey;
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const loadTemplate = async () => {
    try {
      setTemplate((await inboxAction({ action: "forward-status" })).template);
    } catch (err) {
      setTemplate({ status: "ERROR", reason: err.message });
    }
  };

  const run = async (body, done) => {
    setStatus({ busy: body.action });
    try {
      const data = await inboxAction(body);
      if ("template" in data) setTemplate(data.template);
      setStatus({ ok: done });
    } catch (err) {
      setStatus({ error: err.message });
    }
  };

  const [templateLabel, templateClass] = template ? TEMPLATE_STATUS[template.status] || [template.status, "wa-warn"] : [];
  return (
    <details className="inbox-ai-rules" onToggle={(e) => e.currentTarget.open && template === undefined && loadTemplate()}>
      <summary>
        📨 მზა მოთხოვნების გადაგზავნა{" "}
        {forward.enabled ? `→ ${forward.name || "მენეჯერი"} (+${forward.phone})` : "(გამორთულია)"}
      </summary>
      <p className="admin-hint">
        როცა კლიენტმა ყველაფერი თქვა, რაც ტურის დასაგეგმად საჭიროა (რა/სად, თარიღი, რამდენი კაცი, საიდან აიყვანონ), AI
        კლიენტს სწერს, რომ მოთხოვნა მიღებულია და მენეჯერს გადაეცა, მოთხოვნას კი მაშინვე WhatsApp-ით უგზავნის ამ ნომერს
        (თითო კლიენტს დღეში ერთხელ). მენეჯერი იღებს მხოლოდ ტურის დეტალებს ქართულად — კლიენტის სახელს, ნომერს და
        კონტაქტს არა; ისინი მხოლოდ თქვენს Telegram-ის ასლშია. მუშაობს „ავტომატურ“ რეჟიმში. მენეჯერის ბოლო
        შეტყობინებიდან ~22 საათში AI მას სწერს სატესტო შეტყობინებას და სთხოვს რამე უპასუხოს, რომ 24-საათიანი ფანჯარა
        ღია დარჩეს.
      </p>
      <div className="tpl-form">
        <label className="inbox-ai-channel">
          <input type="checkbox" checked={form.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
          ჩართულია
        </label>
        <label className="tpl-field">
          <span>სახელი</span>
          <input type="text" className="tpl-input" value={form.name} onChange={(e) => set({ name: e.target.value })} />
        </label>
        <label className="tpl-field">
          <span>WhatsApp ნომერი (ქვეყნის კოდით)</span>
          <input type="tel" className="tpl-input" value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
        </label>
      </div>
      <div className="admin-form-actions">
        <button
          type="button"
          className="admin-btn-primary"
          onClick={() => run({ action: "forward-settings", ...form }, "✓ შენახულია.")}
          disabled={Boolean(status?.busy) || !changed}
        >
          {status?.busy === "forward-settings" ? "..." : "შენახვა"}
        </button>
        {status?.ok && !changed && <span className="wa-connected">{status.ok}</span>}
        {status?.error && <span className="wa-warn">{status.error}</span>}
      </div>
      <p className="admin-hint">
        WhatsApp-ის შაბლონი „tour_request_details“ (საჭიროა, როცა მენეჯერს ბოლო 24 საათში არ მოუწერია):{" "}
        {template === undefined ? (
          "..."
        ) : template === null ? (
          <>
            ჯერ არ არის შექმნილი.{" "}
            <button
              type="button"
              className="admin-btn-ghost wa-reconnect"
              onClick={() => run({ action: "forward-template" }, "✓ შაბლონი გაიგზავნა Meta-ზე დასამტკიცებლად.")}
              disabled={Boolean(status?.busy)}
            >
              {status?.busy === "forward-template" ? "..." : "შაბლონის შექმნა"}
            </button>
          </>
        ) : (
          <>
            <span className={templateClass}>{templateLabel}</span>
            {template.reason && template.reason !== "NONE" && ` — ${template.reason}`}{" "}
            <button type="button" className="admin-btn-ghost wa-reconnect" onClick={loadTemplate}>
              განახლება
            </button>
          </>
        )}
      </p>
    </details>
  );
}

// The owner's rules for the assistant, added to every request (they win over
// the built-in ones). Text from Word or anywhere else can be pasted in.
function AiInstructions({ saved }) {
  const [text, setText] = useState(saved);
  const [status, setStatus] = useState(null);
  const changed = text !== saved;
  // A save (here or in another tab) brings the stored text back in.
  useEffect(() => setText(saved), [saved]);

  const save = async () => {
    setStatus({ busy: true });
    try {
      await inboxAction({ action: "ai-instructions", text });
      setStatus({ ok: "✓ შენახულია — AI ამას მომდევნო პასუხიდან გაითვალისწინებს." });
    } catch (err) {
      setStatus({ error: err.message });
    }
  };

  return (
    <details className="inbox-ai-rules">
      <summary>📝 AI-ის წესები {saved.trim() ? `(${saved.trim().split("\n").filter(Boolean).length} ხაზი)` : "(ცარიელი)"}</summary>
      <p className="admin-hint">
        დაწერეთ ან Word-იდან ჩააკოპირეთ, რა უნდა გაითვალისწინოს AI-მ, თითო წესი ცალკე ხაზზე. მაგ.: „კომპანიის სახელი ყოველთვის
        ლათინურად დაწერე: Georgia Trips (არა „ჯორჯიატრიპსი“)“. ეს წესები AI-ის სხვა წესებზე მაღლა დგას.
      </p>
      <textarea className="tpl-input" rows={8} value={text} onChange={(e) => setText(e.target.value)} maxLength={8000} />
      <div className="admin-form-actions">
        <button type="button" className="admin-btn-primary" onClick={save} disabled={status?.busy || !changed}>
          {status?.busy ? "..." : "შენახვა"}
        </button>
        <small>{text.length} / 8000</small>
        {status?.ok && !changed && <span className="wa-connected">{status.ok}</span>}
        {status?.error && <span className="wa-warn">{status.error}</span>}
      </div>
    </details>
  );
}
