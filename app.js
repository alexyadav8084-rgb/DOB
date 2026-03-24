/**
 * Birth Certificate PDF Editor — app.js
 * ─────────────────────────────────────────────────────────────────
 * Tech: PDF.js (render) + pdf-lib (edit/rewrite) + Flatpickr (dates)
 * All processing is client-side. No data leaves the browser.
 * ─────────────────────────────────────────────────────────────────
 */

'use strict';

/* ══════════════════════════════════════════════════════════════════
   0. GLOBALS & STATE
══════════════════════════════════════════════════════════════════ */

// Configure PDF.js worker
pdfjsLib.GlobalWorkerOptions.workerSrc =
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

const state = {
  pdfDoc: null,          // pdf-lib PDFDocument (for editing)
  pdfJsDoc: null,        // PDF.js document (for rendering)
  currentPage: 1,
  totalPages: 0,
  zoom: 1.0,
  originalBytes: null,   // Uint8Array of original PDF
  savedEdits: {},        // persisted form values
};

/* ══════════════════════════════════════════════════════════════════
   1. DOM REFERENCES
══════════════════════════════════════════════════════════════════ */

const $ = id => document.getElementById(id);

const els = {
  // Sections
  uploadSection:    $('uploadSection'),
  editorSection:    $('editorSection'),

  // Upload
  dropZone:         $('dropZone'),
  pdfFileInput:     $('pdfFileInput'),
  browseBtn:        $('browseBtn'),

  // Theme
  themeToggle:      $('themeToggle'),
  iconMoon:         $('iconMoon'),
  iconSun:          $('iconSun'),

  // Sidebar
  sidebar:          $('sidebar'),
  openSidebar:      $('openSidebar'),
  closeSidebar:     $('closeSidebar'),

  // Toolbar
  pdfNameLabel:     $('pdfNameLabel'),
  prevPage:         $('prevPage'),
  nextPage:         $('nextPage'),
  currentPage:      $('currentPage'),
  totalPages:       $('totalPages'),
  zoomIn:           $('zoomIn'),
  zoomOut:          $('zoomOut'),
  zoomLabel:        $('zoomLabel'),
  fitWidth:         $('fitWidth'),

  // Canvas
  pdfCanvas:        $('pdfCanvas'),
  pdfPageWrap:      $('pdfPageWrap'),
  pdfCanvasContainer: $('pdfCanvasContainer'),
  pdfLoader:        $('pdfLoader'),

  // Actions
  autoFillBtn:      $('autoFillBtn'),
  clearAllBtn:      $('clearAllBtn'),
  saveEditsBtn:     $('saveEditsBtn'),
  uploadNewBtn:     $('uploadNewBtn'),

  // Form fields
  f_name:           $('f_name'),
  f_sex:            $('f_sex'),
  f_aadhar:         $('f_aadhar'),
  f_dob:            $('f_dob'),
  f_mother_name:    $('f_mother_name'),
  f_mother_aadhar:  $('f_mother_aadhar'),
  f_father_name:    $('f_father_name'),
  f_father_aadhar:  $('f_father_aadhar'),
  f_birth_address:  $('f_birth_address'),
  f_permanent_address: $('f_permanent_address'),
  f_reg_date:       $('f_reg_date'),

  // Hints
  aadhar_hint:      $('aadhar_hint'),
  mother_aadhar_hint: $('mother_aadhar_hint'),
  father_aadhar_hint: $('father_aadhar_hint'),

  // Toast / Modal
  toastContainer:   $('toastContainer'),
  successModal:     $('successModal'),
  modalClose:       $('modalClose'),
};

/* ══════════════════════════════════════════════════════════════════
   2. THEME TOGGLE
══════════════════════════════════════════════════════════════════ */

(function initTheme() {
  const saved = localStorage.getItem('bcTheme') || 'dark';
  applyTheme(saved);
})();

function applyTheme(t) {
  document.documentElement.setAttribute('data-theme', t);
  els.iconMoon.style.display = t === 'dark' ? 'block' : 'none';
  els.iconSun.style.display  = t === 'light' ? 'block' : 'none';
  localStorage.setItem('bcTheme', t);
}

