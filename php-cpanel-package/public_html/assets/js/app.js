let pollTimer = null;

async function pollPendingApplications() {
  if (document.hidden) return;
  try {
    const res = await fetch('/applications/status.php', { credentials: 'same-origin' });
    if (!res.ok) return;
    const data = await res.json();
    if (data && Array.isArray(data.updated)) {
      const terminal = data.updated.some((u) => u.updated && (u.status === 'SUCCESS' || u.status === 'FAILED'));
      if (terminal) {
        window.location.reload();
      }
    }
  } catch (e) {
    // Keep polling silent on transient errors
  }
}

function initPhpPhotoCropper() {
  const form = document.getElementById('ll-exam-form');
  const fileInput = document.getElementById('php-custom-photo');
  const modal = document.getElementById('ll-cropper-modal');
  const canvas = document.getElementById('php-crop-canvas');
  const hiddenInput = document.getElementById('cropped_photo_base64');
  const previewWrap = document.getElementById('cropped-preview-wrap');
  const previewImg = document.getElementById('cropped-preview-img');
  const recropBtn = document.getElementById('btn-recrop-photo');
  const zoomRange = document.getElementById('crop-zoom-range');
  const zoomLabel = document.getElementById('crop-zoom-label');
  const rotateBtn = document.getElementById('crop-rotate-btn');
  const applyBtn = document.getElementById('crop-apply-btn');
  const cancelBtn = document.getElementById('crop-cancel-btn');
  const closeBtn = document.getElementById('crop-close-btn');
  const errBox = document.getElementById('crop-error-box');

  if (!form || !fileInput || !modal || !canvas) return;

  const VIEWPORT = 340;
  const maxKb = Number(form.getAttribute('data-max-kb') || '512');
  const ctx = canvas.getContext('2d');
  let img = null;
  let aspect = '3:4';
  let zoom = 1.15;
  let rotation = 0;
  let offsetX = 0;
  let offsetY = 0;
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let origX = 0;
  let origY = 0;

  function ratioVal(a) {
    if (a === '1:1') return 1;
    if (a === '4:3') return 4 / 3;
    return 3 / 4;
  }

  function getCropBox() {
    const r = ratioVal(aspect);
    if (r <= 1) {
      const h = 280;
      const w = Math.round(h * r);
      return { w, h, x: (VIEWPORT - w) / 2, y: (VIEWPORT - h) / 2 };
    }
    const w = 280;
    const h = Math.round(w / r);
    return { w, h, x: (VIEWPORT - w) / 2, y: (VIEWPORT - h) / 2 };
  }

  function clampOffset(off, drawn, box) {
    const maxOff = Math.max(0, (drawn - box) / 2);
    return Math.max(-maxOff, Math.min(maxOff, off));
  }

  function renderCanvas() {
    if (!img || !ctx) return;
    const crop = getCropBox();
    const quarter = rotation % 180 !== 0;
    const natW = quarter ? img.naturalHeight : img.naturalWidth;
    const natH = quarter ? img.naturalWidth : img.naturalHeight;
    const scale = Math.max(crop.w / natW, crop.h / natH) * zoom;
    offsetX = clampOffset(offsetX, natW * scale, crop.w);
    offsetY = clampOffset(offsetY, natH * scale, crop.h);

    ctx.clearRect(0, 0, VIEWPORT, VIEWPORT);
    ctx.fillStyle = '#070D1A';
    ctx.fillRect(0, 0, VIEWPORT, VIEWPORT);

    ctx.save();
    ctx.translate(VIEWPORT / 2 + offsetX, VIEWPORT / 2 + offsetY);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.drawImage(
      img,
      (-img.naturalWidth * scale) / 2,
      (-img.naturalHeight * scale) / 2,
      img.naturalWidth * scale,
      img.naturalHeight * scale
    );
    ctx.restore();

    ctx.fillStyle = 'rgba(7, 13, 26, 0.65)';
    ctx.fillRect(0, 0, VIEWPORT, crop.y);
    ctx.fillRect(0, crop.y + crop.h, VIEWPORT, VIEWPORT - (crop.y + crop.h));
    ctx.fillRect(0, crop.y, crop.x, crop.h);
    ctx.fillRect(crop.x + crop.w, crop.y, VIEWPORT - (crop.x + crop.w), crop.h);

    ctx.strokeStyle = '#60A5FA';
    ctx.lineWidth = 2;
    ctx.strokeRect(crop.x, crop.y, crop.w, crop.h);
  }

  function openModal() {
    errBox.classList.add('hidden');
    modal.classList.remove('hidden');
    renderCanvas();
  }

  function closeModal() {
    modal.classList.add('hidden');
    if (!hiddenInput.value) {
      fileInput.value = '';
    }
  }

  fileInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const nextImg = new Image();
      nextImg.onload = () => {
        img = nextImg;
        zoom = 1.15;
        rotation = 0;
        offsetX = 0;
        offsetY = 0;
        zoomRange.value = '1.15';
        zoomLabel.textContent = '1.2x';
        recropBtn.classList.remove('hidden');
        openModal();
      };
      nextImg.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });

  recropBtn.addEventListener('click', () => {
    if (img) openModal();
  });

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    dragging = true;
    startX = e.clientX;
    startY = e.clientY;
    origX = offsetX;
    origY = offsetY;
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    offsetX = origX + (e.clientX - startX);
    offsetY = origY + (e.clientY - startY);
    renderCanvas();
  });

  canvas.addEventListener('pointerup', () => { dragging = false; });
  canvas.addEventListener('pointercancel', () => { dragging = false; });

  zoomRange.addEventListener('input', () => {
    zoom = Number(zoomRange.value);
    zoomLabel.textContent = zoom.toFixed(1) + 'x';
    renderCanvas();
  });

  rotateBtn.addEventListener('click', () => {
    rotation = (rotation + 90) % 360;
    renderCanvas();
  });

  document.querySelectorAll('.crop-aspect-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      aspect = btn.getAttribute('data-crop-aspect') || '3:4';
      offsetX = 0;
      offsetY = 0;
      document.querySelectorAll('.crop-aspect-btn').forEach((b) => {
        b.classList.remove('bg-blue-600', 'text-white');
        b.classList.add('text-slate-400');
      });
      btn.classList.add('bg-blue-600', 'text-white');
      btn.classList.remove('text-slate-400');
      renderCanvas();
    });
  });

  cancelBtn.addEventListener('click', closeModal);
  closeBtn.addEventListener('click', closeModal);

  applyBtn.addEventListener('click', () => {
    if (!img) return;
    const crop = getCropBox();
    const outW = 480;
    const outH = Math.round(480 / ratioVal(aspect));
    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) return;

    const quarter = rotation % 180 !== 0;
    const natW = quarter ? img.naturalHeight : img.naturalWidth;
    const natH = quarter ? img.naturalWidth : img.naturalHeight;
    const previewScale = Math.max(crop.w / natW, crop.h / natH) * zoom;
    const ratioToOut = outW / crop.w;

    outCtx.fillStyle = '#FFFFFF';
    outCtx.fillRect(0, 0, outW, outH);
    outCtx.save();
    outCtx.translate(outW / 2 + offsetX * ratioToOut, outH / 2 + offsetY * ratioToOut);
    outCtx.rotate((rotation * Math.PI) / 180);
    const outScale = previewScale * ratioToOut;
    outCtx.drawImage(
      img,
      (-img.naturalWidth * outScale) / 2,
      (-img.naturalHeight * outScale) / 2,
      img.naturalWidth * outScale,
      img.naturalHeight * outScale
    );
    outCtx.restore();

    const maxBytes = maxKb * 1024;
    let exported = '';
    for (const q of [0.92, 0.82, 0.72, 0.6, 0.48]) {
      const cand = outCanvas.toDataURL('image/jpeg', q);
      const b64 = cand.split(',')[1] || '';
      const bytes = Math.ceil((b64.length * 3) / 4);
      exported = cand;
      if (bytes <= maxBytes) break;
    }

    const finalB64 = exported.split(',')[1] || '';
    if (Math.ceil((finalB64.length * 3) / 4) > maxBytes) {
      errBox.textContent = `Cropped photo exceeds ${maxKb} KB limit. Please choose a smaller image.`;
      errBox.classList.remove('hidden');
      return;
    }

    hiddenInput.value = exported;
    fileInput.required = false;
    fileInput.value = '';
    previewImg.src = exported;
    previewWrap.classList.remove('hidden');
    modal.classList.add('hidden');
  });

  form.addEventListener('submit', (e) => {
    if (!hiddenInput.value) {
      e.preventDefault();
      if (img) {
        openModal();
      } else {
        fileInput.focus();
      }
    }
  });
}

