"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  listAllBookingsAdmin,
  subscribeToBookings,
  updateBookingStatusAdmin,
  updateBookingNotesAdmin,
  deleteBookingsAdmin,
  markPartnerUpdateSeen,
} from "../lib/bookingsFirestore";
import { BOOKING_SOURCES, BOOKING_STATUSES, STATUS_CONFIG, bookingMoney, formatMoney } from "../lib/bookingModel";
import { adminFetch } from "../lib/apiClient";
import { useAuth } from "../lib/AuthContext";
import { useCurrency } from "../lib/currency/CurrencyContext";
import { customerMessage, whatsappToCustomer, GOOGLE_REVIEW_URL } from "../lib/customerMessages";
import { VEHICLES } from "../lib/vehicles";
import ManualBookingForm from "./ManualBookingForm";

// When this browser last looked for GetYourGuide's new mails by itself.
const AUTO_IMPORT_MS = 2 * 60 * 1000;
let lastAutoImport = 0;

const sourceOf = (b) => {
  const key = b.source?.utm_source || "";
  return BOOKING_SOURCES[key]?.label || key;
};

export default function BookingManager({ tours = [] }) {
  const { user } = useAuth() ?? {};
  const { rates } = useCurrency();
  // GetYourGuide pays in dollars; totals and sorting compare in GEL (0 for a
  // currency the site has no rate for).
  const toGel = (amount, currency) => (rates[currency] ? amount / rates[currency].rate : 0);

  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedBooking, setSelectedBooking] = useState(null);

  // Filters & Search
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState("newest"); // "newest", "oldest", "tour_date", "price_desc"

  // Action Modals State
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [completeModalOpen, setCompleteModalOpen] = useState(false);
  const [cancellationReasonInput, setCancellationReasonInput] = useState("");
  const [adminNotesInput, setAdminNotesInput] = useState("");
  const [actionLoading, setActionLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState(null);

  // Selection for bulk delete (Firestore document IDs).
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [listMessage, setListMessage] = useState(null);

  // "tour" / "transfer": the form for a booking typed in by hand.
  const [addingType, setAddingType] = useState(null);
  const [importing, setImporting] = useState(false);

  // Real-time listener for bookings
  useEffect(() => {
    let active = true;
    setLoading(true);

    const unsubscribe = subscribeToBookings((items) => {
      if (!active) return;
      setBookings(items);
      setLoading(false);

      // If a booking is currently selected, update it in-place
      setSelectedBooking((prev) => {
        if (!prev) return null;
        const updated = items.find((b) => b.id === prev.id || b.bookingId === prev.bookingId);
        return updated || prev;
      });
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Drop selections whose booking no longer exists (deleted elsewhere).
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const alive = new Set(bookings.map((b) => b.id));
      const next = new Set([...prev].filter((id) => alive.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [bookings]);

  // Sync admin notes input when selecting a booking
  useEffect(() => {
    if (selectedBooking) {
      setAdminNotesInput(selectedBooking.notes?.adminNotes || selectedBooking.admin?.notes || "");
      setCancellationReasonInput(selectedBooking.admin?.cancellationReason || "");
    }
  }, [selectedBooking]);

  // Summary Metrics
  const metrics = useMemo(() => {
    const total = bookings.length;
    let pending = 0;
    let confirmed = 0;
    let cancelled = 0;
    let completed = 0;
    let totalValue = 0;
    let netValue = 0;
    let todayCount = 0;

    const todayStr = new Date().toISOString().slice(0, 10);

    bookings.forEach((b) => {
      const s = b.status || BOOKING_STATUSES.PENDING;
      if (s === BOOKING_STATUSES.PENDING) pending++;
      else if (s === BOOKING_STATUSES.CONFIRMED) confirmed++;
      else if (s === BOOKING_STATUSES.CANCELLED) cancelled++;
      else if (s === BOOKING_STATUSES.COMPLETED) completed++;

      if (s !== BOOKING_STATUSES.CANCELLED) {
        const money = bookingMoney(b);
        totalValue += toGel(money.total, money.currency);
        netValue += toGel(money.netAmount, money.currency);
      }

      if (b.createdAtMillis) {
        const createdStr = new Date(b.createdAtMillis).toISOString().slice(0, 10);
        if (createdStr === todayStr) todayCount++;
      }
    });

    return { total, pending, confirmed, cancelled, completed, totalValue: Math.round(totalValue), netValue: Math.round(netValue), todayCount };
  }, [bookings, rates]);

  // Filtered & Sorted Bookings
  const filteredBookings = useMemo(() => {
    return bookings
      .filter((b) => {
        // Status filter
        if (statusFilter !== "all" && (b.status || BOOKING_STATUSES.PENDING) !== statusFilter) {
          return false;
        }

        // Search query (ID, Customer Name, Phone, Tour)
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const idMatch = (b.bookingId || "").toLowerCase().includes(q);
          const nameMatch = (b.customer?.fullName || b.name || "").toLowerCase().includes(q);
          const phoneMatch = (b.customer?.phone || b.phone || "").toLowerCase().includes(q);
          const tourMatch = (b.tourTitle || "").toLowerCase().includes(q);
          if (!idMatch && !nameMatch && !phoneMatch && !tourMatch) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === "newest") {
          return (b.createdAtMillis || 0) - (a.createdAtMillis || 0);
        }
        if (sortBy === "oldest") {
          return (a.createdAtMillis || 0) - (b.createdAtMillis || 0);
        }
        if (sortBy === "tour_date") {
          return (a.trip?.date || a.date || "").localeCompare(b.trip?.date || b.date || "");
        }
        if (sortBy === "price_desc") {
          const [moneyA, moneyB] = [bookingMoney(a), bookingMoney(b)];
          return toGel(moneyB.total, moneyB.currency) - toGel(moneyA.total, moneyA.currency);
        }
        return 0;
      });
  }, [bookings, statusFilter, searchQuery, sortBy, rates]);

  // GetYourGuide's new mails, by itself as the bookings open. Quiet unless
  // something was added; the list above updates on its own.
  useEffect(() => {
    if (Date.now() - lastAutoImport < AUTO_IMPORT_MS) return;
    lastAutoImport = Date.now();
    adminFetch("/api/admin/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "import-getyourguide", auto: true }),
    })
      .then((res) => (res.ok ? res.json() : {}))
      .then(({ created }) => {
        if (created) setListMessage({ type: "success", text: `GetYourGuide: თავისით დაემატა ${created} ჯავშანი` });
      })
      .catch(() => {});
  }, []);

  // Bookings GetYourGuide mailed before this import existed, or that were missed.
  const handleImport = async () => {
    setImporting(true);
    setListMessage(null);
    try {
      const res = await adminFetch("/api/admin/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "import-getyourguide" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "GetYourGuide-ის მეილები ვერ წავიკითხე.");
      const parts = [`დაემატა ${data.created} ჯავშანი`];
      if (data.existing) parts.push(`${data.existing} უკვე იყო`);
      if (data.past) parts.push(`${data.past} გასული თარიღისაა`);
      if (data.unreadable.length) parts.push(`ვერ წავიკითხე, დაამატეთ ხელით: ${data.unreadable.join(", ")}`);
      setListMessage({ type: data.unreadable.length ? "error" : "success", text: `GetYourGuide: ${parts.join(" · ")}` });
    } catch (err) {
      setListMessage({ type: "error", text: err.message });
    } finally {
      setImporting(false);
    }
  };

  const handleUpdateSeen = async () => {
    try {
      await markPartnerUpdateSeen(selectedBooking.id);
    } catch {
      setActionMessage({ type: "error", text: "ვერ შეინახა" });
    }
  };

  // Handle Status Update Actions
  const handleUpdateStatus = async (newStatus, reason = null) => {
    if (!selectedBooking) return;
    setActionLoading(true);
    setActionMessage(null);

    try {
      await updateBookingStatusAdmin(selectedBooking.id, newStatus, {
        confirmedBy: user?.email || "Admin",
        cancelledBy: user?.email || "Admin",
        cancellationReason: reason,
      });
      // The team's phones and the traveller's app; the change stands whether or not they are reached.
      const told = { [BOOKING_STATUSES.CONFIRMED]: "confirmed", [BOOKING_STATUSES.CANCELLED]: "cancelled" }[newStatus];
      if (told) {
        adminFetch("/api/admin/bookings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: told, id: selectedBooking.id }),
        }).catch(() => {});
      }

      setActionMessage({ type: "success", text: `სტატუსი განახლდა: ${newStatus}` });
      setConfirmModalOpen(false);
      setCancelModalOpen(false);
      setCompleteModalOpen(false);
    } catch (err) {
      setActionMessage({ type: "error", text: "სტატუსის განახლება ვერ მოხერხდა" });
    } finally {
      setActionLoading(false);
    }
  };

  const toggleSelected = (id) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const handleDeleteSelected = async () => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    setDeleting(true);
    try {
      const count = await deleteBookingsAdmin(ids);
      setSelectedIds(new Set());
      setDeleteModalOpen(false);
      setListMessage({ type: "success", text: `წაიშალა ${count} ჯავშანი` });
    } catch (err) {
      console.error("deleteBookingsAdmin error:", err);
      setListMessage({ type: "error", text: "ჯავშნების წაშლა ვერ მოხერხდა" });
    } finally {
      setDeleting(false);
    }
  };

  // Handle Save Internal Admin Notes
  const handleSaveNotes = async () => {
    if (!selectedBooking) return;
    setActionLoading(true);

    try {
      await updateBookingNotesAdmin(selectedBooking.id, adminNotesInput.trim());
      setActionMessage({ type: "success", text: "შენიშვნები შენახულია" });
    } catch (err) {
      setActionMessage({ type: "error", text: "შენიშვნების შენახვა ვერ მოხერხდა" });
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div style={{ padding: "0.5rem 0 3rem" }}>
      {/* Status cards double as the status filter: one row, one click. */}
      <div className="bk-status-row" role="group" aria-label="ჯავშნის სტატუსი">
        {[
          { key: "all", label: "ყველა", value: metrics.total, tone: "all" },
          { key: BOOKING_STATUSES.PENDING, label: "მოლოდინში", value: metrics.pending, tone: "pending" },
          { key: BOOKING_STATUSES.CONFIRMED, label: "დადასტურებული", value: metrics.confirmed, tone: "confirmed" },
          { key: BOOKING_STATUSES.COMPLETED, label: "დასრულებული", value: metrics.completed, tone: "completed" },
          { key: BOOKING_STATUSES.CANCELLED, label: "გაუქმებული", value: metrics.cancelled, tone: "cancelled" },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            className={`bk-status is-${item.tone}${statusFilter === item.key ? " is-active" : ""}`}
            aria-pressed={statusFilter === item.key}
            onClick={() => setStatusFilter(item.key)}
          >
            <span className="bk-status-label">{item.label}</span>
            <strong>{item.value}</strong>
            {item.tone === "pending" && item.value > 0 && <span className="bk-status-new">ახალი</span>}
          </button>
        ))}
        <div className="bk-status bk-status--total">
          <span className="bk-status-label">ჯამური ღირებულება</span>
          <strong>₾{metrics.totalValue.toLocaleString()}</strong>
          {metrics.netValue !== metrics.totalValue && <span className="bk-net">გვრჩება ₾{metrics.netValue.toLocaleString()}</span>}
        </div>
      </div>

      {/* ── SEARCH & SORT ──────────────────────────────── */}
      <div
        style={{
          background: "#ffffff",
          padding: "1rem",
          borderRadius: "14px",
          border: "1px solid var(--gt-line)",
          display: "flex",
          flexWrap: "wrap",
          gap: "1rem",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: "1.25rem",
        }}
      >
        <div className="bk-add">
          <button type="button" className="admin-btn-primary" onClick={() => setAddingType("tour")}>
            + ჯავშანი
          </button>
          <button type="button" className="admin-btn-primary" onClick={() => setAddingType("transfer")}>
            + ტრანსფერი
          </button>
          <button
            type="button"
            className="admin-btn-add"
            onClick={handleImport}
            disabled={importing}
            title="ბოლო 60 დღის GetYourGuide-ის მეილებიდან დაემატება მომავალი ტურები, რომლებიც სიაში ჯერ არ არის. ახალი ჯავშნები თავისით ემატება, ღილაკი მხოლოდ სათადარიგოა."
          >
            {importing ? "მეილები იკითხება..." : "GetYourGuide-ის მეილების შემოტანა"}
          </button>
        </div>
        {/* Search & Sort Controls */}
        <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", flexWrap: "wrap", flex: 1, justifyContent: "flex-end" }}>
          <input
            type="text"
            placeholder="ძებნა (ID, სახელი, ტელეფონი, ტური)..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              padding: "0.55rem 1rem",
              borderRadius: "10px",
              border: "1px solid #cbd5e1",
              fontSize: "0.88rem",
              minWidth: "260px",
              outline: "none",
            }}
          />

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            style={{
              padding: "0.55rem 0.85rem",
              borderRadius: "10px",
              border: "1px solid #cbd5e1",
              fontSize: "0.85rem",
              fontWeight: 600,
              background: "#ffffff",
              color: "#334155",
              outline: "none",
            }}
          >
            <option value="newest">თარიღით (უახლესი)</option>
            <option value="oldest">თარიღით (უძველესი)</option>
            <option value="tour_date">ტურის თარიღით</option>
            <option value="price_desc">ფასით (კლებადი)</option>
          </select>
        </div>
      </div>

      {/* ── SELECTION BAR ──────────────────────────────── */}
      {(selectedIds.size > 0 || listMessage) && (
        <div
          role="status"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.75rem",
            padding: "0.75rem 1rem",
            marginBottom: "0.75rem",
            borderRadius: "12px",
            border: `1px solid ${selectedIds.size > 0 || listMessage?.type === "error" ? "#fecaca" : "#bbf7d0"}`,
            background: selectedIds.size > 0 || listMessage?.type === "error" ? "#fef2f2" : "#f0fdf4",
          }}
        >
          {selectedIds.size > 0 ? (
            <>
              <strong style={{ color: "#7f1d1d", fontSize: "0.9rem" }}>მონიშნულია {selectedIds.size} ჯავშანი</strong>
              <div style={{ display: "flex", gap: "0.5rem" }}>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  style={{ padding: "0.45rem 0.85rem", borderRadius: "8px", border: "1px solid #cbd5e1", background: "#ffffff", fontWeight: 600, cursor: "pointer", fontSize: "0.85rem" }}
                >
                  მონიშვნის მოხსნა
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteModalOpen(true)}
                  style={{ padding: "0.45rem 0.95rem", borderRadius: "8px", border: "none", background: "#b42318", color: "#ffffff", fontWeight: 700, cursor: "pointer", fontSize: "0.85rem" }}
                >
                  წაშლა ({selectedIds.size})
                </button>
              </div>
            </>
          ) : (
            <>
              <span style={{ fontWeight: 600, fontSize: "0.9rem", color: listMessage.type === "error" ? "#7f1d1d" : "#14532d" }}>{listMessage.text}</span>
              <button
                type="button"
                onClick={() => setListMessage(null)}
                aria-label="დახურვა"
                style={{ border: "none", background: "transparent", cursor: "pointer", fontSize: "1rem", color: "#64748b" }}
              >
                ✕
              </button>
            </>
          )}
        </div>
      )}

      {/* ── BOOKINGS DATA TABLE ──────────────────────────────── */}
      <div
        style={{
          background: "#ffffff",
          borderRadius: "16px",
          border: "1px solid #e2e8f0",
          boxShadow: "0 4px 15px rgba(0,0,0,0.03)",
          overflow: "hidden",
        }}
      >
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "0.9rem" }}>
            <thead>
              <tr style={{ background: "#f8fafc", borderBottom: "1.5px solid #e2e8f0", color: "#475569", fontWeight: 700, fontSize: "0.8rem", textTransform: "uppercase" }}>
                <th style={{ padding: "0.9rem 0.5rem 0.9rem 1rem", width: "36px" }}>
                  <input
                    type="checkbox"
                    aria-label="ყველას მონიშვნა"
                    style={{ width: "17px", height: "17px", cursor: "pointer" }}
                    checked={filteredBookings.length > 0 && filteredBookings.every((b) => selectedIds.has(b.id))}
                    onChange={(e) => {
                      const on = e.target.checked;
                      setSelectedIds((prev) => {
                        const next = new Set(prev);
                        filteredBookings.forEach((b) => (on ? next.add(b.id) : next.delete(b.id)));
                        return next;
                      });
                    }}
                  />
                </th>
                <th style={{ padding: "0.9rem 1rem" }}>ID</th>
                <th style={{ padding: "0.9rem 1rem" }}>სტატუსი</th>
                <th style={{ padding: "0.9rem 1rem" }}>ტური</th>
                <th style={{ padding: "0.9rem 1rem" }}>ტურის თარიღი</th>
                <th style={{ padding: "0.9rem 1rem" }}>მომხმარებელი</th>
                <th style={{ padding: "0.9rem 1rem" }}>ტელეფონი</th>
                <th style={{ padding: "0.9rem 1rem" }}>მგზავრები</th>
                <th style={{ padding: "0.9rem 1rem" }}>ფასი</th>
                <th style={{ padding: "0.9rem 1rem" }}>წყარო / UTM</th>
                <th style={{ padding: "0.9rem 1rem", textAlign: "right" }}>მოქმედება</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={11} style={{ padding: "3rem", textAlign: "center", color: "#64748b" }}>
                    იტვირთება ჯავშნები...
                  </td>
                </tr>
              ) : filteredBookings.length === 0 ? (
                <tr>
                  <td colSpan={11} style={{ padding: "3rem", textAlign: "center", color: "#64748b" }}>
                    ჯავშნები არ მოიძებნა.
                  </td>
                </tr>
              ) : (
                filteredBookings.map((b) => {
                  const s = b.status || BOOKING_STATUSES.PENDING;
                  const sConf = STATUS_CONFIG[s] || STATUS_CONFIG.pending;
                  const money = bookingMoney(b);
                  const phone = b.customer?.phone || b.phone || "";
                  const utmSource = sourceOf(b);

                  return (
                    <tr
                      key={b.id || b.bookingId}
                      style={{
                        background: selectedIds.has(b.id) ? "#fef2f2" : "#ffffff",
                        borderBottom: "1px solid #f1f5f9",
                        transition: "background 0.15s ease",
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = "#f8fafc")}
                      onMouseLeave={(e) => (e.currentTarget.style.background = selectedIds.has(b.id) ? "#fef2f2" : "#ffffff")}
                    >
                      <td style={{ padding: "0.85rem 0.5rem 0.85rem 1rem" }}>
                        <input
                          type="checkbox"
                          aria-label={`მონიშვნა ${b.bookingId || b.id}`}
                          style={{ width: "17px", height: "17px", cursor: "pointer" }}
                          checked={selectedIds.has(b.id)}
                          onChange={() => toggleSelected(b.id)}
                        />
                      </td>
                      <td style={{ padding: "0.85rem 1rem", fontFamily: "monospace", fontWeight: 700, color: "#1f2d3d" }}>
                        {b.bookingId || b.id}
                      </td>

                      <td style={{ padding: "0.85rem 1rem" }}>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "0.3rem",
                            padding: "0.25rem 0.65rem",
                            borderRadius: "999px",
                            fontSize: "0.8rem",
                            fontWeight: 700,
                            background: sConf.bgColor,
                            border: `1px solid ${sConf.borderColor}`,
                            color: sConf.color,
                          }}
                        >
                          <span>{sConf.icon}</span>
                          <span>{sConf.labelKa}</span>
                        </span>
                        {b.partnerUpdate && !b.partnerUpdate.seen && (
                          <span className="bk-update-flag" title={b.partnerUpdate.subject}>
                            ⚠️ ახალი მეილი
                          </span>
                        )}
                      </td>

                      <td style={{ padding: "0.85rem 1rem", fontWeight: 600, color: "#1f2d3d", maxWidth: "190px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {b.tourTitle || "ტური"}
                      </td>

                      <td style={{ padding: "0.85rem 1rem", color: "#475569" }}>
                        {b.trip?.date || b.date || "—"}
                        {b.trip?.time && <small style={{ display: "block" }}>{b.trip.time}</small>}
                      </td>

                      <td style={{ padding: "0.85rem 1rem", fontWeight: 600, color: "#1f2d3d" }}>
                        {b.customer?.fullName || b.name || "—"}
                      </td>

                      <td style={{ padding: "0.85rem 1rem" }}>
                        <a
                          href={`tel:${phone}`}
                          style={{ color: "#2a6592", textDecoration: "none", fontWeight: 600 }}
                        >
                          {phone || "—"}
                        </a>
                      </td>

                      <td style={{ padding: "0.85rem 1rem", color: "#475569" }}>
                        {b.trip?.totalPeople || b.people || 1} პერს.
                      </td>

                      <td style={{ padding: "0.85rem 1rem", fontWeight: 800, color: "#2a6592" }}>
                        {formatMoney(money.total, money.currency)}
                        {money.commissionAmount > 0 && <span className="bk-net">გვრჩება {formatMoney(money.netAmount, money.currency)}</span>}
                      </td>

                      <td style={{ padding: "0.85rem 1rem", fontSize: "0.8rem", color: "#64748b" }}>
                        {utmSource ? (
                          <span
                            style={{
                              background: "#e0f2fe",
                              color: "#0369a1",
                              padding: "0.2rem 0.5rem",
                              borderRadius: "6px",
                              fontWeight: 600,
                            }}
                          >
                            {utmSource}
                          </span>
                        ) : (
                          "website"
                        )}
                      </td>

                      <td style={{ padding: "0.85rem 1rem", textAlign: "right" }}>
                        <button
                          type="button"
                          onClick={() => setSelectedBooking(b)}
                          style={{
                            background: "#2a6592",
                            color: "#ffffff",
                            border: "none",
                            padding: "0.45rem 0.85rem",
                            borderRadius: "8px",
                            fontSize: "0.82rem",
                            fontWeight: 700,
                            cursor: "pointer",
                            boxShadow: "0 2px 8px rgba(13, 148, 136, 0.25)",
                          }}
                        >
                          დეტალები
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── BOOKING DETAILS MODAL ─────────────────────────────── */}
      {selectedBooking && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(6px)",
            zIndex: 9999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1.5rem",
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedBooking(null);
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "20px",
              width: "100%",
              maxWidth: "760px",
              maxHeight: "90vh",
              overflowY: "auto",
              boxShadow: "0 20px 50px rgba(0,0,0,0.25)",
              border: "1px solid #e2e8f0",
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: "1.25rem 1.75rem",
                borderBottom: "1px solid #e2e8f0",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                background: "#f8fafc",
                borderTopLeftRadius: "20px",
                borderTopRightRadius: "20px",
              }}
            >
              <div>
                <span style={{ fontSize: "0.75rem", color: "#64748b", textTransform: "uppercase", fontWeight: 700 }}>
                  ჯავშნის დეტალები
                </span>
                <h3 style={{ margin: 0, fontSize: "1.3rem", color: "#1f2d3d", fontFamily: "monospace" }}>
                  {selectedBooking.bookingId || selectedBooking.id}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setSelectedBooking(null)}
                style={{
                  background: "transparent",
                  border: "none",
                  fontSize: "1.5rem",
                  color: "#64748b",
                  cursor: "pointer",
                  padding: "0.2rem 0.5rem",
                }}
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ padding: "1.75rem" }}>
              {actionMessage && (
                <div
                  style={{
                    padding: "0.75rem 1rem",
                    borderRadius: "10px",
                    marginBottom: "1.25rem",
                    background: actionMessage.type === "success" ? "#ecfdf5" : "#fef2f2",
                    color: actionMessage.type === "success" ? "#236b48" : "#a3231a",
                    border: actionMessage.type === "success" ? "1px solid #a7f3d0" : "1px solid #fecaca",
                    fontSize: "0.9rem",
                    fontWeight: 600,
                  }}
                >
                  {actionMessage.text}
                </div>
              )}

              {selectedBooking.partnerUpdate && !selectedBooking.partnerUpdate.seen && (
                <div className="bk-update">
                  <div>
                    <strong>⚠️ GetYourGuide-მა ამ ჯავშანზე ახალი მეილი გამოგზავნა</strong>
                    <span>„{selectedBooking.partnerUpdate.subject}“</span>
                    <span>შეიძლება ჯავშანი შეიცვალა ან გაუქმდა. ნახეთ მეილი და საჭიროების შემთხვევაში შეცვალეთ სტატუსი.</span>
                  </div>
                  <button type="button" className="admin-btn-ghost" onClick={handleUpdateSeen}>
                    ვნახე
                  </button>
                </div>
              )}

              {/* Status Row with Quick Actions */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: "1rem",
                  padding: "1rem 1.25rem",
                  background: "#f1f5f9",
                  borderRadius: "12px",
                  marginBottom: "1.5rem",
                }}
              >
                <div>
                  <span style={{ fontSize: "0.8rem", color: "#64748b", display: "block" }}>მიმდინარე სტატუსი:</span>
                  <strong style={{ fontSize: "1.1rem", color: "#1f2d3d" }}>
                    {STATUS_CONFIG[selectedBooking.status]?.icon} {STATUS_CONFIG[selectedBooking.status]?.labelKa || selectedBooking.status}
                  </strong>
                </div>

                <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
                  {selectedBooking.status !== BOOKING_STATUSES.CONFIRMED && (
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() => setConfirmModalOpen(true)}
                      style={{
                        background: "#2f8a5d",
                        color: "#ffffff",
                        border: "none",
                        padding: "0.5rem 0.95rem",
                        borderRadius: "8px",
                        fontWeight: 700,
                        fontSize: "0.85rem",
                        cursor: "pointer",
                      }}
                    >
                      ✓ დადასტურება
                    </button>
                  )}

                  {selectedBooking.status !== BOOKING_STATUSES.CANCELLED && (
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() => setCancelModalOpen(true)}
                      style={{
                        background: "#b42318",
                        color: "#ffffff",
                        border: "none",
                        padding: "0.5rem 0.95rem",
                        borderRadius: "8px",
                        fontWeight: 700,
                        fontSize: "0.85rem",
                        cursor: "pointer",
                      }}
                    >
                      ✕ გაუქმება
                    </button>
                  )}

                  {selectedBooking.status !== BOOKING_STATUSES.COMPLETED && (
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() => setCompleteModalOpen(true)}
                      style={{
                        background: "#2a6592",
                        color: "#ffffff",
                        border: "none",
                        padding: "0.5rem 0.95rem",
                        borderRadius: "8px",
                        fontWeight: 700,
                        fontSize: "0.85rem",
                        cursor: "pointer",
                      }}
                    >
                      დასრულება
                    </button>
                  )}
                </div>
              </div>

              {/* Grid of Sections */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))", gap: "1.5rem", marginBottom: "1.5rem" }}>
                {/* Customer Information */}
                <div style={{ background: "#f8fafc", padding: "1.2rem", borderRadius: "12px", border: "1px solid #e2e8f0" }}>
                  <h4 style={{ margin: "0 0 0.75rem", fontSize: "0.95rem", color: "#1f2d3d", fontWeight: 800 }}>
                    მომხმარებლის მონაცემები
                  </h4>
                  <div style={{ display: "grid", gap: "0.5rem", fontSize: "0.88rem" }}>
                    <div><strong>სახელი:</strong> {selectedBooking.customer?.fullName || selectedBooking.name || "—"}</div>
                    <div><strong>ტელეფონი:</strong> <a href={`tel:${selectedBooking.customer?.phone || selectedBooking.phone}`} style={{ color: "#2a6592" }}>{selectedBooking.customer?.phone || selectedBooking.phone || "—"}</a></div>
                    <div><strong>მესინჯერი:</strong> {selectedBooking.customer?.messengerPref || selectedBooking.channel || "WhatsApp"}</div>
                    <div><strong>ენა:</strong> {selectedBooking.partner?.customerLanguage || selectedBooking.customer?.language || selectedBooking.language || "ka"}</div>
                    {selectedBooking.customer?.email && <div><strong>ელ.ფოსტა:</strong> <a href={`mailto:${selectedBooking.customer.email}`} style={{ color: "#2a6592", overflowWrap: "anywhere" }}>{selectedBooking.customer.email}</a></div>}
                  </div>
                </div>

                {/* Trip & Pricing */}
                <div style={{ background: "#f8fafc", padding: "1.2rem", borderRadius: "12px", border: "1px solid #e2e8f0" }}>
                  <h4 style={{ margin: "0 0 0.75rem", fontSize: "0.95rem", color: "#1f2d3d", fontWeight: 800 }}>
                    ტურისა და ფასის დეტალები
                  </h4>
                  <div style={{ display: "grid", gap: "0.5rem", fontSize: "0.88rem" }}>
                    <div><strong>ტური:</strong> {selectedBooking.tourTitle}</div>
                    {selectedBooking.partner?.option && <div><strong>ვარიანტი:</strong> {selectedBooking.partner.option}</div>}
                    {selectedBooking.source?.source && selectedBooking.source.source !== "website" && (
                      <div>
                        <strong>წყარო:</strong> {BOOKING_SOURCES[selectedBooking.source.source]?.label || selectedBooking.source.source}
                        {selectedBooking.partner?.reference && ` · ${selectedBooking.partner.reference}`}
                      </div>
                    )}
                    <div><strong>თარიღი:</strong> {selectedBooking.trip?.date || selectedBooking.date}{selectedBooking.trip?.time ? `, ${selectedBooking.trip.time}` : ""}</div>
                    {selectedBooking.trip?.pickup && <div><strong>{selectedBooking.type === "transfer" ? "საიდან" : "აყვანის ადგილი"}:</strong> {selectedBooking.trip.pickup}</div>}
                    {selectedBooking.trip?.dropoff && <div><strong>სად:</strong> {selectedBooking.trip.dropoff}</div>}
                    {selectedBooking.trip?.distanceKm && <div><strong>მანძილი:</strong> ~{selectedBooking.trip.distanceKm} კმ</div>}
                    <div><strong>ტიპი:</strong> {selectedBooking.tourType === "group" ? "ჯგუფური" : "ინდივიდუალური"}</div>
                    {selectedBooking.trip?.vehicle && (
                      <div><strong>ავტომობილი:</strong> {VEHICLES[selectedBooking.trip.vehicle]?.nameKa || selectedBooking.trip.vehicle}</div>
                    )}
                    <div><strong>მგზავრები:</strong> {selectedBooking.trip?.totalPeople || selectedBooking.people} ადამიანი{selectedBooking.trip?.participants ? ` (${selectedBooking.trip.participants})` : ""}</div>
                    {selectedBooking.trip?.tourLanguage && <div><strong>ტურის ენა:</strong> {selectedBooking.trip.tourLanguage}</div>}
                    {(() => {
                      const money = bookingMoney(selectedBooking);
                      return (
                        <>
                          <div>
                            <strong>ფასი:</strong> <strong style={{ color: "#2a6592", fontSize: "1.1rem" }}>{formatMoney(money.total, money.currency)}</strong>
                            {selectedBooking.pricing?.prepaid && " · უკვე გადახდილია"}
                          </div>
                          {money.commissionAmount > 0 && (
                            <>
                              <div><strong>საკომისიო ({money.commissionPercent}%):</strong> −{formatMoney(money.commissionAmount, money.currency)}</div>
                              <div>
                                <strong>გვრჩება:</strong> <strong style={{ color: "#236b48", fontSize: "1.1rem" }}>{formatMoney(money.netAmount, money.currency)}</strong>
                                {money.currency !== "GEL" && rates[money.currency] && ` (≈ ₾${Math.round(toGel(money.netAmount, money.currency))})`}
                              </div>
                            </>
                          )}
                        </>
                      );
                    })()}
                    {selectedBooking.pricing?.priceCheck?.status === "mismatch" && (
                      <div style={{ color: "#b45309" }}>
                        <strong>⚠️ ფასის შემოწმება:</strong> სერვერის გამოთვლით {selectedBooking.pricing.priceCheck.serverPrice ?? "?"} ₾
                        {(selectedBooking.pricing.priceCheck.reasons || []).includes("distance_shorter_than_straight_line") &&
                          ` · მითითებული მანძილი პირდაპირ ხაზზე (~${selectedBooking.pricing.priceCheck.straightKm} კმ) ნაკლებია`}
                        . დადასტურებამდე გადაამოწმეთ.
                      </div>
                    )}
                    {selectedBooking.pricing?.couponCode && (
                      <div style={{ color: "#0284c7" }}><strong>კუპონი:</strong> {selectedBooking.pricing.couponCode} (-{selectedBooking.pricing.discountPercent || 10}%)</div>
                    )}
                  </div>
                </div>
              </div>

              {/* Marketing Attribution */}
              <div style={{ background: "#f0fdf4", padding: "1.2rem", borderRadius: "12px", border: "1px solid #bbf7d0", marginBottom: "1.5rem" }}>
                <h4 style={{ margin: "0 0 0.75rem", fontSize: "0.95rem", color: "#236b48", fontWeight: 800 }}>
                  მარკეტინგული ატრიბუცია (Ads Tracking)
                </h4>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "0.6rem", fontSize: "0.85rem" }}>
                  <div><strong>Source:</strong> {selectedBooking.source?.utm_source || "direct / organic"}</div>
                  <div><strong>Medium:</strong> {selectedBooking.source?.utm_medium || "—"}</div>
                  <div><strong>Campaign:</strong> {selectedBooking.source?.utm_campaign || "—"}</div>
                  <div><strong>Content:</strong> {selectedBooking.source?.utm_content || "—"}</div>
                  {selectedBooking.source?.fbclid && (
                    <div style={{ gridColumn: "1 / -1", wordBreak: "break-all" }}>
                      <strong>fbclid:</strong> <code style={{ fontSize: "0.75rem" }}>{selectedBooking.source.fbclid}</code>
                    </div>
                  )}
                </div>
              </div>

              {/* Customer Notes if exists */}
              {(selectedBooking.notes?.customerNotes || selectedBooking.notes) && typeof (selectedBooking.notes?.customerNotes || selectedBooking.notes) === "string" && (
                <div style={{ background: "#fffbeb", padding: "1rem 1.25rem", borderRadius: "12px", border: "1px solid #fde68a", marginBottom: "1.5rem" }}>
                  <strong style={{ color: "#92400e", fontSize: "0.9rem", display: "block", marginBottom: "0.3rem" }}>
                    მომხმარებლის შენიშვნა:
                  </strong>
                  <p style={{ margin: 0, fontSize: "0.88rem", color: "#78350f" }}>
                    {selectedBooking.notes?.customerNotes || selectedBooking.notes}
                  </p>
                </div>
              )}

              {/* Admin Internal Notes Textarea */}
              <div style={{ marginBottom: "1.5rem" }}>
                <label style={{ display: "block", fontWeight: 700, fontSize: "0.9rem", color: "#1f2d3d", marginBottom: "0.4rem" }}>
                  ადმინის შიდა ჩანაწერები (მომხმარებელი ვერ ხედავს)
                </label>
                <textarea
                  rows={3}
                  value={adminNotesInput}
                  onChange={(e) => setAdminNotesInput(e.target.value)}
                  placeholder="მაგ: დავუკავშირდით, მძღოლი გიორგი დაენიშნა..."
                  style={{
                    width: "100%",
                    padding: "0.75rem",
                    borderRadius: "10px",
                    border: "1.5px solid #cbd5e1",
                    fontSize: "0.88rem",
                    outline: "none",
                  }}
                />
                <button
                  type="button"
                  onClick={handleSaveNotes}
                  disabled={actionLoading}
                  style={{
                    marginTop: "0.5rem",
                    background: "var(--gt-primary)",
                    color: "#ffffff",
                    border: "none",
                    padding: "0.45rem 1rem",
                    borderRadius: "8px",
                    fontSize: "0.85rem",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  შენიშვნის შენახვა
                </button>
              </div>

              {/* Direct WhatsApp Quick Chat */}
              <div style={{ display: "flex", gap: "0.75rem" }}>
                {/* Opens a chat with the customer's own number (this used to open the
                    company's number, so "write to the customer" reached nobody). */}
                {(() => {
                  const phone = selectedBooking.customer?.whatsapp || selectedBooking.customer?.phone || selectedBooking.phone;
                  const href = whatsappToCustomer(phone, customerMessage("hello", selectedBooking));
                  return href ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        flex: 1,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "0.5rem",
                        background: "#1f7a64",
                        color: "#ffffff",
                        padding: "0.8rem",
                        borderRadius: "10px",
                        fontWeight: 700,
                        fontSize: "0.95rem",
                        textDecoration: "none",
                      }}
                    >
                      <span>WhatsApp-ში მიწერა</span>
                    </a>
                  ) : null;
                })()}

                <a
                  href={`tel:${selectedBooking.customer?.phone || selectedBooking.phone}`}
                  style={{
                    flex: 1,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "0.5rem",
                    background: "#f1f5f9",
                    color: "#1f2d3d",
                    padding: "0.8rem",
                    borderRadius: "10px",
                    fontWeight: 700,
                    fontSize: "0.95rem",
                    textDecoration: "none",
                    border: "1px solid #cbd5e1",
                  }}
                >
                  <span>დარეკვა</span>
                </a>
              </div>

              {/* Ready-made messages in the customer's booking language. The
                  operator reviews and completes [brackets] in WhatsApp before sending. */}
              {(() => {
                const phone = selectedBooking.customer?.whatsapp || selectedBooking.customer?.phone || selectedBooking.phone;
                const templates = [
                  { kind: "confirm", label: "დადასტურება", show: selectedBooking.status !== "cancelled" },
                  { kind: "reminder", label: "შეხსენება (წინა დღეს)", show: selectedBooking.status === "confirmed" },
                  { kind: "review", label: GOOGLE_REVIEW_URL ? "Google შეფასების თხოვნა" : "შეფასების თხოვნა", show: selectedBooking.status === "completed" },
                ].filter((item) => item.show);
                if (!whatsappToCustomer(phone) || templates.length === 0) return null;
                return (
                  <div style={{ marginTop: "0.75rem" }}>
                    <p style={{ margin: "0 0 0.4rem", fontSize: "0.8rem", color: "#64748b", fontWeight: 600 }}>
                      მზა შეტყობინება კლიენტს ({selectedBooking.customer?.language || "en"}):
                    </p>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
                      {templates.map((item) => (
                        <a
                          key={item.kind}
                          href={whatsappToCustomer(phone, customerMessage(item.kind, selectedBooking))}
                          target="_blank"
                          rel="noreferrer"
                          style={{
                            padding: "0.5rem 0.85rem",
                            borderRadius: "999px",
                            border: "1px solid #1f7a64",
                            color: "#236b48",
                            background: "#f0fdf4",
                            fontSize: "0.85rem",
                            fontWeight: 700,
                            textDecoration: "none",
                          }}
                        >
                          {item.label}
                        </a>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {addingType && (
        <ManualBookingForm
          type={addingType}
          tours={tours}
          onClose={() => setAddingType(null)}
          onSaved={({ bookingId, waiting }) => {
            setAddingType(null);
            setListMessage({
              type: "success",
              text: waiting
                ? `${bookingId} შენახულია, მაგრამ ბაზა დროებით მიუწვდომელია: სიაში ცოტა ხანში გამოჩნდება.`
                : `ჯავშანი ${bookingId} დაემატა`,
            });
          }}
        />
      )}

      {/* ── CONFIRMATION MODAL ────────────────────────────────── */}
      {confirmModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.7)",
            zIndex: 10000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
          }}
        >
          <div style={{ background: "#ffffff", padding: "2rem", borderRadius: "16px", maxWidth: "440px", width: "100%", textAlign: "center" }}>
            <h3 style={{ margin: "0 0 0.5rem", fontSize: "1.25rem", color: "#1f2d3d" }}>ჯავშნის დადასტურება?</h3>
            <p style={{ color: "#64748b", fontSize: "0.9rem", margin: "0 0 1.5rem" }}>
              დარწმუნებული ხართ, რომ გსურთ ჯავშნის <strong>{selectedBooking?.bookingId}</strong> დადასტურება?
            </p>
            <div style={{ display: "flex", gap: "0.75rem" }}>
              <button
                type="button"
                onClick={() => setConfirmModalOpen(false)}
                style={{ flex: 1, padding: "0.7rem", borderRadius: "8px", border: "1px solid #cbd5e1", background: "#f8fafc", fontWeight: 600, cursor: "pointer" }}
              >
                გაუქმება
              </button>
              <button
                type="button"
                onClick={() => handleUpdateStatus(BOOKING_STATUSES.CONFIRMED)}
                disabled={actionLoading}
                style={{ flex: 1, padding: "0.7rem", borderRadius: "8px", border: "none", background: "#2f8a5d", color: "#ffffff", fontWeight: 700, cursor: "pointer" }}
              >
                {actionLoading ? "მუშავდება..." : "დიახ, დადასტურება"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── CANCELLATION MODAL WITH REASON ─────────────────────── */}
      {cancelModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.7)",
            zIndex: 10000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
          }}
        >
          <div style={{ background: "#ffffff", padding: "2rem", borderRadius: "16px", maxWidth: "460px", width: "100%" }}>
            <h3 style={{ margin: "0 0 0.5rem", fontSize: "1.25rem", color: "#1f2d3d", textAlign: "center" }}>ჯავშნის გაუქმება</h3>
            <p style={{ color: "#64748b", fontSize: "0.9rem", margin: "0 0 1.25rem", textAlign: "center" }}>
              გთხოვთ მიუთითოთ გაუქმების მიზეზი (ეს გამოუჩნდება მომხმარებელს სტატუსის გვერდზე):
            </p>

            <div style={{ marginBottom: "1.5rem" }}>
              <select
                value={cancellationReasonInput}
                onChange={(e) => setCancellationReasonInput(e.target.value)}
                style={{ width: "100%", padding: "0.65rem", borderRadius: "8px", border: "1.5px solid #cbd5e1", marginBottom: "0.6rem", fontSize: "0.88rem" }}
              >
                <option value="">აირჩიეთ ტიპიური მიზეზი...</option>
                <option value="ადგილები ამოიწურა ამ თარიღზე">ადგილები ამოიწურა ამ თარიღზე</option>
                <option value="მომხმარებელმა თვითონ მოითხოვა გაუქმება">მომხმარებელმა მოითხოვა გაუქმება</option>
                <option value="არასწორი საკონტაქტო ნომერი">არასწორი საკონტაქტო ნომერი</option>
                <option value="უამინდობის გამო ტური გადაიდო">უამინდობის გამო ტური გადაიდო</option>
                <option value="სხვა მიზეზი">სხვა მიზეზი</option>
              </select>

              <input
                type="text"
                placeholder="ან ჩაწერეთ კონკრეტული მიზეზი..."
                value={cancellationReasonInput}
                onChange={(e) => setCancellationReasonInput(e.target.value)}
                style={{ width: "100%", padding: "0.65rem", borderRadius: "8px", border: "1.5px solid #cbd5e1", fontSize: "0.88rem" }}
              />
            </div>

            <div style={{ display: "flex", gap: "0.75rem" }}>
              <button
                type="button"
                onClick={() => setCancelModalOpen(false)}
                style={{ flex: 1, padding: "0.7rem", borderRadius: "8px", border: "1px solid #cbd5e1", background: "#f8fafc", fontWeight: 600, cursor: "pointer" }}
              >
                უკან
              </button>
              <button
                type="button"
                onClick={() => handleUpdateStatus(BOOKING_STATUSES.CANCELLED, cancellationReasonInput || "ადმინისტრატორის მიერ გაუქმებული")}
                disabled={actionLoading}
                style={{ flex: 1, padding: "0.7rem", borderRadius: "8px", border: "none", background: "#b42318", color: "#ffffff", fontWeight: 700, cursor: "pointer" }}
              >
                {actionLoading ? "მუშავდება..." : "ჯავშნის გაუქმება"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── DELETE SELECTED MODAL ─────────────────────────────── */}
      {deleteModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.7)",
            zIndex: 10000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
          }}
        >
          <div style={{ background: "#ffffff", padding: "2rem", borderRadius: "16px", maxWidth: "460px", width: "100%", textAlign: "center" }}>
            <h3 style={{ margin: "0 0 0.5rem", fontSize: "1.25rem", color: "#1f2d3d" }}>წავშალოთ {selectedIds.size} ჯავშანი?</h3>
            <p style={{ color: "#64748b", fontSize: "0.9rem", margin: "0 0 0.75rem" }}>
              ჯავშნები სამუდამოდ წაიშლება და მათი აღდგენა ვეღარ მოხერხდება.
            </p>
            <p style={{ color: "#475569", fontSize: "0.8rem", margin: "0 0 1.5rem", fontFamily: "monospace", wordBreak: "break-word" }}>
              {bookings.filter((b) => selectedIds.has(b.id)).slice(0, 8).map((b) => b.bookingId || b.id).join(", ")}
              {selectedIds.size > 8 ? ` და კიდევ ${selectedIds.size - 8}` : ""}
            </p>
            <div style={{ display: "flex", gap: "0.75rem" }}>
              <button
                type="button"
                onClick={() => setDeleteModalOpen(false)}
                disabled={deleting}
                style={{ flex: 1, padding: "0.7rem", borderRadius: "8px", border: "1px solid #cbd5e1", background: "#f8fafc", fontWeight: 600, cursor: "pointer" }}
              >
                უკან
              </button>
              <button
                type="button"
                onClick={handleDeleteSelected}
                disabled={deleting}
                style={{ flex: 1, padding: "0.7rem", borderRadius: "8px", border: "none", background: "#b42318", color: "#ffffff", fontWeight: 700, cursor: "pointer" }}
              >
                {deleting ? "იშლება..." : "დიახ, წაშლა"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── COMPLETE MODAL ────────────────────────────────────── */}
      {completeModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.7)",
            zIndex: 10000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
          }}
        >
          <div style={{ background: "#ffffff", padding: "2rem", borderRadius: "16px", maxWidth: "440px", width: "100%", textAlign: "center" }}>
            <h3 style={{ margin: "0 0 0.5rem", fontSize: "1.25rem", color: "#1f2d3d" }}>ტურის დასრულება?</h3>
            <p style={{ color: "#64748b", fontSize: "0.9rem", margin: "0 0 1.5rem" }}>
              მონიშნეთ ჯავშანი <strong>{selectedBooking?.bookingId}</strong> როგორც წარმატებით შესრულებული.
            </p>
            <div style={{ display: "flex", gap: "0.75rem" }}>
              <button
                type="button"
                onClick={() => setCompleteModalOpen(false)}
                style={{ flex: 1, padding: "0.7rem", borderRadius: "8px", border: "1px solid #cbd5e1", background: "#f8fafc", fontWeight: 600, cursor: "pointer" }}
              >
                გაუქმება
              </button>
              <button
                type="button"
                onClick={() => handleUpdateStatus(BOOKING_STATUSES.COMPLETED)}
                disabled={actionLoading}
                style={{ flex: 1, padding: "0.7rem", borderRadius: "8px", border: "none", background: "#2a6592", color: "#ffffff", fontWeight: 700, cursor: "pointer" }}
              >
                {actionLoading ? "მუშავდება..." : "დიახ, დასრულება"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
