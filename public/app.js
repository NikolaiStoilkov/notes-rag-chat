const $ = (id) => document.getElementById(id);
const messages = $("messages");

async function api(path, init) {
  const res = await fetch(`/api${path}`, init);
  if (res.status === 204) return null;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error?.message ?? `Request failed (${res.status})`);
  return body;
}

const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// ---- documents -------------------------------------------------------------
async function refreshDocuments() {
  const { documents } = await api("/documents");
  $("documents").innerHTML = documents.length
    ? documents.map((d) => `<li><span title="${escapeHtml(d.name)}">${escapeHtml(d.name)} <span class="muted">· ${d.chunkCount} chunks</span></span><button data-id="${d.id}" aria-label="Delete ${escapeHtml(d.name)}">✕</button></li>`).join("")
    : `<li class="muted">No notes yet.</li>`;
}

$("documents").addEventListener("click", async (e) => {
  const id = e.target.closest("button")?.dataset.id;
  if (!id) return;
  await api(`/documents/${id}`, { method: "DELETE" });
  refreshDocuments();
});

async function upload(files) {
  if (!files.length) return;
  const form = new FormData();
  for (const f of files) form.append("file", f);
  $("upload-status").textContent = `Indexing ${files.length} file(s)… (first run downloads the embedding model)`;
  try {
    const { results } = await api("/documents", { method: "POST", body: form });
    $("upload-status").textContent = results.map((r) => `${r.created ? "Indexed" : "Already indexed"}: ${r.document.name}`).join(" · ");
  } catch (err) {
    $("upload-status").textContent = err.message;
  }
  refreshDocuments();
}

$("file").addEventListener("change", (e) => upload([...e.target.files]));
const dz = $("dropzone");
dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("drag"); });
dz.addEventListener("dragleave", () => dz.classList.remove("drag"));
dz.addEventListener("drop", (e) => { e.preventDefault(); dz.classList.remove("drag"); upload([...e.dataTransfer.files]); });

// ---- chat --------------------------------------------------------------------
function addMessage(role, html) {
  messages.querySelector(".empty")?.remove();
  const el = document.createElement("div");
  el.className = `msg ${role}`;
  el.innerHTML = html;
  messages.append(el);
  el.scrollIntoView({ behavior: "smooth", block: "end" });
  return el;
}

function renderAnswer(answer) {
  const byMarker = new Map(answer.citations.map((c) => [c.marker, c]));
  const text = escapeHtml(answer.answer)
    .replace(/\n/g, "<br>")
    .replace(/\[(\d+)\]/g, (m, n) => (byMarker.has(Number(n)) ? `<button class="cite" data-marker="${n}">${n}</button>` : ""));
  const sources = answer.citations
    .map((c) => `<button class="source" data-marker="${c.marker}">[${c.marker}] ${escapeHtml(c.documentName)}${c.page ? ` p.${c.page}` : ""}${c.heading ? ` § ${escapeHtml(c.heading)}` : ""}</button>`)
    .join("");
  const warn = answer.answerable && !answer.grounded ? `<div class="warn">Some claims could not be matched to a retrieved passage — double-check this answer.</div>` : "";
  return { html: `${text}${sources ? `<div class="sources">${sources}</div>` : ""}${warn}`, byMarker };
}

$("ask-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = $("question");
  const question = input.value.trim();
  if (!question) return;
  input.value = "";
  const button = e.target.querySelector("button");
  button.disabled = true;

  addMessage("user", escapeHtml(question));
  const pending = addMessage("bot", `<span class="typing">Searching your notes</span>`);
  try {
    const answer = await api("/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question }) });
    const { html, byMarker } = renderAnswer(answer);
    pending.innerHTML = html;
    pending.addEventListener("click", (ev) => {
      const marker = Number(ev.target.closest("[data-marker]")?.dataset.marker);
      const c = byMarker.get(marker);
      if (!c) return;
      $("source-title").textContent = `[${c.marker}] ${c.documentName}`;
      $("source-quote").textContent = `“${c.quote}”`;
      $("source-meta").textContent = [c.heading && `Section: ${c.heading}`, c.page && `Page ${c.page}`, `Similarity ${c.similarity}`].filter(Boolean).join(" · ");
      $("source-dialog").showModal();
    });
  } catch (err) {
    pending.classList.add("error");
    pending.textContent = err.message;
  } finally {
    button.disabled = false;
    input.focus();
  }
});

refreshDocuments().catch((err) => ($("upload-status").textContent = err.message));
