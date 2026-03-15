// Global State
let imgWidth = 0;
let imgHeight = 0;
let generatedSVG = "";
let traceTimeout = null;
let colorInverted = false;

// Zoom & Pan State
let currentZoom = 1;
const minZoom = 0.1;
const maxZoom = 5;
let isPanning = false;
let startPanX = 0;
let startPanY = 0;
let currentPanX = 0;
let currentPanY = 0;

// Layer Selection State
let selectedLayers = new Set();
let lastSelectedIndex = -1;

// DOM Elements
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d", { willReadFrequently: true });
const dropzone = document.getElementById("dropzone");
const fileInput = document.getElementById("fileInput");
const thresholdSlider = document.getElementById("threshold");
const smoothSlider = document.getElementById("smooth");
const dpiInput = document.getElementById("dpi");

const thresholdVal = document.getElementById("thresholdVal");
const smoothVal = document.getElementById("smoothVal");

const infoBadge = document.getElementById("info");
const originalImagePreview = document.getElementById("originalImagePreview");
const workspace = document.getElementById("workspace");
const workspacePlaceholder = document.getElementById("workspacePlaceholder");
const svgPreviewWrapper = document.getElementById("svgPreviewWrapper");
const svgPreview = document.getElementById("svgPreview");
const svgControls = document.getElementById("svgControls");
const processingLoader = document.getElementById("processingLoader");

const zoomControls = document.getElementById("zoomControls");
const zoomLevelText = document.getElementById("zoomLevel");
const zoomInBtn = document.getElementById("zoomIn");
const zoomOutBtn = document.getElementById("zoomOut");
const zoomResetBtn = document.getElementById("zoomReset");

const downloadBtn = document.getElementById("downloadBtn");
const viewNewTabBtn = document.getElementById("viewNewTab");

// Theme System
const themeToggleBtn = document.getElementById("themeToggle");
const sunIcon = document.querySelector(".sun-icon");
const moonIcon = document.querySelector(".moon-icon");

function initTheme() {
  const savedTheme = localStorage.getItem("theme") || 
                     (window.matchMedia('(prefers-color-scheme: light)').matches ? "light" : "dark");
  setTheme(savedTheme);
}

function setTheme(themeName) {
  document.documentElement.setAttribute("data-theme", themeName);
  localStorage.setItem("theme", themeName);
  if (themeName === "light") {
    sunIcon.style.display = "none";
    moonIcon.style.display = "block";
  } else {
    sunIcon.style.display = "block";
    moonIcon.style.display = "none";
  }
}

themeToggleBtn.addEventListener("click", () => {
  const currentTheme = document.documentElement.getAttribute("data-theme");
  setTheme(currentTheme === "light" ? "dark" : "light");
});

// Initialize Theme on load
initTheme();

// Event Listeners for UI
const tracePreset = document.getElementById("tracePreset");

// Trace Preset Definitions
const TRACE_PRESETS = {
  fast:         { ltres: 2,    qtres: 5,   pathomit: 16, numberofcolors: 2, threshold: 128, smooth: 5  },
  default:      { ltres: 1,    qtres: 2,   pathomit: 8,  numberofcolors: 2, threshold: 128, smooth: 2  },
  detailed:     { ltres: 0.5,  qtres: 0.5, pathomit: 2,  numberofcolors: 2, threshold: 128, smooth: 1  },
  smoothcurves: { ltres: 0.2,  qtres: 0.1, pathomit: 4,  numberofcolors: 2, threshold: 128, smooth: 0  },
};

tracePreset.addEventListener("change", (e) => {
  const preset = TRACE_PRESETS[e.target.value];
  if (!preset) return; // "custom" selected — leave sliders as-is
  
  thresholdSlider.value = preset.threshold;
  thresholdVal.textContent = preset.threshold;
  smoothSlider.value = preset.smooth;
  smoothVal.textContent = preset.smooth;
  debouncedTrace();
});

thresholdSlider.addEventListener("input", (e) => {
  thresholdVal.textContent = e.target.value;
  if (tracePreset.value !== "custom") tracePreset.value = "custom";
  debouncedTrace();
});

smoothSlider.addEventListener("input", (e) => {
  smoothVal.textContent = e.target.value;
  if (tracePreset.value !== "custom") tracePreset.value = "custom";
  debouncedTrace();
});

dpiInput.addEventListener("input", () => {
    updateInfo();
    debouncedTrace();
});

// Drag and Drop behavior
dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropzone.classList.add("dragover");
});

dropzone.addEventListener("dragleave", () => {
  dropzone.classList.remove("dragover");
});

dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropzone.classList.remove("dragover");
  
  const file = e.dataTransfer.files[0];
  if(file && file.type.startsWith('image/')) {
    handleFile(file);
  }
});

fileInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if(file) {
    handleFile(file);
  }
});

// Update SVG button
const updateSvgBtn = document.getElementById("updateSvgBtn");
if (updateSvgBtn) {
  updateSvgBtn.onclick = () => {
    if (imgWidth > 0 && imgHeight > 0) traceImage();
  };
}

// File Handling
function handleFile(file) {
  dropzone.classList.remove("empty");
  originalImagePreview.style.display = "block";
  workspacePlaceholder.style.display = "none";
  svgPreviewWrapper.style.display = "block";
  workspace.classList.remove("empty-workspace");
  zoomControls.style.display = "flex";
  if (updateSvgBtn) updateSvgBtn.disabled = false;
  
  const browseBtn = document.getElementById("browseBtn");
  if (browseBtn) {
    browseBtn.textContent = "Change Image";
    browseBtn.classList.add("compact-btn");
  }
  
  const fileNameDisplay = document.getElementById("fileNameDisplay");
  if (fileNameDisplay && file) {
    fileNameDisplay.textContent = file.name;
  }
  
  const reader = new FileReader();
  reader.onload = (evt) => {
    const img = new Image();
    img.onload = () => {
      imgWidth = img.width;
      imgHeight = img.height;
      canvas.width = imgWidth;
      canvas.height = imgHeight;
      ctx.drawImage(img, 0, 0);
      detectDPI(file);
      traceImage();
    };
    img.src = evt.target.result;
  };
  reader.readAsDataURL(file);
}

function updateInfo() {
  if (imgWidth === 0) return;
  const dpi = parseInt(dpiInput.value) || 72;
  const widthMm = ((imgWidth / dpi) * 25.4).toFixed(2);
  const heightMm = ((imgHeight / dpi) * 25.4).toFixed(2);
  infoBadge.innerHTML = `Size: ${imgWidth} × ${imgHeight} px<br>Real: ${widthMm} × ${heightMm} mm @ ${dpi} DPI`;
}

function detectDPI(file) {
  const reader = new FileReader();
  reader.onload = function(e) {
    const view = new DataView(e.target.result);
    let dpi = 72;
    let found = false;
    for(let i=0; i < view.byteLength - 13; i++) {
      if(view.getUint8(i) === 112 && view.getUint8(i+1) === 72 && view.getUint8(i+2) === 89 && view.getUint8(i+3) === 115) {
        const xppm = view.getUint32(i + 4, false);
        const unit = view.getUint8(i + 12);
        if(unit === 1) {
          dpi = Math.round(xppm * 0.0254);
          found = true;
        }
      }
    }
    dpiInput.value = dpi;
    updateInfo();
    traceImage();
  };
  reader.readAsArrayBuffer(file);
}

function debouncedTrace() {
  clearTimeout(traceTimeout);
  traceTimeout = setTimeout(traceImage, 300);
}

function setProcessing(state) {
  if(state) {
    processingLoader.style.display = "block";
    downloadBtn.disabled = true;
    viewNewTabBtn.disabled = true;
  } else {
    processingLoader.style.display = "none";
    downloadBtn.disabled = false;
    viewNewTabBtn.disabled = false;
  }
}

function traceImage() {
  if (imgWidth === 0 || imgHeight === 0) return;
  
  setProcessing(true);

  setTimeout(() => {
    try {
      const imageData = ctx.getImageData(0, 0, imgWidth, imgHeight);
      const data = imageData.data;
      const threshold = parseInt(thresholdSlider.value);

      for(let i = 0; i < data.length; i += 4) {
        const gray = (data[i] + data[i+1] + data[i+2]) / 3;
        const val = gray > threshold ? 255 : 0;
        data[i] = data[i+1] = data[i+2] = val;
        data[i+3] = 255;
      }
      ctx.putImageData(imageData, 0, 0);

      const canvasDataUrl = canvas.toDataURL("image/png");
      
      // Build options from preset or custom sliders
      const presetKey = tracePreset.value;
      const preset = TRACE_PRESETS[presetKey];
      
      const options = preset ? {
        ltres: preset.ltres,
        qtres: preset.qtres,
        pathomit: preset.pathomit,
        numberofcolors: preset.numberofcolors
      } : {
        ltres: 1,
        qtres: parseInt(smoothSlider.value),
        pathomit: 8,
        numberofcolors: 2
      };
      
      ImageTracer.imageToSVG(
        canvasDataUrl,
        function(svg) {
          if(!svg) {
            svgPreview.innerHTML = "<p style='color:var(--danger);'>Error: No SVG generated</p>";
            setProcessing(false);
            return;
          }

          const parser = new DOMParser();
          const doc = parser.parseFromString(svg, "image/svg+xml");
          const svgEl = doc.querySelector("svg");

          if(svgEl) {
            const dpi = parseInt(dpiInput.value) || 72;
            const physicalWidth = (imgWidth / dpi) * 25.4;
            const physicalHeight = (imgHeight / dpi) * 25.4;

            svgEl.setAttribute("width", "100%");
            svgEl.setAttribute("height", "100%");
            svgEl.setAttribute("viewBox", `0 0 ${imgWidth} ${imgHeight}`);
            // Remove absolute physical styles inside the preview so it zooms properly
            svgEl.style.width = "100%";
            svgEl.style.height = "100%";

            generatedSVG = svgEl.outerHTML; // Base output still scalable
            svgPreview.innerHTML = "";
            svgPreview.appendChild(svgEl);
            svgControls.style.display = "block";
            
            initSVGControls();

            // Store actual dimensions for download
            svgEl.setAttribute("width", physicalWidth + "mm");
            svgEl.setAttribute("height", physicalHeight + "mm");
            generatedSVG = svgEl.outerHTML; 

          } else {
            svgPreview.innerHTML = "<p style='color:var(--danger);'>Error: Failed to parse SVG</p>";
          }
          setProcessing(false);
        },
        options
      );
    } catch(e) {
      console.error(e);
      svgPreview.innerHTML = `<p style='color:var(--danger);'>Error: ${e.message}</p>`;
      setProcessing(false);
    }
  }, 50);
}