els.themeToggle.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme');
  applyTheme(current === 'dark' ? 'light' : 'dark');
});

/* ══════════════════════════════════════════════════════════════════
   3. DRAG & DROP + FILE INPUT
══════════════════════════════════════════════════════════════════ */

// Click on drop zone or browse button → open file picker
els.dropZone.addEventListener('click', e => {
  if (e.target === els.browseBtn || els.browseBtn.contains(e.target)) {
    els.pdfFileInput.click();
  } else {
    els.pdfFileInput.click();
  }
});
els.browseBtn.addEventListener('click', e => {
  e.stopPropagation();
  els.pdfFileInput.click();
});

// Keyboard support on drop zone
els.dropZone.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') els.pdfFileInput.click();
});

// Drag events
els.dropZone.addEventListener('dragover', e => {
  e.preventDefault();
  els.dropZone.classList.add('drag-over');
});
['dragleave', 'dragend'].forEach(ev =>
  els.dropZone.addEventListener(ev, () => els.dropZone.classList.remove('drag-over'))
);
els.dropZone.addEventListener('drop', e => {
  e.preventDefault();
  els.dropZone.classList.remove('drag-over');
  const file = e.dataTransfer.files[0];
  if (file && file.type === 'application/pdf') {
    handleFileLoad(file);
  } else {
    showToast('Please drop a valid PDF file.', 'error');
  }
});

// File input change
els.pdfFileInput.addEventListener('change', () => {
  const file = els.pdfFileInput.files[0];
  if (file) handleFileLoad(file);
});

// Upload new
els.uploadNewBtn.addEventListener('click', () => {
  resetEditor();
});

/**
 * Reads the selected file, initialises both pdf-lib and PDF.js
 */
async function handleFileLoad(file) {
  try {
    showLoader(true);
    const arrayBuffer = await file.arrayBuffer();
    state.originalBytes = new Uint8Array(arrayBuffer);

    // Load with pdf-lib for editing
    state.pdfDoc = await PDFLib.PDFDocument.load(state.originalBytes, {
      ignoreEncryption: true,
    });

    // Load with PDF.js for rendering
    state.pdfJsDoc = await pdfjsLib.getDocument({ data: state.originalBytes }).promise;

    state.totalPages = state.pdfJsDoc.numPages;
    state.currentPage = 1;

    // Update UI
    els.pdfNameLabel.textContent = file.name;
    els.totalPages.textContent   = state.totalPages;
    els.uploadSection.style.display = 'none';
    els.editorSection.style.display = 'flex';

    await renderPage(state.currentPage);
    showLoader(false);
    showToast(`"${file.name}" loaded — ${state.totalPages} page(s)`, 'success');
  } catch (err) {
    showLoader(false);
    console.error('PDF load error:', err);
    showToast('Could not load PDF. Please try another file.', 'error');
  }
}

function resetEditor() {
  state.pdfDoc = null;
  state.pdfJsDoc = null;
  state.originalBytes = null;
  state.currentPage = 1;
  state.totalPages = 0;
  state.zoom = 1.0;
  state.savedEdits = {};
  els.editorSection.style.display = 'none';
  els.uploadSection.style.display = 'flex';
  els.pdfFileInput.value = '';
  clearFormFields();
}

/* ══════════════════════════════════════════════════════════════════
   4. PDF.JS RENDERING
══════════════════════════════════════════════════════════════════ */

async function renderPage(pageNum) {
  if (!state.pdfJsDoc) return;
  showLoader(true);

  try {
    const page = await state.pdfJsDoc.getPage(pageNum);
    const viewport = page.getViewport({ scale: state.zoom });

    const ctx = els.pdfCanvas.getContext('2d');
    els.pdfCanvas.width  = viewport.width;
    els.pdfCanvas.height = viewport.height;

    await page.render({ canvasContext: ctx, viewport }).promise;

    els.currentPage.textContent = pageNum;
    updateZoomLabel();
  } catch (err) {
    console.error('Render error:', err);
    showToast('Error rendering PDF page.', 'error');
  } finally {
    showLoader(false);
  }
}

