/**
 * Encrypted CV Gate + App Controller
 * Uses Web Crypto API (PBKDF2-HMAC-SHA256 + AES-256-CBC + HMAC-SHA256)
 * Private CV HTML & translations live ONLY inside cv-vault.js (encrypted).
 */
(() => {
  const SESSION_KEY = "hb-cv-unlocked-v1";
  const CONTACT_EMAIL = "hsn.spring@gmail.com";

  const lockStrings = {
    de: {
      pageTitle: "Hassan Bahreini — Geschützter Lebenslauf",
      lockSubtitle: "Geschützter Lebenslauf",
      lockTitle: "Passwortgeschützter Zugang",
      lockDesc:
        "Aus Datenschutzgründen ist mein Lebenslauf verschlüsselt. Bitte fordern Sie das Zugangspasswort kurz per E-Mail an.",
      requestBtn: "Passwort per E-Mail anfordern",
      dividerText: "Bereits ein Passwort erhalten?",
      passwordLabel: "Passwort",
      passwordPlaceholder: "Passwort eingeben",
      unlockBtn: "Lebenslauf entsperren",
      unlockingBtn: "Wird entschlüsselt…",
      wrongPassword: "Das eingegebene Passwort ist nicht korrekt.",
      cryptoUnavailable:
        "Entschlüsselung erfordert HTTPS oder localhost (Web Crypto API).",
      securityNote:
        "AES-256 verschlüsselt · Daten werden erst nach Eingabe des Passworts im Browser entschlüsselt",
      mailSubject: "Anfrage Zugangspasswort – Lebenslauf Hassan Bahreini",
      mailBody:
        "Hallo Herr Bahreini,\n\nich würde gerne Ihren Online-Lebenslauf einsehen und bitte um Zusendung des Zugangspassworts.\n\nMit freundlichen Grüßen"
    },
    en: {
      pageTitle: "Hassan Bahreini — Protected CV",
      lockSubtitle: "Protected CV",
      lockTitle: "Password-Protected Access",
      lockDesc:
        "For privacy reasons, my CV is encrypted. Please send me a brief email to request the access password.",
      requestBtn: "Request Password via Email",
      dividerText: "Already have a password?",
      passwordLabel: "Password",
      passwordPlaceholder: "Enter password",
      unlockBtn: "Unlock CV",
      unlockingBtn: "Decrypting…",
      wrongPassword: "Incorrect password. Please try again.",
      cryptoUnavailable:
        "Decryption requires HTTPS or localhost (Web Crypto API).",
      securityNote:
        "AES-256 encrypted · Data is decrypted locally in your browser only after entering the password",
      mailSubject: "Access Password Request – CV Hassan Bahreini",
      mailBody:
        "Hello Mr. Bahreini,\n\nI would like to view your online CV and kindly request the access password.\n\nBest regards"
    },
    fa: {
      pageTitle: "حسن بحرینی — رزومه محافظت‌شده",
      lockSubtitle: "رزومه محافظت‌شده",
      lockTitle: "دسترسی محافظت‌شده با رمز عبور",
      lockDesc:
        "به‌منظور حفظ حریم خصوصی، اطلاعات رزومه رمزنگاری شده است. لطفاً برای دریافت رمز عبور از طریق ایمیل پیام دهید.",
      requestBtn: "درخواست رمز از طریق ایمیل",
      dividerText: "رمز عبور را دریافت کرده‌اید؟",
      passwordLabel: "رمز عبور",
      passwordPlaceholder: "رمز عبور را وارد کنید",
      unlockBtn: "مشاهده رزومه",
      unlockingBtn: "در حال رمزگشایی…",
      wrongPassword: "رمز عبور واردشده نادرست است.",
      cryptoUnavailable:
        "رمزگشایی به HTTPS یا localhost (Web Crypto API) نیاز دارد.",
      securityNote:
        "رمزنگاری‌شده با AES-256 · اطلاعات فقط پس از وارد کردن رمز در مرورگر شما باز می‌شود",
      mailSubject: "درخواست رمز عبور رزومه – حسن بحرینی",
      mailBody:
        "سلام آقای بحرینی،\n\nلطفاً رمز عبور مشاهده وب‌سایت رزومه خود را ارسال بفرمایید.\n\nبا تشکر"
    }
  };

  let currentLang = localStorage.getItem("cv-lang") || "de";
  if (!lockStrings[currentLang]) currentLang = "de";

  let translations = null;
  let isUnlocked = false;
  let toastTimer = null;

  // Theme initialization (cosmic dark default)
  const savedTheme = localStorage.getItem("cv-theme");
  if (savedTheme === "dark" || savedTheme === "light") {
    document.documentElement.setAttribute("data-theme", savedTheme);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme");
    const next = current === "light" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("cv-theme", next);
  }

  function base64ToBytes(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  async function decryptVault(password) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error("NO_SUBTLE");
    }
    const vault = window.CV_VAULT;
    if (!vault || !vault.salt || !vault.iv || !vault.mac || !vault.ct) {
      throw new Error("NO_VAULT");
    }

    const salt = base64ToBytes(vault.salt);
    const iv = base64ToBytes(vault.iv);
    const mac = base64ToBytes(vault.mac);
    const ct = base64ToBytes(vault.ct);

    const enc = new TextEncoder();
    const keyBase = await crypto.subtle.importKey(
      "raw",
      enc.encode(password),
      "PBKDF2",
      false,
      ["deriveBits"]
    );

    const bits = await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        salt,
        iterations: vault.iter,
        hash: "SHA-256"
      },
      keyBase,
      512
    );

    const keyBytes = new Uint8Array(bits);
    const encKeyBytes = keyBytes.slice(0, 32);
    const macKeyBytes = keyBytes.slice(32, 64);

    // Verify HMAC-SHA256 over (iv || ct) before decrypting
    const macKey = await crypto.subtle.importKey(
      "raw",
      macKeyBytes,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );

    const macInput = new Uint8Array(iv.length + ct.length);
    macInput.set(iv, 0);
    macInput.set(ct, iv.length);

    const valid = await crypto.subtle.verify("HMAC", macKey, mac, macInput);
    if (!valid) {
      throw new Error("BAD_PASSWORD");
    }

    const aesKey = await crypto.subtle.importKey(
      "raw",
      encKeyBytes,
      { name: "AES-CBC" },
      false,
      ["decrypt"]
    );

    const plainBuffer = await crypto.subtle.decrypt(
      { name: "AES-CBC", iv },
      aesKey,
      ct
    );

    const jsonText = new TextDecoder().decode(plainBuffer);
    return JSON.parse(jsonText);
  }

  function applyLockLanguage(lang) {
    currentLang = lang;
    const d = lockStrings[lang];
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "fa" ? "rtl" : "ltr";
    if (!isUnlocked) {
      document.title = d.pageTitle;
    }

    document.querySelectorAll("[data-lock-i18n]").forEach((el) => {
      const key = el.getAttribute("data-lock-i18n");
      if (d[key]) el.textContent = d[key];
    });

    document.querySelectorAll("[data-lock-placeholder]").forEach((el) => {
      const key = el.getAttribute("data-lock-placeholder");
      if (d[key]) el.setAttribute("placeholder", d[key]);
    });

    const emailBtn = document.getElementById("request-email-btn");
    if (emailBtn) {
      const subject = encodeURIComponent(d.mailSubject);
      const body = encodeURIComponent(d.mailBody);
      emailBtn.href = `mailto:${CONTACT_EMAIL}?subject=${subject}&body=${body}`;
    }

    document.querySelectorAll(".lock-lang-btn").forEach((btn) => {
      const active = btn.dataset.lang === lang;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    localStorage.setItem("cv-lang", lang);
  }

  function showToast(message) {
    const toastEl = document.getElementById("toast");
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 2200);
  }

  function renderPrintCv(lang) {
    const container = document.getElementById("print-cv");
    if (!container || !translations) return;
    const d = translations[lang];

    const jobs = [
      { date: d.exp0Date, role: d.exp0Role, org: d.exp0Org, bullets: [d.exp0B1, d.exp0B2, d.exp0B3] },
      { date: "04.2025 – 09.2026", role: d.exp1Role, org: d.exp1Org, bullets: [d.exp1B1, d.exp1B2] },
      { date: "02.2023 – 04.2025", role: d.exp2Role, org: d.exp2Org, bullets: [d.exp2B1, d.exp2B2, d.exp2B3, d.exp2B4] },
      { date: "03.2022 – 01.2023", role: d.exp3Role, org: d.exp3Org, bullets: [] },
      { date: "03.2018 – 02.2022", role: d.exp4Role, org: d.exp4Org, bullets: [d.exp4B1, d.exp4B2] },
      { date: "03.2015 – 01.2018", role: d.exp5Role, org: d.exp5Org, bullets: [d.exp5B1, d.exp5B2] },
      { date: "07.2010 – 03.2015", role: d.exp6Role, org: d.exp6Org, bullets: [d.exp6B1, d.exp6B2] }
    ];

    const jobsHtml = jobs
      .map(
        (j) => `
        <div class="pcv-row">
          <div class="pcv-date" dir="ltr">${j.date}</div>
          <div>
            <p class="pcv-job-title">${j.role}</p>
            <p class="pcv-job-org">${j.org}</p>
            ${j.bullets.length ? `<ul class="pcv-bullets">${j.bullets.map((b) => `<li>${b}</li>`).join("")}</ul>` : ""}
          </div>
        </div>`
      )
      .join("");

    container.innerHTML = `
      <header class="pcv-header">
        <div>
          <h1 class="pcv-name">Hassan Bahreini</h1>
          <p class="pcv-role">${d.heroBadge}</p>
        </div>
        <div class="pcv-contact">
          <div>Manthenstraße 24B, 40625 Düsseldorf</div>
          <div dir="ltr">+49 162 3303103 · ${CONTACT_EMAIL}</div>
          <div>${d.birthInfo} · ${d.licenseInfo}</div>
        </div>
      </header>

      <p class="pcv-summary">${d.heroLead}</p>

      <section class="pcv-section">
        <h2 class="pcv-heading">${d.titleSkills}</h2>
        <div class="pcv-skills-grid">
          <div class="pcv-skill-row">
            <strong>${d.skillCat1}</strong>
            <span>${d.tFieldService}, ${d.tRollout}, ${d.tSupport}, ${d.tSla}, ${d.tTickets}, ${d.tTraining}</span>
          </div>
          <div class="pcv-skill-row">
            <strong>${d.skillCat2}</strong>
            <span>Windows Server, Microsoft 365, MCSA, Acronis Backup &amp; Recovery, ${d.tAvailability}, ${d.tInfra}</span>
          </div>
          <div class="pcv-skill-row">
            <strong>${d.skillCat3}</strong>
            <span>TCP/IP, Routing &amp; Switching, Firewalls, ${d.tNetAdmin}, ${d.tDiag}, ${d.tProactive}</span>
          </div>
          <div class="pcv-skill-row">
            <strong>${d.skillCat4}</strong>
            <span>Google Antigravity, ${d.tWebDev}, ${d.tWinApps}, WordPress, Adobe Photoshop &amp; Premiere Pro, Acrobat, Social-Media-Management</span>
          </div>
        </div>
      </section>

      <section class="pcv-section">
        <h2 class="pcv-heading">${d.titleExperience}</h2>
        <div class="pcv-table">${jobsHtml}</div>
      </section>

      <section class="pcv-section">
        <h2 class="pcv-heading">${d.titleEdu}</h2>
        <div class="pcv-table">
          <div class="pcv-row">
            <div class="pcv-date" dir="ltr">09.2008 – 09.2011</div>
            <div>
              <p class="pcv-job-title">${d.eduDegree} — ${d.eduMajor}</p>
              <p class="pcv-job-org">${d.eduSchool}</p>
            </div>
          </div>
          <div class="pcv-row">
            <div class="pcv-date">${d.certTitle}</div>
            <div>
              <p class="pcv-job-title" dir="ltr">Microsoft Certified Solutions Associate (MCSA)</p>
              <p class="pcv-job-org">${d.qualDesc}</p>
            </div>
          </div>
        </div>
      </section>

      <section class="pcv-section pcv-two-col">
        <div>
          <h2 class="pcv-heading">${d.langTitle}</h2>
          <p class="pcv-kv"><strong>${d.langFa}:</strong> ${d.lvlNative}</p>
          <p class="pcv-kv"><strong>${d.langTrAz}:</strong> ${d.lvlFluent}</p>
          <p class="pcv-kv"><strong>${d.langDe}:</strong> ${d.lvlVeryGood}</p>
          <p class="pcv-kv"><strong>${d.langEn} &amp; ${d.langRu}:</strong> ${d.lvlGood}</p>
          <p class="pcv-kv"><strong>${d.langUk}:</strong> ${d.lvlBasic}</p>
        </div>
        <div>
          <h2 class="pcv-heading">${d.labelInterests}</h2>
          <p class="pcv-kv">${d.int1}, ${d.int2}, ${d.int3}, ${d.int4}</p>
          <p class="pcv-kv"><strong>${d.labelLicense}:</strong> ${d.valLicense}</p>
        </div>
      </section>

      <footer class="pcv-footer">
        <span>Hassan Bahreini</span>
        <span>${d.footerLocation} · 2026</span>
      </footer>
    `;
  }

  function applyAppLanguage(lang) {
    if (!translations || !translations[lang]) return;
    currentLang = lang;
    const dict = translations[lang];
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "fa" ? "rtl" : "ltr";
    if (dict.pageTitle) document.title = dict.pageTitle;

    document.querySelectorAll("#app-root [data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (dict[key]) el.textContent = dict[key];
    });

    document.querySelectorAll("#app-root .lang-btn").forEach((btn) => {
      const active = btn.dataset.lang === lang;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    localStorage.setItem("cv-lang", lang);
    renderPrintCv(lang);
  }

  function lockApp() {
    isUnlocked = false;
    translations = null;
    sessionStorage.removeItem(SESSION_KEY);

    const appRoot = document.getElementById("app-root");
    const printCv = document.getElementById("print-cv");
    const lockScreen = document.getElementById("lock-screen");
    const passInput = document.getElementById("cv-password");

    appRoot.innerHTML = "";
    appRoot.hidden = true;
    printCv.innerHTML = "";
    lockScreen.hidden = false;
    if (passInput) {
      passInput.value = "";
      passInput.focus();
    }
    applyLockLanguage(currentLang);
    window.scrollTo(0, 0);
  }

  function mountApp(payload) {
    translations = payload.translations;
    isUnlocked = true;

    const lockScreen = document.getElementById("lock-screen");
    const appRoot = document.getElementById("app-root");

    appRoot.innerHTML = payload.html;
    lockScreen.hidden = true;
    appRoot.hidden = false;

    // Bind app controls
    appRoot.querySelectorAll(".lang-btn").forEach((btn) => {
      btn.addEventListener("click", () => applyAppLanguage(btn.dataset.lang));
    });

    const appThemeBtn = appRoot.querySelector("#theme-toggle");
    if (appThemeBtn) appThemeBtn.addEventListener("click", toggleTheme);

    const printBtn = appRoot.querySelector("#print-btn");
    if (printBtn) printBtn.addEventListener("click", () => window.print());

    const lockBtn = appRoot.querySelector("#lock-btn");
    if (lockBtn) lockBtn.addEventListener("click", lockApp);

    appRoot.querySelectorAll(".copy-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const value = btn.dataset.copy;
        try {
          await navigator.clipboard.writeText(value);
          showToast(translations[currentLang].copiedToast);
        } catch {
          const temp = document.createElement("textarea");
          temp.value = value;
          document.body.appendChild(temp);
          temp.select();
          document.execCommand("copy");
          temp.remove();
          showToast(translations[currentLang].copiedToast);
        }
      });
    });

    // Scroll reveal & nav scroll-spy
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const revealSections = appRoot.querySelectorAll(".reveal");
    if (!prefersReducedMotion && "IntersectionObserver" in window) {
      revealSections.forEach((sec) => sec.classList.add("is-hidden"));
      const revealObserver = new IntersectionObserver(
        (entries, observer) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.remove("is-hidden");
              observer.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.12 }
      );
      revealSections.forEach((sec) => revealObserver.observe(sec));
    }

    const navLinks = appRoot.querySelectorAll(".main-nav a");
    if ("IntersectionObserver" in window && navLinks.length) {
      const navObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              const id = entry.target.getAttribute("id");
              navLinks.forEach((link) => {
                link.classList.toggle("is-active", link.getAttribute("href") === `#${id}`);
              });
            }
          });
        },
        { rootMargin: "-35% 0px -55% 0px" }
      );
      appRoot.querySelectorAll("section[id]").forEach((sec) => navObserver.observe(sec));
    }

    applyAppLanguage(currentLang);
    window.dispatchEvent(new Event("resize"));
    window.scrollTo(0, 0);
  }

  // Bind lock screen events
  document.querySelectorAll(".lock-lang-btn").forEach((btn) => {
    btn.addEventListener("click", () => applyLockLanguage(btn.dataset.lang));
  });

  const lockThemeBtn = document.getElementById("lock-theme-toggle");
  if (lockThemeBtn) lockThemeBtn.addEventListener("click", toggleTheme);

  const togglePassBtn = document.getElementById("toggle-pass-btn");
  const passInput = document.getElementById("cv-password");
  if (togglePassBtn && passInput) {
    togglePassBtn.addEventListener("click", () => {
      const showing = passInput.type === "text";
      passInput.type = showing ? "password" : "text";
      togglePassBtn.querySelector(".eye-open").hidden = !showing;
      togglePassBtn.querySelector(".eye-closed").hidden = showing;
    });
  }

  const unlockForm = document.getElementById("unlock-form");
  const lockError = document.getElementById("lock-error");
  const unlockBtn = document.getElementById("unlock-btn");

  if (unlockForm) {
    unlockForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const pwd = passInput.value;
      if (!pwd) return;

      lockError.hidden = true;
      unlockBtn.disabled = true;
      const btnSpan = unlockBtn.querySelector("span");
      if (btnSpan) btnSpan.textContent = lockStrings[currentLang].unlockingBtn;

      try {
        const payload = await decryptVault(pwd);
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(payload));
        mountApp(payload);
      } catch (err) {
        lockError.textContent =
          err && err.message === "NO_SUBTLE"
            ? lockStrings[currentLang].cryptoUnavailable
            : lockStrings[currentLang].wrongPassword;
        lockError.hidden = false;
        passInput.select();
      } finally {
        unlockBtn.disabled = false;
        if (btnSpan) btnSpan.textContent = lockStrings[currentLang].unlockBtn;
      }
    });
  }

  // Auto-restore if already unlocked in this tab session
  applyLockLanguage(currentLang);
  try {
    const cached = sessionStorage.getItem(SESSION_KEY);
    if (cached) {
      mountApp(JSON.parse(cached));
    }
  } catch {
    sessionStorage.removeItem(SESSION_KEY);
  }
})();