// Zoom & Pan Implementation
function updateTransform() {
    svgPreview.style.transform = `translate(${currentPanX}px, ${currentPanY}px) scale(${currentZoom})`;
    zoomLevelText.textContent = `${Math.round(currentZoom * 100)}%`;
}

zoomInBtn.onclick = () => {
    currentZoom = Math.min(maxZoom, currentZoom + 0.2);
    updateTransform();
};

zoomOutBtn.onclick = () => {
    currentZoom = Math.max(minZoom, currentZoom - 0.2);
    updateTransform();
};

zoomResetBtn.onclick = () => {
    currentZoom = 1;
    currentPanX = 0;
    currentPanY = 0;
    updateTransform();
};

svgPreviewWrapper.addEventListener('wheel', (e) => {
    e.preventDefault();
    const zoomAmount = e.deltaY * -0.001;
    currentZoom = Math.min(Math.max(minZoom, currentZoom + zoomAmount), maxZoom);
    updateTransform();
});

svgPreviewWrapper.addEventListener('mousedown', (e) => {
    isPanning = true;
    startPanX = e.clientX - currentPanX;
    startPanY = e.clientY - currentPanY;
});

window.addEventListener('mousemove', (e) => {
    if (!isPanning) return;
    currentPanX = e.clientX - startPanX;
    currentPanY = e.clientY - startPanY;
    updateTransform();
});

window.addEventListener('mouseup', (e) => {
    isPanning = false;
});


// --- Canvas Hover & Click Selection ---
let currentHoverEl = null;

svgPreviewWrapper.addEventListener('mousemove', (e) => {
  if (isPanning) return;
  const svgElement = document.querySelector("#svgPreview svg");
  if (!svgElement) return;
  
  // Remove previous highlight
  if (currentHoverEl) {
    currentHoverEl.classList.remove('hover-highlight');
    currentHoverEl = null;
  }
  
  const target = e.target;
  if (target && (target.tagName === 'path' || target.tagName === 'g') && svgElement.contains(target)) {
    let highlightEl = target;
    // Walk up to find the element that has an id starting with "layer_"
    while (highlightEl && highlightEl !== svgElement) {
      if (highlightEl.id && highlightEl.id.startsWith('layer_')) break;
      highlightEl = highlightEl.parentElement;
    }
    if (highlightEl && highlightEl !== svgElement) {
      highlightEl.classList.add('hover-highlight');
      currentHoverEl = highlightEl;
    }
  }
});

svgPreviewWrapper.addEventListener('mouseleave', () => {
  if (currentHoverEl) {
    currentHoverEl.classList.remove('hover-highlight');
    currentHoverEl = null;
  }
});

svgPreviewWrapper.addEventListener('click', (e) => {
  if (isPanning) return;
  const svgElement = document.querySelector("#svgPreview svg");
  if (!svgElement) return;

  const target = e.target;
  if (!target || target === svgElement) return;
  if (target.tagName !== 'path' && target.tagName !== 'g') return;
  if (!svgElement.contains(target)) return;

  // Walk up to find the element with a layer_ id
  let layerEl = target;
  while (layerEl && layerEl !== svgElement) {
    if (layerEl.id && layerEl.id.startsWith('layer_')) break;
    layerEl = layerEl.parentElement;
  }
  if (!layerEl || layerEl === svgElement) return;

  const layerId = layerEl.id;
  const layerItem = document.querySelector(`.layer-item[data-id="${layerId}"]`);
  if (!layerItem) return;

  const allItems = Array.from(document.querySelectorAll('.layer-item'));
  const idx = allItems.indexOf(layerItem);

  handleLayerSelection(idx, layerId, e);
  layerItem.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
});