/* ══════════════════════════════════════════════════════════════════
   5. PAGINATION
══════════════════════════════════════════════════════════════════ */

els.prevPage.addEventListener('click', async () => {
  if (state.currentPage > 1) {
    state.currentPage--;
    await renderPage(state.currentPage);
  }
});

els.nextPage.addEventListener('click', async () => {
  if (state.currentPage < state.totalPages) {
    state.currentPage++;
    await renderPage(state.currentPage);
  }
});

/* ══════════════════════════════════════════════════════════════════
   6. ZOOM CONTROLS
══════════════════════════════════════════════════════════════════ */

els.zoomIn.addEventListener('click', async () => {
  if (state.zoom < 3.0) {
    state.zoom = Math.min(3.0, state.zoom + 0.25);
    await renderPage(state.currentPage);
  }
});

els.zoomOut.addEventListener('click', async () => {
  if (state.zoom > 0.25) {
    state.zoom = Math.max(0.25, state.zoom - 0.25);
    await renderPage(state.currentPage);
  }
});

// Fit to container width
els.fitWidth.addEventListener('click', async () => {
  if (!state.pdfJsDoc) return;
  const page = await state.pdfJsDoc.getPage(state.currentPage);
  const rawVP = page.getViewport({ scale: 1 });
  const containerW = els.pdfCanvasContainer.clientWidth - 48;
  state.zoom = containerW / rawVP.width;
  await renderPage(state.currentPage);
});

// Pinch-to-zoom on touch devices
let lastPinchDist = 0;
els.pdfCanvasContainer.addEventListener('touchmove', async e => {
  if (e.touches.length === 2) {
    e.preventDefault();
    const dx = e.touches[0].clientX - e.touches[1].clientX;
    const dy = e.touches[0].clientY - e.touches[1].clientY;
    const dist = Math.hypot(dx, dy);
    if (lastPinchDist) {
      const delta = dist - lastPinchDist;
      if (Math.abs(delta) > 3) {
        state.zoom = Math.max(0.25, Math.min(3, state.zoom + delta * 0.005));
        await renderPage(state.currentPage);
      }
    }
    lastPinchDist = dist;
  }
}, { passive: false });
els.pdfCanvasContainer.addEventListener('touchend', () => { lastPinchDist = 0; });

function updateZoomLabel() {
  els.zoomLabel.textContent = Math.round(state.zoom * 100) + '%';
}

/* ══════════════════════════════════════════════════════════════════
   7. SIDEBAR TOGGLE (MOBILE)
══════════════════════════════════════════════════════════════════ */

// Create backdrop element
const backdrop = document.createElement('div');
backdrop.className = 'sidebar-backdrop';
document.body.appendChild(backdrop);

function openSidebar() {
  els.sidebar.classList.add('open');
  backdrop.classList.add('visible');
}
function closeSidebar() {
  els.sidebar.classList.remove('open');
  backdrop.classList.remove('visible');
}

els.openSidebar.addEventListener('click', openSidebar);
els.closeSidebar.addEventListener('click', closeSidebar);
backdrop.addEventListener('click', closeSidebar);

/* ══════════════════════════════════════════════════════════════════
   8. DATE PICKERS (Flatpickr)
══════════════════════════════════════════════════════════════════ */

const datePickerConfig = {
  dateFormat: 'd/m/Y',
  allowInput: true,
  disableMobile: false,
  theme: 'material_blue',
};

flatpickr('#f_dob',      datePickerConfig);
flatpickr('#f_reg_date', datePickerConfig);

/* ══════════════════════════════════════════════════════════════════
   9. AADHAAR VALIDATION
══════════════════════════════════════════════════════════════════ */

/**
 * Validate a 12-digit Aadhaar number.
 * Verhoeff checksum algorithm for production — here we use a simpler
 * 12-digit-only check (sufficient for this use case).
 */
function validateAadhaar(val) {
  return /^\d{12}$/.test(val.trim());
}

