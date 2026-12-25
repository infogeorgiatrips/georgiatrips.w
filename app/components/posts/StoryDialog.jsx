"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { CloseIcon } from "../Icons";
import { useLanguage } from "../../lib/i18n/LanguageContext";
import { feelingKey, splitStory, storyLanguage } from "../../lib/storyText";
import { StoryActions, StoryAuthor, StoryAvatar, StoryPoll } from "./StoryCard";

// Opens as soon as it is rendered; the browser keeps focus inside and gives it
// back when it closes. A click beside the box closes it too.
function useModal(onClose) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  const close = () => ref.current?.close();
  return {
    close,
    props: {
      ref,
      onClose,
      onClick: (event) => {
        if (event.target === ref.current) close();
      },
    },
  };
}

/** One story in full, with its comments. */
export default function StoryDialog({ post, atComments, user, loginHref, onClose, onLike, onVote, onComment }) {
  const { t } = useLanguage();
  const { close, props } = useModal(onClose);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const comments = useRef(null);
  const { heading, body } = splitStory(post);
  const feeling = feelingKey(post.feeling);

  const toComments = () => {
    comments.current?.scrollIntoView({ block: "center" });
    comments.current?.querySelector("input, a")?.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (atComments) toComments();
  }, [atComments]);

  const submit = async (event) => {
    event.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    if (await onComment(post.id, text.trim())) setText("");
    setSending(false);
  };

  return (
    <dialog className="gt-reader" aria-label={heading || post.author} {...props}>
      <div className="gt-reader-box">
        <div className="gt-reader-bar">
          <StoryAuthor post={post} />
          <button type="button" aria-label={t("common.close")} onClick={close}><CloseIcon size={22} /></button>
        </div>
        {post.img && (
          <span className="gt-reader-photo">
            <Image src={post.img} alt="" fill sizes="(max-width: 799px) 100vw, 768px" />
          </span>
        )}
        <div className="gt-reader-text">
          {heading && <h3 dir="auto" lang={storyLanguage(post) || undefined}>{heading}</h3>}
          {body && <p className="gt-reader-body" dir="auto" lang={storyLanguage(post) || undefined}>{body}</p>}
          {(feeling || post.feeling || post.hashtags) && (
            <p className="gt-reader-tags">
              {post.feeling && <span>{feeling ? t(`postsPage.feelings.${feeling}`) : post.feeling}</span>}
              {post.hashtags && <span>{post.hashtags}</span>}
            </p>
          )}
          <StoryPoll post={post} user={user} onVote={onVote} />
          <StoryActions post={post} user={user} loginHref={loginHref} onLike={onLike} onComment={toComments} />

          <div className="gt-reader-comments" ref={comments}>
            {(post.comments || []).map((comment) => (
              <div key={comment.id} className="gt-reader-comment">
                <StoryAvatar src={comment.avatar} name={comment.author} />
                <p><b>{comment.author}</b><span dir="auto">{comment.text}</span></p>
              </div>
            ))}
            {user ? (
              <form onSubmit={submit}>
                <input
                  type="text"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  placeholder={t("postsPage.writeCommentPlaceholder")}
                  aria-label={t("postsPage.writeCommentPlaceholder")}
                />
                <button type="submit" className="gt-wall-go" disabled={sending}>{t("postsPage.sendComment")}</button>
              </form>
            ) : (
              <Link href={loginHref} className="gt-reader-login" prefetch={false}>{t("postsPage.loginToComment")}</Link>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}

export function DeleteDialog({ onClose, onConfirm }) {
  const { t } = useLanguage();
  const { close, props } = useModal(onClose);
  return (
    <dialog className="gt-reader gt-reader--ask" aria-labelledby="story-delete-title" {...props}>
      <div className="gt-reader-box gt-reader-text">
        <h3 id="story-delete-title">{t("postsPage.deleteModalTitle")}</h3>
        <p>{t("postsPage.deleteModalDesc")}</p>
        <div className="gt-reader-ask">
          <button type="button" onClick={close}>{t("postsPage.cancel")}</button>
          <button type="button" data-danger onClick={onConfirm}>{t("postsPage.deleteConfirm")}</button>
        </div>
      </div>
    </dialog>
  );
}