// Download & View Actions
downloadBtn.onclick = () => {
  const blob = new Blob([generatedSVG], {type: "image/svg+xml"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "vectorized.svg";
  a.click();
  URL.revokeObjectURL(url);
};

viewNewTabBtn.onclick = () => {
  const blob = new Blob([generatedSVG], {type: "image/svg+xml"});
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank");
};

// Vector Editing Controls
const stylingControlsWrapper = document.getElementById("stylingControlsWrapper");
const fillEnableCheck = document.getElementById("fillEnableCheck");
const fillColorInput = document.getElementById("fillColor");
const strokeColorInput = document.getElementById("strokeColor");
const strokeWidthSlider = document.getElementById("strokeWidth");
const strokeWidthInput = document.getElementById("strokeWidthInput");
const invertBtn = document.getElementById("invertColorBtn");
const invertToggleText = document.getElementById("invertToggleText");
const mergeBtn = document.getElementById("mergeLayers");
const clearSelectionBtn = document.getElementById("clearSelectionBtn");
const groupLayersBtn = document.getElementById("groupLayersBtn");
const ungroupLayersBtn = document.getElementById("ungroupLayersBtn");
const selectAllLayersBtn = document.getElementById("selectAllLayers");
const deselectAllLayersBtn = document.getElementById("deselectAllLayers");

function initSVGControls() {
  const svgElement = document.querySelector("#svgPreview svg");
  if(!svgElement) return;
  
  selectedLayers.clear();
  lastSelectedIndex = -1;
  updateMergeBtnState();

  buildLayersList(svgElement);
  
  if(colorInverted) invertSVGColors(true);
}

if (selectAllLayersBtn) {
  selectAllLayersBtn.onclick = () => {
    document.querySelectorAll(".layer-item:not(.layer-visible) .visibility-toggle").forEach(btn => btn.click());
  };
}

if (deselectAllLayersBtn) {
  deselectAllLayersBtn.onclick = () => {
    document.querySelectorAll(".layer-item.layer-visible .visibility-toggle").forEach(btn => btn.click());
  };
}

fillEnableCheck.addEventListener("change", (e) => {
  const color = e.target.checked ? fillColorInput.value : "none";
  applySVGStyle("fill", color);
});

fillColorInput.addEventListener("input", (e) => {
  if (fillEnableCheck.checked) {
    applySVGStyle("fill", e.target.value);
  }
});

strokeColorInput.addEventListener("input", (e) => applySVGStyle("stroke", e.target.value));

strokeWidthSlider.addEventListener("input", (e) => {
  const val = e.target.value;
  strokeWidthInput.value = val;
  applySVGStyle("stroke-width", val + (val !== "0" ? "mm" : ""));
});

strokeWidthInput.addEventListener("input", (e) => {
  let val = parseFloat(e.target.value);
  if (isNaN(val)) val = 0;
  strokeWidthSlider.value = val;
  applySVGStyle("stroke-width", val + (val !== 0 ? "mm" : ""));
});

invertBtn.onclick = function() {
  colorInverted = !colorInverted;
  invertSVGColors(colorInverted);
  invertToggleText.textContent = colorInverted ? "Invert Colors (ON)" : "Invert Colors (OFF)";
  invertBtn.style.backgroundColor = colorInverted ? "var(--primary-hover)" : "";
  invertBtn.style.color = colorInverted ? "white" : "";
};

mergeBtn.onclick = mergeSVGLayers;
if (groupLayersBtn) groupLayersBtn.onclick = groupSelectedLayers;
if (ungroupLayersBtn) ungroupLayersBtn.onclick = ungroupSelectedLayers;

function applySVGStyle(property, value) {
  const svgElement = document.querySelector("#svgPreview svg");
  if(!svgElement) return;
  if(selectedLayers.size === 0) return;
  
  let elements = [];
  if (selectedLayers.size > 0) {
    // Collect specific layers
    selectedLayers.forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        elements.push(el);
        // Also style children paths if a group is selected
        if (el.tagName === "g") el.querySelectorAll("path").forEach(child => elements.push(child));
      }
    });
  } else {
    // Style all
    elements = Array.from(svgElement.querySelectorAll("path, g"));
  }

  elements.forEach(el => el.setAttribute(property, value));
  generatedSVG = svgElement.outerHTML;
}

let layerCounter = 0;