function setupAadhaarField(inputEl, hintEl) {
  inputEl.addEventListener('input', () => {
    // Allow only digits
    inputEl.value = inputEl.value.replace(/\D/g, '').slice(0, 12);

    const val = inputEl.value;
    if (val.length === 0) {
      hintEl.textContent = '';
      hintEl.className = 'field-hint';
      inputEl.classList.remove('error');
    } else if (val.length < 12) {
      hintEl.textContent = `${12 - val.length} more digit(s) needed`;
      hintEl.className = 'field-hint';
      inputEl.classList.remove('error');
    } else if (validateAadhaar(val)) {
      hintEl.textContent = '✓ Valid Aadhaar number';
      hintEl.className = 'field-hint ok';
      inputEl.classList.remove('error');
    } else {
      hintEl.textContent = '✗ Must be exactly 12 digits';
      hintEl.className = 'field-hint err';
      inputEl.classList.add('error');
    }
  });
}

setupAadhaarField(els.f_aadhar,         els.aadhar_hint);
setupAadhaarField(els.f_mother_aadhar,  els.mother_aadhar_hint);
setupAadhaarField(els.f_father_aadhar,  els.father_aadhar_hint);

/* ══════════════════════════════════════════════════════════════════
   10. AUTO-FILL SAMPLE DATA
══════════════════════════════════════════════════════════════════ */

els.autoFillBtn.addEventListener('click', () => {
  const sample = {
    f_name:             'RAHUL KUMAR SHARMA',
    f_sex:              'MALE',
    f_aadhar:           '987654321012',
    f_dob:              '15/03/2010',
    f_mother_name:      'SUNITA SHARMA',
    f_mother_aadhar:    '123456789012',
    f_father_name:      'RAJESH KUMAR SHARMA',
    f_father_aadhar:    '456789012345',
    f_birth_address:    '42, Gandhi Nagar, Sector 5\nNew Delhi - 110001',
    f_permanent_address:'42, Gandhi Nagar, Sector 5\nNew Delhi - 110001',
    f_reg_date:         '20/03/2010',
  };

  for (const [id, value] of Object.entries(sample)) {
    const el = $(id);
    if (!el) continue;
    // For flatpickr inputs, use the _flatpickr instance
    if (el._flatpickr) {
      el._flatpickr.setDate(value, true, 'd/m/Y');
    } else {
      el.value = value;
    }
    // Trigger validation for Aadhaar
    el.dispatchEvent(new Event('input'));
  }

  showToast('Sample data filled in!', 'info');
});

/* ══════════════════════════════════════════════════════════════════
   11. CLEAR ALL FIELDS
══════════════════════════════════════════════════════════════════ */

els.clearAllBtn.addEventListener('click', () => {
  clearFormFields();
  showToast('All fields cleared.', 'info');
});

function clearFormFields() {
  const ids = [
    'f_name','f_sex','f_aadhar','f_dob','f_mother_name','f_mother_aadhar',
    'f_father_name','f_father_aadhar','f_birth_address','f_permanent_address','f_reg_date',
  ];
  ids.forEach(id => {
    const el = $(id);
    if (!el) return;
    if (el._flatpickr) {
      el._flatpickr.clear();
    } else {
      el.value = '';
    }
    el.dispatchEvent(new Event('input'));
  });
}

/* ══════════════════════════════════════════════════════════════════
   12. COLLECT FORM VALUES
══════════════════════════════════════════════════════════════════ */

function getFieldValues() {
  return {
    NAME:                   els.f_name.value.trim(),
    SEX:                    els.f_sex.value,
    'AADHAR NO':            els.f_aadhar.value.trim(),
    'DATE OF BIRTH':        els.f_dob.value.trim(),
    'NAME OF MOTHER':       els.f_mother_name.value.trim(),
    "MOTHER'S AADHAAR NO":  els.f_mother_aadhar.value.trim(),
    'NAME OF FATHER':       els.f_father_name.value.trim(),
    "FATHER'S AADHAAR NO":  els.f_father_aadhar.value.trim(),
    'ADDRESS OF PARENTS AT THE TIME OF BIRTH': els.f_birth_address.value.trim(),
    'PERMANENT ADDRESS OF PARENTS':            els.f_permanent_address.value.trim(),
    'DATE OF REGISTRATION': els.f_reg_date.value.trim(),
  };
}

