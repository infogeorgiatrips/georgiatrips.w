"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

// The transfer pricing questionnaire, section by section. Every answer is
// saved on its own as soon as it is given (typing: a moment after the last
// key), so the page can be closed at any time and opened again later.

const DONE = new Set(["answered", "not_applicable", "same_as_general"]);
const UNIT = { money: "₾", percent: "%" };
const VEHICLE = /^(SED|MIN|SUV|SPR)/;

function hasValue(q, value) {
  if (value == null) return false;
  if (q.type === "table" && Array.isArray(value)) {
    const fixed = new Set(Object.keys(q.rows?.[0] || {}));
    return value.some((row) => q.columns.some((c) => !fixed.has(c) && c !== "#" && String(row?.[c] || "").trim()));
  }
  if (Array.isArray(value)) return value.length > 0;
  return String(value).trim() !== "";
}

function statusFor(q, value, status) {
  if (status && status !== "answered" && status !== "unanswered") return status;
  return hasValue(q, value) ? "answered" : "unanswered";
}

function initialRows(q, value) {
  if (Array.isArray(value) && value.length) return value;
  const base = q.rows?.length ? q.rows : [{}];
  return base.map((r, i) => ({ ...Object.fromEntries(q.columns.map((c) => [c, ""])), ...r, ...(q.columns.includes("#") ? { "#": String(i + 1) } : {}) }));
}