function buildLayersList(svgElement) {
  const layersList = document.getElementById("layersList");
  layersList.innerHTML = "";
  layerCounter = 0;
  
  // Only get direct children of the SVG (top-level elements)
  const topLevelElements = Array.from(svgElement.children).filter(
    el => el.tagName === "g" || el.tagName === "path"
  );
  
  if(topLevelElements.length === 0) {
    layersList.innerHTML = "<p style='font-size:13px; color:var(--text-muted);'>No layers found</p>";
    return;
  }
  
  topLevelElements.forEach((el) => {
    renderLayerItem(el, layersList, 0);
  });
}

function renderLayerItem(el, container, depth) {
  const index = layerCounter++;
  const isGroup = el.tagName === "g";
  const labelText = isGroup ? `Group ${index + 1}` : `Path ${index + 1}`;
  const id = "layer_" + index;
  el.id = id;
  
  const layerItem = document.createElement("div");
  layerItem.className = "layer-item layer-visible";
  layerItem.dataset.id = id;
  if (depth > 0) {
    layerItem.style.paddingLeft = (8 + depth * 16) + "px";
    layerItem.dataset.parentGroup = el.parentElement ? el.parentElement.id : "";
  }
  
  const visibilityBtn = document.createElement("button");
  visibilityBtn.className = "visibility-toggle";
  visibilityBtn.innerHTML = `
    <svg viewBox="0 0 24 24" fill="none" class="eye-open" style="width: 16px; height: 16px;"><path d="M15 12C15 13.6569 13.6569 15 12 15C10.3431 15 9 13.6569 9 12C9 10.3431 10.3431 9 12 9C13.6569 9 15 10.3431 15 12Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M2.45804 12C3.73228 7.94288 7.52257 5 12.0002 5C16.4778 5 20.2681 7.94291 21.5423 12C20.2681 16.0571 16.4778 19 12.0002 19C7.52257 19 3.73228 16.0571 2.45804 12Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
    <svg viewBox="0 0 24 24" fill="none" class="eye-closed" style="display:none; width: 16px; height: 16px;"><path d="M2.99902 3L20.999 21M9.8433 9.91364C9.32066 10.4536 8.99902 11.1892 8.99902 12C8.99902 13.6569 10.3422 15 11.999 15C12.8215 15 13.5667 14.669 14.1086 14.133M6.49902 6.64715C4.59972 7.90034 3.15305 9.78394 2.45703 12C3.73128 16.0571 7.52159 19 11.9992 19C13.9881 19 15.8414 18.4194 17.3988 17.4184M10.999 5.04939C11.328 5.01673 11.6617 5 11.9992 5C16.4768 5 20.2671 7.94291 21.5414 12C20.9825 13.2036 20.1292 14.288 19.0689 15.1853" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
  `;
  
  visibilityBtn.onclick = function(e) {
    e.stopPropagation();
    toggleLayer(id, layerItem, visibilityBtn);
  };
  
  // Collapse toggle for groups
  let collapseBtn = null;
  if (isGroup) {
    collapseBtn = document.createElement("button");
    collapseBtn.className = "group-toggle";
    collapseBtn.innerHTML = "▾";
    collapseBtn.title = "Collapse/Expand group";
    collapseBtn.onclick = function(e) {
      e.stopPropagation();
      const isCollapsed = collapseBtn.classList.toggle("collapsed");
      collapseBtn.innerHTML = isCollapsed ? "▸" : "▾";
      // Toggle visibility of child layer items
      toggleGroupChildren(id, isCollapsed);
    };
  }
  
  // Group icon or path icon
  const iconSpan = document.createElement("span");
  iconSpan.style.cssText = "display:inline-flex;align-items:center;margin-right:4px;opacity:0.5;flex-shrink:0;";
  if (isGroup) {
    iconSpan.innerHTML = `<svg viewBox="0 0 24 24" fill="none" style="width:14px;height:14px;"><path d="M2 6C2 4.89543 2.89543 4 4 4H9L11 6H20C21.1046 6 22 6.89543 22 8V18C22 19.1046 21.1046 20 20 20H4C2.89543 20 2 19.1046 2 18V6Z" stroke="currentColor" stroke-width="2"/></svg>`;
  } else {
    iconSpan.innerHTML = `<svg viewBox="0 0 24 24" fill="none" style="width:14px;height:14px;"><path d="M12 2L2 7L12 12L22 7L12 2Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M2 17L12 22L22 17" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M2 12L12 17L22 12" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`;
  }
  
  const label = document.createElement("label");
  label.textContent = labelText;
  label.style.cursor = "pointer";
  label.style.flex = "1";
  label.style.padding = "4px 0";
  label.style.whiteSpace = "nowrap";
  label.style.overflow = "hidden";
  label.style.textOverflow = "ellipsis";
  
  label.onclick = (e) => { e.preventDefault(); };
  
  layerItem.onclick = (e) => {
    handleLayerSelection(index, id, e);
  };
  
  layerItem.appendChild(visibilityBtn);
  if (collapseBtn) layerItem.appendChild(collapseBtn);
  layerItem.appendChild(iconSpan);
  layerItem.appendChild(label);
  container.appendChild(layerItem);
  
  // Render children of groups indented
  if (isGroup) {
    const children = Array.from(el.children).filter(
      child => child.tagName === "g" || child.tagName === "path"
    );
    children.forEach(child => {
      renderLayerItem(child, container, depth + 1);
    });
  }
}

