"use client";

import React, { useState, useEffect } from "react";
import { isTrackingDisabled, setTrackingDisabled } from "../lib/analytics";

// Visitor numbers live in Google Analytics. The live list that used to be here
// was read from Firestore, and filling it took writes from the same daily
// quota the bookings are saved with (see lib/analytics.js).
export default function AnalyticsManager() {
  // Read after mount: localStorage is not available while rendering on the server.
  const [deviceExcluded, setDeviceExcluded] = useState(null);
  useEffect(() => setDeviceExcluded(isTrackingDisabled()), []);

  const toggleDeviceExcluded = () => {
    setTrackingDisabled(!deviceExcluded);
    setDeviceExcluded(!deviceExcluded);
  };

  return (
    <div className="an">
      <section className="an-card">
        <h2>ვიზიტორების სტატისტიკა</h2>
        <p>
          ვინ არის ახლა საიტზე, საიდან მოვიდა და რომელ ტურებს ნახულობს, ჩანს Google Analytics-ში:
          „Reports“ → „Realtime“. ჯავშნები იქ „generate_lead“ სახელით ითვლება.
        </p>
        <a className="admin-btn-primary an-link" href="https://analytics.google.com/" target="_blank" rel="noopener noreferrer">
          Google Analytics-ის გახსნა
        </a>
      </section>

      <section className="an-card">
        <h2>ეს მოწყობილობა</h2>
        <p>
          {deviceExcluded
            ? "თქვენი ვიზიტები ამ მოწყობილობიდან სტატისტიკაში არ ითვლება."
            : "თქვენი ვიზიტები ამ მოწყობილობიდან სტატისტიკაში ითვლება."}
        </p>
        <button type="button" className="admin-btn-ghost" onClick={toggleDeviceExcluded} disabled={deviceExcluded === null}>
          {deviceExcluded ? "ჩემი ვიზიტებიც ჩაითვალოს" : "ჩემი ვიზიტები არ ჩაითვალოს"}
        </button>
      </section>
    </div>
  );
}