/* ══════════════════════════════════════════════════════════════════
   13. SAVE EDITS & DOWNLOAD PDF
   ─────────────────────────────────────────────────────────────────
   Strategy:
     1. Reload a fresh pdf-lib document from original bytes.
     2. For each page, find text content via PDF.js (to get positions).
     3. Use pdf-lib to draw new text covering original text positions.
     4. Fall back to an appended info page if positions can't be found.
   ─────────────────────────────────────────────────────────────────
══════════════════════════════════════════════════════════════════ */

els.saveEditsBtn.addEventListener('click', async () => {
  if (!state.pdfDoc || !state.pdfJsDoc) {
    showToast('No PDF loaded yet.', 'error');
    return;
  }

  // Validate required fields
  if (!validateForm()) return;

  els.saveEditsBtn.disabled = true;
  els.saveEditsBtn.textContent = 'Processing…';

  try {
    const values = getFieldValues();
    state.savedEdits = { ...values };

    // Re-load fresh copy so we can overlay text
    const editedDoc = await PDFLib.PDFDocument.load(state.originalBytes, {
      ignoreEncryption: true,
    });

    // Embed fonts
    const helveticaBold   = await editedDoc.embedFont(PDFLib.StandardFonts.HelveticaBold);
    const helveticaReg    = await editedDoc.embedFont(PDFLib.StandardFonts.Helvetica);

    // Try to find and replace text per page using PDF.js text positions
    for (let p = 1; p <= state.totalPages; p++) {
      const pdfJsPage = await state.pdfJsDoc.getPage(p);
      const textContent = await pdfJsPage.getTextContent();
      const viewport = pdfJsPage.getViewport({ scale: 1 });

      const editPage = editedDoc.getPage(p - 1);
      const { height: pageH } = editPage.getSize();

      // Build a map of field label → found text items
      const fieldMap = buildFieldPositionMap(textContent.items, viewport, pageH);

      // Draw overlay boxes + new text for matched fields
      for (const [label, newVal] of Object.entries(values)) {
        if (!newVal) continue;
        const match = fieldMap[label];
        if (!match) continue;

        // White rect to cover original text
        editPage.drawRectangle({
          x: match.x - 2,
          y: match.y - 2,
          width:  match.width + 4,
          height: match.height + 4,
          color: PDFLib.rgb(1, 1, 1),
          opacity: 1,
        });

        // Draw new text
        const font      = helveticaReg;
        const fontSize  = Math.max(match.height * 0.85, 8);
        editPage.drawText(newVal, {
          x:        match.x,
          y:        match.y,
          size:     fontSize,
          font,
          color:    PDFLib.rgb(0, 0, 0),
          maxWidth: match.width + 60,
        });
      }
    }

    // Append a summary page with all edited data
    await appendSummaryPage(editedDoc, values, helveticaBold, helveticaReg);

    // Serialise and trigger download
    const pdfBytes = await editedDoc.save();
    downloadBytes(pdfBytes, buildFileName());

    showSuccessModal();
  } catch (err) {
    console.error('Save error:', err);
    showToast('Error generating PDF. Check console for details.', 'error');
  } finally {
    els.saveEditsBtn.disabled = false;
    els.saveEditsBtn.innerHTML = `
      <svg viewBox="0 0 20 20" fill="none" width="16" height="16">
        <path d="M4 14v2a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-2M10 3v9M7 9l3 3 3-3"
          stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
      Save & Download PDF`;
  }
});

/**
 * Builds a map: {FIELD_LABEL → {x, y, width, height}} in pdf-lib coordinates.
 * Searches text items for strings matching known field values after the label.
 */
