# PRD — White-Label Portal Proxy
**Project:** Apni website ke andar doosri site embed karna, URL hide karke, Contact button remove karke  
**Target Site:** `https://dubaiwwwwwwvvwwwwwwvvwwwwwwvvwwwwwww.onrender.com/portal.html`  
**Stack:** Vercel (Frontend + Node.js API)  
**Phase:** Local development → Vercel deploy

---

## 1. Problem Statement

- Tu ek reseller hai TikTokkingDubai portal ka
- Jab tu users ko original URL deta hai, wo directly developer se contact kar leta hai
- Tera business loop cut ho jaata hai

---

## 2. Goals

| # | Goal |
|---|------|
| 1 | Original site ka content apni domain par dikhana |
| 2 | Original URL `onrender.com` kabhi user ko nazar na aaye |
| 3 | "Contact Me" button completely hide karna |
| 4 | Login, Mode 1, Mode 2 — sab kuch kaam kare |

---

## 3. Technical Findings (Site Analysis)

| Check | Result |
|-------|--------|
| X-Frame-Options header | ❌ Nahi hai — good news |
| Content-Security-Policy | ❌ Nahi hai — good news |
| Site type | Server-rendered HTML (login form, buttons) |
| Contact button text | `Contact Me` (anchor/button element) |
| JavaScript heavy? | Haan — login + session logic JS mein hai |

**Conclusion:** Direct iFrame possible hai, lekin JS session/cookies cross-origin block hogi. Isliye **server-side proxy** zaroori hai.

---

## 4. Chosen Solution — Vercel Node.js Proxy

### Architecture

```
User Browser
    ↓
yourdomain.vercel.app  (tera frontend)
    ↓
/api/proxy.js  (Vercel serverless function)
    ↓
Original site fetch → HTML modify → Contact button remove → User ko wapas do
```

### Why Vercel:
- Free
- PHP nahi chahiye — Node.js built-in
- Frontend + backend ek hi domain par
- CORS issue zero

---

## 5. File Structure

```
project/
├── public/
│   └── index.html          ← teri landing page (branding teri)
├── api/
│   └── proxy.js            ← Node.js proxy function
├── vercel.json             ← routing config
└── package.json
```

---

## 6. Component Specs

### 6.1 — `/api/proxy.js` (Core Engine)

**Kya karna hai:**
- Request aaye `/api/proxy?path=/portal.html`
- Fetch karo original site se: `https://dubaiwwwwwwvvwwwwwwvvwwwwwwvvwwwwwww.onrender.com/portal.html`
- HTML mein se ye remove karo:
  - `Contact Me` button/link
- Saari relative URLs rewrite karo apni domain par
- Security headers strip karo (X-Frame-Options, CSP)
- Modified HTML wapas bhejo user ko

**Contact button remove karna:**
```
String replace: '<a ...>Contact Me</a>'  →  '' (empty)
Ya CSS inject: .contact-btn { display: none !important; }
```

**URL Rewriting:**
- `href="/some-page"` → `href="/api/proxy?path=/some-page"`
- `src="/script.js"` → `src="/api/proxy?path=/script.js"`
- Ye zaroori hai taake JS/CSS bhi teri domain se load ho

### 6.2 — `/public/index.html` (Frontend)

**Kya dikhana hai:**
- Tera brand naam / logo
- Ek full-screen iframe pointing to `/api/proxy?path=/portal.html`
- Ya seedha redirect bhi kar sakta hai

### 6.3 — `/vercel.json` (Routing)

```json
{
  "rewrites": [
    { "source": "/portal", "destination": "/api/proxy?path=/portal.html" },
    { "source": "/api/proxy", "destination": "/api/proxy" }
  ]
}
```

---

## 7. Known Risks & Limitations

| Risk | Level | Mitigation |
|------|-------|------------|
| JS-based login cookies cross-origin block | 🔴 High | Cookie forwarding proxy mein add karna hoga |
| Original site update ho, CSS class change ho | 🟡 Medium | Contact button ko multiple selectors se target karo |
| Developer original URL block kare teri IP | 🔴 High | Developer se agreement karo |
| Session state toot jaaye | 🟡 Medium | Test karo — agar toot jaaye, cookie proxy logic add karo |

---

## 8. Critical Blind Spot

**Ye project tab fail hoga jab:**
- Developer apni site update kare aur "Contact Me" button ka HTML change ho jaye
- Developer teri proxy server ki IP block kar de
- Login session cookies properly proxy se na guzrein

**Real fix:** Developer se seedha white-label deal karo. Ye proxy ek temporary jugaad hai, permanent solution nahi.

---

## 9. Development Phases

### Phase 1 — Local Test (Abhi)
- [ ] `api/proxy.js` banao
- [ ] Localhost:3000 par test karo
- [ ] Check karo: login kaam karta hai ya nahi
- [ ] Check karo: Contact Me button gone hai

### Phase 2 — Contact Button Removal
- [ ] Exact HTML dhundho Contact button ka
- [ ] Remove karo via string replace ya CSS inject
- [ ] Verify karo

### Phase 3 — Vercel Deploy
- [ ] `vercel login`
- [ ] `vercel deploy`
- [ ] Live URL test karo

---

## 10. Next Immediate Step

Mujhe `Contact Me` button ka exact HTML chahiye.  
Browser mein site kholo → F12 → Element inspect karo Contact Me button par → HTML copy karo → mujhe do.  
Tab exact proxy code likhunga.
