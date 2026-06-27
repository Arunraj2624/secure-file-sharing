/* script.js — Secure File Sharing frontend logic */

const API = "http://localhost:5000/api";

/* ── utility ───────────────────────────────────────────────────────── */

function $(sel, ctx = document) { return ctx.querySelector(sel); }
function $$(sel, ctx = document) { return [...ctx.querySelectorAll(sel)]; }

function showAlert(container, type, msg) {
  const icons = { success: "✓", error: "✗", warn: "⚠" };
  container.innerHTML = `
    <div class="alert alert-${type}">
      <span>${icons[type] || "·"}</span>
      <span>${msg}</span>
    </div>`;
}

function formatDate(iso) {
  const d = new Date(iso + "Z");
  return d.toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" });
}

function copyToClipboard(text, btn) {
  navigator.clipboard.writeText(text).then(() => {
    const orig = btn.textContent;
    btn.textContent = "Copied!";
    setTimeout(() => btn.textContent = orig, 1500);
  });
}

/* ── Upload page ───────────────────────────────────────────────────── */

function initUpload() {
  const dropZone   = $("#drop-zone");
  const fileInput  = $("#file-input");
  const fileName   = $("#file-name");
  const uploadBtn  = $("#upload-btn");
  const alertBox   = $("#alert-box");
  const resultBox  = $("#result-box");
  const keyDisplay = $("#key-display");
  const fileIdEl   = $("#result-file-id");
  const copyBtn    = $("#copy-key-btn");
  const progress   = $("#progress");

  if (!dropZone) return;

  // Drag events
  dropZone.addEventListener("dragover", e => { e.preventDefault(); dropZone.classList.add("drag-over"); });
  dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-over"));
  dropZone.addEventListener("drop", e => {
    e.preventDefault();
    dropZone.classList.remove("drag-over");
    const file = e.dataTransfer.files[0];
    if (file) { fileInput.files = e.dataTransfer.files; fileName.textContent = file.name; }
  });

  fileInput.addEventListener("change", () => {
    if (fileInput.files[0]) fileName.textContent = fileInput.files[0].name;
  });

  uploadBtn.addEventListener("click", async () => {
    alertBox.innerHTML = "";
    resultBox.classList.add("hidden");

    const file = fileInput.files[0];
    if (!file) { showAlert(alertBox, "warn", "Select a file first."); return; }

    const fd = new FormData();
    fd.append("file", file);

    uploadBtn.disabled = true;
    uploadBtn.innerHTML = '<span class="spinner"></span> Encrypting…';
    progress.classList.remove("hidden");
    $(".progress-fill", progress).style.width = "0%";

    // Fake progress while uploading
    let pct = 0;
    const tick = setInterval(() => {
      pct = Math.min(pct + 8, 85);
      $(".progress-fill", progress).style.width = pct + "%";
    }, 120);

    try {
      const res = await fetch(`${API}/upload`, { method: "POST", body: fd });
      const data = await res.json();

      clearInterval(tick);
      $(".progress-fill", progress).style.width = "100%";

      if (!res.ok) throw new Error(data.error || "Upload failed");

      keyDisplay.textContent = data.key_hex;
      fileIdEl.textContent   = data.file_id;
      copyBtn.onclick = () => copyToClipboard(data.key_hex, copyBtn);

      resultBox.classList.remove("hidden");
      showAlert(alertBox, "success",
        `"${data.original_name}" encrypted and stored (${data.size}). Save the key below — it won't be shown again.`);

    } catch (err) {
      clearInterval(tick);
      showAlert(alertBox, "error", err.message);
    } finally {
      uploadBtn.disabled = false;
      uploadBtn.innerHTML = "Encrypt &amp; Upload";
      setTimeout(() => progress.classList.add("hidden"), 600);
    }
  });
}

/* ── Download page ─────────────────────────────────────────────────── */