function buildFieldPositionMap(items, viewport, pageH) {
  const map = {};

  // Known labels to look for in the PDF text stream
  const labelPatterns = {
    'NAME':                   ['NAME', 'Name'],
    'SEX':                    ['SEX', 'Sex', 'GENDER', 'Gender'],
    'AADHAR NO':              ['AADHAR', 'AADHAAR', 'UIDAI'],
    'DATE OF BIRTH':          ['DATE OF BIRTH', 'D.O.B', 'DOB'],
    'NAME OF MOTHER':         ['MOTHER', "Mother's Name", 'NAME OF MOTHER'],
    "MOTHER'S AADHAAR NO":    ["MOTHER'S AADHAAR", "Mother Aadhar"],
    'NAME OF FATHER':         ['FATHER', "Father's Name", 'NAME OF FATHER'],
    "FATHER'S AADHAAR NO":    ["FATHER'S AADHAAR", "Father Aadhar"],
    'ADDRESS OF PARENTS AT THE TIME OF BIRTH': ['ADDRESS', 'BIRTH ADDRESS'],
    'PERMANENT ADDRESS OF PARENTS':            ['PERMANENT ADDRESS', "Permanent Addr"],
    'DATE OF REGISTRATION':   ['DATE OF REGISTRATION', 'REG. DATE', 'REGISTRATION DATE'],
  };

  // Index items by transformed position
  items.forEach((item, idx) => {
    if (!item.str || !item.str.trim()) return;

    for (const [fieldKey, patterns] of Object.entries(labelPatterns)) {
      if (map[fieldKey]) continue; // already found

      const matchedLabel = patterns.some(p =>
        item.str.toUpperCase().includes(p.toUpperCase())
      );
      if (matchedLabel) {
        // Look at the next 3 items for the value
        const valueItem = items[idx + 1] || items[idx + 2] || items[idx + 3];
        if (!valueItem) continue;

        // Convert PDF.js viewport coordinates to pdf-lib coordinates
        // PDF.js: origin top-left; pdf-lib: origin bottom-left
        const [, , , , tx, ty] = valueItem.transform;
        const scale = viewport.scale;
        const xPdfLib = tx;
        const yPdfLib = pageH - ty;

        map[fieldKey] = {
          x:      xPdfLib,
          y:      yPdfLib - valueItem.height,
          width:  valueItem.width  || 150,
          height: valueItem.height ||  10,
          rawItem: valueItem,
        };
      }
    }
  });

  return map;
}

/**
 * Appends a clean, well-formatted summary page of all edited fields.
 */
async function appendSummaryPage(doc, values, boldFont, regFont) {
  const page = doc.addPage([595.28, 841.89]); // A4
  const { width, height } = page.getSize();
  const margin = 48;
  let y = height - margin;

  // Title bar
  page.drawRectangle({
    x: 0, y: height - 80,
    width, height: 80,
    color: PDFLib.rgb(0.239, 0.251, 0.631),
  });

  page.drawText('BIRTH CERTIFICATE — EDITED FIELDS', {
    x: margin, y: height - 52,
    size: 16, font: boldFont,
    color: PDFLib.rgb(1, 1, 1),
  });

  page.drawText(`Generated: ${new Date().toLocaleDateString('en-IN')}`, {
    x: margin, y: height - 70,
    size: 9, font: regFont,
    color: PDFLib.rgb(0.8, 0.8, 1),
  });

  y = height - 100;

  const fieldOrder = [
    ['NAME', 'Name'],
    ['SEX', 'Sex'],
    ['AADHAR NO', 'Aadhaar No.'],
    ['DATE OF BIRTH', 'Date of Birth'],
    ['NAME OF MOTHER', 'Name of Mother'],
    ["MOTHER'S AADHAAR NO", "Mother's Aadhaar No."],
    ['NAME OF FATHER', 'Name of Father'],
    ["FATHER'S AADHAAR NO", "Father's Aadhaar No."],
    ['ADDRESS OF PARENTS AT THE TIME OF BIRTH', 'Address at Birth'],
    ['PERMANENT ADDRESS OF PARENTS', 'Permanent Address'],
    ['DATE OF REGISTRATION', 'Date of Registration'],
  ];

  let rowIndex = 0;
  for (const [key, label] of fieldOrder) {
    const val = values[key];
    if (!val) continue;

    const rowH = 32;
    // Alternating row background
    if (rowIndex % 2 === 0) {
      page.drawRectangle({
        x: margin - 8, y: y - rowH + 8,
        width: width - 2 * margin + 16,
        height: rowH,
        color: PDFLib.rgb(0.95, 0.95, 0.98),
      });
    }

    // Label
    page.drawText(label + ':', {
      x: margin, y: y - 8,
      size: 9, font: boldFont,
      color: PDFLib.rgb(0.3, 0.3, 0.4),
    });

    // Value — wrap long text
    const lines = wrapText(val, 80);
    lines.forEach((line, li) => {
      page.drawText(line, {
        x: 220, y: y - 8 - li * 12,
        size: 10, font: regFont,
        color: PDFLib.rgb(0.05, 0.05, 0.15),
      });
    });

    y -= Math.max(rowH, 12 * lines.length + 12);
    rowIndex++;

    if (y < margin + 40) break; // Safety
  }

  // Footer
  page.drawLine({
    start: { x: margin, y: margin + 20 },
    end:   { x: width - margin, y: margin + 20 },
    thickness: 0.5,
    color: PDFLib.rgb(0.7, 0.7, 0.8),
  });
  page.drawText('This page was generated by Birth Certificate Editor — all edits applied above.', {
    x: margin, y: margin + 6,
    size: 8, font: regFont,
    color: PDFLib.rgb(0.5, 0.5, 0.6),
  });
}

