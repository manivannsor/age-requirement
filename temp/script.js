 // =========================================================================
 // Student Grade Calculator - JavaScript Application Logic
 // =========================================================================
 
 (function () {
   "use strict";
 
   if (typeof React === "undefined" || typeof ReactDOM === "undefined") {
     document.getElementById("root").innerHTML =
       '<div class="main"><div class="alert-error">Failed to load React libraries. Please check your internet connection and reload.</div></div>';
     return;
   }
 
   const { useState, useEffect, useRef, createElement: h } = React;
 
   // =========================================================================
   // Configuration & Defaults
   // =========================================================================
   const STORAGE_KEY = "grade_calc_config";
   const API_CONFIG_URL = "/api/config";
   const DEFAULT_ACADEMIC_YEAR = "Academic Year: 2026-2027";
   const DEFAULT_OPENING_DATE = "2026-11-01";
 
   const DEFAULT_RULES = [
     { grade: "Grade 6", start: "", end: "2016-03-10" },
     { grade: "Grade 5", start: "2016-03-11", end: "2017-03-02" },
     { grade: "Grade 4", start: "2017-03-03", end: "2018-02-01" },
     { grade: "Grade 3", start: "2018-02-02", end: "2019-01-01" },
     { grade: "Grade 2", start: "2019-01-02", end: "2020-01-01" },
     { grade: "Grade 1", start: "2020-01-02", end: "2021-01-01" },
     { grade: "K3", start: "2021-01-02", end: "2021-12-01" },
     { grade: "K2", start: "2021-12-02", end: "2022-12-01" },
     { grade: "K1", start: "2022-12-02", end: "2023-12-01" },
     { grade: "Nursery", start: "2023-12-02", end: "2024-03-31" }
   ];
 
   // Generate unique IDs using timestamp + random string to avoid collisions
   function generateRuleId() {
     return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
   }
 
   function withRuleIds(rules) {
     return rules.map((r) => ({ ...r, _id: r._id || generateRuleId() }));
   }
 
   function stripRuleIds(rules) {
     return rules.map(({ grade, start, end }) => ({
       grade: (grade || "").trim(),
       start: start || "",
       end: end || ""
     }));
   }
 
   // =========================================================================
   // Persistence Helpers (Vercel shared API with localStorage offline fallback)
   // =========================================================================
   async function loadConfig() {
     if (window.location.protocol === "file:") {
       return null; // no server available when opened directly from disk
     }
     const res = await fetch(API_CONFIG_URL, { cache: "no-store" });
     // Treat 404 as "no config yet" instead of error
     if (res.status === 404) {
       return null;
     }
     if (!res.ok) {
       throw new Error("Could not load the saved configuration (server status " + res.status + ").");
     }
     const data = await res.json();
     return data && data.config ? data.config : null;
   }
 
   async function verifyAdminLogin(username, password) {
     if (window.location.protocol === "file:") {
       throw new Error("Admin login requires the hosted website or a server.");
     }
     const res = await fetch(API_CONFIG_URL, {
       method: "POST",
       headers: { "Content-Type": "application/json" },
       body: JSON.stringify({ action: "login", username, password })
     });
     const data = await res.json().catch(() => ({}));
     if (!res.ok) {
       throw new Error(data.error || "Invalid username or password.");
     }
     return true;
   }
 
   async function saveConfig(config, credentials) {
     const res = await fetch(API_CONFIG_URL, {
       method: "POST",
       headers: { "Content-Type": "application/json" },
       body: JSON.stringify({
         username: credentials ? credentials.username : "",
         password: credentials ? credentials.password : "",
         config
       })
     });
     const data = await res.json().catch(() => ({}));
     if (!res.ok) {
       throw new Error(data.error || "Failed to save configuration.");
     }
     const saved = data.config || config;
     try {
       window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
     } catch (e) { /* ignore storage quota errors */ }
     return saved;
   }
 
   // =========================================================================
   // Date & Grade Calculation Helpers
   // =========================================================================
   function parseISODate(isoStr) {
     if (!/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return null;
     const [y, m, d] = isoStr.split("-").map(Number);
     const date = new Date(y, m - 1, d);
     if (
       date.getFullYear() !== y ||
       date.getMonth() !== m - 1 ||
       date.getDate() !== d
     ) {
       return null;
     }
     return date;
   }
 
   const MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
 
   // Formats "2026-11-01" as "01-Nov-2026"
   function formatDisplayDate(isoStr) {
     if (!/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return "";
     const [y, m, d] = isoStr.split("-");
     return d + "-" + MONTH_ABBR[Number(m) - 1] + "-" + y;
   }
 
   // Parses "01-Nov-2026" (or "01-11-2026") into "2026-11-01"; returns null if invalid
   function parseDisplayDate(text) {
     const match = /^\s*(\d{1,2})-([A-Za-z]{3}|\d{1,2})-(\d{4})\s*$/.exec(text || "");
     if (!match) return null;
     let month = -1;
     if (/^\d+$/.test(match[2])) {
       month = Number(match[2]) - 1;
     } else {
       month = MONTH_ABBR.findIndex((m) => m.toLowerCase() === match[2].toLowerCase());
     }
     if (month < 0 || month > 11) return null;
     const day = Number(match[1]);
     const year = Number(match[3]);
     if (day < 1 || day > 31) return null;
     const date = new Date(year, month, day);
     if (
       date.getFullYear() !== year ||
       date.getMonth() !== month ||
       date.getDate() !== day
     ) {
       return null;
     }
     const mm = String(month + 1).padStart(2, "0");
     const dd = String(day).padStart(2, "0");
     return year + "-" + mm + "-" + dd;
   }
 
   function calculateExactAge(dobDate, refDate) {
     let yy = refDate.getFullYear() - dobDate.getFullYear();
     let mm = refDate.getMonth() - dobDate.getMonth();
     let dd = refDate.getDate() - dobDate.getDate();
 
     let borrowYear = refDate.getFullYear();
     let borrowMonth = refDate.getMonth(); // 0-indexed; day 0 gives previous month's length
     while (dd < 0) {
       const daysInPrevMonth = new Date(borrowYear, borrowMonth, 0).getDate();
       dd += daysInPrevMonth;
       mm--;
       borrowMonth--;
       if (borrowMonth < 0) {
         borrowMonth = 11;
         borrowYear--;
       }
     }
 
     if (mm < 0) {
       mm += 12;
       yy--;
     }
 
     return { yy, mm, dd };
   }
 
   function assignGrade(dobStr, rules, academicYear) {
     const matched = rules.find((r) => {
       const afterStart = !r.start || dobStr >= r.start;
       const beforeEnd = !r.end || dobStr <= r.end;
       return afterStart && beforeEnd;
     });
 
     if (!matched) {
       return {
         eligible: false,
         grade: "Not Eligible",
         year: "Outside registration range"
       };
     }
 
     return {
       eligible: true,
       grade: matched.grade || "Unnamed Grade",
       year: academicYear
     };
   }
 
   function validateRules(rules) {
     // Check for duplicate grade names (case-insensitive)
     const seenGrades = new Set();
     for (let i = 0; i < rules.length; i++) {
       const rule = rules[i];
       if (!rule.grade || !rule.grade.trim()) {
         return "Rule #" + (i + 1) + " must have a grade name.";
       }
       const normalizedGrade = rule.grade.trim().toLowerCase();
       if (seenGrades.has(normalizedGrade)) {
         return 'Duplicate grade name: "' + rule.grade.trim() + '". Each grade must be unique.';
       }
       seenGrades.add(normalizedGrade);
 
       if (rule.start && rule.end && rule.start > rule.end) {
         return 'Rule "' + rule.grade.trim() + '" has a "Date from" later than "Date to".';
       }
     }
 
     // Check for date range overlaps
     const rulesWithDates = rules.filter(r => r.start && r.end);
     for (let i = 0; i < rulesWithDates.length; i++) {
       for (let j = i + 1; j < rulesWithDates.length; j++) {
         const a = rulesWithDates[i];
         const b = rulesWithDates[j];
         // Check if ranges overlap: a.start <= b.end && b.start <= a.end
         if (a.start <= b.end && b.start <= a.end) {
           return 'Date ranges overlap between "' + a.grade.trim() + '" and "' + b.grade.trim() + '".';
         }
       }
     }
 
     return "";
   }
 
   // =========================================================================
   // Theme Management
   // =========================================================================
   function useTheme() {
     const [theme, setTheme] = useState(() => {
       if (typeof window !== "undefined") {
         const saved = localStorage.getItem("theme");
         if (saved) return saved;
         return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
       }
       return "light";
     });
 
     useEffect(() => {
       document.documentElement.setAttribute("data-theme", theme);
       localStorage.setItem("theme", theme);
     }, [theme]);
 
     function toggleTheme() {
       setTheme((prev) => (prev === "light" ? "dark" : "light"));
     }
 
     return [theme, toggleTheme];
   }
 
   // =========================================================================
   // Export/Import Helpers
   // =========================================================================
   function exportConfig(config) {
     const json = JSON.stringify(config, null, 2);
     const blob = new Blob([json], { type: "application/json" });
     const url = URL.createObjectURL(blob);
     const a = document.createElement("a");
     a.href = url;
     a.download = "grade-calculator-config.json";
     document.body.appendChild(a);
     a.click();
     document.body.removeChild(a);
     URL.revokeObjectURL(url);
   }
 
   async function copyConfigToClipboard(config) {
     const json = JSON.stringify(config, null, 2);
     await navigator.clipboard.writeText(json);
   }
 
   function importConfigFromFile(file) {
     return new Promise((resolve, reject) => {
       const reader = new FileReader();
       reader.onload = (e) => {
         try {
           const config = JSON.parse(e.target.result);
           resolve(config);
         } catch (err) {
           reject(new Error("Invalid JSON file: " + err.message));
         }
       };
       reader.onerror = () => reject(new Error("Failed to read file"));
       reader.readAsText(file);
     });
   }
 
   function validateImportConfig(config) {
     if (!config || typeof config !== "object") {
       return "Invalid configuration: must be an object.";
     }
     if (!config.academicYear || typeof config.academicYear !== "string") {
       return "Missing or invalid academicYear.";
     }
     if (config.openingDate !== undefined && config.openingDate !== "" && typeof config.openingDate !== "string") {
       return "Invalid openingDate.";
     }
     if (!Array.isArray(config.gradeRules)) {
       return "Missing or invalid gradeRules array.";
     }
     for (let i = 0; i < config.gradeRules.length; i++) {
       const rule = config.gradeRules[i];
       if (!rule || typeof rule !== "object") {
         return "Rule #" + (i + 1) + " is invalid.";
       }
       if (!rule.grade || typeof rule.grade !== "string") {
         return "Rule #" + (i + 1) + " must have a grade name.";
       }
       if (rule.start !== undefined && rule.start !== "" && typeof rule.start !== "string") {
         return "Rule #" + (i + 1) + " has invalid start date.";
       }
       if (rule.end !== undefined && rule.end !== "" && typeof rule.end !== "string") {
         return "Rule #" + (i + 1) + " has invalid end date.";
       }
     }
     return "";
   }
 
   // =========================================================================
   // UI Components
   // =========================================================================
   function DateInput({ id, className, style, value, onChange }) {
     const [draft, setDraft] = useState(formatDisplayDate(value));
     const [invalid, setInvalid] = useState(false);
     const pickerRef = useRef(null);
     const textInputRef = useRef(null);
 
     useEffect(() => {
       setDraft(formatDisplayDate(value));
       setInvalid(false);
     }, [value]);
 
     function openPicker() {
       const el = pickerRef.current;
       if (!el) return;
       try {
         el.click(); // Click the hidden date input to open the native picker (works on iPhone/iOS Safari)
       } catch (err) {
         // Browser refused to open the picker; typing still works.
       }
     }
 
     function handleKeyDown(e) {
       if (e.key === "Enter" || e.key === " ") {
         e.preventDefault();
         openPicker();
       }
     }
 
     return h("div", { style: { position: "relative" } },
       h("input", {
         ref: textInputRef,
         id: id,
         className: className + (invalid ? " input-error" : ""),
        style: { paddingRight: "36px", ...(style || {}) },
         type: "text",
         placeholder: "DD-MMM-YYYY",
         autoComplete: "off",
         value: draft,
         onKeyDown: handleKeyDown,
         onChange: (e) => {
           const text = e.target.value;
           setDraft(text);
           if (!text.trim()) {
             setInvalid(false);
             onChange("");
             return;
           }
           const iso = parseDisplayDate(text);
           setInvalid(!iso);
           if (iso) onChange(iso);
         },
         onBlur: () => {
           if (invalid) {
             setDraft(formatDisplayDate(value));
             setInvalid(false);
           }
         }
       }),
	  
     // Single calendar trigger: hidden native date input below (tappable on all devices including iPhone)
       // Hidden native calendar; its value is ISO and is passed up unchanged.
       h("input", {
         ref: pickerRef,
         type: "date",
         tabIndex: -1,
         "aria-hidden": "true",
         value: value || "",
         onChange: (e) => {
           const iso = e.target.value;
           setDraft(formatDisplayDate(iso));
           setInvalid(false);
           onChange(iso);
         },
         style: {
           position: "absolute",
           right: "8px",
           top: "40%",
           width: "32px",
           height: "32px",
          opacity: 0,
           pointerEvents: "auto",
           border: 0,
           padding: 0
         }
       })
     );
	 
	   // Visible calendar button - single trigger that works on all devices
      h("button", {
        type: "button",
        className: "calendar-btn",
        onClick: openPicker,
        "aria-label": "Open date picker",
        title: "Open date picker",
        style: {
          position: "absolute",
          right: "8px",
          top: "40%",
          transform: "translateY(-50%)",
          width: "32px",
          height: "32px",
          border: "1px solid var(--color-border-input)",
          borderRadius: "8px",
          background: "var(--color-bg-card)",
          color: "var(--color-text-primary)",
          fontSize: "16px",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 10,
          padding: 0
        }
      }, "📅"),
	  
   }

   function Header({ page, onNavigate, theme, onToggleTheme }) {
     return h("header", { className: "header" },
       h("div", { className: "logo" },
         h("div", { className: "logo-box", "aria-hidden": "true" }, "🎓"),
         h("span", null, "Age Calculator")
       ),
       h("nav", { className: "nav", "aria-label": "Main navigation" },
         h("button", {
           type: "button",
           className: "nav-btn" + (page === "user" ? " active" : ""),
           onClick: () => onNavigate("user")
         }, "👤 Student"),
         h("button", {
           type: "button",
           className: "nav-btn" + (page === "admin" ? " active" : ""),
           onClick: () => onNavigate("admin")
         }, "⚙️ Admin"),
         h("button", {
           type: "button",
           className: "theme-toggle",
           onClick: onToggleTheme,
           "aria-label": theme === "light" ? "Switch to dark mode" : "Switch to light mode",
           title: theme === "light" ? "Switch to dark mode" : "Switch to light mode"
         }, theme === "light" ? "🌙" : "☀️")
       )
     );
   }
 
   function getRequirements(grade) {
   const nurseryToK3 = ['Nursery', 'K1', 'K2', 'K3'];
   const grade1To4 = ['Grade 1', 'Grade 2', 'Grade 3', 'Grade 4'];
   const grade5To6 = ['Grade 5', 'Grade 6'];
   
   if (nurseryToK3.includes(grade)) {
     return KHMER_REQUIREMENTS.nurseryToK3;
   }
   if (grade1To4.includes(grade)) {
     return KHMER_REQUIREMENTS.grade1To4;
   }
   if (grade5To6.includes(grade)) {
     return KHMER_REQUIREMENTS.grade5To6;
   }
   return [];
 }
 
 function StudentCalculator({ academicYear, openingDate, gradeRules }) {
     const [dob, setDob] = useState("");
     const [result, setResult] = useState(null);
     const [error, setError] = useState("");
 
     useEffect(() => {
       setResult(null);
     }, [academicYear, openingDate, gradeRules]);
 
     function handleSubmit(e) {
       e.preventDefault();
       if (!dob) {
         setError("Please select a date of birth.");
         return;
       }
 
       const dobDate = parseISODate(dob);
       if (!dobDate) {
         setError("Invalid date.");
         return;
       }
 
       const openingRef = openingDate ? parseISODate(openingDate) : null;
       const now = new Date();
       const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
       const refDate = openingRef || today;
 
       if (dobDate > refDate) {
         setError(
           openingRef
             ? "Date of birth cannot be after the school opening date."
             : "Date of birth cannot be in the future."
         );
         return;
       }
 
       const age = calculateExactAge(dobDate, refDate);
      const isOver12 = age.yy > 12 || (age.yy === 12 && (age.mm > 0 || age.dd > 0));
      const placement = isOver12
        ? {
            eligible: true,
            overAge: true,
            grade: "Student can be applying for upper grade base on the previous grade",
            year: academicYear
          }
        : assignGrade(dob, gradeRules, academicYear);
       const formattedOpening = formatDisplayDate(openingDate);
       if (placement.eligible && formattedOpening) {
         placement.year = academicYear + " • Opening: " + formattedOpening;
       }
       setError("");
       setResult({
         ...age,
         ...placement,
         asOfLabel: formattedOpening ? "Age as of " + formattedOpening : "Age as of today"
       });
     }
 
     const formattedOpening = formatDisplayDate(openingDate);
 
     return h("div", null,
       h("form", { className: "card", onSubmit: handleSubmit },
         h("div", { className: "section-header" },
           h("p", { className: "section-title" }, "📅 Date of birth"),
           h("div", { className: "pill-group" },
             h("span", { className: "year-pill" }, academicYear),
             formattedOpening && h("span", { className: "year-pill" }, "🏫 School Opening Date: " + formattedOpening)
           )
         ),
         h("label", { className: "field-label", htmlFor: "student-dob" }, "Enter the student's date of birth"),
         h(DateInput, {
           id: "student-dob",
           className: "input",
           value: dob,
           onChange: (iso) => {
             setDob(iso);
             setResult(null);
             setError("");
           }
         }),
         error && h("div", { className: "alert-error", role: "alert" }, error),
         h("button", { type: "submit", className: "btn-primary" }, "Calculate grade")
       ),
 
       result && h("div", { className: "card" },
         h("div", { className: "section-header" },
           h("p", { className: "section-title" }, "📊 Result"),
           h("div", { className: "pill-group" },
             h("span", { className: "year-pill" }, result.asOfLabel),
             h("button", {
               type: "button",
               className: "btn-outline",
               style: { padding: "4px 12px", fontSize: "13px" },
               onClick: () => window.print()
             }, "🖨️ Print")
           )
         ),
         h("div", { className: "metrics-grid" },
           h("div", { className: "metric-card" },
             h("div", { className: "metric-label" }, "Years"),
             h("div", { className: "metric-value" }, result.yy)
           ),
           h("div", { className: "metric-card" },
             h("div", { className: "metric-label" }, "Months"),
             h("div", { className: "metric-value" }, result.mm)
           ),
           h("div", { className: "metric-card" },
             h("div", { className: "metric-label" }, "Days"),
             h("div", { className: "metric-value" }, result.dd)
           )
         ),
         h("div", { className: "result-banner" + (result.eligible ? "" : " ineligible") },
            h("div", { className: "badge-circle", "aria-hidden": "true" }, result.overAge ? "🎓" : (result.eligible ? "🏫" : "⚠️")),
             h("div", null,
               h("div", { className: "grade-name" }, result.grade),
               h("div", { className: "grade-year" }, result.year)
             )
           ),
          (() => {
            const reqs = result.eligible ? getRequirements(result.grade) : [];
            return reqs.length > 0 && h("div", { className: "requirements-section", style: { marginTop: "1.15rem" } },
              h("p", { className: "section-title" }, [
                "📋 Required Documents / ",
                h("span", { className: "khmer-muol" }, KHMER_REQUIREMENTS.sectionTitle.split(" / ")[1] || KHMER_REQUIREMENTS.sectionTitle)
              ]),
              h("ul", { className: "requirements-list", style: { paddingLeft: "1.2rem", margin: 0 } },
                reqs.map((req, i) => h("li", { key: i, style: { marginBottom: "6px", lineHeight: 1.6 } }, req))
              )
            );
          })()
         )
       );
     }
 
   function AdminLogin({ onLogin }) {
     const [username, setUsername] = useState("");
     const [password, setPassword] = useState("");
     const [error, setError] = useState("");
     const [submitting, setSubmitting] = useState(false);
 
     async function handleSubmit(e) {
       e.preventDefault();
       setError("");
       setSubmitting(true);
       try {
         await verifyAdminLogin(username, password);
         onLogin({ username, password });
       } catch (err) {
         setError(err && err.message ? err.message : "Invalid username or password.");
       } finally {
         setSubmitting(false);
       }
     }
 
     return h("form", { className: "card", onSubmit: handleSubmit },
       h("p", { className: "section-title" }, "🔐 Admin login"),
       h("label", { className: "field-label", htmlFor: "admin-user" }, "Username"),
       h("input", {
         id: "admin-user",
         className: "input",
         type: "text",
         value: username,
         placeholder: "Username",
         autoComplete: "username",
         onChange: (e) => setUsername(e.target.value)
       }),
       h("label", { className: "field-label", htmlFor: "admin-pass" }, "Password"),
       h("input", {
         id: "admin-pass",
         className: "input",
         type: "password",
         value: password,
         placeholder: "Password",
         autoComplete: "current-password",
         onChange: (e) => setPassword(e.target.value)
       }),
       error && h("div", { className: "alert-error", role: "alert" }, error),
       h("button", { type: "submit", className: "btn-primary", disabled: submitting }, submitting ? "Signing in..." : "Sign in")
     );
   }
 
   // Export/Import Modal Component
   function ExportImportModal({ isOpen, onClose, academicYear, openingDate, gradeRules, onImportSave, adminCreds }) {
     if (!isOpen) return null;
 
     const [tab, setTab] = useState("export"); // "export" or "import"
     const [importText, setImportText] = useState("");
     const [importFile, setImportFile] = useState(null);
     const [validationError, setValidationError] = useState("");
     const [importing, setImporting] = useState(false);
     const textareaRef = useRef(null);
 
     const currentConfig = {
       academicYear,
       openingDate,
       gradeRules: stripRuleIds(gradeRules)
     };
 
     function handleExportDownload() {
       exportConfig(currentConfig);
     }
 
     async function handleExportCopy() {
       try {
         await copyConfigToClipboard(currentConfig);
         setValidationError("");
         // Show temporary success
         const btn = document.activeElement;
         if (btn) {
           const originalText = btn.textContent;
           btn.textContent = "✅ Copied!";
           setTimeout(() => { btn.textContent = originalText; }, 1500);
         }
       } catch (err) {
         setValidationError("Failed to copy: " + err.message);
       }
     }
 
     async function handleImport() {
       setValidationError("");
       let config;
 
       if (importFile) {
         try {
           config = await importConfigFromFile(importFile);
         } catch (err) {
           setValidationError(err.message);
           return;
         }
       } else if (importText.trim()) {
         try {
           config = JSON.parse(importText);
         } catch (err) {
           setValidationError("Invalid JSON: " + err.message);
           return;
         }
       } else {
         setValidationError("Please paste JSON or select a file to import.");
         return;
       }
 
       const validation = validateImportConfig(config);
       if (validation) {
         setValidationError(validation);
         return;
       }
 
       setImporting(true);
       try {
         await onImportSave(config.academicYear, config.openingDate || "", config.gradeRules);
         onClose();
       } catch (err) {
         setValidationError(err && err.message ? err.message : "Import failed.");
       } finally {
         setImporting(false);
       }
     }
 
     function handleFileChange(e) {
       const file = e.target.files[0];
       setImportFile(file);
       if (file) {
         const reader = new FileReader();
         reader.onload = (ev) => setImportText(ev.target.result);
         reader.readAsText(file);
       }
     }
 
     return h("div", { className: "modal-overlay", onClick: onClose },
       h("div", { className: "modal", onClick: (e) => e.stopPropagation() },
         h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" } },
           h("h2", { className: "modal-title" }, "Configuration"),
           h("button", { type: "button", className: "btn-outline", onClick: onClose, style: { padding: "4px 12px" } }, "Close")
         ),
         h("div", { style: { display: "flex", gap: "8px", marginBottom: "1rem", borderBottom: "1px solid var(--color-border)", paddingBottom: "8px" } },
           h("button", {
             type: "button",
             className: tab === "export" ? "btn-primary" : "btn-outline",
             style: { padding: "6px 16px" },
             onClick: () => { setTab("export"); setValidationError(""); }
           }, "📤 Export"),
           h("button", {
             type: "button",
             className: tab === "import" ? "btn-primary" : "btn-outline",
             style: { padding: "6px 16px" },
             onClick: () => { setTab("import"); setValidationError(""); }
           }, "📥 Import")
         ),
 
         tab === "export" && h("div", null,
           h("p", { style: { color: "var(--color-text-secondary)", marginBottom: "1rem", fontSize: "14px" } },
             "Export the current configuration as a JSON file or copy to clipboard."
           ),
           h("textarea", {
             ref: textareaRef,
             className: "modal-textarea",
             readOnly: true,
             value: JSON.stringify(currentConfig, null, 2)
           }),
           h("div", { className: "modal-actions" },
             h("button", { type: "button", className: "btn-primary", onClick: handleExportDownload }, "💾 Download JSON"),
             h("button", { type: "button", className: "btn-outline", onClick: handleExportCopy }, "📋 Copy to Clipboard")
           )
         ),
 
         tab === "import" && h("div", null,
           h("p", { style: { color: "var(--color-text-secondary)", marginBottom: "1rem", fontSize: "14px" } },
             "Import a configuration from a JSON file or paste JSON below. This will overwrite current settings."
           ),
           h("input", {
             type: "file",
             accept: ".json",
             onChange: handleFileChange,
             style: { marginBottom: "1rem", display: "block" }
           }),
           h("label", { className: "field-label", style: { marginBottom: "6px", display: "block" } }, "Or paste JSON:"),
           h("textarea", {
             className: "modal-textarea",
             value: importText,
             onChange: (e) => { setImportText(e.target.value); setImportFile(null); },
             placeholder: '{\n  "academicYear": "Academic Year: 2026-2027",\n  "openingDate": "2026-11-01",\n  "gradeRules": [\n    { "grade": "Grade 1", "start": "2020-01-02", "end": "2021-01-01" }\n  ]\n}'
           }),
           validationError && h("div", { className: "validation-error", role: "alert" }, "❌ " + validationError),
           h("div", { className: "modal-actions" },
             h("button", { type: "button", className: "btn-outline", onClick: () => { setImportText(""); setImportFile(null); setValidationError(""); } }, "Clear"),
             h("button", { type: "button", className: "btn-primary", onClick: handleImport, disabled: importing }, importing ? "Importing..." : "Import Configuration")
           )
         )
       )
     );
   }
 
   function AdminPanel({ adminUsername, academicYear, openingDate, gradeRules, onSave, onSignOut }) {
     const [localYear, setLocalYear] = useState(academicYear);
     const [localOpeningDate, setLocalOpeningDate] = useState(openingDate);
     const [localRules, setLocalRules] = useState(() => withRuleIds(gradeRules));
     const [saving, setSaving] = useState(false);
     const [status, setStatus] = useState({ type: "", text: "" });
     const [showExportImport, setShowExportImport] = useState(false);
     const [adminCreds, setAdminCreds] = useState(null);
 
     useEffect(() => {
       setLocalYear(academicYear);
       setLocalOpeningDate(openingDate);
       setLocalRules(withRuleIds(gradeRules));
     }, [academicYear, openingDate, gradeRules]);
 
     function updateRule(id, field, value) {
       setLocalRules((prev) =>
         prev.map((r) => (r._id === id ? { ...r, [field]: value } : r))
       );
     }
 
     function removeRule(id) {
       setLocalRules((prev) => prev.filter((r) => r._id !== id));
     }
 
     function addRule() {
       setLocalRules((prev) => [
         ...prev,
         { _id: generateRuleId(), grade: "New Grade", start: "", end: "" }
       ]);
     }
 
     function resetToDefaults() {
       setLocalYear(DEFAULT_ACADEMIC_YEAR);
       setLocalOpeningDate(DEFAULT_OPENING_DATE);
       setLocalRules(withRuleIds(DEFAULT_RULES));
       setStatus({ type: "ok", text: "Defaults loaded. Click Save to apply." });
     }
 
     async function handleSave() {
       const validationError = validateRules(localRules);
       if (validationError) {
         setStatus({ type: "err", text: "❌ " + validationError });
         return;
       }
 
       setSaving(true);
       try {
         const cleanYear = localYear.trim() || DEFAULT_ACADEMIC_YEAR;
         const cleanRules = stripRuleIds(localRules);
         await onSave(cleanYear, localOpeningDate || "", cleanRules);
         setStatus({ type: "ok", text: "✅ Configuration saved!" });
       } catch (err) {
         setStatus({ type: "err", text: "❌ " + (err && err.message ? err.message : "Save failed. Please try again.") });
       } finally {
         setSaving(false);
         setTimeout(() => setStatus({ type: "", text: "" }), 3500);
       }
     }
 
     async function handleImportSave(year, opening, rules) {
       setLocalYear(year);
       setLocalOpeningDate(opening);
       setLocalRules(withRuleIds(rules));
       await onSave(year, opening, rules);
     }
 
     return h("div", null,
       h("div", { className: "admin-toolbar" },
         h("span", { className: "admin-status" }, "✅ Signed in as " + adminUsername),
         h("div", { className: "admin-actions" },
           status.text && h("span", { className: "save-status " + status.type }, status.text),
           h("button", {
             type: "button",
             className: "btn-outline",
             onClick: () => setShowExportImport(true)
           }, "📁 Import/Export"),
           h("button", {
             type: "button",
             className: "btn-outline",
             onClick: resetToDefaults
           }, "Reset defaults"),
           h("button", {
             type: "button",
             className: "btn-save",
             onClick: handleSave,
             disabled: saving
           }, saving ? "Saving..." : "Save configuration"),
           h("button", {
             type: "button",
             className: "btn-outline",
             onClick: onSignOut
           }, "Sign out")
         )
       ),
 
       h(ExportImportModal, {
         isOpen: showExportImport,
         onClose: () => setShowExportImport(false),
         academicYear: localYear,
         openingDate: localOpeningDate,
         gradeRules: localRules,
         onImportSave: handleImportSave,
         adminCreds: adminCreds
       }),
 
       h("div", { className: "card" },
         h("div", { className: "year-grid" },
           h("div", null,
             h("label", { className: "section-title", htmlFor: "admin-academic-year", style: { display: "block" } }, "📅 Academic year"),
             h("input", {
               id: "admin-academic-year",
               className: "input",
               style: { marginBottom: 0 },
               type: "text",
               value: localYear,
               onChange: (e) => setLocalYear(e.target.value)
             })
           ),
           h("div", null,
             h("label", { className: "section-title", htmlFor: "admin-opening-date", style: { display: "block" } }, "🏫 School opening date"),
             h(DateInput, {
               id: "admin-opening-date",
               className: "input",
               style: { marginBottom: 0 },
               value: localOpeningDate,
               onChange: (iso) => setLocalOpeningDate(iso)
             })
           )
         )
       ),
 
       h("div", { className: "card" },
         h("p", { className: "section-title" }, "📋 Grade rules"),
         h("div", { className: "rule-grid rule-headers" },
           h("span", { className: "col-head" }, "Grade"),
           h("span", { className: "col-head" }, "Date from"),
           h("span", { className: "col-head" }, "Date to"),
           h("span")
         ),
         localRules.map((rule) =>
           h("div", { key: rule._id, className: "rule-grid" },
             h("input", {
               className: "input-compact rule-grade",
               type: "text",
               value: rule.grade,
               placeholder: "Grade name",
               onChange: (e) => updateRule(rule._id, "grade", e.target.value)
             }),
             h(DateInput, {
               className: "input-compact",
               value: rule.start || "",
               onChange: (iso) => updateRule(rule._id, "start", iso)
             }),
             h(DateInput, {
               className: "input-compact",
               value: rule.end || "",
               onChange: (iso) => updateRule(rule._id, "end", iso)
             }),
             h("button", {
               type: "button",
               className: "btn-delete",
               title: "Remove rule",
               "aria-label": "Remove " + (rule.grade || "rule"),
               onClick: () => removeRule(rule._id)
             }, "🗑️")
           )
         ),
         h("button", { type: "button", className: "btn-add", onClick: addRule }, "+ Add grade rule"),
         h("p", { className: "helper-text" }, "Leave Date from / Date to empty for open-ended ranges.")
       )
     );
   }
 
   // =========================================================================
   // Root App
   // =========================================================================
   function App() {
     const [page, setPage] = useState("user");
     const [academicYear, setAcademicYear] = useState(DEFAULT_ACADEMIC_YEAR);
     const [openingDate, setOpeningDate] = useState(DEFAULT_OPENING_DATE);
     const [gradeRules, setGradeRules] = useState(DEFAULT_RULES);
     const [loading, setLoading] = useState(true);
     const [loadError, setLoadError] = useState("");
     const [adminCreds, setAdminCreds] = useState(null);
     const [theme, toggleTheme] = useTheme();
 
     useEffect(() => {
       let cancelled = false;
       (async () => {
         try {
           const saved = await loadConfig();
           if (!cancelled && saved) {
             if (saved.academicYear) setAcademicYear(saved.academicYear);
             if (typeof saved.openingDate === "string") setOpeningDate(saved.openingDate);
             if (Array.isArray(saved.gradeRules)) setGradeRules(saved.gradeRules);
           }
         } catch (err) {
           if (!cancelled) setLoadError(err && err.message ? err.message : "Could not load the saved configuration.");
         }
         if (!cancelled) setLoading(false);
       })();
       return () => { cancelled = true; };
     }, []);
 
     async function handleSaveConfig(nextYear, nextOpeningDate, nextRules) {
       const saved = await saveConfig(
         { academicYear: nextYear, openingDate: nextOpeningDate, gradeRules: nextRules },
         adminCreds
       );
       setAcademicYear(saved.academicYear || nextYear);
       setOpeningDate(typeof saved.openingDate === "string" ? saved.openingDate : nextOpeningDate);
       setGradeRules(Array.isArray(saved.gradeRules) ? saved.gradeRules : nextRules);
     }
 
     if (loading) {
       return h("div", { className: "loading-wrap" }, "Loading saved configuration...");
     }
 
     if (loadError) {
       return h("div", { className: "app" },
         h(Header, { page, onNavigate: setPage, theme, onToggleTheme: toggleTheme }),
         h("main", { className: "main" },
           h("div", { className: "alert-error", role: "alert" },
             "❌ " + loadError + " Please reload the page. The calculator is disabled until the saved settings can be loaded."
           )
         )
       );
     }
 
     return h("div", { className: "app" },
       h(Header, { page, onNavigate: setPage, theme, onToggleTheme: toggleTheme }),
       h("main", { className: "main" },
         page === "user" && h(StudentCalculator, { academicYear, openingDate, gradeRules }),
         page === "admin" && !adminCreds && h(AdminLogin, { onLogin: (creds) => setAdminCreds(creds) }),
         page === "admin" && adminCreds && h(AdminPanel, {
           adminUsername: adminCreds.username,
           academicYear,
           openingDate,
           gradeRules,
           onSave: handleSaveConfig,
           onSignOut: () => setAdminCreds(null)
         })
       )
     );
   }
 
   const rootEl = document.getElementById("root");
   if (typeof ReactDOM.createRoot === "function") {
     ReactDOM.createRoot(rootEl).render(h(App));
   } else {
     ReactDOM.render(h(App), rootEl);
   }
 })();
