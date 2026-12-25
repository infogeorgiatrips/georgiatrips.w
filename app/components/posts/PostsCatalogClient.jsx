"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "../../lib/AuthContext";
import { useLanguage } from "../../lib/i18n/LanguageContext";
import { addPostComment, createPost, deletePost, listPosts, togglePostLike, updatePost, voteOnPoll } from "../../lib/postsFirestore";
import { storyLanguage } from "../../lib/storyText";
import StoryCard from "./StoryCard";
import StoryDialog, { DeleteDialog } from "./StoryDialog";
import StoryForm from "./StoryForm";

const PAGE = 6;

// Which of the first three stories stands under the title: one without a
// photo if there is one, so the two tall places beside it go to photos.
function underTitle(stories) {
  const plain = stories.slice(0, 3).findIndex((post) => !post.img);
  return plain === -1 ? 2 : plain;
}

// Travellers' stories (Firestore) under the articles on /posts: a wall of cards
// around the title. Visitors get a button to sign in; signed-in travellers get
// the form instead. The page around it is app/[locale]/posts/page.js.
export default function PostsCatalogClient({ initialPosts = [], title, text }) {
  const { t, lang } = useLanguage();
  const { user } = useAuth() ?? {};
  const [posts, setPosts] = useState(initialPosts);
  const [shown, setShown] = useState(PAGE);
  const [allLanguages, setAllLanguages] = useState(false);
  const [open, setOpen] = useState(null);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  useEffect(() => {
    if (!user?.uid) return;
    listPosts(user.uid)
      .then(setPosts)
      .catch((error) => console.error("პოსტები ვერ ჩაიტვირთა", error));
  }, [user?.uid]);

  // A shared link (#post-…) opens its story.
  useEffect(() => {
    const id = window.location.hash.startsWith("#post-") ? window.location.hash.slice(6) : "";
    if (id && initialPosts.some((post) => post.id === id)) setOpen({ id, atComments: false });
  }, [initialPosts]);

  const change = (id, next) => setPosts((all) => all.map((post) => (post.id === id ? { ...post, ...next(post) } : post)));

  const like = async (id) => {
    if (!user) return;
    try {
      const liked = await togglePostLike(id, user);
      change(id, (post) => ({ isLikedByUser: liked, initialLikes: Math.max(0, (post.initialLikes || 0) + (liked ? 1 : -1)) }));
    } catch (error) {
      console.error("Like ვერ შეინახა", error);
    }
  };

  const vote = async (id, index) => {
    if (!user) return;
    try {
      const choice = await voteOnPoll(id, user, index);
      change(id, ({ poll }) => {
        const voteCounts = [...poll.voteCounts];
        const before = poll.userVoteIndex ?? null;
        if (before !== null) voteCounts[before] = Math.max(0, voteCounts[before] - 1);
        if (choice !== null) voteCounts[choice] += 1;
        return { poll: { ...poll, voteCounts, totalVotes: voteCounts.reduce((sum, count) => sum + count, 0), userVoteIndex: choice } };
      });
    } catch (error) {
      console.error("ხმის მიცემა ვერ მოხერხდა", error);
    }
  };

  const comment = async (id, value) => {
    try {
      const commentId = await addPostComment(id, user, value);
      const entry = { id: commentId, author: user.displayName || user.email?.split("@")[0] || t("postsPage.userDefault"), avatar: user.photoURL || "", text: value };
      change(id, (post) => ({ comments: [...(post.comments || []), entry] }));
      return true;
    } catch (error) {
      console.error("კომენტარი ვერ შეინახა", error);
      return false;
    }
  };

  const save = async ({ text: story, feeling, image, poll }) => {
    if (editing) await updatePost(editing.id, user, story);
    else await createPost({ user, text: story, feeling, image, poll });
    setPosts(await listPosts(user.uid));
    setEditing(null);
  };

  const edit = (post) => {
    setEditing(post);
    document.getElementById("community")?.scrollIntoView({ block: "start" });
  };

  const remove = async () => {
    try {
      await deletePost(deleting.id);
      setPosts((all) => all.filter((post) => post.id !== deleting.id));
      setDeleting(null);
    } catch (error) {
      console.error("ისტორია ვერ წაიშალა", error);
    }
  };

  const loginHref = `/login?next=${encodeURIComponent(`/${lang}/posts#community`)}`;
  // Stories are not translated: the page starts with those in its own language
  // (and the traveller's own), and a button adds the rest.
  const readable = allLanguages
    ? posts
    : posts.filter((post) => storyLanguage(post) === lang || (user && post.authorId === user.uid));
  const stories = readable.slice(0, shown);
  // With three stories or more a visitor's title takes the first corner; the
  // rest go in rows of three, and what is left over fills the last row.
  const corner = !user && stories.length >= 3;
  const under = corner ? underTitle(stories) : -1;
  const place = (index) => (!corner || index > 2 ? "" : index === under ? "under" : "tall");
  const opened = open && posts.find((post) => post.id === open.id);

  return (
    <section className="gt-wall-section" id="community" aria-labelledby="community-title">
      <div className="gt-container">
        <div className="gt-wall" data-corner={corner || undefined} data-count={stories.length} data-left={(corner ? stories.length - 3 : stories.length) % 3}>
          <div className={`gt-wall-head${user ? " gt-wall-head--form" : ""}`}>
            <div>
              <h2 id="community-title">{title}</h2>
              {text && <p>{text}</p>}
            </div>
            {user ? (
              <StoryForm key={editing?.id || "new"} editing={editing} onSave={save} onCancel={() => setEditing(null)} />
            ) : (
              <Link href={loginHref} className="gt-wall-go" prefetch={false}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1z" />
                </svg>
                {t("postsPage.writeStory")}
              </Link>
            )}
          </div>
          {stories.map((post, index) => (
            <StoryCard
              key={post.id}
              post={post}
              place={place(index)}
              user={user}
              loginHref={loginHref}
              onOpen={(id, atComments = false) => setOpen({ id, atComments })}
              onLike={like}
              onVote={vote}
              onEdit={edit}
              onDelete={setDeleting}
            />
          ))}
        </div>
        {readable.length > shown ? (
          <button type="button" className="gt-wall-next" onClick={() => setShown(shown + PAGE)}>{t("social.showMore")}</button>
        ) : readable.length < posts.length && (
          <button type="button" className="gt-wall-next" onClick={() => setAllLanguages(true)}>{t("postsPage.otherLanguages")}</button>
        )}
      </div>

      {opened && (
        <StoryDialog
          key={opened.id}
          post={opened}
          atComments={open.atComments}
          user={user}
          loginHref={loginHref}
          onClose={() => setOpen(null)}
          onLike={like}
          onVote={vote}
          onComment={comment}
        />
      )}
      {deleting && <DeleteDialog onClose={() => setDeleting(null)} onConfirm={remove} />}
    </section>
  );
}