/** Simple word-wrap helper */
function wrapText(text, maxChars) {
  const words = text.split(/\s+/);
  const lines = [];
  let current = '';
  for (const word of words) {
    if ((current + ' ' + word).length > maxChars && current) {
      lines.push(current.trim());
      current = word;
    } else {
      current += (current ? ' ' : '') + word;
    }
  }
  if (current) lines.push(current.trim());
  return lines;
}

/* ══════════════════════════════════════════════════════════════════
   14. FORM VALIDATION
══════════════════════════════════════════════════════════════════ */

function validateForm() {
  let valid = true;
  const aadhaarFields = [
    { el: els.f_aadhar,        hint: els.aadhar_hint },
    { el: els.f_mother_aadhar, hint: els.mother_aadhar_hint },
    { el: els.f_father_aadhar, hint: els.father_aadhar_hint },
  ];

  // Name required
  if (!els.f_name.value.trim()) {
    els.f_name.classList.add('error');
    els.f_name.focus();
    showToast('Please enter the Name field.', 'error');
    valid = false;
  } else {
    els.f_name.classList.remove('error');
  }

  // Aadhaar validation (only if filled)
  aadhaarFields.forEach(({ el, hint }) => {
    const val = el.value.trim();
    if (val && !validateAadhaar(val)) {
      el.classList.add('error');
      hint.textContent = '✗ Aadhaar must be exactly 12 digits';
      hint.className   = 'field-hint err';
      valid = false;
    }
  });

  if (!valid) {
    showToast('Please fix validation errors before downloading.', 'error');
  }
  return valid;
}

/* ══════════════════════════════════════════════════════════════════
   15. DOWNLOAD HELPER
══════════════════════════════════════════════════════════════════ */

function downloadBytes(bytes, filename) {
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url  = URL.createObjectURL(blob);
  const a    = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function buildFileName() {
  const name = (els.f_name.value || 'birth_certificate')
    .trim()
    .replace(/\s+/g, '_')
    .toLowerCase()
    .slice(0, 40);
  const date = new Date().toISOString().slice(0, 10);
  return `birth_cert_${name}_${date}.pdf`;
}

/* ══════════════════════════════════════════════════════════════════
   16. LOADER UTILITY
══════════════════════════════════════════════════════════════════ */

function showLoader(visible) {
  els.pdfLoader.style.display = visible ? 'flex' : 'none';
}

/* ══════════════════════════════════════════════════════════════════
   17. TOAST NOTIFICATIONS
══════════════════════════════════════════════════════════════════ */

const ICONS = {
  success: `<svg viewBox="0 0 20 20" fill="none" width="18" height="18" class="toast-icon"><path d="M16 6 8 14l-4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  error:   `<svg viewBox="0 0 20 20" fill="none" width="18" height="18" class="toast-icon"><path d="M10 6v5M10 14v.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="10" cy="10" r="8" stroke="currentColor" stroke-width="1.6"/></svg>`,
  info:    `<svg viewBox="0 0 20 20" fill="none" width="18" height="18" class="toast-icon"><path d="M10 9v5M10 6v.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="10" cy="10" r="8" stroke="currentColor" stroke-width="1.6"/></svg>`,
};

function showToast(message, type = 'info', duration = 3500) {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `${ICONS[type] || ''}<span>${message}</span>`;
  els.toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('fadeout');
    toast.addEventListener('animationend', () => toast.remove());
  }, duration);
}

