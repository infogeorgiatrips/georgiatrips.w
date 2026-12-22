"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { GEORGIA_REGIONS } from "../lib/placesMeta";
import { createPlace, deletePlace, listPlaces, updatePlace } from "../lib/placesFirestore";
import { asLocalizedText, extractImageUrl } from "../lib/toursFirestore";
import { placePath, uniqueSlugFor } from "../lib/slugs";
import LocalizedInputGroup, { emptyLangObj, parseLocal } from "./LocalizedInputGroup";
import { adminFetch } from "../lib/apiClient";
import { uploadImages } from "../lib/imageUpload";

const empty = () => ({
  title: emptyLangObj(),
  desc: emptyLangObj(),
  region: GEORGIA_REGIONS[0],
  gallery: [],
  isPopular: false,
});

export default function PlaceManager({ onPlacesCountChange }) {
  const [form, setForm] = useState(empty());
  const [places, setPlaces] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [view, setView] = useState("list");
  const [saving, setSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(null);
  const [message, setMessage] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [regionFilter, setRegionFilter] = useState("all");

  const refresh = async () => {
    try {
      const list = await listPlaces();
      setPlaces(list);
      if (onPlacesCountChange) onPlacesCountChange(list.length);
    } catch {
      setMessage("ადგილების ჩატვირთვა ვერ მოხერხდა");
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      // The public URL is /places/<slug>: stored once, from the place as it was
      // before this edit, so renaming a place never breaks its URL.
      const previousPlace = editingId ? places.find((item) => item.id === editingId) : null;
      const payload = {
        ...form,
        slug: previousPlace?.slug || uniqueSlugFor(previousPlace || { title: form.title }, places),
        title: form.title,
        desc: form.desc,
        img: form.gallery[0] || "/hero.webp",
      };
      if (editingId) await updatePlace(editingId, payload);
      else await createPlace(payload);
      try {
        await adminFetch("/api/admin/revalidate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tag: "places", changed: [`/places/${payload.slug}`] }),
        });
      } catch (_) {}
      setForm(empty());
      setEditingId(null);
      setView("list");
      await refresh();
      setMessage("ადგილი წარმატებით შენახულია!");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setSaving(false);
    }
  };

  const handleUpload = async (event) => {
    const input = event.target;
    const files = [...(input.files || [])];
    input.value = "";
    if (!files.length) return;
    setMessage("");
    setUploadProgress({ done: 0, total: files.length });
    try {
      const { urls, errors } = await uploadImages(files, {
        onProgress: (done, total) => setUploadProgress({ done, total }),
      });
      if (urls.length) setForm((current) => ({ ...current, gallery: [...current.gallery, ...urls] }));
      if (errors.length) setMessage(`${urls.length}/${files.length} ფოტო აიტვირთა. შეცდომა: ${errors.join("; ")}`);
    } finally {
      setUploadProgress(null);
    }
  };

  const edit = (place) => {
    setEditingId(place.id);
    setView("form");
    setForm({
      title: parseLocal(place.title),
      desc: parseLocal(place.desc),
      region: asLocalizedText(place.region) || GEORGIA_REGIONS[0],
      gallery: place.gallery || [],
      isPopular: place.isPopular,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const remove = async (id) => {
    if (!confirm("დარწმუნებული ხართ, რომ გსურთ ადგილის წაშლა?")) return;
    // Captured before deletion: search engines are told the URL is gone.
    const deletedPlace = places.find((item) => item.id === id);
    await deletePlace(id);
    try {
      await adminFetch("/api/admin/revalidate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tag: "places", changed: deletedPlace ? [placePath(deletedPlace)] : [], removed: true }),
      });
    } catch (_) {}
    if (editingId === id) {
      setEditingId(null);
      setView("list");
      setForm(empty());
    }
    await refresh();
  };

  const filteredPlaces = places.filter((p) => {
    const titleText = asLocalizedText(p.title).toLowerCase();
    const regionText = asLocalizedText(p.region);
    const matchesSearch = !searchQuery || titleText.includes(searchQuery.toLowerCase());
    const matchesRegion = regionFilter === "all" || regionText === regionFilter;
    return matchesSearch && matchesRegion;
  });

  return (
    <div className="admin-catalog-wrap">
      <div className="admin-catalog-bar">
        <div className="admin-segment admin-catalog-switch" role="tablist">
          <button type="button" role="tab" aria-selected={view === "list"} className={view === "list" ? "is-active" : ""} onClick={() => setView("list")}>
            კატალოგი <span className="adm-badge">{places.length}</span>
          </button>
          <button type="button" role="tab" aria-selected={view === "form"} className={view === "form" ? "is-active" : ""} onClick={() => setView("form")}>
            {editingId ? "რედაქტირება" : "+ დამატება"}
          </button>
        </div>
      </div>
        {message && (
          <div className={`admin-alert ${message.includes("წარმატებით") ? "success" : "error"}`}>
            {message}
          </div>
        )}
      {view === "form" && (
      <form className="admin-form" onSubmit={submit}>
        <header className="admin-form-header">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2>{editingId ? "ადგილის რედაქტირება" : "ახალი ადგილის დამატება"}</h2>
            {editingId && (
              <span className="admin-tag-pill price">
                რედაქტირების რეჟიმი
              </span>
            )}
          </div>
          <p>ადგილები გამოიყენება ტურების მარშრუტებში და ცალკე ლოკაციების კატალოგში.</p>
        </header>


        <fieldset className="admin-fieldset">
          <legend>მრავალენოვანი ინფორმაცია (თარგმანი)</legend>
          <LocalizedInputGroup
            label="ადგილის სახელი"
            value={form.title}
            onChange={(val) => setForm({ ...form, title: val })}
            placeholder="მაგ: დარიალის ხეობა, მარტვილის კანიონი"
            required
          />

          <LocalizedInputGroup
            label="ადგილის აღწერა"
            type="textarea"
            rows={4}
            value={form.desc}
            onChange={(val) => setForm({ ...form, desc: val })}
            placeholder="მოკლედ აღწერეთ ეს ადგილი, ღირსშესანიშნაობები, მდებარეობა..."
            required
          />

          <div className="admin-field">
            <label>რეგიონი</label>
            <select value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })}>
              {GEORGIA_REGIONS.map((region) => (
                <option key={region} value={region}>
                  {region}
                </option>
              ))}
            </select>
          </div>

          <label className="admin-check">
            <input
              type="checkbox"
              checked={form.isPopular}
              onChange={(e) => setForm({ ...form, isPopular: e.target.checked })}
            />
            <span>პოპულარული ადგილი (გამოჩნდება გამორჩეულებში)</span>
          </label>
        </fieldset>

        <fieldset className="admin-fieldset">
          <legend>ფოტო გალერეა (Cloudinary)</legend>
          <div style={{ marginBottom: "0.75rem" }}>
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={handleUpload}
              disabled={saving || Boolean(uploadProgress)}
              style={{ padding: "0.5rem", background: "#fff", borderRadius: "8px" }}
            />
            {uploadProgress && (
              <span className="admin-hint" style={{ margin: "0 0 0 0.75rem", color: "#8a6116" }}>
                იტვირთება {uploadProgress.done}/{uploadProgress.total}...
              </span>
            )}
          </div>
          {form.gallery.length > 0 ? (
            <div className="admin-gallery-grid">
              {form.gallery
                .filter((url) => Boolean(url && url.trim()))
                .map((url, index) => (
                  <div className="admin-gallery-item" key={url || index}>
                    <Image src={url || "/hero.webp"} alt="" fill sizes="120px" style={{ objectFit: "cover" }} />
                  <button
                    type="button"
                    className="admin-gallery-remove"
                    title="ფოტოს წაშლა"
                    onClick={() =>
                      setForm({
                        ...form,
                        gallery: form.gallery.filter((_, i) => i !== index),
                      })
                    }
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="admin-hint" style={{ margin: 0 }}>
              ატვირთეთ ერთი ან მეტი ფოტო
            </p>
          )}
        </fieldset>

        <div className="admin-form-actions">
          <button className="admin-btn-primary" disabled={saving || Boolean(uploadProgress)}>
            {saving ? "ინახება..." : editingId ? "ცვლილებების შენახვა" : "ადგილის შენახვა"}
          </button>
          {editingId && (
            <button
              type="button"
              className="admin-btn-ghost"
              onClick={() => {
                setForm(empty);
                setEditingId(null);
      setView("list");
              }}
            >
              გაუქმება
            </button>
          )}
        </div>
      </form>
      )}

      {/* CATALOG CARDS LIST */}
      {view === "list" && (
      <aside className="admin-catalog">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
          <h2>ადგილების კატალოგი</h2>
          <span className="admin-tab-count">{places.length}</span>
        </div>

        {/* Search & Filter */}
        <div className="admin-catalog-filters">
          <input
            type="text"
            placeholder="მოძებნეთ ადგილი..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              padding: "0.55rem 0.8rem",
              borderRadius: "8px",
              border: "1px solid var(--gt-line)",
              background: "#fff",
              color: "var(--gt-ink)",
              fontSize: "0.88rem",
            }}
          />
          <select
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
            style={{
              padding: "0.5rem 0.8rem",
              borderRadius: "8px",
              border: "1px solid var(--gt-line)",
              background: "#fff",
              color: "var(--gt-ink)",
              fontSize: "0.85rem",
            }}
          >
            <option value="all">ყველა რეგიონი ({places.length})</option>
            {GEORGIA_REGIONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>

        {filteredPlaces.length === 0 ? (
          <p className="admin-hint">ადგილები ვერ მოიძებნა.</p>
        ) : (
          <div className="admin-catalog-grid">
            {filteredPlaces.map((place) => {
              const mainImg =
                extractImageUrl(place.img) ||
                (place.gallery && extractImageUrl(place.gallery[0])) ||
                "/hero.webp";
              return (
                <div key={place.id} className="admin-entry-card">
                  <div style={{ display: "flex", gap: "0.8rem", padding: "0.8rem" }}>
                    <div
                      style={{
                        position: "relative",
                        width: "72px",
                        height: "72px",
                        borderRadius: "8px",
                        overflow: "hidden",
                        flexShrink: 0,
                      }}
                    >
                      <Image src={mainImg} alt="" fill sizes="72px" style={{ objectFit: "cover" }} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <h4 style={{ margin: 0, fontSize: "0.92rem", fontWeight: 700, color: "var(--gt-ink)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {asLocalizedText(place.title)}
                      </h4>
                      <div className="admin-entry-tags">
                        <span className="admin-tag-pill">{asLocalizedText(place.region)}</span>
                        {place.isPopular && <span className="admin-tag-pill badge">პოპულარული</span>}
                      </div>
                    </div>
                  </div>
                  <div className="admin-entry-actions">
                    <Link href={`/ka/places/${place.id}`} className="admin-action-btn link" target="_blank">
                      ნახვა ↗
                    </Link>
                    <div style={{ display: "flex", gap: "0.5rem" }}>
                      <button
                        type="button"
                        className={`admin-action-btn edit ${editingId === place.id ? "is-editing" : ""}`}
                        onClick={() => edit(place)}
                      >
                        რედაქტირება
                      </button>
                      <button
                        type="button"
                        className="admin-action-btn delete"
                        onClick={() => remove(place.id)}
                      >
                        წაშლა
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </aside>
      )}
    </div>
  );
}