function toggleGroupChildren(groupId, hide) {
  // Find all layer items whose parentGroup matches this groupId (recursively)
  const allItems = document.querySelectorAll(".layer-item");
  const childIds = new Set();
  
  // Collect direct children
  allItems.forEach(item => {
    if (item.dataset.parentGroup === groupId) {
      childIds.add(item.dataset.id);
      if (hide) {
        item.classList.add("group-child-hidden");
      } else {
        item.classList.remove("group-child-hidden");
      }
    }
  });
  
  // Recursively handle grandchildren
  childIds.forEach(childId => {
    allItems.forEach(item => {
      if (item.dataset.parentGroup === childId) {
        if (hide) {
          item.classList.add("group-child-hidden");
        } else {
          // Only show if the parent group toggle is also expanded
          const parentItem = document.querySelector(`.layer-item[data-id="${childId}"]`);
          const parentToggle = parentItem ? parentItem.querySelector('.group-toggle') : null;
          if (!parentToggle || !parentToggle.classList.contains('collapsed')) {
            item.classList.remove("group-child-hidden");
          }
        }
      }
    });
  });
}

function handleLayerSelection(index, id, e) {
  const itemEl = document.querySelector(`.layer-item[data-id="${id}"]`);
  if (!itemEl) return;

  const allItems = Array.from(document.querySelectorAll(".layer-item"));
  
  if (e.shiftKey && lastSelectedIndex !== -1) {
    // Range select
    const start = Math.min(lastSelectedIndex, index);
    const end = Math.max(lastSelectedIndex, index);
    
    if (!e.ctrlKey && !e.metaKey) {
      selectedLayers.clear();
      allItems.forEach(el => el.classList.remove("selected"));
    }
    
    for (let i = start; i <= end; i++) {
       const targetId = allItems[i].dataset.id;
       selectedLayers.add(targetId);
       allItems[i].classList.add("selected");
    }
  } else if (e.ctrlKey || e.metaKey) {
    // Toggle single
    if (selectedLayers.has(id)) {
      selectedLayers.delete(id);
      itemEl.classList.remove("selected");
    } else {
      selectedLayers.add(id);
      itemEl.classList.add("selected");
    }
    lastSelectedIndex = index;
  } else {
    // Single select
    selectedLayers.clear();
    allItems.forEach(el => el.classList.remove("selected"));
    
    selectedLayers.add(id);
    itemEl.classList.add("selected");
    lastSelectedIndex = index;
  }
  
  updateMergeBtnState();
  syncStyleInputsToSelection();
  updateCanvasHighlights();
}

// Sync the canvas-selected class on SVG elements to match the selectedLayers set
function updateCanvasHighlights() {
  const svgElement = document.querySelector("#svgPreview svg");
  if (!svgElement) return;
  
  // Remove all previous canvas-selected
  svgElement.querySelectorAll(".canvas-selected").forEach(el => el.classList.remove("canvas-selected"));
  
  // Add canvas-selected to every currently selected layer
  selectedLayers.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.add("canvas-selected");
  });
}

// Read the first selected element's fill/stroke/stroke-width and mirror them into the UI controls
function syncStyleInputsToSelection() {
  if (selectedLayers.size === 0) return;

  // Use the first selected layer as the reference
  const firstId = Array.from(selectedLayers)[0];
  let refEl = document.getElementById(firstId);
  if (!refEl) return;

  // If it's a group, try to grab its first path child for attributes
  if (refEl.tagName === "g") {
    const firstChild = refEl.querySelector("path");
    if (firstChild) refEl = firstChild;
  }

  // --- Fill ---
  const fillAttr = refEl.getAttribute("fill");
  if (fillAttr && fillAttr !== "none") {
    fillEnableCheck.checked = true;
    try { fillColorInput.value = normalizeToHex(fillAttr); } catch (_) {}
  } else {
    fillEnableCheck.checked = false;
  }

  // --- Stroke ---
  const strokeAttr = refEl.getAttribute("stroke");
  if (strokeAttr && strokeAttr !== "none") {
    try { strokeColorInput.value = normalizeToHex(strokeAttr); } catch (_) {}
  }

  // --- Stroke Width ---
  let sw = refEl.getAttribute("stroke-width");
  if (sw) {
    sw = parseFloat(sw) || 0;
    strokeWidthSlider.value = sw;
    strokeWidthInput.value = sw;
  }
}