function TableInput({ q, value, onChange, onCommit }) {
  const rows = initialRows(q, value);
  const fixed = new Set(Object.keys(q.rows?.[0] || {}));
  const setCell = (i, c, v) => onChange(rows.map((r, n) => (n === i ? { ...r, [c]: v } : r)));
  const addRow = () => {
    const next = [...rows, { ...Object.fromEntries(q.columns.map((c) => [c, ""])), ...(q.columns.includes("#") ? { "#": String(rows.length + 1) } : {}) }];
    onChange(next);
    onCommit(next);
  };
  return (
    <div className="pf-table-wrap">
      <table className="pf-table">
        <thead>
          <tr>{q.columns.map((c) => <th key={c}>{c}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const printed = i < (q.rows?.length || 0);
            return (
              <tr key={i}>
                {q.columns.map((c) =>
                  c === "#" || (printed && fixed.has(c)) ? (
                    <td key={c} className="pf-cell-fixed">{row[c]}</td>
                  ) : (
                    <td key={c}>
                      <input value={row[c] || ""} inputMode={q.numeric ? "numeric" : undefined} placeholder={q.numeric ? "₾" : undefined} onChange={(e) => setCell(i, c, e.target.value)} onBlur={() => onCommit()} aria-label={`${c}, ${q.fixedRows ? row[q.columns[0]] : `რიგი ${i + 1}`}`} />
                    </td>
                  )
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      {!q.fixedRows && <button type="button" className="pf-link-btn" onClick={addRow}>+ რიგის დამატება</button>}
    </div>
  );
}

function Question({ q, answer, onSave }) {
  const [value, setValue] = useState(answer?.value ?? null);
  const [note, setNote] = useState(answer?.note || "");
  const [showNote, setShowNote] = useState(Boolean(answer?.note));
  const status = answer?.status || "unanswered";
  const timer = useRef(null);
  const latest = useRef({ value, note, status });
  latest.current = { value, note, status };

  const commit = useCallback(
    (patch = {}) => {
      clearTimeout(timer.current);
      const next = { ...latest.current, ...patch };
      onSave(q, { value: next.value, note: next.note, status: statusFor(q, next.value, next.status) });
    },
    [onSave, q]
  );
  const later = (patch) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => commit(patch), 900);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  const typed = (v) => {
    setValue(v);
    later({ value: v, status: "answered" });
  };
  const pick = (v) => {
    setValue(v);
    commit({ value: v, status: "answered" });
  };
  const mark = (st) => commit({ status: status === st ? statusFor(q, value, "answered") : st });

  let input;
  switch (q.type) {
    case "select":
    case "bool": {
      const options = q.type === "bool" ? [["yes", "კი"], ["no", "არა"]] : q.options.map((o) => [o, o]);
      input = (
        <div className="pf-chips" role="radiogroup">
          {options.map(([v, label]) => (
            <button key={v} type="button" role="radio" aria-checked={value === v} className={`pf-chip${value === v ? " is-on" : ""}`} onClick={() => pick(value === v ? null : v)}>
              {label}
            </button>
          ))}
        </div>
      );
      break;
    }
    case "multi": {
      const list = Array.isArray(value) ? value : [];
      input = (
        <div className="pf-chips">
          {q.options.map((o) => {
            const on = list.includes(o);
            return (
              <button key={o} type="button" aria-pressed={on} className={`pf-chip${on ? " is-on" : ""}`} onClick={() => pick(on ? list.filter((x) => x !== o) : [...list, o])}>
                {on ? "✓ " : ""}{o}
              </button>
            );
          })}
        </div>
      );
      break;
    }
    case "table":
      input = (
        <TableInput
          q={q}
          value={value}
          onChange={(rows) => {
            setValue(rows);
            later({ value: rows, status: "answered" });
          }}
          onCommit={(rows) => commit(rows ? { value: rows, status: "answered" } : {})}
        />
      );
      break;
    case "number":
    case "money":
    case "percent":
    case "range":
      input = (
        <div className="pf-num">
          <input inputMode={q.type === "range" ? "text" : "decimal"} value={value || ""} placeholder={q.example ? `მაგ. ${q.example}` : ""} onChange={(e) => typed(e.target.value)} onBlur={() => commit()} />
          {UNIT[q.type] && <span>{UNIT[q.type]}</span>}
        </div>
      );
      break;
    default:
      input = (
        <textarea
          rows={q.type === "list" ? 3 : 2}
          value={value || ""}
          placeholder={q.type === "list" ? "თითო ხაზზე ერთი" : q.example ? `მაგ. ${q.example}` : ""}
          onChange={(e) => typed(e.target.value)}
          onBlur={() => commit()}
        />
      );
  }

  return (
    <article className={`pf-q is-${status}`} id={`q-${q.id}`}>
      <header className="pf-q-head">
        <span className="pf-id">{q.id}</span>
        {q.required ? <span className="pf-req" title="სავალდებულო">⭐</span> : <span className="pf-opt">არჩევითი</span>}
        <span className={`pf-state is-${status}`}>{STATE_LABEL[status]}</span>
        {answer?.saving && <span className="pf-saving">ინახება…</span>}
        {answer?.error && <span className="pf-error">ვერ შეინახა, სცადეთ თავიდან</span>}
      </header>
      <p className="pf-text">{q.text}</p>
      {q.example && q.type !== "number" && q.type !== "money" && q.type !== "percent" && q.type !== "range" && q.type !== "text" && (
        <p className="pf-hint">ნიმუში: {q.example}</p>
      )}
      {q.note && <p className="pf-hint">ℹ️ {q.note}</p>}
      {input}
      <div className="pf-marks">
        <button type="button" className={`pf-mark${status === "unknown" ? " is-on" : ""}`} onClick={() => mark("unknown")}>არ ვიცი</button>
        <button type="button" className={`pf-mark${status === "not_applicable" ? " is-on" : ""}`} onClick={() => mark("not_applicable")}>არ გვეხება</button>
        {VEHICLE.test(q.id) && (
          <button type="button" className={`pf-mark${status === "same_as_general" ? " is-on" : ""}`} onClick={() => mark("same_as_general")}>როგორც ზოგადში (A)</button>
        )}
        {!showNote && <button type="button" className="pf-mark" onClick={() => setShowNote(true)}>+ შენიშვნა</button>}
      </div>
      {showNote && (
        <textarea
          className="pf-note"
          rows={2}
          placeholder="შენიშვნა (არასავალდებულო)"
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            later({ note: e.target.value });
          }}
          onBlur={() => commit()}
        />
      )}
    </article>
  );
}

const STATE_LABEL = {
  unanswered: "უპასუხო",
  answered: "✓ შენახულია",
  unknown: "არ ვიცი",
  not_applicable: "არ გვეხება",
  same_as_general: "როგორც ზოგადში",
};

export default function PricingForm({ token, questionnaire, initialAnswers }) {
  const [answers, setAnswers] = useState(initialAnswers || {});
  const [active, setActive] = useState(questionnaire.sections[0].id);
  const all = useMemo(() => questionnaire.sections.flatMap((s) => s.groups.flatMap((g) => g.questions)), [questionnaire]);

  const onSave = useCallback(
    async (q, entry) => {
      setAnswers((prev) => ({ ...prev, [q.id]: { ...prev[q.id], ...entry, saving: true, error: false } }));
      try {
        const res = await fetch("/api/pricing-form", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, id: q.id, ...entry }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "error");
        setAnswers((prev) => ({ ...prev, [q.id]: { ...prev[q.id], status: data.entry.status, saving: false } }));
      } catch {
        setAnswers((prev) => ({ ...prev, [q.id]: { ...prev[q.id], saving: false, error: true } }));
      }
    },
    [token]
  );

  const required = all.filter((q) => q.required);
  const requiredDone = required.filter((q) => DONE.has(answers[q.id]?.status)).length;
  const percent = required.length ? Math.floor((requiredDone / required.length) * 100) : 0;
  const index = questionnaire.sections.findIndex((s) => s.id === active);
  const section = questionnaire.sections[index];

  const go = (id) => {
    setActive(id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <main className="pf-page">
      <header className="pf-top">
        <h1>{questionnaire.title || "ტრანსფერის ფასების კითხვარი"}</h1>
        {questionnaire.lead ? (
          <p className="pf-lead">{questionnaire.lead} თუ ზუსტად არ იცით, დააჭირეთ „არ ვიცი“.</p>
        ) : (
          <p className="pf-lead">
            ამ პასუხებით გამოითვლება ტრანსფერის ფასი საქართველოს ნებისმიერ მიმართულებაზე. ყოველი პასუხი <strong>ავტომატურად ინახება</strong>,
            შეგიძლიათ დახუროთ და მოგვიანებით გააგრძელოთ. თუ ზუსტად არ იცით, დააჭირეთ „არ ვიცი“. ნუ ჩაწერთ სავარაუდო რიცხვს.
          </p>
        )}
        <div className="pf-progress" aria-label={`შევსებულია ${percent}%`}>
          <div className="pf-progress-bar"><span style={{ width: `${percent}%` }} /></div>
          <p>
            შევსებულია <strong>{percent}%</strong> · დარჩა {100 - percent}% ({required.length - requiredDone} სავალდებულო კითხვა)
          </p>
        </div>
        <nav className="pf-tabs" aria-label="სექციები">
          {questionnaire.sections.map((s) => {
            const qs = s.groups.flatMap((g) => g.questions);
            const done = qs.filter((q) => DONE.has(answers[q.id]?.status)).length;
            return (
              <button key={s.id} type="button" className={`pf-tab${s.id === active ? " is-active" : ""}${done === qs.length ? " is-done" : ""}`} onClick={() => go(s.id)}>
                <span>{s.title.split(".")[0]}</span>
                <small>{done}/{qs.length}</small>
              </button>
            );
          })}
        </nav>
      </header>

      <section className="pf-section">
        <h2>{section.title}</h2>
        {section.intro && <p className="pf-intro">{section.intro}</p>}
        {section.groups.map((g) => (
          <div key={g.title} className="pf-group">
            <h3>{g.title}</h3>
            {g.questions.map((q) => (
              <Question key={q.id} q={q} answer={answers[q.id]} onSave={onSave} />
            ))}
          </div>
        ))}
        <div className="pf-pager">
          {index > 0 && (
            <button type="button" className="pf-btn-ghost" onClick={() => go(questionnaire.sections[index - 1].id)}>← წინა სექცია</button>
          )}
          {index < questionnaire.sections.length - 1 && (
            <button type="button" className="pf-btn" onClick={() => go(questionnaire.sections[index + 1].id)}>შემდეგი სექცია →</button>
          )}
        </div>
      </section>
    </main>
  );
}
