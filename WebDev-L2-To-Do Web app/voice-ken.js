/* TaskPulse: "Hi Ken" voice + chat assistant   (v6.4 intelligent task editing)
   Call him:   say "Hi Ken"  (hands-free)  or tap the mic button and just talk.
   Ask him:    "add task buy gloves tomorrow at 3pm urgent", "pin call the lab", "mark buy gloves as done",
               "how many tasks do I have", "read my tasks", "what time is it",
               "what's my schedule this week", "what do I have tomorrow", "remove buy gloves", "undo",
               "bring unfinished tasks to today", "roll over yesterday's unfinished tasks",
               "rename buy gloves to buy examination gloves", "make buy gloves urgent",
               "change buy gloves category to clinical", "change buy gloves to Friday at 3pm",
               "change buy gloves to buy sterile gloves, make it urgent and move it to Friday".
   Chat:       type the same thing in the panel. No wake word needed when you type.
   Uses the browser's Web Speech API (Chrome, Edge, Safari; needs HTTPS or localhost and mic permission). */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else { root.KenParser = api.KenParser; api.boot(root); }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  /* ================= parser (pure, testable in Node) ================= */
  const WAKE = /^\s*(?:hi|hey|hay|hello|okay|ok|yo)[\s,]+(?:ken|kenn|kin|kan|kent|kenny|ken\x27s|can(?!\s+(?:you|i|we|u|ya)\b))\b[\s,.!?]*/;
  const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
  const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const CATEGORIES = ["Work", "Clinical", "Study", "Personal", "General"];

  function norm(s) {
    return String(s || "").toLowerCase()
      .replace(/[“”"]/g, "")
      .replace(/[’‘]/g, "'")
      .replace(/[.,!?]+(\s|$)/g, "$1").replace(/\s+/g, " ").trim();
  }
  function pad(n) { return String(n).padStart(2, "0"); }
  const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  function capFirst(s) { s = String(s || ""); return s ? s[0].toUpperCase() + s.slice(1) : ""; }
  function toBlock(hhmm) {
    const [h, m] = hhmm.split(":").map(Number);
    const e = Math.min(h * 60 + m + 30, 23 * 60 + 59);
    return `${pad(h)}:${pad(m)}-${pad(Math.floor(e / 60))}:${pad(e % 60)}`;
  }
  function cleanQuery(s) {
    return String(s || "")
      .replace(/^(?:the |my |that |this )?(?:task |note |reminder |item )/i, "")
      .replace(/\s+(?:task|note|reminder|item)$/i, "")
      .trim();
  }
  function cleanTitle(s) {
    return String(s || "")
      .replace(/^(?:task |the task )/i, "")
      .replace(/^["'“”]|["'“”]$/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function detectWake(text) {
    const t = norm(text);
    const m = WAKE.exec(t);
    if (!m) return { woke: false, rest: t };
    return { woke: true, rest: (t.slice(0, m.index) + " " + t.slice(m.index + m[0].length)).trim() };
  }

  function takeTime(t) {
    let time = "";
    const nm = /\b(?:at|by)\s+(noon|midday|midnight)(?=\s|$)/.exec(t);
    if (nm) return { time: /midnight/.test(nm[1]) ? "00:00" : "12:00", text: (t.slice(0, nm.index) + " " + t.slice(nm.index + nm[0].length)).trim() };
    const re = /(?:\b(?:at|by|@)\s+|\b)(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:[:.]([0-5]\d))?\s*(a\.?m\.?|p\.?m\.?|o'?clock(?:\s+in the (?:morning|afternoon|evening))?|noon|midday|midnight|in the (?:morning|afternoon|evening)|tonight)(?=\s|$)|\b(?:at|by|@)\s+(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:[:.]([0-5]\d))?(?=\s|$)/;
    const m = re.exec(t);
    if (m) {
      const token = m[1] || m[4];
      let h = NUM[token] ?? parseInt(token, 10);
      const minStr = m[2] || m[5]; const min = minStr ? parseInt(minStr, 10) : 0;
      const mer = (m[3] || "").replace(/\./g, "");
      if (/^noon|^midday/.test(mer)) h = 12;
      else if (/^midnight/.test(mer)) h = 0;
      else {
        const pm = /^p|afternoon|evening|tonight/.test(mer);
        const am = /^a|morning/.test(mer);
        if (pm && h < 12) h += 12;
        if (am && h === 12) h = 0;
        if (!mer && h >= 1 && h <= 6) h += 12;
      }
      if (h <= 23 && min <= 59) {
        time = `${pad(h)}:${pad(min)}`;
        t = (t.slice(0, m.index) + " " + t.slice(m.index + m[0].length)).trim();
      }
    }
    return { time, text: t };
  }

  function parseTaskSpeech(raw, now = new Date()) {
    let t = " " + norm(raw) + " ";
    const out = { title: "", isStat: false, category: "", timeBlock: "", date: "" };
    let tonight = false;
    if (/\s(?:urgent|urgently|stat|asap|high priority|top priority)(?=\s)/.test(t)) {
      out.isStat = true;
      t = t.replace(/\s(?:and )?(?:mark(?:ed)?(?: it)?(?: as)? |it'?s |as )?(?:urgent|urgently|stat|asap|high priority|top priority)(?=\s)/g, " ");
    }
    t = t.replace(/\s(?:category|under|as|in)\s+(work|clinical|study|personal|general)(?=\s)/, (_, c) => { out.category = capFirst(c); return " "; });
    t = t.replace(/\s(?:for )?(tomorrow|today|tonight)(?=\s)/, (_, w) => {
      const d = new Date(now); if (w === "tomorrow") d.setDate(d.getDate() + 1);
      out.date = keyOf(d);
      if (w === "tonight") tonight = true;
      return " ";
    });
    if (!out.date) {
      t = t.replace(/\s(?:on |(next )|this |coming )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)(?=\s)/, (_, nx, w) => {
        const d = new Date(now); let off = (DAYS.indexOf(w) - d.getDay() + 7) % 7 || 7;
        if (nx && off <= 6 - d.getDay()) off += 7;
        d.setDate(d.getDate() + off);
        out.date = keyOf(d); return " ";
      });
    }
    if (!out.date) {
      t = t.replace(/\sin (\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten) days?(?=\s)/, (_, n) => {
        const d = new Date(now); d.setDate(d.getDate() + (NUM[n] ?? parseInt(n, 10)));
        out.date = keyOf(d); return " ";
      });
    }
    const tm = takeTime(t.trim());
    if (tm.time) {
      out.timeBlock = tm.time;
      if (tonight) { const [h, mi] = tm.time.split(":").map(Number); if (h === 12) out.timeBlock = `00:${pad(mi)}`; else if (h < 12) out.timeBlock = `${pad(h + 12)}:${pad(mi)}`; }
    }
    t = " " + tm.text + " ";
    out.title = t.replace(/\b(?:please|for me|to my list|to my tasks|on my list)\b/g, " ")
      .replace(/^\s*(?:called|named|titled|to|that says|for|:)\s+/, "")
      .replace(/\s+(?:and|at|by|on)\s*$/, "")
      .replace(/\s+/g, " ").trim();
    if (out.title) out.title = capFirst(out.title);
    return out;
  }

  /* ---- date helper (moved from init; existing callers unchanged) ---- */
  function dateKeyForPhrase(phrase, base = new Date()) {
    const p = String(phrase || "").toLowerCase().replace(/^(?:on|this|coming)\s+/, "").trim();
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
    if (p === "today") return keyOf(d);
    if (p === "tomorrow") { d.setDate(d.getDate() + 1); return keyOf(d); }
    if (p === "next week") { d.setDate(d.getDate() + (7 - d.getDay())); return keyOf(d); }
    const mNext = /^next\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)$/.exec(p);
    if (mNext) {
      let off = (DAYS.indexOf(mNext[1]) - d.getDay() + 7) % 7 || 7;
      if (off <= 6 - d.getDay()) off += 7;
      d.setDate(d.getDate() + off);
      return keyOf(d);
    }
    const idx = DAYS.indexOf(p);
    if (idx >= 0) { d.setDate(d.getDate() + ((idx - d.getDay() + 7) % 7 || 7)); return keyOf(d); }
    return "";
  }

  function parseDatePhrase(phrase, base) {
    const p = norm(phrase);
    if (!p) return null;
    const tm = takeTime(p);
    const datePart = tm.text.trim();
    const date = dateKeyForPhrase(datePart, base);
    if (!date) return null;
    const out = { date };
    if (tm.time) out.timeBlock = toBlock(tm.time);
    return out;
  }

  /* ---- editing helpers ---- */
  const EDIT_VERBS = new Set(["rename", "retitle", "change", "edit", "update", "modify", "make", "set", "mark", "flag", "tag", "unmark", "unflag", "move", "reschedule", "push", "shift", "bring", "put", "clear", "remove", "drop"]);

  function splitEditClauses(t) {
    const parts = [];
    const re = /\s*(?:,\s*|\band\b|\bthen\b)\s*(?=(?:make|move|set|change|rename|retitle|mark|flag|tag|clear|remove|unmark|unflag|edit|reschedule|push|shift|bring|put)\b)/gi;
    let last = 0, m;
    while ((m = re.exec(t)) !== null) {
      parts.push(t.slice(last, m.index));
      last = m.index + m[0].length;
    }
    parts.push(t.slice(last));
    return parts.map((p) => p.trim()).filter(Boolean);
  }

  function queryOrIt(raw, existingQuery) {
    const q = norm(raw);
    if (/^(?:it|this|that|the\s+task|the\s+same(?:\s+task)?)$/.test(q)) {
      return existingQuery ? "__IT__" : null;
    }
    const c = cleanQuery(raw);
    return c || null;
  }

  function parseEditClause(clause, existingQuery, now) {
    const c = norm(clause);
    if (!c) return null;
    const nowD = now || new Date();
    let m;

    // Title (specific)
    m = /^(?:please )?(?:rename|retitle)\s+(.+?)\s+(?:to|as|into)\s+(.+)$/.exec(c);
    if (m) { const q = queryOrIt(m[1], existingQuery); if (!q) return null; return { taskQuery: q, changes: { title: capFirst(cleanTitle(m[2])) } }; }

    m = /^(?:please )?(?:change|edit)\s+(?:the\s+)?title\s+of\s+(.+?)\s+(?:to|as|into)\s+(.+)$/.exec(c);
    if (m) { const q = queryOrIt(m[1], existingQuery); if (!q) return null; return { taskQuery: q, changes: { title: capFirst(cleanTitle(m[2])) } }; }

    m = /^(?:please )?(?:change|edit)\s+(.+?)'s\s+title\s+(?:to|as|into)\s+(.+)$/.exec(c);
    if (m) { const q = queryOrIt(m[1], existingQuery); if (!q) return null; return { taskQuery: q, changes: { title: capFirst(cleanTitle(m[2])) } }; }

    m = /^(?:please )?(?:change|edit)\s+(.+?)\s+title\s+(?:to|as|into)\s+(.+)$/.exec(c);
    if (m) { const q = queryOrIt(m[1], existingQuery); if (!q) return null; return { taskQuery: q, changes: { title: capFirst(cleanTitle(m[2])) } }; }

    // Priority: set urgent
    m = /^(?:please )?(?:make|mark|set|flag|tag)\s+(.+?)\s+(?:as\s+)?(?:urgent|urgently|stat|asap|high[- ]?priority|top[- ]?priority)$/.exec(c);
    if (m) { const q = queryOrIt(m[1], existingQuery); if (!q) return null; return { taskQuery: q, changes: { isStat: true } }; }

    // Priority: remove urgent
    m = /^(?:please )?(?:remove|clear|drop)\s+(?:the\s+)?(?:urgent(?:cy)?|stat|high[- ]?priority)\s+(?:flag\s+)?(?:from|off)\s+(.+)$/.exec(c);
    if (m) { const q = queryOrIt(m[1], existingQuery); if (!q) return null; return { taskQuery: q, changes: { isStat: false } }; }

    m = /^(?:please )?(?:unmark|unflag)\s+(.+?)\s+(?:as\s+)?(?:urgent|urgently|stat)$/.exec(c);
    if (m) { const q = queryOrIt(m[1], existingQuery); if (!q) return null; return { taskQuery: q, changes: { isStat: false } }; }

    m = /^(?:please )?(?:make|set|mark)\s+(.+?)\s+(?:as\s+)?(?:normal|regular|not[- ]?urgent|non[- ]?urgent|low[- ]?priority)$/.exec(c);
    if (m) { const q = queryOrIt(m[1], existingQuery); if (!q) return null; return { taskQuery: q, changes: { isStat: false } }; }

    // Category
    m = /^(?:please )?(?:change|set|edit|update|move|put)\s+(?:the\s+)?category\s+(?:of\s+)?(.+?)\s+(?:to|as|into|under)\s+(work|clinical|study|personal|general)$/.exec(c);
    if (m) { const q = queryOrIt(m[1], existingQuery); if (!q) return null; return { taskQuery: q, changes: { category: capFirst(m[2]) } }; }

    m = /^(?:please )?(?:change|set)\s+(.+?)\s+category\s+(?:to|as|into|under)\s+(work|clinical|study|personal|general)$/.exec(c);
    if (m) { const q = queryOrIt(m[1], existingQuery); if (!q) return null; return { taskQuery: q, changes: { category: capFirst(m[2]) } }; }

    m = /^(?:please )?(?:move|put)\s+(.+?)\s+(?:into|under)\s+(work|clinical|study|personal|general)$/.exec(c);
    if (m) { const q = queryOrIt(m[1], existingQuery); if (!q) return null; return { taskQuery: q, changes: { category: capFirst(m[2]) } }; }

    m = /^(?:please )?(?:set|put)\s+(.+?)\s+as\s+(work|clinical|study|personal|general)$/.exec(c);
    if (m) { const q = queryOrIt(m[1], existingQuery); if (!q) return null; return { taskQuery: q, changes: { category: capFirst(m[2]) } }; }

    // Time-only
    m = /^(?:please )?(?:change|move|set|reschedule|update)\s+(.+?)'?s?\s+time\s+(?:to|for)\s+(.+)$/.exec(c);
    if (m) {
      const tm = takeTime(norm(m[2]));
      if (!tm.time) return null;
      const q = queryOrIt(m[1], existingQuery); if (!q) return null;
      return { taskQuery: q, changes: { timeBlock: toBlock(tm.time) } };
    }

    // Date (+ optional time) or title fallback
    m = /^(?:please )?(?:change|move|reschedule|push|shift|set|bring)\s+(.+?)\s+(?:to|for|until|onto)\s+(.+)$/.exec(c);
    if (m) {
      const dp = parseDatePhrase(m[2], nowD);
      const q = queryOrIt(m[1], existingQuery); if (!q) return null;
      if (dp) {
        const changes = { date: dp.date };
        if (dp.timeBlock) changes.timeBlock = dp.timeBlock;
        return { taskQuery: q, changes };
      }
      if (/^(?:change|edit)\b/.test(c)) return { taskQuery: q, changes: { title: capFirst(cleanTitle(m[2])) } };
      return null;
    }

    // Incomplete field-specific
    m = /^(?:please )?(?:change|edit)\s+(?:the\s+)?title\s+of\s+(.+)$/.exec(c);
    if (m) { const q = queryOrIt(m[1], existingQuery); if (!q || q === "__IT__") return null; return { taskQuery: q, changes: {}, incomplete: true, askField: "title" }; }

    m = /^(?:please )?(?:change|edit|set)\s+(?:the\s+)?(?:category|priority|urgency)\s+of\s+(.+)$/.exec(c);
    if (m) {
      const field = /category/.test(c) ? "category" : "priority";
      const q = queryOrIt(m[1], existingQuery); if (!q || q === "__IT__") return null;
      return { taskQuery: q, changes: {}, incomplete: true, askField: field };
    }

    m = /^(?:please )?(?:change|edit|set)\s+(?:the\s+)?(?:date|time)\s+of\s+(.+)$/.exec(c);
    if (m) {
      const field = /\btime\b/.test(c) ? "time" : "date";
      const q = queryOrIt(m[1], existingQuery); if (!q || q === "__IT__") return null;
      return { taskQuery: q, changes: {}, incomplete: true, askField: field };
    }

    // Incomplete generic: "change X"
    m = /^(?:please )?(?:change|edit|update|modify)\s+(.+)$/.exec(c);
    if (m) {
      const q = queryOrIt(m[1], existingQuery);
      if (q && q !== "__IT__") return { taskQuery: q, changes: {}, incomplete: true };
    }
    return null;
  }

  function detectEdit(t, now) {
    const firstWord = (/^([a-z]+)/.exec(t) || [])[1] || "";
    if (!EDIT_VERBS.has(firstWord)) return null;
    const clauses = splitEditClauses(t);
    if (!clauses.length) return null;
    let taskQuery = null;
    const changes = {};
    let incomplete = false, askField = null;
    for (const clause of clauses) {
      const parsed = parseEditClause(clause, taskQuery, now);
      if (!parsed) return null;
      if (parsed.incomplete) { incomplete = true; if (parsed.askField) askField = parsed.askField; }
      if (parsed.taskQuery === "__IT__") {
        if (!taskQuery) return null;
      } else if (parsed.taskQuery) {
        if (taskQuery && norm(taskQuery) !== norm(parsed.taskQuery)) return null;
        taskQuery = parsed.taskQuery;
      }
      Object.assign(changes, parsed.changes);
    }
    if (!taskQuery) return null;
    if (incomplete) return { type: "edit", query: taskQuery, changes, incomplete: true, askField };
    if (!Object.keys(changes).length) return null;
    return { type: "edit", query: taskQuery, changes };
  }

  /* ---- intent parser ---- */
  const FILL = /^(?:(?:hey|hi|hello|ok|okay|sure|yes|yeah|alright|right|um|uh|erm|so|well|ken|please|now|then|and|also|can you|could you|would you|will you|i want you to|i want to|i would like to|i'd like to|i need you to|i wanna|let's|lets|go ahead and|just)\s+)+/;
  const YES = /^(?:yes|yeah|yep|yup|sure|ok|okay|alright|correct|go ahead|do it|please do|yes please|sure thing|read (?:them|it|those)(?: all)?(?: out)?(?: please)?)(?:\s+(?:please|now|ken))?$/;
  const NO = /^(?:no|nope|nah|not now|don'?t|no thanks|no thank you)(?:\s+(?:please|ken))?$/;

  function parseCommand(raw) {
    let t = norm(raw);
    if (!t) return { type: "empty" };
    if (YES.test(t)) return { type: "yes" };
    if (NO.test(t)) return { type: "no" };
    if (/^(?:hi|hello|hey|good (?:morning|afternoon|evening))(?:\s+ken)?$/.test(t)) return { type: "hello" };
    { const stripped = t.replace(FILL, ""); if (stripped) t = stripped; }
    if (/^(?:stop|cancel|never ?mind|forget it|that'?s all|that is all|thanks?|thank you|bye|goodbye|go to sleep|sleep|done talking)(?:\s+(?:ken|please|now|you|so much|a lot|very much))*$/.test(t)) return { type: "stop" };
    if (/^(?:undo|undo that|bring (?:it|that) back|restore (?:it|that|the task))$/.test(t)) return { type: "undo" };

    const BULK_FILTER = /\b(?:unfinished|incomplete|pending|open|not done|not completed|overdue|past due|late|uncompleted)\b/;
    const BULK_QUANT = /\b(?:all|everything|every|each|any)\b/;
    const BULK_NOUN = /^(?:(?:all|any|every|each|the|my|of|from)\s+)*(?:(?:yesterday'?s?)\s+)?(?:tasks|todos|to-dos|items|things|them|those|these|work|stuff|everything)(?:\s+from\s+yesterday)?$/;
    const isBulkWhat = (what) => BULK_FILTER.test(what) || BULK_QUANT.test(what) || BULK_NOUN.test(what) || /^yesterday'?s?$/.test(what);

    let bm = /^(?:please )?(?:(?:can|could) you )?(?:bring forward|bring|move over|move|carry over|carry|reschedule|push|shift|roll over|roll)\s+(.+?)\s+(?:to|into)\s+(today|tomorrow|next week|monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/.exec(t);
    if (bm) {
      const what = bm[1].trim();
      if (isBulkWhat(what)) {
        const hasFilter = BULK_FILTER.test(what);
        const from = /\byesterday\b/.test(what) ? "yesterday" : "any";
        return { type: "move", query: "", from, to: bm[2], all: true, filter: hasFilter ? "unfinished" : "" };
      }
    }
    let cm = /^(?:please )?(?:carry over|bring forward|move over|roll over)\s+(.+)$/.exec(t);
    if (cm) {
      const what = cm[1].trim();
      if (isBulkWhat(what)) {
        const hasFilter = BULK_FILTER.test(what);
        return { type: "move", query: "", from: hasFilter ? "any" : "yesterday", to: "today", all: true, filter: hasFilter ? "unfinished" : "" };
      }
    }
    let mv = /^(?:please )?(?:move|reschedule|push|shift|bring|carry)\s+(.+?)\s+from\s+yesterday\s+to\s+(today|tomorrow)$/.exec(t);
    if (mv) return { type: "move", query: mv[1].replace(/^(?:the |my )?(?:task )/, "").trim(), from: "yesterday", to: mv[2], all: false };
    mv = /^(?:please )?(?:move|reschedule|push|shift|bring|carry)\s+(.+?)\s+(?:to|for|until|onto)\s+(today|tomorrow|next week|monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/.exec(t);
    if (mv) return { type: "move", query: mv[1].replace(/^(?:the |my )?(?:task )/, "").trim(), from: "any", to: mv[2], all: false };
    mv = /^(?:bring|carry)\s+(?:yesterday(?:'s)?\s+)?(?:task|tasks)\s+(today|to today)$/.exec(t);
    if (mv) return { type: "move", query: "", from: "yesterday", to: "today", all: true };

    // Intelligent task editing (v6.4) — placed AFTER specific moves, BEFORE remove/done.
    const editCmd = detectEdit(t);
    if (editCmd) return editCmd;

    if (/^(?:remove|delete|erase)(?: a| the)?(?: task)?$/.test(t)) return { type: "remove", query: "" };
    let rm = /^(?:please )?(?:(?:can|could) you )?(?:delete|remove|erase|cancel|get rid of|take off|drop|clear)\s+(?:the |my |that )?(?:task |note |reminder )?(.+?)(?:\s+(?:task|note|reminder))?(?:\s+(?:from|off|on) (?:my |the )?(?:list|board|tasks|week|schedule))?$/.exec(t);
    if (rm) {
      const q = /^(?:from|off|on)\s+(?:my |the )?(?:list|board|tasks|week|schedule)$/.test(rm[1].trim()) ? "" : rm[1].trim();
      if (/^(?:all|everything)(?: (?:my|the))?(?: (?:tasks?|todos?|items?|notes?|reminders?))?$/.test(q)) return { type: "removeAll" };
      return { type: "remove", query: q };
    }
    rm = /^(.+?)\s+(?:should|must|needs? to|has to|have to|can|could)\s+(?:be\s+)?(?:removed|deleted|erased|dropped|cancelled|gone)$/.exec(t)
      || /^i (?:don'?t|do not) (?:need|want) (.+?)(?: any ?more)?$/.exec(t);
    if (rm) return { type: "remove", query: rm[1].replace(/^(?:the |my |that )?(?:task |note )?/, "").trim() };
    rm = /^(.+?)\s+(?:is|are|has been|have been|was)\s+(?:done|finished|complete|completed|sorted)$/.exec(t)
      || /^i(?:'ve| have)?\s+(?:done|finished|completed|sorted)\s+(.+)$/.exec(t);
    if (rm) return { type: "done", query: rm[1].replace(/^(?:the |my )?(?:task )?/, "").trim() };
    rm = /^(?:i (?:need|have|got) to|i must|don'?t let me forget(?: to)?|don'?t forget(?: to)?|remember to|note(?: down)?(?: that)?)\s+(.+)$/.exec(t);
    if (rm) return { type: "add", body: rm[1].trim() };

    if (!/^(?:please )?(?:(?:can|could) you )?(?:add|create|make|new|set|put|pin|remind|mark|complete|finish)\b/.test(t) && (/\b(?:schedule|agenda|calendar|my week|this week|next week|for the week|weekly|what(?:'s| is) on|what do i have|what have i got|what am i doing|what(?:'s| is) happening)\b/.test(t)
        || /\b(?:to[ -]?do|need to do|have to do|got to do|should i do|my day|on my plate|on my list|up today|lined up)\b/.test(t)
        || /\b(?:tasks?|things|plans?|appointments?|reminders?)\b.*\b(?:tomorrow|on (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday))\b/.test(t)
        || /^(?:what(?:'s| is)|show|read|tell me|give me)\b.*\b(?:tomorrow|tonight|on (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday))\b/.test(t))) {
      let scope = /\b(?:to[ -]?do|need to do|have to do|my day|up today|on my plate)\b/.test(t) && !/\bweek\b/.test(t) ? "today" : "week";
      if (/\bnext week\b/.test(t)) scope = "nextweek";
      else if (/\b(?:this week|the week|my week|weekly)\b/.test(t)) scope = "week";
      else if (/\btomorrow\b/.test(t)) scope = "tomorrow";
      else { const d = /\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/.exec(t); if (d) scope = d[1]; else if (/\b(?:today|tonight)\b/.test(t)) scope = "today"; }
      return { type: "schedule", scope };
    }
    if (/^(?:help|what can you do|how do (?:i|you) use)\b/.test(t)) return { type: "help" };

    if (/^(?:add|create|make|new|pin)(?: a| an)?(?: new)?$/.test(t)) return { type: "add", body: "" };
    let m = /^(?:please )?(?:(?:can|could) you )?(?:add|create|make|new|set|put|pin)\s+(?:(?:a|an|this|new|the)\s+)*(?:task|todo|to-do|reminder|item|note)\b\s*(.*)$/.exec(t);
    if (m) return { type: "add", body: m[1].trim() };
    m = /^(?:please )?remind me (?:to |about )?(.+)$/.exec(t);
    if (m) return { type: "add", body: m[1].trim() };
    m = /^(?:please )?(?:add|put)\s+(.+?)\s+(?:to|on|onto)\s+(?:my |the )?(?:list|tasks|to-?do list)$/.exec(t);
    if (m) return { type: "add", body: m[1].trim() };
    m = /^(?:please )?(?:(?:can|could) you )?(?:add|pin|create)\s+(.+)$/.exec(t);
    if (m && !/^(?:mark|set)\b/.test(m[1])) return { type: "add", body: m[1].trim() };

    m = /^(?:please )?(?:mark|set|tick|check off|complete|finish|finished|done with)\s+(?:the )?(.+?)(?:\s+(?:as )?(?:done|complete|completed|finished))?$/.exec(t);
    if (m && /^(?:please )?(?:mark|set|tick|check off|complete|finish|finished|done with)/.test(t)) return { type: "done", query: m[1].replace(/^(?:task|the task)\s+/, "").trim() };

    if (/^(?:hi|hello|hey|good (?:morning|afternoon|evening))\b/.test(t)) return { type: "hello" };
    if (/\bhow are you\b/.test(t)) return { type: "how" };
    if (/\bwho are you\b|\byour name\b/.test(t)) return { type: "who" };
    if (/\bwhat(?:'s| is) the time\b|\bwhat time is it\b|\bthe time\b/.test(t)) return { type: "time" };
    if (/\bwhat(?:'s| is) the date\b|\bwhat day is it\b|\btoday'?s date\b/.test(t)) return { type: "date" };

    if (/\b(?:read|list|tell me|what(?:'s| is| are)|show|how many)\b.*\b(?:tasks?|pending|todo|to-do|list|left|plate|today)\b/.test(t)) {
      return { type: /how many|count/.test(t) ? "count" : /read|list/.test(t) ? "read" : "status" };
    }
    if (t.split(" ").length <= 4 && /^(?:good ?night|see you|see ya|talk later|lol|haha|cool|nice|great|awesome|wow|got it|i see|okay then|alright then)\b/.test(t)) return { type: "chat" };
    return { type: "unknown", text: t };
  }

  function fuzzyPick(tasks, query) {
    const q = norm(query).split(" ").filter((w) => w.length > 1);
    if (!q.length) return null;
    let best = null, score = 0;
    for (const task of tasks) {
      const title = norm(task.title);
      const hits = q.filter((w) => title.includes(w)).length;
      const s = hits / q.length + (title.includes(q.join(" ")) ? 1 : 0);
      if (hits && s > score) { best = task; score = s; }
    }
    return score >= 0.5 ? best : null;
  }
  function fuzzyRank(tasks, query) {
    const q = norm(query).split(" ").filter((w) => w.length > 1);
    if (!q.length) return [];
    return tasks.map((task) => {
      const title = norm(task.title);
      const hits = q.filter((w) => title.includes(w)).length;
      return { task, score: hits / q.length + (title.includes(q.join(" ")) ? 1 : 0) };
    }).filter((x) => x.score >= 0.5).sort((a, b) => b.score - a.score);
  }

  /** Resolves the target task for an edit. Returns {task} or {candidates} or {task:null}. */
  function resolveEditTarget(query, tasks, now = new Date()) {
    const q = norm(query);
    const pending = tasks.filter((t) => String(t.status).toLowerCase() === "pending");
    const pool = pending.length ? pending : tasks;
    if (/^(?:the\s+)?first(?:\s+(?:task|one))?$/.test(q) || /^(?:my\s+)?first\s+task$/.test(q)) {
      if (!pool.length) return { task: null };
      const sorted = [...pool].sort((a, b) => (a.date || "").localeCompare(b.date || "") || ((a.timeBlock || "99:99").slice(0, 5).localeCompare((b.timeBlock || "99:99").slice(0, 5))));
      return { task: sorted[0] };
    }
    if (/^(?:the\s+)?last(?:\s+(?:task|one))?$/.test(q) || /^(?:my\s+)?last\s+task$/.test(q)) {
      if (!pool.length) return { task: null };
      const sorted = [...pool].sort((a, b) => (b.date || "").localeCompare(a.date || "") || ((b.timeBlock || "99:99").slice(0, 5).localeCompare((a.timeBlock || "99:99").slice(0, 5))));
      return { task: sorted[0] };
    }
    const tm = takeTime(q);
    if (tm.time) {
      const hhmm = tm.time;
      const byTime = tasks.filter((t) => t.timeBlock && t.timeBlock.slice(0, 5) === hhmm);
      if (byTime.length === 1) return { task: byTime[0] };
      if (byTime.length > 1) return { candidates: byTime };
    }
    const ranked = fuzzyRank(tasks, q);
    if (!ranked.length) return { task: null };
    const top = ranked[0].score;
    const ties = ranked.filter((x) => x.score === top);
    if (ties.length === 1) return { task: ties[0].task };
    return { candidates: ties.map((x) => x.task) };
  }

  function buildSchedule(tasks, scope, now = new Date()) {
    const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const addD = (n) => { const d = new Date(day0); d.setDate(d.getDate() + n); return d; };
    let from, to, label;
    if (scope === "today") { from = to = day0; label = "today"; }
    else if (scope === "tomorrow") { from = to = addD(1); label = "tomorrow"; }
    else if (scope === "week" || scope === "nextweek") {
      const start = addD(-day0.getDay() + (scope === "nextweek" ? 7 : 0));
      from = scope === "week" ? day0 : start; to = new Date(start); to.setDate(to.getDate() + 6);
      label = scope === "week" ? "the rest of this week" : "next week";
    } else {
      const idx = DAYS.indexOf(scope); const d = addD(((idx - day0.getDay() + 7) % 7) || 7);
      from = to = d; label = scope[0].toUpperCase() + scope.slice(1);
    }
    const f = keyOf(from), tk = keyOf(to), today = keyOf(day0);
    const isPending = (t) => String(t.status).toLowerCase() === "pending";
    const inRange = tasks.filter((t) => t.date >= f && t.date <= tk);
    const startOf = (t) => (t.timeBlock || "99:99").slice(0, 5);
    const items = inRange.filter(isPending).sort((a, b) => a.date.localeCompare(b.date) || startOf(a).localeCompare(startOf(b)));
    const done = inRange.filter((t) => !isPending(t)).length;
    const overdue = scope === "today" || scope === "week" ? tasks.filter((t) => isPending(t) && t.date < today).length : 0;
    return { items, done, overdue, label, from: f, to: tk, today };
  }
  function dayName(key, now = new Date()) {
    const t = keyOf(now); const n = new Date(now); n.setDate(n.getDate() + 1);
    if (key === t) return "Today"; if (key === keyOf(n)) return "Tomorrow";
    const [y, m, d] = key.split("-").map(Number);
    return DAYS[new Date(y, m - 1, d).getDay()].replace(/^./, (c) => c.toUpperCase());
  }
  function speakTime(hhmm) {
    const [h, m] = hhmm.split(":").map(Number);
    const ap = h >= 12 ? "pm" : "am";
    const hh = h % 12 || 12;
    return m ? `${hh}:${pad(m)} ${ap}` : `${hh} ${ap}`;
  }

  const KenParser = { detectWake, parseCommand, parseTaskSpeech, fuzzyPick, fuzzyRank, buildSchedule, dayName, speakTime, norm, detectEdit, resolveEditTarget, dateKeyForPhrase };

  /* ================= UI + speech engine ================= */
  function boot(win) {
    const doc = win.document;
    const start = () => init(win, doc);
    if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", start); else start();
  }

  const CSS = `
.ken{position:fixed;right:18px;bottom:78px;z-index:130;font-family:var(--font-ui,system-ui,sans-serif)}
.ken-fab{display:inline-flex;align-items:center;gap:8px;height:52px;padding:0 18px;border-radius:99px;border:1px solid var(--card-border,rgba(255,255,255,.14));background:var(--card-bg,#1e293b);color:var(--ink,#f8fafc);font-weight:700;cursor:pointer;box-shadow:var(--shadow-md,0 12px 30px -8px rgba(0,0,0,.4));transition:transform .2s var(--spring,ease),background .2s,box-shadow .2s}
.ken-fab:hover{transform:translateY(-2px)}
.ken[data-state="wake"] .ken-fab{border-color:var(--accent,#60a5fa);animation:kenRing 2.4s ease-in-out infinite}
.ken[data-state="awake"] .ken-fab,.ken[data-state="ready"] .ken-fab{border-color:var(--accent,#60a5fa)}
.ken[data-state="awake"] .ken-fab{background:var(--accent-solid,#2563eb);color:var(--accent-ink,#fff);animation:kenRing 1.2s ease-in-out infinite}
.ken[data-state="speaking"] .ken-fab{background:var(--accent-solid,#2563eb);color:var(--accent-ink,#fff);animation:kenTalk .9s ease-in-out infinite}
@keyframes kenRing{0%,100%{box-shadow:var(--shadow-md,0 8px 20px rgba(0,0,0,.35)),0 0 0 0 color-mix(in srgb,var(--accent,#60a5fa) 0%,transparent)}50%{box-shadow:var(--shadow-md,0 8px 20px rgba(0,0,0,.35)),0 0 0 8px color-mix(in srgb,var(--accent,#60a5fa) 28%,transparent)}}
@keyframes kenTalk{0%,100%{transform:scale(1)}50%{transform:scale(1.07)}}
.ken-panel{position:absolute;right:0;bottom:calc(100% + 10px);width:min(360px,calc(100vw - 24px));display:grid;gap:10px;padding:12px;color:var(--ink,#f8fafc);background:var(--card-bg,#1e293b);border:1px solid var(--card-border,rgba(255,255,255,.14));border-radius:18px;box-shadow:var(--shadow-lg,0 24px 48px -14px rgba(0,0,0,.5))}
.ken-panel[hidden]{display:none}
.ken-head{display:flex;align-items:center;gap:8px}.ken-head strong{font-size:1rem}
.ken-status{flex:1;font-size:.78rem;font-weight:700;color:var(--ink-soft,#a3b1c6)}
.ken-x{width:30px;height:30px;border:0;border-radius:50%;background:transparent;color:inherit;font-size:20px;line-height:1;cursor:pointer}
.ken-log{max-height:min(34vh,240px);overflow-y:auto;display:grid;gap:6px;margin:0;padding:0;list-style:none}
.ken-hearing{padding:8px 10px;border:1px dashed var(--accent,#60a5fa);border-radius:10px;color:var(--ink-soft,#a3b1c6);font-size:.84rem;line-height:1.35;overflow-wrap:anywhere}
.ken-hearing[hidden]{display:none}
.ken-hearing::before{content:"Hearing: ";font-weight:700;color:var(--accent,#60a5fa)}
.ken-line{white-space:pre-line;padding:7px 10px;border-radius:12px;font-size:.88rem;line-height:1.35;overflow-wrap:anywhere}
.ken-ken{justify-self:start;max-width:92%;background:color-mix(in srgb,var(--accent,#60a5fa) 16%,transparent)}
.ken-you{justify-self:end;max-width:92%;background:var(--input-bg,#0f172a)}
.ken-sys{text-align:center;font-size:.78rem;color:var(--ink-soft,#a3b1c6)}
.ken-talk{display:flex;align-items:center;justify-content:center;gap:8px;padding:12px;border:0;border-radius:14px;font-weight:700;font-size:.95rem;cursor:pointer;color:var(--accent-ink,#fff);background:var(--accent-solid,#2563eb)}
.ken-talk[disabled]{opacity:.5;cursor:not-allowed}
.ken-talk.is-listening{animation:kenRing 1.2s ease-in-out infinite}
.ken-form{display:flex;gap:8px}
.ken-form input{flex:1;min-width:0;padding:10px 14px;border-radius:99px;border:1.5px solid var(--input-border,#334155);background:var(--input-bg,#0f172a);color:inherit;font-size:16px}
.ken-send{padding:0 16px;border:0;border-radius:99px;font-weight:700;cursor:pointer;color:var(--ink,#f8fafc);background:color-mix(in srgb,var(--accent,#60a5fa) 22%,transparent)}
.ken-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;font-size:.78rem;color:var(--ink-soft,#a3b1c6)}
.ken-row label{display:flex;align-items:center;gap:6px;cursor:pointer}
.ken-tip{flex-basis:100%}
@media (max-width:760px){.ken{right:12px;bottom:calc(66px + env(safe-area-inset-bottom,0px))}.ken-fab{width:52px;padding:0;justify-content:center}.ken-fab-label{display:none}}
@media print{.ken{display:none}}`;

  function init(win, doc) {
    if (doc.querySelector(".ken")) return;
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    const synth = win.speechSynthesis;
    const coarse = !!(win.matchMedia && win.matchMedia("(pointer: coarse)").matches);
    const loc0 = win.location || {};
    const nav0 = win.navigator || {};
    const hostOK = loc0.protocol === "https:" || (loc0.protocol === "http:" && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(loc0.hostname || ""));
    const isIOS = /iphone|ipad|ipod/i.test(nav0.userAgent || "") || (nav0.platform === "MacIntel" && nav0.maxTouchPoints > 1);
    const sticky = hostOK && !isIOS;
    const tp = () => win.taskpulse || {};
    const store = () => tp().store;
    const ls = { get(k) { try { return win.localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { win.localStorage.setItem(k, v); } catch { /* ignore */ } } };

    if (!doc.getElementById("ken-css")) { const s = doc.createElement("style"); s.id = "ken-css"; s.textContent = CSS; doc.head.appendChild(s); }

    const wrap = doc.createElement("div");
    wrap.className = "ken";
    wrap.dataset.state = "off";
    wrap.innerHTML = `
      <div class="ken-panel" id="ken-panel" hidden role="dialog" aria-label="Ken voice assistant">
        <div class="ken-head"><strong>Ken</strong><span class="ken-status" id="ken-status" role="status" aria-live="polite">Off</span>
          <button type="button" class="ken-x" id="ken-close" aria-label="Close Ken panel">×</button></div>
        <ol class="ken-log" id="ken-log" aria-live="polite"></ol>
        <div class="ken-hearing" id="ken-hearing" aria-live="polite" aria-atomic="true" hidden></div>
        <button type="button" class="ken-talk" id="ken-talk"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-2.08A7 7 0 0 0 19 12h-2Z"/></svg><span>Tap to talk</span></button>
        <form class="ken-form" id="ken-form"><input id="ken-input" type="text" autocomplete="off" placeholder="Type: add task…  rename…  make…  change…" aria-label="Type to Ken"><button type="submit" class="ken-send">Send</button></form>
        <div class="ken-row"><label><input type="checkbox" id="ken-voice" checked> Ken speaks</label>
          <label><input type="checkbox" id="ken-hands"> Hands-free (say “Hi Ken”)</label>
          <span class="ken-tip">Try: “add task buy gloves tomorrow at 3pm urgent”, “rename buy gloves to buy examination gloves”, “make it urgent”, “change buy gloves to Friday at 3pm”, “bring unfinished tasks to today”.</span></div>
      </div>
      <button type="button" class="ken-fab" id="ken-fab" aria-pressed="false" aria-label="Open Ken voice assistant" title="Ken voice assistant">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-2.08A7 7 0 0 0 19 12h-2Z"/></svg>
        <span class="ken-fab-label">Ken</span></button>`;
    doc.body.appendChild(wrap);
    const $ = (id) => wrap.querySelector("#" + id);
    const fab = $("ken-fab"), panel = $("ken-panel"), statusEl = $("ken-status"), log = $("ken-log"), hearingEl = $("ken-hearing"), form = $("ken-form"), input = $("ken-input"),
      voiceBox = $("ken-voice"), handsBox = $("ken-hands"), talkBtn = $("ken-talk");
    voiceBox.checked = ls.get("taskpulse:ken:speak") !== "0";

    let on = false;
    let mode = "wake";
    let awakeTimer = 0, speaking = false, unlocked = false;
    const removedIds = new Set();
    const liveTasks = () => { const s = store(); return s && typeof s.getTasks === "function" ? s.getTasks().filter((t) => t && !removedIds.has(t.id)) : []; };
    let titleDraft = null, followUp = null, lastEvent = 0;
    let rec = null, recRunning = false, recStarting = false, wantRec = false, oneShot = false, suspended = false, failCount = 0, restartTimer = 0, ignoreUntil = 0, lastKen = "", lastRemoved = null, micChecked = false, speechToken = 0, lastErrorAt = 0;
    let processedFinals = new Map();
    let handsfree = sticky && (ls.get("taskpulse:ken:hands") === null ? !coarse : ls.get("taskpulse:ken:hands") === "1");
    handsBox.checked = handsfree;
    if (!sticky) { handsBox.disabled = true; handsBox.title = "Hands-free needs https or localhost (the browser can't remember the microphone choice here)."; }

    try { const s0 = store(); if (s0 && typeof s0.onChange === "function") s0.onChange((e) => { if (e && e.type === "restore" && e.task) removedIds.delete(e.task.id); }); } catch { /* ignore */ }

    voiceBox.addEventListener("change", () => {
      ls.set("taskpulse:ken:speak", voiceBox.checked ? "1" : "0");
      if (!voiceBox.checked) { ++speechToken; try { synth?.cancel(); } catch { /* ignore */ } speaking = false; suspended = false; resume(); refreshState(); }
    });

    const TEXT = { off: "Off", wake: "Say “Hi Ken”", awake: "Listening…", title: "What’s the task?", speaking: "Ken is speaking…", nomic: "Typing only", ready: "Tap the mic or type" };
    function refreshState() {
      const live = recRunning || wantRec || oneShot;
      const key = !on ? "off" : speaking ? "speaking" : !SR ? "nomic" : !live ? "ready" : mode === "title" ? "title" : mode === "wake" ? "wake" : "awake";
      wrap.dataset.state = key === "title" || key === "nomic" ? (key === "title" ? "awake" : "ready") : key;
      statusEl.textContent = TEXT[key];
      talkBtn.classList.toggle("is-listening", on && !speaking && (recRunning || oneShot));
      talkBtn.disabled = !SR;
    }

    function addLine(who, text) {
      const li = doc.createElement("li");
      li.className = "ken-line ken-" + who;
      li.textContent = (who === "you" ? "You: " : who === "ken" ? "Ken: " : "") + text;
      log.appendChild(li);
      while (log.children.length > 30) log.firstChild.remove();
      log.scrollTop = log.scrollHeight;
    }
    function showHearing(text) {
      if (!hearingEl) return;
      const value = String(text || "").trim();
      hearingEl.textContent = value;
      hearingEl.hidden = !value;
    }
    function userName() { const n = (tp().settings?.name || "").trim().split(/\s+/)[0]; return n || ""; }
    function toastSafe(msg) { try { if (typeof win.toast === "function") win.toast(msg); } catch { /* ignore */ } }

    function unlockSpeech() {
      if (unlocked || !synth || typeof win.SpeechSynthesisUtterance !== "function") return;
      try { const u = new win.SpeechSynthesisUtterance(" "); u.volume = 0; synth.speak(u); unlocked = true; } catch { /* ignore */ }
    }
    function say(text, then, spoken) {
      addLine("ken", text);
      const words = spoken || text;
      lastKen = KenParser.norm(words);
      const token = ++speechToken;
      const canSpeak = synth && voiceBox.checked && typeof win.SpeechSynthesisUtterance === "function";
      const done = () => {
        if (token !== speechToken) return;
        speaking = false;
        if (canSpeak) ignoreUntil = Date.now() + 650;
        refreshState();
        if (then) then();
        resume();
      };
      if (!canSpeak) { done(); return; }
      pauseRec(true);
      try {
        synth.cancel();
        const u = new win.SpeechSynthesisUtterance(words);
        u.rate = 1.02; u.pitch = 1;
        const voices = synth.getVoices ? synth.getVoices() : [];
        const v = voices.find((x) => /en[-_](GB|US|NG)/i.test(x.lang) && /male|david|daniel|google uk english male|guy|ryan/i.test(x.name)) || voices.find((x) => /^en/i.test(x.lang));
        if (v) u.voice = v;
        speaking = true; refreshState();
        let finished = false;
        let guard = 0;
        const fin = () => { if (finished) return; finished = true; clearTimeout(guard); done(); };
        u.onend = fin; u.onerror = fin;
        const maxWait = Math.max(10000, Math.min(60000, 1800 + String(words).length * 100));
        guard = setTimeout(() => {
          if (finished) return;
          if (token === speechToken) { try { synth.cancel(); } catch { /* ignore */ } }
          fin();
        }, maxWait);
        setTimeout(() => { if (token === speechToken) { try { synth.speak(u); } catch { fin(); } } }, 100);
      } catch { done(); }
    }

    function buildRec() {
      if (!SR) return null;
      const r = new SR();
      r.lang = ls.get("taskpulse:ken:lang") || win.navigator?.language || "en-US";
      r.interimResults = true;
      r.maxAlternatives = 4;
      r.onstart = () => { recRunning = true; recStarting = false; failCount = 0; lastEvent = Date.now(); processedFinals.clear(); refreshState(); };
      r.onresult = (e) => {
        const newFinals = [];
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const result = e.results[i];
          if (!result.isFinal) continue;
          lastEvent = Date.now();
          const alts = Array.from(result).map((a) => a.transcript).filter(Boolean);
          const wakeAlt = alts.find((a) => KenParser.detectWake(a).woke);
          const pick = mode === "wake" ? (wakeAlt || alts[0]) : alts[0];
          const transcript = String(pick || "").trim();
          const normalized = KenParser.norm(transcript);
          if (!normalized || processedFinals.get(i) === normalized) continue;
          processedFinals.set(i, normalized);
          newFinals.push(transcript);
        }
        const interim = [];
        for (let i = 0; i < e.results.length; i++) {
          const result = e.results[i];
          if (!result.isFinal && result[0]?.transcript) interim.push(result[0].transcript);
        }
        if (interim.length) { lastEvent = Date.now(); if (mode !== "wake") armAwake(45); showHearing(interim.join(" ")); }
        else showHearing("");
        if (newFinals.length) { lastEvent = Date.now(); showHearing(""); handle(newFinals.join(" "), "voice"); }
      };
      r.onerror = (e) => {
        const code = e && e.error;
        showHearing("");
        if (code === "not-allowed" || code === "service-not-allowed") { wantRec = false; oneShot = false; suspended = false; addLine("sys", "Microphone access is blocked. Allow it in the site settings, then tap the mic again. You can still type here."); }
        else if (code === "audio-capture") { wantRec = false; oneShot = false; suspended = false; addLine("sys", "No microphone was found. You can type to Ken instead."); }
        else if (code === "network") { failCount = Math.min(failCount + 1, 8); if (Date.now() - lastErrorAt > 10000) { addLine("sys", "The browser speech service is having a network problem. I’ll retry while listening is enabled."); lastErrorAt = Date.now(); } }
        else if (code === "no-speech") { if (mode !== "wake" && Date.now() - lastErrorAt > 12000) { addLine("sys", "I didn't catch that. Please try again."); lastErrorAt = Date.now(); } }
        else if (code && code !== "aborted") { if (Date.now() - lastErrorAt > 12000) { addLine("sys", `Speech recognition issue (${code}). You can keep typing or tap the mic to retry.`); lastErrorAt = Date.now(); } }
        refreshState();
      };
      r.onend = () => {
        recRunning = false; recStarting = false; oneShot = false; showHearing("");
        if (wantRec && on && !suspended && !speaking && !doc.hidden) {
          clearTimeout(restartTimer);
          const delay = Math.min(5000, 350 * Math.pow(1.6, Math.min(failCount, 6)));
          restartTimer = setTimeout(startRec, delay);
          failCount = Math.min(failCount + 1, 8);
        }
        refreshState();
      };
      return r;
    }
    function startRec() {
      if (!SR || !on || doc.hidden || suspended || speaking || recRunning || recStarting || !(wantRec || oneShot)) return;
      clearTimeout(restartTimer);
      try {
        rec = rec || buildRec();
        rec.continuous = sticky;
        recStarting = true;
        rec.start();
      } catch (err) {
        recStarting = false;
        if (err && err.name === "InvalidStateError") { clearTimeout(restartTimer); restartTimer = setTimeout(startRec, 500); }
        else { failCount = Math.min(failCount + 1, 8); clearTimeout(restartTimer); restartTimer = setTimeout(startRec, Math.min(5000, 500 * failCount)); }
      }
      refreshState();
    }
    function pauseRec(temporary = false) {
      clearTimeout(restartTimer);
      if (temporary) suspended = true;
      if (rec && (recRunning || recStarting)) { try { rec.abort(); } catch { /* ignore */ } }
      recRunning = false; recStarting = false;
    }
    function resume() {
      if (on && (wantRec || oneShot) && !speaking) {
        suspended = false; clearTimeout(restartTimer);
        restartTimer = setTimeout(startRec, 350);
      }
    }
    function stopRec() {
      wantRec = false; oneShot = false; suspended = false;
      clearTimeout(restartTimer);
      if (rec && (recRunning || recStarting)) { try { rec.abort(); } catch { /* ignore */ } }
      recRunning = false; recStarting = false;
    }

    function talk() {
      if (!on) return;
      unlockSpeech();
      if (!SR) { addLine("sys", "Voice listening isn't supported in this browser (try Chrome, Edge or Safari). You can type to Ken."); return; }
      if (!win.isSecureContext) { addLine("sys", "The microphone needs HTTPS or localhost. You can type to Ken."); return; }
      checkMic();
      ++speechToken;
      try { synth?.cancel(); } catch { /* ignore */ }
      speaking = false; suspended = false; ignoreUntil = 0;
      if (mode !== "title") mode = "awake";
      armAwake(60);
      showHearing("");
      if (sticky) {
        wantRec = true;
        if (recRunning && Date.now() - lastEvent > 20000) pauseRec(false);
      } else { wantRec = false; oneShot = true; }
      if (!recRunning && !recStarting) startRec();
      refreshState();
    }

    function checkMic() {
      if (micChecked) return; micChecked = true;
      const loc = win.location || {};
      if (isIOS) addLine("sys", "On iPhone, Safari may ask for the microphone each time. To stop it: tap aA in the address bar, choose Website Settings, set Microphone to Allow. Ken listens once per tap here so it won't loop.");
      else if (loc.protocol === "file:") addLine("sys", "This page was opened as a file. Browsers forget the microphone choice for files, so they ask every time. Open the app from http://localhost (VS Code Live Server) or your https link and it will ask only once.");
      else if (loc.protocol === "http:" && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(loc.hostname || "")) addLine("sys", "This address is plain http, so the browser can't remember the microphone choice. Use https or localhost.");
      try {
        win.navigator.permissions.query({ name: "microphone" }).then((p) => {
          if (p.state === "denied") addLine("sys", "The microphone is blocked for this site. Click the lock icon in the address bar, set Microphone to Allow, then reload.");
          p.onchange = () => { if (p.state === "granted") addLine("sys", "Microphone allowed."); };
        }).catch(() => {});
      } catch { /* ignore */ }
    }

    function armAwake(sec = 12) {
      clearTimeout(awakeTimer);
      awakeTimer = setTimeout(() => {
        if (mode !== "wake" && on && !speaking) {
          mode = "wake"; titleDraft = null;
          if (handsfree) addLine("sys", "Ken went back to sleep. Say “Hi Ken” to wake him.");
          else { stopRec(); addLine("sys", "Mic off. Tap the mic to talk again."); }
          refreshState();
        }
      }, sec * 1000);
    }

    const blockOf = toBlock;  // unified block formatting (existing add path uses this)
    const todayKey = () => keyOf(new Date());
    const dateWords = (key) => {
      const t = new Date(); const d = new Date(); d.setDate(d.getDate() + 1);
      if (key === keyOf(t)) return ""; if (key === keyOf(d)) return "for tomorrow";
      const [y, mo, da] = key.split("-").map(Number);
      return "for " + new Date(y, mo - 1, da).toLocaleDateString(undefined, { weekday: "long" });
    };

    function pinTask(fields) {
      const view = tp().state && tp().state.view;
      if ((!view || view === "board") && typeof win.pinNewTask === "function") return win.pinNewTask(fields);
      const s = store();
      if (!s || typeof s.addTask !== "function") throw new Error("The TaskPulse task store is not ready.");
      const task = s.addTask(fields);
      if (typeof win.renderAll === "function") win.renderAll();
      return task;
    }

    function addTaskFromSpeech(body, draft) {
      const f = KenParser.parseTaskSpeech(body);
      if (draft) {
        if (!f.date) f.date = draft.date;
        if (!f.timeBlock) f.timeBlock = draft.timeBlock;
        if (!f.category) f.category = draft.category;
        f.isStat = f.isStat || draft.isStat;
      }
      titleDraft = null;
      if (f.title.length > 180) { mode = "awake"; armAwake(20); say("That task title is quite long. Please keep it under 180 characters."); return; }
      if (!f.title) { mode = "title"; titleDraft = f; armAwake(25); say("Sure, what's the task?"); return; }
      try {
        const fields = { title: f.title, isStat: f.isStat, category: f.category || undefined, timeBlock: f.timeBlock ? blockOf(f.timeBlock) : undefined, date: f.date || undefined };
        const task = pinTask(fields);
        if (!task) throw new Error("Please try again.");
        const bits = [];
        if (f.isStat) bits.push("marked urgent");
        if (f.timeBlock) bits.push("at " + KenParser.speakTime(f.timeBlock));
        const dw = f.date ? dateWords(f.date) : ""; if (dw) bits.push(dw);
        if (f.category) bits.push("under " + f.category);
        toastSafe("Ken added: " + (task.title || f.title));
        mode = "awake"; armAwake(20);
        say(`Done. I added ${task.title || f.title}${bits.length ? ", " + bits.join(", ") : ""}. Anything else?`);
      } catch (err) {
        mode = "awake"; armAwake(20);
        say("Sorry, I couldn't add that. " + (err && err.message ? err.message : "Try again."));
      }
    }

    function briefing() {
      mode = "awake"; armAwake(30);
      const name = userName(), h = new Date().getHours();
      const hello = `${h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"}${name ? " " + name : ""}!`;
      const r = KenParser.buildSchedule(liveTasks(), "today");
      if (!r.items.length) {
        say(`${hello} Your day is clear${r.overdue ? `, though ${r.overdue} older ${r.overdue === 1 ? "task is" : "tasks are"} still open` : ""}. What would you like to add?`);
        return;
      }
      const stat = r.items.filter((t) => t.isStat).length;
      const first = r.items[0];
      const at = first.timeBlock ? " at " + KenParser.speakTime(first.timeBlock.slice(0, 5)) : "";
      followUp = { kind: "read" };
      say(`${hello} Today you have ${r.items.length} ${r.items.length === 1 ? "task" : "tasks"}${stat ? `, ${stat} urgent` : ""}${r.overdue ? `, plus ${r.overdue} overdue` : ""}. First up: ${first.title}${at}. Want me to read them all, or add something?`);
    }

    function removeTask(task) {
      if (!task) return;
      const s = store();
      lastRemoved = task;
      removedIds.add(task.id);
      const unmark = setTimeout(() => removedIds.delete(task.id), 30000);
      try {
        if (typeof win.requestDelete === "function") {
          if (win.requestDelete(task.id) === false) { clearTimeout(unmark); removedIds.delete(task.id); lastRemoved = null; say(`Okay, I left ${task.title} on the list.`); return; }
        } else if (s && typeof s.deleteTask === "function") {
          s.deleteTask(task.id);
          if (typeof win.renderAll === "function") win.renderAll();
        } else throw new Error("delete action unavailable");
      } catch (err) {
        clearTimeout(unmark); removedIds.delete(task.id); lastRemoved = null;
        say("I couldn't remove that task because the delete action is unavailable."); return;
      }
      say(`Removed ${task.title}. Say undo to bring it back.`);
    }
    function completeTask(task) {
      if (!task) return;
      const s = store();
      try {
        if (typeof win.toggleTask === "function") win.toggleTask(task.id);
        else if (s && typeof s.toggleStatus === "function") { s.toggleStatus(task.id); if (typeof win.renderAll === "function") win.renderAll(); }
        else throw new Error("completion action unavailable");
      } catch (err) { say("I couldn't update that task because the completion action is unavailable."); return; }
      toastSafe("Ken completed: " + task.title);
      say(`Nice. I marked ${task.title} as done.`);
    }

    function removeByVoice(query) {
      mode = "awake"; armAwake(25);
      if (!KenParser.norm(query)) {
        const open = liveTasks();
        if (!open.length) { say("There are no tasks to remove."); return; }
        followUp = { kind: "remove-select", tasks: open };
        say("Which task should I remove? Say a few words from its title.");
        return;
      }
      const ranked = KenParser.fuzzyRank(liveTasks(), query);
      if (!ranked.length) { say(`I couldn't find a task like ${query}.`); return; }
      const top = ranked[0].score, ties = ranked.filter((x) => x.score === top);
      if (ties.length > 1) {
        const names = ties.slice(0, 3).map((x) => x.task.title);
        followUp = { kind: "remove-select", tasks: ties.map((x) => x.task) };
        say(`I found ${ties.length} tasks like that: ${names.join(", ")}. Which one should I remove? Say a few words from its title.`);
        return;
      }
      removeTask(ranked[0].task);
    }

    /* ---- v6.4: editing ---- */
    function validateEditChanges(changes) {
      const patch = {};
      if (changes.title !== undefined) {
        const t = String(changes.title || "").trim();
        if (!t) return { ok: false, msg: "The new title is empty." };
        if (t.length > 180) return { ok: false, msg: "That title is too long. Please keep it under 180 characters." };
        patch.title = t;
      }
      if (changes.isStat !== undefined) patch.isStat = !!changes.isStat;
      if (changes.category !== undefined) {
        const cat = capFirst(changes.category);
        if (!CATEGORIES.includes(cat)) return { ok: false, msg: `That category isn't supported. Please choose one of: ${CATEGORIES.join(", ")}.` };
        patch.category = cat;
      }
      if (changes.date !== undefined) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(changes.date)) return { ok: false, msg: "I couldn't understand that date." };
        patch.date = changes.date;
      }
      if (changes.timeBlock !== undefined) {
        if (!/^\d{2}:\d{2}-\d{2}:\d{2}$/.test(changes.timeBlock)) return { ok: false, msg: "I couldn't understand that time." };
        patch.timeBlock = changes.timeBlock;
      }
      if (!Object.keys(patch).length) return { ok: false, msg: "I'm not sure what to change." };
      return { ok: true, patch };
    }

    function describeEdit(title, patch) {
      if (patch.title !== undefined) return `I've renamed "${title}" to "${patch.title}".`;
      const bits = [];
      if (patch.isStat === true) bits.push("marked it urgent");
      if (patch.isStat === false) bits.push("removed the urgent flag");
      if (patch.category) bits.push(`moved it into ${patch.category}`);
      if (patch.date) {
        const d = new Date(patch.date + "T00:00:00");
        bits.push(`moved it to ${d.toLocaleDateString(undefined, { weekday: "long" })}`);
      }
      if (patch.timeBlock) {
        const start = patch.timeBlock.slice(0, 5);
        bits.push(`set the time to ${KenParser.speakTime(start)}`);
      }
      if (bits.length === 1) return `I've ${bits[0]} on "${title}".`;
      return `I've updated "${title}": ${bits.join(", ")}.`;
    }

    function applyEditToTask(taskId, taskTitle, patch) {
      const s = store();
      try {
        const result = s.updateTask(taskId, patch);
        if (result === false) throw new Error("update returned false");
        if (typeof win.renderAll === "function") win.renderAll();
        toastSafe("Ken updated: " + taskTitle);
        say(`Done. ${describeEdit(taskTitle, patch)}`);
      } catch (err) {
        try { console.error("[Ken] edit failed:", err); } catch { /* ignore */ }
        say("Sorry, I couldn't update that task. Nothing was changed.");
      }
    }

    function editByVoice(cmd) {
      mode = "awake"; armAwake(25);
      const s = store();
      if (!s || typeof s.updateTask !== "function") { say("I can't edit tasks because the update function isn't available."); return; }
      const validation = validateEditChanges(cmd.changes);
      if (!validation.ok) { say(validation.msg); return; }
      const resolved = KenParser.resolveEditTarget(cmd.query, liveTasks(), new Date());
      if (!resolved.task && !resolved.candidates) { say(`I couldn't find a task matching ${cmd.query}.`); return; }
      if (!resolved.task) {
        followUp = { kind: "edit-select", tasks: resolved.candidates, changes: cmd.changes };
        const names = resolved.candidates.slice(0, 3).map((t) => t.title);
        say(`I found ${resolved.candidates.length} tasks matching that description: ${names.join(", ")}. Which one do you mean?`);
        return;
      }
      applyEditToTask(resolved.task.id, resolved.task.title, validation.patch);
    }

    function tryApplyEditFragment(body, f) {
      if (f.field === "title") {
        const t = cleanTitle(norm(body));
        if (!t) return false;
        const v = validateEditChanges({ title: capFirst(t) });
        if (!v.ok) { say(v.msg); return true; }
        applyEditToTask(f.taskId, f.taskTitle, v.patch); return true;
      }
      if (f.field === "category") {
        const cat = capFirst(norm(body).trim());
        if (!CATEGORIES.includes(cat)) { say(`That category isn't supported. Please choose one of: ${CATEGORIES.join(", ")}.`); return true; }
        applyEditToTask(f.taskId, f.taskTitle, { category: cat }); return true;
      }
      if (f.field === "priority") {
        const v = norm(body);
        if (/^(?:urgent|urgently|stat|asap|high[- ]?priority|top[- ]?priority)$/.test(v)) { applyEditToTask(f.taskId, f.taskTitle, { isStat: true }); return true; }
        if (/^(?:normal|regular|not[- ]?urgent|non[- ]?urgent|low[- ]?priority)$/.test(v)) { applyEditToTask(f.taskId, f.taskTitle, { isStat: false }); return true; }
        return false;
      }
      if (f.field === "date") {
        const dp = parseDatePhrase(body, new Date());
        if (!dp) return false;
        applyEditToTask(f.taskId, f.taskTitle, { date: dp.date }); return true;
      }
      if (f.field === "time") {
        const tm = takeTime(norm(body));
        if (!tm.time) return false;
        applyEditToTask(f.taskId, f.taskTitle, { timeBlock: toBlock(tm.time) }); return true;
      }
      const clauses = splitEditClauses(norm(body));
      if (!clauses.length) return false;
      const changes = {};
      for (const clause of clauses) {
        const parsed = parseEditClause(clause, f.taskTitle, new Date());
        if (!parsed) return false;
        if (parsed.taskQuery === "__IT__") { /* ok */ }
        else if (parsed.taskQuery && norm(parsed.taskQuery) !== norm(f.taskTitle)) return false;
        else if (!parsed.taskQuery) return false;
        Object.assign(changes, parsed.changes);
      }
      if (!Object.keys(changes).length) return false;
      const v = validateEditChanges(changes);
      if (!v.ok) { say(v.msg); return true; }
      applyEditToTask(f.taskId, f.taskTitle, v.patch);
      return true;
    }

    /* ---- moves / schedule ---- */
    function moveByVoice(cmd) {
      const s = store();
      if (!s || typeof s.updateTask !== "function") { say("I can't reschedule tasks because the task update function isn't available."); return; }
      const today = todayKey();
      const from = cmd.from === "yesterday" ? (() => { const d = new Date(); d.setDate(d.getDate() - 1); return keyOf(d); })() : "";
      const to = KenParser.dateKeyForPhrase(cmd.to);
      if (!to) { say("I couldn't work out the destination date. Try saying move the task to today or tomorrow."); return; }
      let candidates = pending();
      if (from) candidates = candidates.filter((t) => t.date === from);
      else if (cmd.filter === "unfinished") candidates = candidates.filter((t) => t.date < today);
      else if (cmd.all && !cmd.query) candidates = candidates.filter((t) => t.date <= today);
      if (cmd.query) candidates = KenParser.fuzzyRank(candidates, cmd.query).filter((x) => x.score >= 0.5).map((x) => x.task);
      if (!candidates.length) {
        if (from) say("I couldn't find any pending tasks from yesterday.");
        else if (cmd.filter === "unfinished") say("You have no overdue unfinished tasks to bring forward.");
        else if (cmd.all && !cmd.query) say("You have no open tasks for today or earlier to move.");
        else say(`I couldn't find a pending task matching ${cmd.query}.`);
        return;
      }
      if (!cmd.all && candidates.length > 1) {
        const ranked = KenParser.fuzzyRank(candidates, cmd.query);
        const best = ranked[0];
        const ties = ranked.filter((x) => x.score === best?.score);
        if (ties.length !== 1 || !best || best.score < 0.75) {
          followUp = { kind: "move-select", tasks: candidates, to: cmd.to };
          say(`I found ${candidates.length} possible tasks. Which one should I move? Say a few words from its title.`);
          return;
        }
        candidates = [best.task];
      }
      let moved = 0;
      try {
        for (const task of candidates) {
          if (task.date === to) continue;
          const result = s.updateTask(task.id, { date: to });
          if (result !== false) moved++;
        }
        if (typeof win.renderAll === "function") win.renderAll();
      } catch (err) { say("I found the tasks, but TaskPulse couldn't update their dates. Please try again from the board."); return; }
      if (!moved) { if (cmd.filter === "unfinished" || from) say("Those unfinished tasks are already on that date."); else say("Those tasks are already scheduled for that date."); return; }
      const dest = to === today ? "today" : cmd.to;
      let msg = `Done. I moved ${moved} ${moved === 1 ? "task" : "tasks"} to ${dest}.`;
      if (cmd.filter === "unfinished" && to === today && cmd.from !== "yesterday") {
        const futurePending = pending().filter((t) => t.date > today).length;
        if (futurePending) msg += ` I left ${futurePending} unfinished ${futurePending === 1 ? "task" : "tasks"} on future dates alone.`;
      }
      say(msg);
    }

    function scheduleByVoice(scope) {
      mode = "awake"; armAwake(30);
      const r = KenParser.buildSchedule(liveTasks(), scope);
      const when = (t) => (t.timeBlock ? " at " + KenParser.speakTime(t.timeBlock.slice(0, 5)) : "");
      const nothing = scope === "week" ? "the rest of this week" : r.label;
      if (!r.items.length) {
        say(`You have nothing pending for ${nothing}.` + (r.overdue ? ` But ${r.overdue} older ${r.overdue === 1 ? "task is" : "tasks are"} still open.` : "") + (r.done ? ` ${r.done} already done.` : ""));
        return;
      }
      const days = []; const map = new Map();
      for (const t of r.items) { if (!map.has(t.date)) { const g = { key: t.date, list: [] }; map.set(t.date, g); days.push(g); } map.get(t.date).list.push(t); }
      const lines = days.map((g) => `${KenParser.dayName(g.key)}: ` + g.list.map((t) => (t.isStat ? "URGENT " : "") + t.title + when(t)).join("; "));
      let intro = `${r.items.length} pending ${r.items.length === 1 ? "task" : "tasks"} for ${r.label}`;
      if (r.overdue) intro += `, plus ${r.overdue} overdue`;
      intro += ".";
      let n = 0; const spokenParts = [];
      for (const g of days) {
        if (n >= 8) break;
        const take = g.list.slice(0, 8 - n); n += take.length;
        spokenParts.push(`${KenParser.dayName(g.key)}: ` + take.map((t) => (t.isStat ? "urgent, " : "") + t.title + when(t)).join(", "));
      }
      const more = r.items.length - n;
      const spoken = `You have ${intro} ${spokenParts.join(". ")}.` + (more > 0 ? ` And ${more} more. See the chat for the full list.` : "");
      say(`You have ${intro}\n` + lines.join("\n"), null, spoken);
    }

    const pending = () => { const s = store(); return s ? liveTasks().filter((t) => String(t.status).toLowerCase() === "pending") : []; };

    function runCommand(cmd) {
      try { runCommandInner(cmd); }
      catch (err) {
        try { console.error("[Ken] command failed:", err); } catch { /* ignore */ }
        mode = "awake"; armAwake(20);
        try { say("Sorry, something went wrong while doing that. Please try again."); } catch { /* ignore */ }
      }
    }

    function runCommandInner(cmd) {
      const s = store();
      if (!s) { say("The task list isn't ready yet."); return; }
      switch (cmd.type) {
        case "empty": break;
        case "stop": mode = "wake"; clearTimeout(awakeTimer); say("Okay. " + (wantRec ? "Say Hi Ken when you need me." : "I'm here when you need me.")); break;
        case "help": mode = "awake"; armAwake(25); say("Say or type: add task, then what to do. I can also rename a task, change its urgency, its category, or its date and time — even several at once. Plus: read the schedule, mark done, remove, undo, bring unfinished tasks to today, or move a task to another day."); break;
        case "hello": briefing(); break;
        case "chat": mode = "awake"; armAwake(25); say("Okay!"); break;
        case "yes": case "no": mode = "awake"; armAwake(25); say(cmd.type === "yes" ? "Okay, what should I do? You can say: add task, my schedule, or remove a task." : "No problem. I'm here if you need me."); break;
        case "how": mode = "awake"; armAwake(25); say("I'm great, and ready to pin your next task."); break;
        case "who": mode = "awake"; armAwake(25); say("I'm Ken, your TaskPulse assistant. I can add, read, edit and complete tasks."); break;
        case "time": mode = "awake"; armAwake(25); say("It's " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + "."); break;
        case "date": mode = "awake"; armAwake(25); say("Today is " + new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }) + "."); break;
        case "add": addTaskFromSpeech(cmd.body); break;
        case "remove": removeByVoice(cmd.query); break;
        case "move": moveByVoice(cmd); break;
        case "edit": {
          mode = "awake"; armAwake(25);
          if (cmd.incomplete) {
            const resolved = KenParser.resolveEditTarget(cmd.query, liveTasks(), new Date());
            if (!resolved.task && !resolved.candidates) { say(`I couldn't find a task matching ${cmd.query}.`); break; }
            if (!resolved.task) {
              followUp = { kind: "edit-select", tasks: resolved.candidates, changes: {}, askWhat: true, field: cmd.askField || null };
              const names = resolved.candidates.slice(0, 3).map((t) => t.title);
              say(`I found ${resolved.candidates.length} tasks matching that description: ${names.join(", ")}. Which one do you mean?`);
              break;
            }
            followUp = { kind: "edit-what", taskId: resolved.task.id, taskTitle: resolved.task.title, field: cmd.askField || null };
            if (cmd.askField) say(`What should the new ${cmd.askField} be for "${resolved.task.title}"?`);
            else say(`What would you like to change about "${resolved.task.title}"?`);
            break;
          }
          editByVoice(cmd);
          break;
        }
        case "removeAll": mode = "awake"; armAwake(25); say("I won't clear everything by voice. Tell me one task to remove, for example: remove buy gloves."); break;
        case "undo": {
          mode = "awake"; armAwake(25);
          if (!lastRemoved) { say("There's nothing to undo."); break; }
          const t = lastRemoved; lastRemoved = null; removedIds.delete(t.id);
          if (typeof win.undoDelete !== "function" && typeof s.restoreTask !== "function") { say("I couldn't bring that back because the restore action is unavailable."); break; }
          const doRestore = () => {
            try {
              if (typeof win.undoDelete === "function") win.undoDelete(t);
              else { s.restoreTask(t); if (typeof win.renderAll === "function") win.renderAll(); }
              say(`Done. I brought back ${t.title}.`);
            } catch (err) { say(`I couldn't bring back ${t.title}. Please use the app's Undo button.`); }
          };
          let tries = 0;
          const step = () => {
            let stillThere = false;
            try { stillThere = typeof s.getTask === "function" && !!s.getTask(t.id); } catch { stillThere = false; }
            if (!stillThere) { doRestore(); return; }
            if (tries++ < 25) { setTimeout(step, 400); return; }
            say(`I couldn't bring back ${t.title} yet. Please try undo again in a moment.`);
          };
          step();
          break;
        }
        case "schedule": scheduleByVoice(cmd.scope); break;
        case "count": case "status": case "read": {
          const list = pending(), stat = list.filter((t) => t.isStat);
          mode = "awake"; armAwake(25);
          if (!list.length) { say("You have nothing pending. Nice work."); break; }
          let msg = `You have ${list.length} pending ${list.length === 1 ? "task" : "tasks"}`;
          if (stat.length) msg += `, ${stat.length} urgent`;
          msg += ".";
          if (cmd.type !== "count") msg += " " + [...stat, ...list.filter((t) => !t.isStat)].slice(0, 4).map((t) => t.title).join(". ") + ".";
          say(msg); break;
        }
        case "done": {
          const ranked = KenParser.fuzzyRank(pending(), cmd.query);
          mode = "awake"; armAwake(25);
          if (!ranked.length) { say(`I couldn't find a pending task like ${cmd.query}.`); break; }
          const ties = ranked.filter((x) => x.score === ranked[0].score);
          if (ties.length > 1) { followUp = { kind: "done-select", tasks: ties.map((x) => x.task) }; say(`I found ${ties.length} matching tasks. Which one have you completed? Say a few words from its title.`); break; }
          completeTask(ranked[0].task); break;
        }
        default: {
          mode = "awake"; armAwake(30);
          const txt = cmd.text || "";
          const words = txt.split(" ").filter(Boolean);
          if (words.length >= 2 && words.length <= 12 && !/^(?:what|why|who|when|where|how|is|are|do|does|did|can|will)\b/.test(txt)) {
            followUp = { kind: "add", body: txt };
            say(`I heard “${txt}”. Should I add it as a task? Say yes or no.`);
          } else {
            say(`I heard “${txt || "nothing clear"}”, but I'm not sure what you want. Try: add task buy gloves, my schedule, or remove buy gloves.`);
          }
        }
      }
    }

    function handle(text, source) {
      if (!on) return;
      const raw = String(text || "").trim();
      if (!raw) return;
      if (raw.length > 500) { addLine("sys", "That was a very long instruction. Please shorten it to 500 characters or fewer."); return; }
      const w = KenParser.detectWake(raw);
      if (source === "voice" && (speaking || (Date.now() < ignoreUntil && !w.woke))) return;
      if (source === "voice" && lastKen && KenParser.norm(raw).split(" ").length >= 4 && lastKen.includes(KenParser.norm(raw))) return;
      if (mode === "wake" && source === "voice" && !w.woke) return;
      addLine("you", raw);
      if (mode === "wake") mode = "awake";
      armAwake(source === "typed" ? 60 : 45);

      const body = w.woke ? w.rest : raw;
      if (mode === "title") {
        const cmd = KenParser.parseCommand(body);
        const draft = titleDraft; titleDraft = null;
        if (cmd.type === "stop") { followUp = null; runCommand(cmd); return; }
        if (cmd.type === "add" && cmd.body) { mode = "awake"; addTaskFromSpeech(cmd.body, draft); return; }
        if (cmd.type === "add" || cmd.type === "yes") { titleDraft = draft; mode = "title"; armAwake(25); say("What's the task?"); return; }
        if (cmd.type === "no") { mode = "awake"; armAwake(20); say("Okay, no task added. What would you like to do?"); return; }
        if (["remove", "removeAll", "done", "move", "edit", "schedule", "count", "read", "status", "time", "date", "undo", "help", "hello"].includes(cmd.type)) { mode = "awake"; runCommand(cmd); return; }
        mode = "awake";
        addTaskFromSpeech(body, draft);
        return;
      }

      const cmd = KenParser.parseCommand(body);
      const explicit = cmd.type !== "unknown" && cmd.type !== "empty" && cmd.type !== "yes" && cmd.type !== "no" && cmd.type !== "chat";
      if (followUp) {
        const f = followUp;
        if (cmd.type === "no" || /^(?:cancel|never mind|forget it)$/.test(KenParser.norm(body))) {
          followUp = null; mode = "awake"; armAwake(25); say("Okay, I won't make that change."); return;
        }
        if (cmd.type === "yes") {
          if (f.kind === "add") { followUp = null; addTaskFromSpeech(f.body); return; }
          if (f.kind === "read") { followUp = null; scheduleByVoice("today"); return; }
          if (f.kind === "edit-what") { say("Please tell me what you'd like to change."); return; }
          say("Please tell me which task you mean."); return;
        }
        if (explicit && cmd.type !== "stop") { followUp = null; runCommand(cmd); return; }
        if (f.kind === "add") { followUp = null; addTaskFromSpeech(body); return; }

        if (f.kind === "edit-what") {
          const applied = tryApplyEditFragment(body, f);
          followUp = null;
          if (!applied) say(`I'm not sure what to change. Try: make it urgent, rename it to..., move it to Friday, or change its category to clinical.`);
          return;
        }

        if (f.kind === "remove-select" || f.kind === "move-select" || f.kind === "done-select" || f.kind === "edit-select") {
          const ranked = KenParser.fuzzyRank(f.tasks, body);
          const best = ranked[0];
          if (!best || best.score < 0.5 || (ranked[1] && ranked[1].score === best.score)) {
            say("I still can't distinguish those tasks. Please say more of the task title, or say cancel."); return;
          }
          followUp = null;
          if (f.kind === "remove-select") removeTask(best.task);
          else if (f.kind === "done-select") completeTask(best.task);
          else if (f.kind === "edit-select") {
            if (f.askWhat) {
              followUp = { kind: "edit-what", taskId: best.task.id, taskTitle: best.task.title, field: f.field || null };
              if (f.field) say(`What should the new ${f.field} be for "${best.task.title}"?`);
              else say(`What would you like to change about "${best.task.title}"?`);
              return;
            }
            applyEditToTask(best.task.id, best.task.title, f.changes);
          } else {
            try {
              const s = store();
              if (s && typeof s.updateTask === "function") { s.updateTask(best.task.id, { date: KenParser.dateKeyForPhrase(f.to) }); if (typeof win.renderAll === "function") win.renderAll(); say(`Done. I moved ${best.task.title} to ${f.to}.`); }
              else say("I couldn't reschedule that task because the update action is unavailable.");
            } catch (err) { say("I couldn't reschedule that task. Please try again from the board."); }
          }
          return;
        }
        followUp = null;
      }
      if (!body && w.woke) { briefing(); return; }
      runCommand(cmd);
    }

    function turnOn() {
      on = true; mode = "wake"; panel.hidden = false;
      fab.setAttribute("aria-pressed", "true"); fab.setAttribute("aria-label", "Close Ken voice assistant");
      unlockSpeech();
      if (!SR) addLine("sys", "Voice listening isn't supported in this browser (try Chrome, Edge or Safari). You can type to Ken below.");
      else if (!win.isSecureContext) addLine("sys", "The microphone needs HTTPS or localhost. You can type to Ken below.");
      else if (handsfree) { checkMic(); wantRec = true; startRec(); addLine("sys", "Ken is listening for “Hi Ken”."); }
      else addLine("sys", "Tap the mic to talk, or type below.");
      refreshState();
      if (!coarse) input.focus({ preventScroll: true });
    }
    function turnOff() {
      on = false; clearTimeout(awakeTimer); stopRec(); showHearing("");
      ++speechToken; followUp = null;
      try { synth?.cancel(); } catch { /* ignore */ }
      speaking = false; mode = "wake";
      fab.setAttribute("aria-pressed", "false"); fab.setAttribute("aria-label", "Open Ken voice assistant");
      refreshState();
    }
    fab.addEventListener("click", () => { if (on) { turnOff(); panel.hidden = true; } else turnOn(); });
    $("ken-close").addEventListener("click", () => { turnOff(); panel.hidden = true; fab.focus(); });
    panel.addEventListener("keydown", (e) => { if (e.key === "Escape") { turnOff(); panel.hidden = true; fab.focus(); } });
    talkBtn.addEventListener("click", talk);
    handsBox.addEventListener("change", () => {
      handsfree = handsBox.checked; ls.set("taskpulse:ken:hands", handsfree ? "1" : "0");
      pauseRec(false); rec = null; wantRec = false; oneShot = false; suspended = false;
      if (on && SR && win.isSecureContext) {
        if (handsfree) { mode = "wake"; wantRec = true; startRec(); addLine("sys", "Hands-free is on. Say “Hi Ken”."); }
        else addLine("sys", "Hands-free is off. Tap the mic to talk.");
      }
      refreshState();
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const v = input.value.trim(); input.value = "";
      if (!v) return;
      showHearing("");
      unlockSpeech();
      handle(v, "typed");
    });
    doc.addEventListener("visibilitychange", () => { if (doc.hidden) pauseRec(true); else { suspended = false; resume(); } });

    win.ken = { handle: (t) => handle(t, "typed"), open: () => { if (!on) turnOn(); }, get on() { return on; }, get mode() { return mode; } };
  }

  return { KenParser, boot };
});