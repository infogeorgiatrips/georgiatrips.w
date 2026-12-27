"use client";

import React, { useEffect, useState } from "react";
import { inboxAction } from "./useInbox";

// Today's free AI quota at a glance (lib/server/inboxAi.js usageView). A free
// quota belongs to one model on one account, so each account shows one mark
// per model: full while it can answer, hollow once its day is spent. The
// assistant moves on to the next free one by itself.

export const formatClock = (ms) => new Date(ms).toLocaleString("ka-GE", { hour: "2-digit", minute: "2-digit" });

const PROVIDERS = {
  gemini: { name: "Gemini", role: "მთავარი (Google): კლიენტებს პირველი პასუხობს" },
  openrouter: { name: "OpenRouter", role: "სათადარიგო: სხვადასხვა კომპანიის უფასო მოდელები" },
  claude: { name: "Claude", role: "ფასიანი: მხოლოდ თუ უფასოები ვერ პასუხობენ" },
};

const shortName = (model) => model.replace(/^.*\//, "").replace(/^gemini-/, "").replace(/:free$/, "");

function duration(ms) {
  const min = Math.max(1, Math.round(ms / 60000));
  const h = Math.floor(min / 60);
  return h ? `${h} სთ ${min % 60} წთ` : `${min} წთ`;
}

// A key the provider refuses answers nothing, whatever its quota.
const refused = (k) => k.lastStatus === 401 || k.lastStatus === 403;
const freeModels = (k) => (refused(k) ? 0 : k.models.filter((m) => !m.spent).length);

// The accounts and models of the day as counts; also used for the headline.
export function summarize(usage) {
  const providers = Object.keys(PROVIDERS)
    .map((id) => {
      const accounts = (usage.keys || []).filter((k) => k.provider === id);
      const models = (usage.models || []).filter((m) => m.provider === id);
      const sum = (count) => accounts.reduce((n, a) => n + count(a), 0);
      return { id, accounts, models, total: sum((a) => a.models.length), free: sum(freeModels) };
    })
    .filter((p) => p.models.length);
  const total = providers.reduce((n, p) => n + p.total, 0);
  const free = providers.reduce((n, p) => n + p.free, 0);
  // Claude has no free quota to run out of.
  const paid = providers.some((p) => p.id === "claude");
  const failing = Boolean(usage.lastError) && usage.lastError.at > (usage.lastOkAt || 0);
  const state = !free && !paid ? "spent" : failing ? "failing" : free < total ? "partial" : "ok";
  return { providers, total, free, state };
}

const HEADLINE = {
  ok: ["AI მუშაობს", "ყველა ანგარიში თავისუფალია."],
  partial: ["AI მუშაობს", "ნაწილი ახლა მიუწვდომელია, კლიენტებს თავისუფალი ანგარიშები პასუხობენ."],
  failing: ["ბოლო მოთხოვნას AI-მ ვერ უპასუხა", ""],
  spent: ["დღევანდელი ლიმიტი ამოიწურა", "კლიენტს ეგზავნება, რომ გუნდი მალე უპასუხებს. გთხოვთ, ნახოთ ჩატები."],
};

// Why the last request failed: not every failure is an overloaded model.
const RETRIES = "AI თვითონ სცდის თავიდან.";
const FAILURES = {
  429: `მოდელების ლიმიტი ამოიწურა. ${RETRIES}`,
  503: `Google-ის მოდელები გადატვირთულია. ${RETRIES}`,
  unavailable: `მოდელებთან კავშირი ვერ დამყარდა. ${RETRIES}`,
  timeout: `მოდელებმა დროულად ვერ უპასუხეს. ${RETRIES}`,
  app: "შეცდომა საიტშია, მოდელები მუშაობს. ტექსტი ნახეთ ქვემოთ, ტექნიკურ დეტალებში.",
};
const failureText = (error) => FAILURES[error?.status] || `მოდელებმა ვერ უპასუხეს. ${RETRIES}`;

const SOURCE_STATUS = {
  ok: (s) => `გამოიყენება (…${s.end})`,
  empty: () => "ცარიელია",
  invalid: () => "გასაღებს არ ჰგავს, ხელახლა ჩააკოპირეთ",
  unnamed: (s) => `Google-ის გასაღებია (…${s.end}), მაგრამ სახელში GEMINI არ წერია და არ გამოიყენება. დაარქვით მაგ. GEMINI_API_KEY_5`,
  duplicate: (s) => (s.sameAs === s.name ? "ერთი და იგივე გასაღები ორჯერ წერია" : `იგივე გასაღებია, რაც ${s.sameAs}`),
};
// Why a model did not answer, in plain words.
const REFUSALS = { 429: "ლიმიტი", 503: "გადატვირთული იყო", 500: "Google-ის შეცდომა", timeout: "დააგვიანა", invalid_output: "არასწორი პასუხი", 404: "მოდელი არ არსებობს", 401: "გასაღები", 403: "გასაღები" };
const refusals = (m) => Object.entries(m.refused || {}).map(([why, n]) => `${REFUSALS[why] || why}: ${n}`).join(", ");

const sourceText = (s) => `${s.name}: ${SOURCE_STATUS[s.status](s)}`;

// Who answers the next customer: the best model on the first account that
// still has it, then the next model (lib/ai/keys.ts).
function nextUp({ providers }) {
  for (const p of providers) {
    for (const m of p.models) {
      const k = p.accounts.find((a) => !refused(a) && a.models.some((x) => x.name === m.name && !x.spent));
      if (k) return `${PROVIDERS[p.id].name}, ანგარიში ${k.index + 1}, ${shortName(m.name)}`;
    }
  }
  return "";
}

function accountNote(k) {
  if (refused(k)) return "გასაღები არასწორია ან გაუქმებულია";
  if (k.lastStatus === 429 && k.models.some((m) => !m.spent)) return "წუთიერი ლიმიტი, მალე ისევ ჩაირთვება";
  return "";
}

const slotLabel = (m) => `${shortName(m.name)}: ${m.spent ? "ამოიწურა" : "თავისუფალია"}, დღეს ${m.used}${m.limit ? ` / ${m.limit}` : ""}`;

function Account({ account: k, check }) {
  const free = freeModels(k);
  const note = check && !check.ok ? `გასაღები არ მუშაობს (${check.status || "ქსელი"}): ${check.message}` : accountNote(k);
  return (
    <li className="ail-account">
      <span className="ail-account-name">
        ანგარიში {k.index + 1} <small>…{k.end}</small>
      </span>
      <span className="ail-slots" role="img" aria-label={k.models.map(slotLabel).join("; ")}>
        {k.models.map((m) => (
          <span key={m.name} className={`ail-slot${m.spent || refused(k) ? " is-spent" : ""}`} title={slotLabel(m)} />
        ))}
      </span>
      <span className="ail-account-count">
        {free ? `${free}/${k.models.length} თავისუფალი` : refused(k) ? "არ მუშაობს" : "ამოიწურა"} · დღეს {k.used}
      </span>
      {note && <span className="ail-note">{note}</span>}
      {check?.ok && <span className="ail-note is-ok">✓ გასაღები სწორია</span>}
    </li>
  );
}

function Provider({ provider: p, checks, problems }) {
  const info = PROVIDERS[p.id];
  const status = p.id === "claude" ? ["ჩართულია", "ok"] : !p.free ? [p.accounts.every(refused) ? "არ მუშაობს" : "ამოიწურა", "spent"] : p.free < p.total ? ["მუშაობს", "partial"] : ["თავისუფალია", "ok"];
  return (
    <section className="ail-provider">
      <header>
        <h4>{info.name}</h4>
        <span className={`ail-pill is-${status[1]}`}>{status[0]}</span>
      </header>
      <p>{info.role}</p>
      {p.accounts.length > 0 && (
        <ul>
          {p.accounts.map((k) => (
            <Account key={k.index} account={k} check={checks?.find((c) => c.provider === k.provider && c.index === k.index)} />
          ))}
        </ul>
      )}
      {problems.map((s, i) => (
        <span key={s.name + i} className="ail-note">{sourceText(s)}</span>
      ))}
      {p.id === "gemini" && (
        <p>
          საიტი ახლა {p.accounts.length} სხვადასხვა გასაღებს ხედავს. თუ Vercel-ში მეტია, შეამოწმეთ, რომ ცვლადს „Production“ აქვს მონიშნული, და გააკეთეთ Redeploy.
          ლიმიტი Google-ის პროექტზეა: ერთი პროექტის ორი გასაღები ერთ ლიმიტს იყოფს.
        </p>
      )}
    </section>
  );
}

export default function AiLimits({ usage, onRefresh }) {
  const [now, setNow] = useState(() => Date.now());
  const [check, setCheck] = useState(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);

  const summary = summarize(usage);
  const { providers, total, free, state } = summary;
  const next = nextUp(summary);
  const sources = usage.keySources || [];
  const [title, text] = HEADLINE[state];
  const runCheck = async () => {
    setCheck({ busy: true });
    try {
      setCheck({ list: (await inboxAction({ action: "ai-keys-check" })).keys || [] });
    } catch (err) {
      setCheck({ error: err.message });
    }
  };

  return (
    <div className="ail">
      <div className={`ail-head is-${state}`} role="status">
        <span className="ail-dot" aria-hidden="true" />
        <div>
          <strong>{title}</strong>
          <p>{state === "failing" ? failureText(usage.lastError) : text}</p>
          {next && <p>შემდეგ პასუხს დაწერს: {next}</p>}
        </div>
      </div>

      <dl className="ail-stats">
        <div>
          <dt>AI-მ დღეს შეასრულა</dt>
          <dd>{usage.answered}</dd>
          <small>{usage.lastOkAt ? `ბოლო: ${formatClock(usage.lastOkAt)}` : "ჯერ არ უპასუხია"}</small>
        </div>
        <div>
          <dt>თავისუფალი მოდელები</dt>
          <dd>
            {free} <span>/ {total}</span>
          </dd>
          <span className="ail-meter" aria-hidden="true">
            <span className={free ? "" : "is-spent"} style={{ inlineSize: `${total ? (free / total) * 100 : 0}%` }} />
          </span>
        </div>
        <div>
          <dt>ლიმიტი განახლდება</dt>
          <dd>{formatClock(usage.resetAt)}</dd>
          <small>{duration(usage.resetAt - now)} დარჩა</small>
        </div>
      </dl>

      <div className="ail-providers">
        {providers.map((p) => (
          <Provider key={p.id} provider={p} checks={check?.list} problems={sources.filter((s) => s.provider === p.id && s.status !== "ok")} />
        ))}
      </div>
      <p className="ail-legend">
        <span className="ail-slot" aria-hidden="true" /> თავისუფალია
        <span className="ail-slot is-spent" aria-hidden="true" /> ამოიწურა ან არ მუშაობს
        <span>თითო ნიშანი ერთი მოდელია, პირველი საუკეთესოა.</span>
      </p>

      <div className="ail-actions">
        <button type="button" className="admin-btn-ghost" onClick={onRefresh}>განახლება</button>
        <button type="button" className="admin-btn-ghost" onClick={runCheck} disabled={check?.busy}>
          {check?.busy ? "მოწმდება…" : "გასაღებების შემოწმება"}
        </button>
        {check?.error && <span className="ail-note">{check.error}</span>}
      </div>

      <TestQuestion onDone={onRefresh} />

      <details className="ail-details">
        <summary>მოდელები და ტექნიკური დეტალები</summary>
        <div className="ail-table">
          <table>
            <thead>
              <tr><th scope="col">მოდელი</th><th scope="col">სერვისი</th><th scope="col">დღეს</th><th scope="col">ვერ უპასუხა</th></tr>
            </thead>
            <tbody>
              {providers.flatMap((p) => p.models).map((m) => (
                <tr key={m.provider + m.name}>
                  <th scope="row">{shortName(m.name)}</th>
                  <td>{PROVIDERS[m.provider]?.name}</td>
                  <td>{m.used}</td>
                  <td>{refusals(m) || "0"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {sources.length > 0 && (
          <ul className="ail-sources" aria-label="გასაღებები Vercel-ში">
            {sources.map((s, i) => (
              <li key={s.name + i}>{sourceText(s)}</li>
            ))}
          </ul>
        )}
        {usage.lastError && (
          <p className="ail-error">
            ბოლო შეცდომა ({formatClock(usage.lastError.at)}, {usage.lastError.model}, {usage.lastError.status}): {usage.lastError.message}
          </p>
        )}
      </details>
    </div>
  );
}

// A question answered exactly as a customer's would be; nothing is sent.
function TestQuestion({ onDone }) {
  const [test, setTest] = useState(null);
  const [question, setQuestion] = useState("");
  const runTest = async () => {
    setTest({ busy: true });
    try {
      const { reply, ms, model, compact, briefMs, examples, requestReady, requestSummary, offer } = await inboxAction({ action: "ai-test", question });
      setTest({
        ok:
          `✓ მუშაობს (${(ms / 1000).toFixed(1)} წმ, ${shortName(model)}${compact ? ", მოკლე ინსტრუქციით" : ""}, ინფორმაცია ${(briefMs / 1000).toFixed(1)} წმ, თქვენი ${examples} მაგალითი): „${reply}“` +
          (requestReady ? ` 📨 მზა მოთხოვნაა — გადაეგზავნებოდა მენეჯერს: ${requestSummary}` : "") +
          (offer ? ` 💰 ფასის შეთავაზება საიტიდან: ${offer.total} ₾ — „${offer.text.replace("{PRICE}", `${offer.total} ₾`)}“` : ""),
      });
    } catch (err) {
      setTest({ error: err.message });
    }
    onDone();
  };
  return (
    <div className="ail-test">
      <label htmlFor="ail-question">სატესტო კითხვა</label>
      <div>
        <textarea
          id="ail-question"
          className="tpl-input"
          rows={question.includes("\n") ? 6 : 1}
          placeholder="ტურები გაქვთ საქართველოში?"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button type="button" className="admin-btn-primary" onClick={runTest} disabled={test?.busy}>
          {test?.busy ? "ფიქრობს…" : "შემოწმება"}
        </button>
      </div>
      <small>მთელი ჩატისთვის: შეტყობინებები --- ხაზით გამოყავით, AI-ს პასუხი დაიწყეთ „AI:“-ით.</small>
      {test?.ok && <p className="ail-result">{test.ok}</p>}
      {test?.error && <p className="ail-error">{test.error}</p>}
    </div>
  );
}