// Normalize rgb(...) or named colors to a #hex string for input[type=color]
function normalizeToHex(color) {
  if (!color || color === "none") return "#000000";
  if (color.startsWith("#")) {
    // Expand shorthand #abc → #aabbcc
    if (color.length === 4) {
      return "#" + color[1]+color[1] + color[2]+color[2] + color[3]+color[3];
    }
    return color;
  }
  if (color.startsWith("rgb")) {
    const parts = color.match(/\d+/g);
    if (parts && parts.length >= 3) {
      return "#" + parts.slice(0,3).map(v => parseInt(v).toString(16).padStart(2,"0")).join("");
    }
  }
  // Fallback: use a temporary element to resolve named colors
  const tmp = document.createElement("div");
  tmp.style.color = color;
  document.body.appendChild(tmp);
  const computed = getComputedStyle(tmp).color;
  document.body.removeChild(tmp);
  const m = computed.match(/\d+/g);
  if (m && m.length >= 3) {
    return "#" + m.slice(0,3).map(v => parseInt(v).toString(16).padStart(2,"0")).join("");
  }
  return "#000000";
}

function updateMergeBtnState() {
  const count = selectedLayers.size;
  if (mergeBtn) {
    mergeBtn.disabled = count < 2;
    mergeBtn.textContent = `Merge (${count})`;
  }
  if (clearSelectionBtn) {
    clearSelectionBtn.style.display = count > 0 ? "block" : "none";
  }
  if (stylingControlsWrapper) {
    if (count > 0) {
      stylingControlsWrapper.classList.remove("disabled-control");
    } else {
      stylingControlsWrapper.classList.add("disabled-control");
    }
  }
  // Group button: enabled when 2+ layers selected
  if (groupLayersBtn) {
    groupLayersBtn.disabled = count < 2;
  }
  // Ungroup button: enabled when at least one selected layer is a <g>
  if (ungroupLayersBtn) {
    let hasGroup = false;
    selectedLayers.forEach(id => {
      const el = document.getElementById(id);
      if (el && el.tagName === "g") hasGroup = true;
    });
    ungroupLayersBtn.disabled = !hasGroup;
  }
}

if (clearSelectionBtn) {
  clearSelectionBtn.onclick = () => {
    selectedLayers.clear();
    lastSelectedIndex = -1;
    document.querySelectorAll(".layer-item.selected").forEach(el => el.classList.remove("selected"));
    updateMergeBtnState();
    updateCanvasHighlights();
  };
}

function toggleLayer(id, itemEl, btnEl) {
  const targetEl = document.getElementById(id);
  const isVisible = itemEl.classList.contains("layer-visible");
  
  if (isVisible) {
    itemEl.classList.remove("layer-visible");
    btnEl.querySelector(".eye-open").style.display = "none";
    btnEl.querySelector(".eye-closed").style.display = "block";
    if (targetEl) {
      targetEl.style.opacity = "0";
      targetEl.style.pointerEvents = "none";
    }
  } else {
    itemEl.classList.add("layer-visible");
    btnEl.querySelector(".eye-open").style.display = "block";
    btnEl.querySelector(".eye-closed").style.display = "none";
    if (targetEl) {
      targetEl.style.opacity = "1";
      targetEl.style.pointerEvents = "auto";
    }
  }
  const svgElement = document.querySelector("#svgPreview svg");
  if (svgElement) generatedSVG = svgElement.outerHTML;
}

function invertSVGColors(invert) {
  const svgElement = document.querySelector("#svgPreview svg");
  if(!svgElement) return;
  
  const elements = svgElement.querySelectorAll("*");
  if(invert) {
    elements.forEach(el => {
      if(el.hasAttribute("fill") && el.getAttribute("fill") !== "none") {
        el.setAttribute("fill", invertColorStr(el.getAttribute("fill")));
      }
      if(el.hasAttribute("stroke") && el.getAttribute("stroke") !== "none") {
        el.setAttribute("stroke", invertColorStr(el.getAttribute("stroke")));
      }
    });
  } else {
    // Rely on trace to restore original
    debouncedTrace();
    return;
  }
  generatedSVG = svgElement.outerHTML;
}

function invertColorStr(color) {
  if(color === "none") return "none";
  let hex = color;
  if(color.startsWith("rgb")) {
    const rgb = color.match(/\d+/g);
    hex = "#" + rgb.map(x => (255 - parseInt(x)).toString(16).padStart(2, "0")).join("");
    return hex;
  }
  if(hex.startsWith("#")){
      const r = 255 - parseInt(hex.slice(1, 3), 16);
      const g = 255 - parseInt(hex.slice(3, 5), 16);
      const b = 255 - parseInt(hex.slice(5, 7), 16);
      return "#" + [r, g, b].map(x => x.toString(16).padStart(2, "0")).join("");
  }
  return color;
}

