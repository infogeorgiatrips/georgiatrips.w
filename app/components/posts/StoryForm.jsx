"use client";

import { useState } from "react";
import { CameraIcon, CloseIcon } from "../Icons";
import { useLanguage } from "../../lib/i18n/LanguageContext";
import { uploadImage } from "../../lib/imageUpload";
import { FEELINGS, feelingKey } from "../../lib/storyText";

const icon = (paths) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {paths}
  </svg>
);
const SMILE = icon(<><circle cx="12" cy="12" r="8.5" /><path d="M8.5 14a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01" /></>);
const BARS = icon(<path d="M5 20V11M12 20V4M19 20v-6" />);

/**
 * The form a signed-in traveller writes in. Mounted afresh (by key) for a new
 * story and for each story being edited; editing changes the text only.
 */
export default function StoryForm({ editing, onSave, onCancel }) {
  const { t } = useLanguage();
  const [text, setText] = useState(editing?.content || "");
  const [tool, setTool] = useState("");
  const [feeling, setFeeling] = useState("");
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [image, setImage] = useState("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const mood = feelingKey(feeling);

  const addPhoto = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploading(true);
    setMessage("");
    try {
      setImage(await uploadImage(file));
    } catch {
      setMessage(t("postsPage.uploadPhotoError"));
    } finally {
      setUploading(false);
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    const answers = options.map((option) => option.trim()).filter(Boolean);
    const poll = tool === "poll" && question.trim() ? { question: question.trim(), options: answers } : null;
    if ((!text.trim() && !poll) || (poll && answers.length < 2)) {
      setMessage(t("postsPage.contentError"));
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      await onSave({ text, feeling, image, poll });
      setText("");
      setTool("");
      setFeeling("");
      setQuestion("");
      setOptions(["", ""]);
      setImage("");
      setMessage(t("postsPage.publishedMsg"));
    } catch (error) {
      console.error(error);
      setMessage(t("postsPage.publishError"));
    } finally {
      setSaving(false);
    }
  };

  const toggle = (name) => setTool(tool === name ? "" : name);

  return (
    <form className="gt-wall-form" onSubmit={submit}>
      <label htmlFor="story-text">{t(editing ? "postsPage.edit" : "postsPage.yourStory")}</label>
      <textarea
        id="story-text"
        rows={4}
        maxLength={10000}
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={t("postsPage.textareaPlaceholder")}
      />
      {image && (
        <div className="gt-wall-photo">
          {/* eslint-disable-next-line @next/next/no-img-element -- a small preview of the photo just sent */}
          <img src={image} alt="" />
          <button type="button" aria-label={t("postsPage.delete")} onClick={() => setImage("")}><CloseIcon size={18} /></button>
        </div>
      )}
      {tool === "feeling" && (
        <select value={feeling} onChange={(event) => setFeeling(event.target.value)} aria-label={t("postsPage.selectFeeling")}>
          <option value="">{t("postsPage.selectFeeling")}</option>
          {Object.entries(FEELINGS).map(([key, stored]) => (
            <option key={key} value={stored}>{t(`postsPage.feelings.${key}`)}</option>
          ))}
        </select>
      )}
      {tool === "poll" && (
        <div className="gt-wall-poll">
          <input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder={t("postsPage.pollQuestionPlaceholder")} aria-label={t("postsPage.pollQuestionPlaceholder")} />
          {options.map((option, index) => {
            const label = `${t("postsPage.pollOptionPlaceholder")} ${index + 1}`;
            return (
              <input
                key={index}
                value={option}
                onChange={(event) => setOptions(options.map((item, i) => (i === index ? event.target.value : item)))}
                placeholder={label}
                aria-label={label}
              />
            );
          })}
          <button type="button" onClick={() => setOptions([...options, ""])}>{t("postsPage.addOption")}</button>
        </div>
      )}
      <div className="gt-wall-form-foot">
        {!editing && (
          <div className="gt-wall-tools">
            <label>
              <input type="file" accept="image/*" className="gt-sr-only" disabled={uploading} onChange={addPhoto} />
              <CameraIcon size={20} />
              {t(uploading ? "postsPage.uploadingPhoto" : "postsPage.addPhoto")}
            </label>
            <button type="button" aria-expanded={tool === "feeling"} onClick={() => toggle("feeling")}>
              {!mood && SMILE}
              {t(mood ? `postsPage.feelings.${mood}` : "postsPage.feelingLabel")}
            </button>
            <button type="button" aria-expanded={tool === "poll"} onClick={() => toggle("poll")}>{BARS}{t("postsPage.pollLabel")}</button>
          </div>
        )}
        {editing && <button type="button" className="gt-wall-cancel" onClick={onCancel}>{t("postsPage.cancel")}</button>}
        <button type="submit" className="gt-wall-go" disabled={saving || uploading}>
          {t(saving ? "postsPage.sending" : editing ? "postsPage.saveChanges" : "postsPage.publish")}
        </button>
      </div>
      <p className="gt-wall-message" role="status">{message}</p>
    </form>
  );
}