/* ══════════════════════════════════════════════════════════════════
   18. SUCCESS MODAL
══════════════════════════════════════════════════════════════════ */

function showSuccessModal() {
  els.successModal.style.display = 'flex';
}

els.modalClose.addEventListener('click', () => {
  els.successModal.style.display = 'none';
});

els.successModal.addEventListener('click', e => {
  if (e.target === els.successModal) els.successModal.style.display = 'none';
});

/* ══════════════════════════════════════════════════════════════════
   19. KEYBOARD SHORTCUTS
══════════════════════════════════════════════════════════════════ */

document.addEventListener('keydown', async e => {
  if (document.activeElement.tagName === 'INPUT' ||
      document.activeElement.tagName === 'TEXTAREA') return;

  if (!state.pdfJsDoc) return;

  if (e.key === 'ArrowLeft'  || e.key === 'ArrowUp')   els.prevPage.click();
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') els.nextPage.click();
  if (e.key === '+'  || e.key === '=') els.zoomIn.click();
  if (e.key === '-')                   els.zoomOut.click();
  if (e.key === '0')                   els.fitWidth.click();
  if ((e.ctrlKey || e.metaKey) && e.key === 's') {
    e.preventDefault();
    els.saveEditsBtn.click();
  }
});

/* ══════════════════════════════════════════════════════════════════
   20. PERSIST EDITS IN sessionStorage (auto-save)
══════════════════════════════════════════════════════════════════ */

const FIELD_IDS = [
  'f_name','f_sex','f_aadhar','f_dob','f_mother_name','f_mother_aadhar',
  'f_father_name','f_father_aadhar','f_birth_address','f_permanent_address','f_reg_date',
];

// Auto-save to sessionStorage on any input change
FIELD_IDS.forEach(id => {
  const el = $(id);
  if (!el) return;
  el.addEventListener('change', persistEdits);
  el.addEventListener('input',  persistEdits);
});

function persistEdits() {
  const data = {};
  FIELD_IDS.forEach(id => { data[id] = $(id)?.value || ''; });
  try { sessionStorage.setItem('bcEditorEdits', JSON.stringify(data)); } catch {}
}

function restoreEdits() {
  try {
    const raw = sessionStorage.getItem('bcEditorEdits');
    if (!raw) return;
    const data = JSON.parse(raw);
    FIELD_IDS.forEach(id => {
      const el = $(id);
      if (!el || !data[id]) return;
      if (el._flatpickr) {
        el._flatpickr.setDate(data[id], true, 'd/m/Y');
      } else {
        el.value = data[id];
        el.dispatchEvent(new Event('input'));
      }
    });
  } catch {}
}

// Restore when editor becomes visible (after file load)
const editorObserver = new MutationObserver(mutations => {
  mutations.forEach(m => {
    if (m.type === 'attributes' && m.attributeName === 'style') {
      if (els.editorSection.style.display !== 'none') {
        restoreEdits();
      }
    }
  });
});
editorObserver.observe(els.editorSection, { attributes: true });

/* ══════════════════════════════════════════════════════════════════
   21. READY
══════════════════════════════════════════════════════════════════ */

console.log('%c🎉 Birth Certificate Editor ready!', 'color:#6366f1;font-weight:bold;font-size:14px');
console.log('Keyboard shortcuts: ←/→ pages | +/- zoom | 0 fit width | Ctrl+S save');