let activePhpResultId = null;

function closePhpResultModal() {
  const modal = document.getElementById('php-result-modal');
  if (modal) modal.classList.add('hidden');
  activePhpResultId = null;
}

async function openPhpResultModal(appId) {
  const modal = document.getElementById('php-result-modal');
  const titleEl = document.getElementById('php-res-title');
  const subEl = document.getElementById('php-res-sub');
  const summaryEl = document.getElementById('php-res-summary');
  const fieldsEl = document.getElementById('php-res-fields');
  const shotWrap = document.getElementById('php-res-screenshot-wrap');
  const imgEl = document.getElementById('php-res-img');
  const imgErrEl = document.getElementById('php-res-img-err');
  const dlLink = document.getElementById('php-res-download');
  const refreshBtn = document.getElementById('php-res-refresh');

  if (!modal) return;
  activePhpResultId = appId;
  modal.classList.remove('hidden');
  summaryEl.textContent = 'Fetching live result from CSC1.TOP API...';
  fieldsEl.innerHTML = '';
  shotWrap.classList.add('hidden');
  imgEl.classList.add('hidden');
  imgErrEl.classList.add('hidden');

  if (refreshBtn) {
    refreshBtn.onclick = () => openPhpResultModal(appId);
  }

  try {
    const res = await fetch(`/applications/result.php?id=${encodeURIComponent(appId)}`, { credentials: 'same-origin' });
    const data = await res.json();
    if (!res.ok || !data.application) {
      summaryEl.textContent = data.error || 'Unable to load API result.';
      return;
    }
    const app = data.application;
    titleEl.textContent = `API Result · ${app.application_number}`;
    subEl.textContent = `${app.internal_order_id} · Provider ID: ${app.provider_order_id || 'N/A'} · Status: ${app.status}`;
    summaryEl.textContent =
      app.result_summary || app.failure_reason || app.provider_raw_status || 'Completed';

    const fields = app.result_fields || {};
    const entries = Object.entries(fields);
    if (entries.length === 0) {
      fieldsEl.innerHTML = '<div class="p-3 text-slate-400">No extra result fields returned by provider yet.</div>';
    } else {
      fieldsEl.innerHTML = '';
      entries.forEach(([k, v]) => {
        const row = document.createElement('div');
        row.className = 'px-3.5 py-2 flex items-start justify-between gap-4';
        const kSpan = document.createElement('span');
        kSpan.className = 'font-mono text-slate-400';
        kSpan.textContent = k;
        const vSpan = document.createElement('span');
        vSpan.className = 'font-mono text-slate-100 text-right break-all';
        vSpan.textContent = String(v);
        row.appendChild(kSpan);
        row.appendChild(vSpan);
        fieldsEl.appendChild(row);
      });
    }

    if (app.screenshot_url) {
      shotWrap.classList.remove('hidden');
      dlLink.href = `${app.screenshot_url}&download=1`;
      imgEl.onload = () => {
        imgEl.classList.remove('hidden');
        imgErrEl.classList.add('hidden');
      };
      imgEl.onerror = () => {
        imgEl.classList.add('hidden');
        imgErrEl.textContent = 'Screenshot is not attached or not yet available from provider.';
        imgErrEl.classList.remove('hidden');
      };
      imgEl.src = `${app.screenshot_url}&t=${Date.now()}`;
    }
  } catch (err) {
    summaryEl.textContent = 'Network error while fetching result from API.';
  }
}

document.addEventListener('DOMContentLoaded', () => {
  initPhpPhotoCropper();
  if (window.location.pathname.includes('/applications/')) {
    pollPendingApplications();
    pollTimer = setInterval(pollPendingApplications, 12000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) pollPendingApplications();
    });
  }
});
