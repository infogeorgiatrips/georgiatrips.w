"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useLanguage } from "../../lib/i18n/LanguageContext";
import { splitStory, storyDate, storyLanguage } from "../../lib/storyText";

const icon = (paths) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {paths}
  </svg>
);

const HEART = icon(<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" />);
const COMMENT = icon(<path d="M20 11.5a7.5 7.5 0 0 1-11 6.6L4 19.5l1.4-4.5A7.5 7.5 0 1 1 20 11.5z" />);
const SHARE = icon(<path d="M12 15V4M8 7.5L12 4l4 3.5M5 12.5V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6.5" />);

// Longer texts are cut to a few lines on the card and open in the reader.
const CARD_TEXT_MAX = 170;

export function StoryAvatar({ src, name }) {
  if (!src) return <span className="gt-story-avatar" aria-hidden="true">{String(name || "?").trim().charAt(0).toUpperCase()}</span>;
  // eslint-disable-next-line @next/next/no-img-element -- account photos come from any host
  return <img className="gt-story-avatar" src={src} alt="" width={40} height={40} loading="lazy" decoding="async" referrerPolicy="no-referrer" />;
}

export function StoryAuthor({ post }) {
  const { lang } = useLanguage();
  return (
    <p className="gt-story-by">
      <StoryAvatar src={post.avatar} name={post.author} />
      <span>
        <b>{post.author}</b>
        <span>{storyDate(post.timeTag, lang)}</span>
      </span>
    </p>
  );
}

function StoryShare({ post }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [side, setSide] = useState("start");
  const [copied, setCopied] = useState(false);
  const box = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event) => {
      if (!box.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const link = () => `${window.location.origin}${window.location.pathname}#post-${post.id}`;
  const title = () => {
    const { heading, body } = splitStory(post);
    return heading || body.slice(0, 120);
  };

  // Phones have their own share sheet; elsewhere a short list opens.
  const share = () => {
    if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
      navigator.share({ title: title(), url: link() }).catch(() => {});
      return;
    }
    // The list opens over the text beside the icons: from their start when they
    // stand at the start of the line, else back from their end.
    const row = box.current.parentElement;
    const icons = row.getBoundingClientRect();
    const line = row.parentElement.getBoundingClientRect();
    const rtl = getComputedStyle(row).direction === "rtl";
    setSide(Math.abs(rtl ? line.right - icons.right : icons.left - line.left) < 48 ? "start" : "end");
    setCopied(false);
    setOpen((value) => !value);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link());
      setCopied(true);
    } catch (error) {
      console.error("ბმული ვერ დაკოპირდა", error);
    }
  };

  const networks = () => {
    const url = encodeURIComponent(link());
    const text = encodeURIComponent(title());
    return [
      ["Facebook", `https://www.facebook.com/sharer/sharer.php?u=${url}`],
      ["WhatsApp", `https://wa.me/?text=${text}%20${url}`],
      ["Telegram", `https://t.me/share/url?url=${url}&text=${text}`],
      ["X", `https://twitter.com/intent/tweet?url=${url}&text=${text}`],
    ];
  };

  return (
    <div className="gt-story-share" ref={box}>
      <button type="button" aria-label={t("postsPage.share")} aria-expanded={open} onClick={share}>{SHARE}</button>
      {open && (
        <div className="gt-story-share-menu" data-side={side}>
          {networks().map(([name, href]) => (
            <a key={name} href={href} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>{name}</a>
          ))}
          <button type="button" onClick={copy}>{copied ? t("coupon.copied") : t("postsPage.copyLink")}</button>
        </div>
      )}
    </div>
  );
}

export function StoryActions({ post, user, loginHref, onLike, onComment }) {
  const { t } = useLanguage();
  const likes = post.initialLikes || 0;
  const comments = post.comments?.length || 0;
  const withCount = (label, count) => (count > 0 ? `${label} (${count})` : label);
  const likeLabel = withCount(t("postsPage.like"), likes);
  const like = <>{HEART}{likes > 0 && <span aria-hidden="true">{likes}</span>}</>;

  return (
    <div className="gt-story-actions">
      {user ? (
        <button type="button" aria-label={likeLabel} aria-pressed={!!post.isLikedByUser} onClick={() => onLike(post.id)}>{like}</button>
      ) : (
        <Link href={loginHref} aria-label={likeLabel} prefetch={false}>{like}</Link>
      )}
      <button type="button" aria-label={withCount(t("postsPage.comment"), comments)} onClick={() => onComment(post.id)}>
        {COMMENT}
        {comments > 0 && <span aria-hidden="true">{comments}</span>}
      </button>
      <StoryShare post={post} />
    </div>
  );
}

export function StoryPoll({ post, user, onVote }) {
  const { t } = useLanguage();
  const poll = post.poll;
  if (!poll?.question) return null;
  const total = poll.totalVotes || 0;
  const voted = poll.userVoteIndex !== null && poll.userVoteIndex !== undefined;

  return (
    <div className="gt-story-poll">
      <strong dir="auto">{poll.question}</strong>
      {(poll.options || []).map((option, index) => {
        const percent = total > 0 ? Math.round(((poll.voteCounts?.[index] || 0) / total) * 100) : 0;
        return (
          <button
            type="button"
            key={index}
            disabled={!user || voted}
            data-mine={poll.userVoteIndex === index || undefined}
            onClick={() => onVote(post.id, index)}
          >
            {voted && <span className="gt-story-poll-bar" style={{ inlineSize: `${percent}%` }} />}
            <span>{option}</span>
            {voted && <span>{percent}%</span>}
          </button>
        );
      })}
      <p>
        {total} {t("postsPage.votes")}
        {!user && <span>{t("postsPage.loginToVote")}</span>}
        {user && <span>{voted ? t("postsPage.yourChoiceMarked") : t("postsPage.chooseAnswer")}</span>}
      </p>
    </div>
  );
}

export default function StoryCard({ post, place = "", user, loginHref, onOpen, onLike, onVote, onEdit, onDelete }) {
  const { t } = useLanguage();
  const { heading, body } = splitStory(post);
  const long = body.length > CARD_TEXT_MAX;
  const mine = !!user && post.authorId === user.uid;
  const written = storyLanguage(post) || undefined; // screen readers pick the voice by it

  return (
    <article id={`post-${post.id}`} className={`gt-story${place ? ` gt-story--${place}` : ""}`}>
      {post.img && (
        <span className="gt-story-photo">
          <Image src={post.img} alt="" fill sizes="(max-width: 699px) 100vw, (max-width: 1099px) 50vw, 440px" />
        </span>
      )}
      <div className="gt-story-text">
        {heading && <h3 dir="auto" lang={written}>{heading}</h3>}
        {body && <p dir="auto" lang={written} className={heading || long ? "gt-story-excerpt" : "gt-story-short"}>{body}</p>}
        {long && (
          <button type="button" className="gt-story-more" onClick={() => onOpen(post.id)}>{t("postsPage.readFull")}</button>
        )}
        <StoryPoll post={post} user={user} onVote={onVote} />
        <div className="gt-story-foot">
          <StoryAuthor post={post} />
          <StoryActions post={post} user={user} loginHref={loginHref} onLike={onLike} onComment={(id) => onOpen(id, true)} />
        </div>
        {mine && (
          <div className="gt-story-mine">
            <button type="button" onClick={() => onEdit(post)}>{t("postsPage.edit")}</button>
            <button type="button" onClick={() => onDelete(post)}>{t("postsPage.delete")}</button>
          </div>
        )}
      </div>
    </article>
  );
}