function mergeSVGLayers() {
  const svgElement = document.querySelector("#svgPreview svg");
  if(!svgElement) return;

  if(selectedLayers.size < 2) return;

  const pathsToMerge = [];
  selectedLayers.forEach(id => {
    const el = document.getElementById(id);
    if(el) {
      if(el.tagName === "path") {
        pathsToMerge.push(el);
      } else if (el.tagName === "g") {
        el.querySelectorAll("path").forEach(p => pathsToMerge.push(p));
      }
    }
  });

  if(pathsToMerge.length === 0) return;

  // Combine path data
  let mergedData = "";
  pathsToMerge.forEach(p => {
    const d = p.getAttribute("d");
    if(d) mergedData += d + " ";
  });

  // Create new single path
  const newPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
  newPath.setAttribute("d", mergedData.trim());
  
  // Inherit styles from the first merged path
  const firstPath = pathsToMerge[0];
  if(firstPath.hasAttribute("fill")) newPath.setAttribute("fill", firstPath.getAttribute("fill"));
  if(firstPath.hasAttribute("stroke")) newPath.setAttribute("stroke", firstPath.getAttribute("stroke"));
  if(firstPath.hasAttribute("stroke-width")) newPath.setAttribute("stroke-width", firstPath.getAttribute("stroke-width"));
  if(firstPath.hasAttribute("opacity")) newPath.setAttribute("opacity", firstPath.getAttribute("opacity"));

  // Append new path
  svgElement.appendChild(newPath);

  // Remove the old items that were merged
  selectedLayers.forEach(id => {
    const el = document.getElementById(id);
    if(el) el.remove();
  });

  selectedLayers.clear();
  lastSelectedIndex = -1;
  updateMergeBtnState();

  buildLayersList(svgElement);
  generatedSVG = svgElement.outerHTML;

  const originalHtml = infoBadge.innerHTML;
  infoBadge.innerHTML = "<span style='color:var(--accent);'>Selected layers merged!</span>";
  setTimeout(() => { infoBadge.innerHTML = originalHtml; }, 2000);
}

// --- Grouping / Ungrouping ---
function groupSelectedLayers() {
  const svgElement = document.querySelector("#svgPreview svg");
  if (!svgElement || selectedLayers.size < 2) return;

  const newGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");

  // Collect elements in DOM order so the group stays in the right position
  const allSvgChildren = Array.from(svgElement.querySelectorAll("g, path"));
  const elemsToGroup = allSvgChildren.filter(el => selectedLayers.has(el.id));

  if (elemsToGroup.length < 2) return;

  // Insert the new group before the first selected element
  elemsToGroup[0].parentNode.insertBefore(newGroup, elemsToGroup[0]);

  // Move selected elements into the group
  elemsToGroup.forEach(el => newGroup.appendChild(el));

  selectedLayers.clear();
  lastSelectedIndex = -1;

  buildLayersList(svgElement);
  generatedSVG = svgElement.outerHTML;
  updateMergeBtnState();

  const originalHtml = infoBadge.innerHTML;
  infoBadge.innerHTML = "<span style='color:var(--accent);'>Layers grouped!</span>";
  setTimeout(() => { infoBadge.innerHTML = originalHtml; }, 2000);
}

function ungroupSelectedLayers() {
  const svgElement = document.querySelector("#svgPreview svg");
  if (!svgElement || selectedLayers.size === 0) return;

  let ungrouped = false;

  selectedLayers.forEach(id => {
    const el = document.getElementById(id);
    if (el && el.tagName === "g") {
      const parent = el.parentNode;
      // Move all children out of the group, before the group element
      while (el.firstChild) {
        parent.insertBefore(el.firstChild, el);
      }
      // Remove the now-empty group
      el.remove();
      ungrouped = true;
    }
  });

  if (!ungrouped) return;

  selectedLayers.clear();
  lastSelectedIndex = -1;

  buildLayersList(svgElement);
  generatedSVG = svgElement.outerHTML;
  updateMergeBtnState();

  const originalHtml = infoBadge.innerHTML;
  infoBadge.innerHTML = "<span style='color:var(--accent);'>Layers ungrouped!</span>";
  setTimeout(() => { infoBadge.innerHTML = originalHtml; }, 2000);
}

// Keyboard shortcuts
document.addEventListener("keydown", (e) => {
  // Ctrl+G = Group
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "g") {
    if (selectedLayers.size >= 2) {
      e.preventDefault();
      groupSelectedLayers();
    }
  }
  // Ctrl+Shift+G = Ungroup
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "g") {
    e.preventDefault();
    ungroupSelectedLayers();
  }
});
