"use client";

import React, { useCallback, useEffect, useState } from "react";
import { adminFetch } from "../lib/apiClient";
import { inboxAction } from "./useInbox";
import AiLimits, { formatClock } from "./AiLimits";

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
      {ai ? <AiBar ai={ai} onChange={change} onRefresh={load} /> : !error && <p className="admin-hint">იტვირთება...</p>}
    </section>
  );
}

// The inbox assistant's mode and channels (lib/server/inboxAi.js).
function AiBar({ ai, onChange, onRefresh }) {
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
      {!ai.ready && <small className="wa-warn">ჩასართავად Vercel-ში საჭიროა GEMINI_API_KEY ან OPENROUTER_API_KEY.</small>}
      {ai.pilot && (
        <small className="wa-warn">
          🧪 სატესტო (პილოტ) რეჟიმი: AI კლიენტს არაფერს უგზავნის. ყველა პასუხი და მენეჯერისთვის მზა მოთხოვნა
          მონახაზია, რომელსაც თქვენ ამოწმებთ და აგზავნით.
          {ai.savedMode === "auto" && " (არჩეული იყო „ავტომატური“: პილოტში ის მონახაზად მუშაობს.)"}
        </small>
      )}
      {ai.mode === "suggest" && <small>AI წერს მონახაზს, თქვენ აგზავნით.</small>}
      {ai.mode === "auto" && <small>AI თვითონ პასუხობს; ჩატში თქვენ თუ დაწერეთ, იქ 4 საათი ჩუმადაა.</small>}
      {ai.ready && ai.usage && <AiLimits usage={ai.usage} onRefresh={onRefresh} />}
      {ai.ready && ai.chatLearn && <AiChatLearn learn={ai.chatLearn} onChange={onChange} />}
      {ai.ready && ai.forward && <ManagerSwitch forward={ai.forward} onSaved={onRefresh} />}
      {ai.ready && ai.ruleParts && <AiRules parts={ai.ruleParts} old={ai.oldRules || ""} onSaved={onRefresh} />}
      {ai.ready && ai.forward && <AiForward forward={ai.forward} onSaved={onRefresh} />}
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

const TEMPLATE_STATUS = {
  APPROVED: ["✅ დამტკიცებულია", "wa-connected"],
  PENDING: ["⏳ Meta ამოწმებს (ჩვეულებრივ რამდენიმე წუთი)", ""],
  REJECTED: ["❌ Meta-მ უარყო", "wa-warn"],
};

// The owner's one-click switch: requests and bookings go to the manager only
// while it is on (lib/server/tourRequests.js).
function ManagerSwitch({ forward, onSaved }) {
  const [on, setOn] = useState(forward.enabled);
  const [state, setState] = useState(null);
  useEffect(() => setOn(forward.enabled), [forward.enabled]);
  const who = `${forward.name || "მენეჯერი"}${forward.phone ? ` (+${forward.phone})` : ""}`;
  const toggle = async () => {
    setState({ busy: true });
    try {
      const saved = await inboxAction({ action: "forward-settings", enabled: !on });
      setOn(Boolean(saved.enabled));
      setState(null);
      onSaved();
    } catch (err) {
      setState({ error: err.message });
    }
  };
  return (
    <div className={`manager-switch${on ? " is-on" : ""}`}>
      <div>
        <strong>📨 მენეჯერთან გაგზავნა: {on ? "ჩართულია" : "გამორთულია"}</strong>
        <small className="admin-hint">
          {on
            ? `მოთხოვნები და ჯავშნები ეგზავნება: ${who}.`
            : "მენეჯერს არაფერი ეგზავნება. ყველაფერი მხოლოდ თქვენს Telegram-ში მოდის."}
        </small>
        {state?.error && <span className="wa-warn">{state.error}</span>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="მენეჯერთან გაგზავნა"
        className={on ? "admin-btn-ghost" : "admin-btn-primary"}
        onClick={toggle}
        disabled={Boolean(state?.busy)}
      >
        {state?.busy ? "..." : on ? "გამორთვა" : "ჩართვა"}
      </button>
    </div>
  );
}

// Where ready tour requests are forwarded (lib/server/tourRequests.js), and
// the WhatsApp template used when the manager has not written in 24 hours.
function AiForward({ forward, onSaved }) {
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
      if (body.action === "forward-settings") onSaved();
    } catch (err) {
      setStatus({ error: err.message });
    }
  };

  const [templateLabel, templateClass] = template ? TEMPLATE_STATUS[template.status] || [template.status, "wa-warn"] : [];
  return (
    <details className="inbox-ai-rules" onToggle={(e) => e.currentTarget.open && template === undefined && loadTemplate()}>
      <summary>
        ⚙️ მენეჯერის ნომერი და შაბლონი{" "}
        {forward.phone ? `→ ${forward.name || "მენეჯერი"} (+${forward.phone})` : "(ნომერი არ არის მითითებული)"}
      </summary>
      <p className="admin-hint">
        მენეჯერი თითო შეკვეთაზე იღებს ერთ მოკლე შეტყობინებას: ტური ან ტრანსფერი, კლიენტის სახელი და საიდან მოგვწერა,
        თარიღი, დრო, ხალხი, მანქანა და ფასი. კლიენტის ტელეფონი და მეილი მას არ ეგზავნება, ისინი მხოლოდ თქვენს
        Telegram-შია. თუ ფასი საიტზეა, მოთხოვნა მენეჯერთან მიდის მას შემდეგ, რაც კლიენტი ფასს უპასუხებს. ცვლილებაზე
        მიდის ერთი მოკლე ხაზი, პირველ შეტყობინებაზე პასუხად (WhatsApp გაგზავნილი ტექსტის შესწორებას არ უშვებს).
        მუშაობს „ავტომატურ“ რეჟიმში. ბოლო შეტყობინებიდან ~22 საათში AI მენეჯერს სთხოვს, უპასუხოს ერთი სიტყვით, რომ
        24-საათიანი ფანჯარა ღია დარჩეს.
      </p>
      <div className="tpl-form">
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
          onClick={() => run({ action: "forward-settings", phone: form.phone, name: form.name }, "✓ შენახულია.")}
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

// The owner's rules in four parts (lib/ai/ownerRules.ts), added to every
// request; they win over the built-in ones.
const RULE_PARTS = {
  general: ["1. ზოგადი წესები", "ენა, გრამატიკა, მოკლე პასუხი, გიდოს წარდგენა, კომპანიის სახელი, ნომრის თხოვნა."],
  tours: ["2. ტურების წესები", "ჯერ ჩვენი აქტიური ტურები, განსხვავებულ ტურზე ყველაფრის გამოკითხვა და მერე მენეჯერი."],
  transfers: ["3. ტრანსფერის წესები", "ფასი საიტიდან, სწორი მანქანა ხალხის რაოდენობაზე, მოკლე პასუხი."],
  manager: ["4. მენეჯერის წესები", "ერთი შეკვეთა — ერთი მოკლე მოთხოვნა. შეტყობინების ფორმა (აიქონები, რიგი) საიტშია ჩადებული და აქედან არ იცვლება."],
};
const lineCount = (text) => text.split("\n").filter((l) => l.trim()).length;

function AiRules({ parts, old, onSaved }) {
  return (
    <section className="ai-rule-parts" aria-labelledby="ai-rules-title">
      <strong id="ai-rules-title">📝 AI-ის წესები</strong>
      <p className="admin-hint">
        დააჭირეთ ნაწილს, რომ წაიკითხოთ ან შეცვალოთ. ტექსტი ინგლისურადაა, რადგან AI ასე უკეთ იგებს; თქვენ ქართულადაც შეგიძლიათ
        დაამატოთ. თითო წესი ცალკე ხაზზე.
      </p>
      {parts.map((p) => (
        <RuleBox
          key={p.key}
          title={RULE_PARTS[p.key][0]}
          hint={RULE_PARTS[p.key][1]}
          saved={p.text}
          original={p.original}
          max={4000}
          save={(text) => inboxAction({ action: "ai-rules", part: p.key, text })}
          onSaved={onSaved}
        />
      ))}
      {old.trim() && (
        <RuleBox
          title="ძველი წესები, რომლებიც ოთხ ნაწილში არ არის"
          hint="ესეც მოქმედებს. გადაიტანეთ შესაბამის ნაწილში, ან წაშალეთ ტექსტი და შეინახეთ."
          saved={old}
          max={8000}
          save={(text) => inboxAction({ action: "ai-instructions", text })}
          onSaved={onSaved}
        />
      )}
    </section>
  );
}

function RuleBox({ title, hint, saved, original, max, save, onSaved }) {
  const [text, setText] = useState(saved);
  const [status, setStatus] = useState(null);
  const changed = text !== saved;
  // A save (here or in another tab) brings the stored text back in.
  useEffect(() => setText(saved), [saved]);

  const run = async (value) => {
    setStatus({ busy: true });
    try {
      await save(value);
      await onSaved();
      setStatus({ ok: "✓ შენახულია. AI ამას მომდევნო პასუხიდან გაითვალისწინებს." });
    } catch (err) {
      setStatus({ error: err.message });
    }
  };

  return (
    <details className="inbox-ai-rules">
      <summary>
        {title} <span className="ai-rule-count">({lineCount(saved)} წესი)</span>
      </summary>
      <p className="admin-hint">{hint}</p>
      <textarea className="tpl-input" rows={12} aria-label={title} value={text} onChange={(e) => setText(e.target.value)} maxLength={max} />
      <div className="admin-form-actions">
        <button type="button" className="admin-btn-primary" onClick={() => run(text)} disabled={status?.busy || !changed}>
          {status?.busy ? "..." : "შენახვა"}
        </button>
        {original !== undefined && text !== original && (
          <button type="button" className="admin-btn-ghost" onClick={() => setText(original)} disabled={status?.busy}>
            საწყისი ტექსტი
          </button>
        )}
        <small>
          {text.length} / {max}
        </small>
        {status?.ok && !changed && <span className="wa-connected">{status.ok}</span>}
        {status?.error && <span className="wa-warn">{status.error}</span>}
      </div>
    </details>
  );
}
