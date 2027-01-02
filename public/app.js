// Shared helpers for the Ideas and Schedule pages.
export const $ = (s, r = document) => r.querySelector(s);
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const BRANDS = [{ id: "kleanledger", name: "KleanLedger" }, { id: "zeecomedia", name: "Zeecomedia" }];
export const getBrand = () => (BRANDS.some((b) => b.id === localStorage.getItem("brand")) ? localStorage.getItem("brand") : "kleanledger");
export function setBrand(id) { localStorage.setItem("brand", id); document.body.dataset.brand = id; }

export async function api(path, body) {
  const pw = sessionStorage.getItem("adminPw") || "";
  const r = await fetch(path, { method: body ? "POST" : "GET", headers: { "x-admin-password": pw, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 403) {
    const p = prompt("Admin password");
    if (p === null) throw new Error("Password required");
    sessionStorage.setItem("adminPw", p);
    return api(path, body);
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
  return j;
}
export function toast(msg) { const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.append(t); setTimeout(() => t.remove(), 2800); }
export const ago = (iso) => { if (!iso) return "never"; const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };

export function chrome(active) {
  document.body.dataset.brand = getBrand();
  const head = document.createElement("header"); head.className = "top";
  head.innerHTML = `<div class="logo">Content <b>Engine</b></div><nav><a href="/" class="${active === "ideas" ? "on" : ""}">Ideas</a><a href="/queue.html" class="${active === "queue" ? "on" : ""}">Schedule</a></nav><div class="brands">${BRANDS.map((b) => `<button data-b="${b.id}" class="${b.id === getBrand() ? "on" : ""}">${b.name}</button>`).join("")}</div>`;
  document.body.prepend(head);
  head.querySelector(".brands").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; setBrand(b.dataset.b); head.querySelectorAll(".brands button").forEach((x) => x.classList.toggle("on", x === b)); window.dispatchEvent(new Event("brandchange")); };
}

// Policy links on every dashboard page.
document.body.insertAdjacentHTML("beforeend", '<p style="text-align:center;margin:32px 0;font-size:14px"><a href="/privacy.html">Privacy</a> · <a href="/terms.html">Terms</a> · <a href="/contact.html">Contact</a></p>');
