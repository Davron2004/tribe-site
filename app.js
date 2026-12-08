// Shared helpers for all pages: fetch a published Sheet as CSV, parse it, and
// render it. Sheet text is untrusted (anyone with the passcode can type into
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

  // Initials in a pastel circle (the colour follows from the name, so a person
  // keeps theirs); if there is a photo_url that loads, the photo replaces them.
  function avatar(name, photo) {
    const words = name.split(/\s+/);
    const hue = [...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 4;
    const node = el("span", "avatar" + (hue ? " c" + (hue + 1) : ""),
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
  const longDate = (date) => date.toLocaleDateString("en-US",
    { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

  // "DEC / 19" tile, standing in for a picture.
  function tile(date) {
    const node = el("time", "tile");
    node.dateTime = date.toISOString().slice(0, 10);
    node.append(el("span", "m", date.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })),
      el("span", "d", String(date.getUTCDate())));
    return node;
  }

  // Events have no pictures of their own, so each one gets one of these, in turn.
  const photoBase = new URL("images/photos/", document.querySelector('script[src$="app.js"]').src);
  const eventPhotos = ["mingling", "mixer", "crowd", "conversation", "handshake", "coffee"];
  function eventPhoto(i) {
    const name = eventPhotos[i % eventPhotos.length];
    const figure = el("figure", "featured");
    const img = new Image();
    img.alt = "";
    img.loading = "lazy";
    img.src = new URL(name + "-1600.webp", photoBase).href;
    img.srcset = `${new URL(name + "-800.webp", photoBase).href} 800w, ${img.src} 1600w`;
    img.sizes = "(max-width: 1280px) 100vw, 60rem";
    figure.append(img);
    return figure;
  }

  const eventId = (e) => "event-" + slug(e.date + " " + e.event_name);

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

  // Sidebar: the next three events, linking to them on the Events page.
  const upcoming = document.getElementById("upcoming");
  if (upcoming) {
    showList(upcoming, document.getElementById("upcoming-status"), loadEvents().then((rows) => rows.slice(0, 3)), (e) => {
      const a = el("a");
      a.href = upcoming.dataset.base + "#" + eventId(e);
      const date = parseDate(e.date);
      a.append(date ? tile(date) : el("span"), el("span", "title", e.event_name));
      const li = el("li");
      li.append(a);
      return li;
    }, "events", "No upcoming events yet.");
  }

  // Sidebar: every member's face, linking to their card on the Members page.
  const faces = document.getElementById("faces");
  if (faces) {
    loadMembers().then((rows) => faces.append(...rows.map((m) => {
      const a = el("a");
      a.href = faces.dataset.base + "#" + slug(m.name);
      a.title = m.name;
      a.setAttribute("aria-label", m.name);
      a.append(avatar(m.name, m.photo_url));
      return a;
    })), (err) => { console.error(err); faces.closest("section").remove(); });
  }

  const members = document.getElementById("members");
  if (members) {
    const dialog = document.getElementById("member");
    const open = (m) => {
      const links = el("p", "actions");
      if (m.email) links.append(link("Email", "mailto:" + m.email, "btn small"));
      if (m.linkedin) links.append(link("LinkedIn", webUrl(m.linkedin), "btn small"));
      if (m.website) links.append(link("Website", webUrl(m.website), "btn small"));
      dialog.querySelector(".body").replaceChildren(
        avatar(m.name, m.photo_url),
        el("h2", "", m.name),
        el("p", "role", [m.title, m.company].filter(Boolean).join(", ")),
        el("p", "bio", m.full_bio || m.short_description),
        ...(links.children.length ? [links] : []));
      if (!dialog.open) dialog.showModal();
    };
    showList(members, document.getElementById("status"), loadMembers(), (m) => {
      const card = el("button", "card");
      card.type = "button";
      card.append(avatar(m.name, m.photo_url), el("span", "name", m.name), el("span", "role", m.company));
      if (m.short_description) card.append(el("span", "desc", m.short_description));
      card.addEventListener("click", () => open(m));
      const li = el("li");
      li.id = slug(m.name);
      li.append(card);
      return li;
    }, "members", "No members yet.").then((rows) => {
      // A face in the sidebar links to members/#their-name: open that member.
      const openFromHash = () => {
        const m = rows.find((r) => "#" + slug(r.name) === location.hash);
        if (m) open(m);
      };
      openFromHash();
      addEventListener("hashchange", openFromHash);
    });
  }

  const events = document.getElementById("events");
  if (events) {
    // Members are only needed for the "added by" photo, so the events still show if they fail to load.
    const byName = loadMembers().then((rows) => new Map(rows.map((m) => [m.name.toLowerCase(), m])), () => new Map());
    const rows = Promise.all([loadEvents(), byName]).then(([list, people]) => list.map((e) => ({ e, people })));
    showList(events, document.getElementById("status"), rows, ({ e, people }, i) => {
      const post = el("li", "post event");
      post.id = eventId(e);
      const date = parseDate(e.date);

      const title = el("div", "title");
      title.append(el("h2", "", e.event_name), el("p", "", date ? longDate(date) : e.date));
      const meta = el("div", "meta");
      if (date) meta.append(tile(date));
      if (e.submitted_by) {
        const m = people.get(e.submitted_by.toLowerCase());
        const author = el("p", "author");
        const text = el("span", "", "Added by");
        text.append(el("span", "who", e.submitted_by));
        author.append(text, avatar(e.submitted_by, m && m.photo_url));
        meta.append(author);
      }
      const header = el("header");
      header.append(title, meta);

      const desc = el("p", "desc folded");
      desc.append(linkify((e.description || "").replace(/\n{3,}/g, "\n\n").trim()));
      const body = el("div", "body");
      body.append(desc);

      const footer = el("footer");
      if (e.link) {
        const a = link("Event link", webUrl(e.link), "btn primary small");
        a.rel = "noopener noreferrer";
        footer.append(a);
      }
      const more = el("button", "more", "Read more");
      more.type = "button";
      more.addEventListener("click", () => {
        more.textContent = desc.classList.toggle("folded") ? "Read more" : "Show less";
      });
      footer.append(more);

      post.append(header, eventPhoto(i), body, footer);
      return post;
    }, "events", "No upcoming events.").then(() => document.fonts.ready).then(() => {
      // Fold only descriptions that are actually long (measured once the fonts are in).
      events.querySelectorAll(".event").forEach((post) => {
        const desc = post.querySelector(".desc");
        if (desc.scrollHeight <= desc.clientHeight + 4) {
          desc.classList.remove("folded");
          post.querySelector(".more").remove();
        }
        const footer = post.querySelector("footer");
        if (!footer.children.length) footer.remove();
      });
      // The sidebar on other pages links to events/#event-...; jump there now that it exists.
      if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    });

    const dialog = document.getElementById("event-form");
    const frame = dialog.querySelector("iframe");
    dialog.querySelector(".fine a").href = cfg.eventFormUrl;
    document.querySelectorAll(".add-event").forEach((button) => button.addEventListener("click", () => {
      if (!frame.src) {
        const url = new URL(cfg.eventFormUrl, location.href);
        url.searchParams.set("embedded", "true");
        frame.src = url.href;
      }
      dialog.showModal();
    }));
  }
})();
