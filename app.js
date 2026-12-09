// Fills the Members and Events sections from the published Sheet: fetch each
// tab as CSV, parse it, and render it. Sheet text is untrusted (anyone with the passcode can type into
// the form), so it only ever goes in via textContent.
(function () {
  const cfg = window.TRIBE_CONFIG;

  // RFC 4180 CSV: handles quoted fields with commas, quotes ("") and line breaks.
  // Returns one object per row, keyed by the lowercased header names.
  function parseCsv(text) {
    const rows = [];
    let row = [], field = "", quoted = false;
    text = text.replace(/^﻿/, "");
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') quoted = false;
        else field += c;
      } else if (c === '"') quoted = true;
      else if (c === ",") { row.push(field); field = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(field); rows.push(row); row = []; field = "";
      } else field += c;
    }
    if (field || row.length) { row.push(field); rows.push(row); }
    const keys = (rows.shift() || []).map((h) => h.trim().toLowerCase());
    return rows.map((r) => Object.fromEntries(keys.map((k, j) => [k, (r[j] || "").trim()])));
  }

  // Each Sheet tab is fetched once per page, however many sections use it.
  const loaded = {};
  function load(url) {
    return loaded[url] ||= fetch(url).then(async (res) => {
      // A misconfigured Sheet returns an HTML page (e.g. a sign-in page) with status 200.
      if (!res.ok || !/csv/.test(res.headers.get("content-type"))) throw new Error(res.status + " " + url);
      return parseCsv(await res.text());
    });
  }
  const loadMembers = () => load(cfg.membersCsvUrl)
    .then((rows) => rows.filter((m) => m.name && (m.active || "").toLowerCase() !== "no"));
  // The Sheet's formula already returns only upcoming events, in date order.
  const loadEvents = () => load(cfg.eventsCsvUrl).then((rows) => rows.filter((e) => e.event_name));

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function link(text, href, className) {
    const a = el("a", className, text);
    a.href = href;
    if (!href.startsWith("mailto:")) { a.target = "_blank"; a.rel = "noopener"; }
    return a;
  }

  // "Sarah Chen" -> "sarah-chen", used for #anchors.
  function slug(text) {
    return text.toLowerCase().normalize("NFKD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "");
  }

  // Organizers may type "example.com" without a scheme; anything else that
  // isn't http(s) becomes a harmless https:// link rather than e.g. javascript:.
  function webUrl(value) {
    return !value ? "" : /^https?:\/\//i.test(value) ? value : "https://" + value;
  }

  // Plain text with every URL starting http://, https:// or www. turned into a
  // link element; www. links get https:// in front for the href.
  function linkify(text) {
    const out = document.createDocumentFragment();
    text.split(/((?:https?:\/\/|\bwww\.)[^\s<>"]+)/i).forEach((part, i) => {
      if (i % 2 === 0) return out.append(part);
      const url = part.replace(/[.,;:!?)\]'"]+$/, ""); // trailing punctuation isn't part of the URL
      const a = link(url, /^www\./i.test(url) ? "https://" + url : url);
      a.rel = "noopener noreferrer";
      out.append(a, part.slice(url.length));
    });
    return out;
  }

  // A Drive share link ("drive.google.com/file/d/<id>/view?...") opens a viewer
  // page, not an image; Drive's thumbnail endpoint serves the image itself.
  // Any other URL is used as is.
  function photoUrl(value) {
    const id = (value.match(/drive\.google\.com\/.*?(?:\/d\/|[?&]id=)([\w-]+)/) || [])[1];
    return id ? `https://drive.google.com/thumbnail?id=${id}&sz=w400` : value;
  }

  // Initials in a circle; if there is a photo_url that loads, the photo replaces them.
  function avatar(name, photo) {
    const words = name.split(/\s+/);
    const node = el("span", "avatar",
      (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase());
    if (photo) {
      const img = new Image();
      img.alt = "";
      img.onload = () => node.replaceChildren(img);
      img.src = photoUrl(photo);
    }
    return node;
  }

  // Dates arrive as "2026-12-19" and are read in UTC, so the day never shifts.
  function parseDate(iso) {
    const date = new Date(iso + "T00:00:00Z");
    return isNaN(date) ? null : date;
  }
  const dateText = (date, options) => date.toLocaleDateString("en-US", { ...options, timeZone: "UTC" });

  // Calendar leaf for an event: month, day number, weekday (and the year when it isn't this year).
  function dateBlock(iso) {
    const node = el("time", "date");
    const date = parseDate(iso);
    if (!date) { node.textContent = iso; return node; }
    node.dateTime = iso;
    node.append(el("span", "month", dateText(date, { month: "short" })),
      el("span", "day", String(date.getUTCDate())),
      el("span", "weekday", dateText(date, { weekday: "long" })));
    if (date.getUTCFullYear() !== new Date().getFullYear()) node.append(el("span", "year", String(date.getUTCFullYear())));
    return node;
  }

  // Fills `list` with one rendered item per row, and turns the status
  // paragraph into the empty or error message as needed.
  async function showList(list, status, rows, render, noun, emptyText) {
    try {
      rows = await rows;
      list.append(...rows.map(render));
      if (rows.length) status.remove();
      else status.textContent = emptyText;
      return rows;
    } catch (err) {
      console.error(err);
      status.textContent = `Couldn't load ${noun}, please try again later.`;
      status.classList.add("error");
      status.setAttribute("role", "alert");
      return [];
    }
  }

  // Dialogs close with the X (a form[method=dialog] button), Escape (native),
  // or a click on the backdrop, which targets the <dialog> element itself.
  document.querySelectorAll("dialog").forEach((dialog) =>
    dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); }));

  // Members: a link to #their-name opens their details, so a member can be linked to directly.
  const memberList = document.getElementById("member-list");
  const dialog = document.getElementById("member");
  const members = loadMembers();
  function openMember(m) {
    const links = el("ul", "actions");
    const add = (text, href) => { const li = el("li"); li.append(link(text, href, "button small")); links.append(li); };
    if (m.email) add("Email", "mailto:" + m.email);
    if (m.linkedin) add("LinkedIn", webUrl(m.linkedin));
    if (m.website) add("Website", webUrl(m.website));
    dialog.querySelector(".body").replaceChildren(
      avatar(m.name, m.photo_url),
      el("h2", "", m.name),
      el("p", "role", [m.title, m.company].filter(Boolean).join(", ")),
      el("p", "bio", m.full_bio || m.short_description),
      ...(links.children.length ? [links] : []));
    if (!dialog.open) dialog.showModal();
  }
  // Closing clears the #name, so the same member can be opened again.
  dialog.addEventListener("close", () => {
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  });
  showList(memberList, document.getElementById("member-status"), members, (m, i) => {
    const section = el("section", "member");
    section.style.setProperty("--i", i);
    const name = el("h3");
    const a = el("a", "", m.name);
    a.href = "#" + slug(m.name);
    name.append(a);
    section.append(avatar(m.name, m.photo_url), name);
    if (m.company) section.append(el("p", "role", m.company));
    if (m.short_description) section.append(el("p", "desc", m.short_description));
    return section;
  }, "members", "No members yet.").then((rows) => {
    const openFromHash = () => {
      const m = rows.find((r) => "#" + slug(r.name) === location.hash);
      if (m) openMember(m);
    };
    openFromHash();
    addEventListener("hashchange", openFromHash);
  });

  // Events: one compact row each, so most of the list fits on one screen: a small date leaf,
  // the name, the first line of the description (usually the time and place) and who added it.
  // "Details" opens the rest of the description. The first event is marked "Next up".
  const eventList = document.getElementById("event-list");
  const byName = members.then((rows) => new Map(rows.map((m) => [m.name.toLowerCase(), m])), () => new Map());
  const reveal = new IntersectionObserver((entries) => entries.forEach((entry) => {
    if (entry.isIntersecting) { entry.target.classList.remove("inactive"); reveal.unobserve(entry.target); }
  }), { rootMargin: "0px 0px -5% 0px" });
  const rows = Promise.all([loadEvents(), byName]).then(([list, people]) => list.map((e) => ({ e, people })));
  showList(eventList, document.getElementById("event-status"), rows, ({ e, people }, i) => {
    const row = el("article", "event inactive");
    const inner = el("div", "details");
    const title = el("h3", "", e.event_name);
    if (i === 0) title.append(el("span", "badge", "Next up"));
    inner.append(title);

    const text = (e.description || "").replace(/\n{3,}/g, "\n\n").trim();
    const lines = text.split("\n");
    const first = lines.shift() || "";
    const rest = lines.join("\n").trim();
    if (first) {
      const summary = el("p", "summary");
      summary.append(linkify(first));
      inner.append(summary);
    }
    if (e.submitted_by) {
      const m = people.get(e.submitted_by.toLowerCase());
      const by = el("p", "by");
      const name = el("span", "", "Added by ");
      name.append(el("strong", "", e.submitted_by));
      by.append(avatar(e.submitted_by, m && m.photo_url), name);
      inner.append(by);
    }
    let desc = null;
    if (rest) {
      desc = el("p", "desc");
      desc.hidden = true;
      desc.append(linkify(rest));
    }

    const actions = el("ul", "actions fixed"); // "fixed": Massively keeps them in a row on phones
    if (e.link) {
      const li = el("li");
      const a = link("Event link", webUrl(e.link), "button small primary");
      a.rel = "noopener noreferrer";
      li.append(a);
      actions.append(li);
    }
    // "Details" shows the rest of the description, and the whole first line if it was cut short.
    const more = el("button", "more", "Details");
    more.type = "button";
    more.setAttribute("aria-expanded", "false");
    more.addEventListener("click", () => {
      const open = row.classList.toggle("open");
      if (desc) desc.hidden = !open;
      more.textContent = open ? "Hide" : "Details";
      more.setAttribute("aria-expanded", String(open));
    });
    const moreItem = el("li", "more-item");
    moreItem.append(more);
    actions.append(moreItem);

    row.append(dateBlock(e.date), inner, actions);
    if (desc) row.append(desc);
    reveal.observe(row);
    return row;
  }, "events", "No upcoming events yet.").then(() => document.fonts.ready).then(() => {
    // Offer "Details" only where there is more to read.
    eventList.querySelectorAll(".event").forEach((row) => {
      const summary = row.querySelector(".summary");
      const cut = summary && summary.scrollHeight > summary.clientHeight + 2;
      if (!cut && !row.querySelector(".desc")) row.querySelector(".more-item").remove();
      const actions = row.querySelector(".actions");
      if (!actions.children.length) actions.remove();
    });
  });

  // Nav: highlight the link for the part in the middle of the screen (data-nav names the link).
  const navItems = document.querySelectorAll("ul.links a");
  const spy = new IntersectionObserver((entries) => entries.forEach((entry) => {
    if (!entry.isIntersecting) return;
    navItems.forEach((a) => a.parentElement.classList.toggle("active", a.hash === "#" + entry.target.dataset.nav));
  }), { rootMargin: "-45% 0px -50% 0px" });
  document.querySelectorAll("[data-nav]").forEach((part) => spy.observe(part));

  // "Add an event" opens the Google Form inside a pop-up (loaded on first use).
  const formDialog = document.getElementById("event-form");
  const frame = formDialog.querySelector("iframe");
  formDialog.querySelector(".fine a").href = cfg.eventFormUrl;
  document.querySelectorAll(".add-event").forEach((button) => button.addEventListener("click", () => {
    if (!frame.src) {
      const url = new URL(cfg.eventFormUrl, location.href);
      url.searchParams.set("embedded", "true");
      frame.src = url.href;
    }
    formDialog.showModal();
  }));
})();
