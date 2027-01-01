// Apart from CurrencyContext.js, so the server can read it too (/api/app).
// Units per 1 GEL, National Bank of Georgia rates of 23 December 2026.
export const CURRENCY_RATES = {
  GEL: { code: "GEL", symbol: "₾", rate: 1.0, label: "GEL (₾)", name: "GEL", icon: "₾" },
  USD: { code: "USD", symbol: "$", rate: 0.387, label: "USD ($)", name: "USD", icon: "$" },
  EUR: { code: "EUR", symbol: "€", rate: 0.3615, label: "EUR (€)", name: "EUR", icon: "€" },
};