function initDownload() {
  const fileIdInput = $("#file-id-input");
  const keyInput    = $("#key-input");
  const dlBtn       = $("#download-btn");
  const alertBox    = $("#alert-box");
  const fileList    = $("#file-list");

  if (!dlBtn) return;

  // Load file list
  loadFileList(fileList, (id) => {
    fileIdInput.value = id;
    fileIdInput.focus();
  });

  dlBtn.addEventListener("click", async () => {
    alertBox.innerHTML = "";
    const file_id = fileIdInput.value.trim();
    const key_hex = keyInput.value.trim();

    if (!file_id || !key_hex) {
      showAlert(alertBox, "warn", "Both File ID and decryption key are required.");
      return;
    }

    dlBtn.disabled = true;
    dlBtn.innerHTML = '<span class="spinner"></span> Decrypting…';

    try {
      const res = await fetch(`${API}/download`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file_id, key_hex }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Download failed");
      }

      // Trigger browser download
      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") || "";
      const match = disposition.match(/filename="?([^"]+)"?/);
      const name  = match ? match[1] : "decrypted_file";

      const url = URL.createObjectURL(blob);
      const a   = document.createElement("a");
      a.href = url; a.download = name; a.click();
      URL.revokeObjectURL(url);

      showAlert(alertBox, "success", `"${name}" decrypted and downloaded successfully.`);

    } catch (err) {
      showAlert(alertBox, "error", err.message);
    } finally {
      dlBtn.disabled = false;
      dlBtn.innerHTML = "Decrypt &amp; Download";
    }
  });
}

/* ── Shared: file list table ───────────────────────────────────────── */

async function loadFileList(container, onSelect) {
  if (!container) return;
  container.innerHTML = `<div class="empty-state"><div class="spinner"></div></div>`;

  try {
    const res   = await fetch(`${API}/files`);
    const files = await res.json();

    if (!files.length) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">📂</div>
          <p>No files stored yet.</p>
        </div>`;
      return;
    }

    container.innerHTML = `
      <table class="file-table">
        <thead>
          <tr>
            <th>File</th>
            <th>Size</th>
            <th>Uploaded</th>
            <th>ID</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          ${files.map(f => `
            <tr data-id="${f.file_id}">
              <td class="file-name-cell">🔒 ${escHtml(f.original_name)}</td>
              <td class="text-muted">${f.size_human}</td>
              <td class="text-muted" style="font-size:0.78rem">${formatDate(f.uploaded_at)}</td>
              <td class="file-id">${f.file_id.slice(0, 8)}…</td>
              <td>
                ${onSelect ? `<button class="btn btn-sm btn-primary select-btn" data-id="${f.file_id}">Use</button>` : ''}
                <button class="btn btn-sm btn-danger delete-btn" data-id="${f.file_id}">Delete</button>
              </td>
            </tr>`).join("")}
        </tbody>
      </table>`;

    // Select buttons (download page)
    if (onSelect) {
      $$(".select-btn", container).forEach(btn =>
        btn.addEventListener("click", () => onSelect(btn.dataset.id)));
    }

    // Delete buttons
    $$(".delete-btn", container).forEach(btn =>
      btn.addEventListener("click", async () => {
        if (!confirm("Delete this file permanently?")) return;
        await fetch(`${API}/files/${btn.dataset.id}`, { method: "DELETE" });
        btn.closest("tr").remove();
        if (!$$("tbody tr", container).length) loadFileList(container, onSelect);
      }));

  } catch {
    container.innerHTML = `<div class="alert alert-error">Could not reach the API. Is the backend running?</div>`;
  }
}

function escHtml(s) {
  return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
}

/* ── index page file list ──────────────────────────────────────────── */
function initIndex() {
  const fl = $("#file-list");
  if (fl) loadFileList(fl, null);
}

/* ── router ────────────────────────────────────────────────────────── */
document.addEventListener("DOMContentLoaded", () => {
  const page = document.body.dataset.page;
  if (page === "upload")   initUpload();
  if (page === "download") initDownload();
  if (page === "index")    initIndex();

  // Nav active state
  $$("nav a").forEach(a => {
    if (a.href === location.href) a.classList.add("active");
  });
});