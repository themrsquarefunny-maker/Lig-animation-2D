import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

(() => {
  const W = 1280;
  const H = 720;
  const STORAGE_KEY = 'lig-projects-v1';
  const LEGACY_KEY = 'lig-project';
  const $ = (selector) => document.querySelector(selector);
  const art = $('#artCanvas');
  const onion = $('#onionCanvas');
  const preview = $('#previewCanvas');
  const framesRow = $('#framesRow');
  const ruler = $('#frameRuler');
  const playhead = $('#playhead');
  [art, onion, preview].forEach((canvas) => {
    canvas.width = W;
    canvas.height = H;
  });
  const ctx = art.getContext('2d');
  const octx = onion.getContext('2d');
  const pctx = preview.getContext('2d');

  let projects = [];
  let activeProjectId = '';
  let projectName = 'Pequeño salto';
  let frames = [];
  let clips = [];
  let activeClipId = '';
  let current = 0;
  let fps = 12;
  let fillTolerance = 18;
  let fillHoldTimer = null;
  let fillHoldTriggered = false;
  let clipResizeState = null;
  let tool = 'brush';
  let color = '#26252b';
  let size = 5;
  let opacity = 1;
  let brushTip = 'round';
  let smoothing = 0.18;
  let hue = 0;
  let saturation = 0.15;
  let brightness = 0.17;
  let colorBeforePicker = '#26252b';
  let colorRecents = [];
  let drawing = false;
  let startPoint = null;
  let previousPoint = null;
  let onionOn = false;
  let isPlaying = false;
  let playTimer = null;
  let zoom = 1;
  let cameraRotation = 0;
  let panX = 0;
  let panY = 0;
  let navigationMode = false;
  let activePointers = new Map();
  let gestureMode = 'none';
  let gestureBaseline = null;
  let navigationStart = null;
  let drawPointerId = null;
  let strokeFrameSnapshot = null;
  let undoStackBeforeStroke = [];
  let redoStackBeforeStroke = [];
  let gestureHideTimer = null;
  let spaceDown = false;
  let undoStack = [];
  let redoStack = [];
  let toastTimer = null;
  let saveDelay = null;
  let loadSequence = 0;
  let databasePromise = null;

  function createId() {
    return globalThis.crypto?.randomUUID?.() || `lig-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  }

  function makeCanvas() {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    return canvas;
  }

  function blankFrame() {
    return makeCanvas();
  }

  function seedFrame(index) {
    const canvas = makeCanvas();
    const g = canvas.getContext('2d');
    g.save();
    g.strokeStyle = '#ede7df';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(110, 570);
    g.lineTo(1170, 570);
    g.stroke();
    g.restore();

    const t = index / 7;
    const bounce = Math.abs(Math.sin(t * Math.PI * 2));
    const x = 270 + t * 680;
    const y = 468 - bounce * 175;
    const squash = index === 0 || index === 4 ? 1.07 : 1;
    g.save();
    g.translate(x, y);
    g.scale(1 / squash, squash);
    g.save();
    g.globalAlpha = 0.13 + (1 - bounce) * 0.12;
    g.fillStyle = '#49454b';
    g.beginPath();
    g.ellipse(0, 116, 55 + bounce * 28, 9, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
    g.fillStyle = '#f47d60';
    g.strokeStyle = '#342b2a';
    g.lineWidth = 5;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(-48, 18);
    g.bezierCurveTo(-60, -18, -45, -75, -13, -88);
    g.bezierCurveTo(15, -101, 49, -75, 49, -36);
    g.bezierCurveTo(58, 4, 38, 31, 2, 34);
    g.bezierCurveTo(-21, 37, -40, 31, -48, 18);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#f47d60';
    g.beginPath();
    g.moveTo(-17, -78);
    g.quadraticCurveTo(-35, -124, -4, -96);
    g.quadraticCurveTo(2, -89, 3, -82);
    g.fill();
    g.stroke();
    g.fillStyle = '#29272a';
    if (index === 5) {
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(5, -44);
      g.quadraticCurveTo(12, -50, 19, -44);
      g.stroke();
    } else {
      g.beginPath();
      g.ellipse(12, -44, 4, 6, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.beginPath();
    g.ellipse(34, -39, 3, 4, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#342b2a';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(22, -28, 9, 0.2, 1.4);
    g.stroke();
    g.strokeStyle = '#342b2a';
    g.lineWidth = 4;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-23, 27);
    g.lineTo(-32, 39);
    g.moveTo(24, 26);
    g.lineTo(34, 37);
    g.stroke();
    g.restore();
    if (index === 2 || index === 3) {
      g.strokeStyle = '#f1bd56';
      g.lineWidth = 4;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x - 93, y - 53);
      g.lineTo(x - 105, y - 61);
      g.moveTo(x + 78, y - 83);
      g.lineTo(x + 91, y - 94);
      g.stroke();
    }
    return canvas;
  }

  function frameData(canvas) {
    return canvas.toDataURL('image/png');
  }

  function restoreData(data) {
    return new Promise((resolve) => {
      const canvas = makeCanvas();
      if (typeof data !== 'string' || !data.startsWith('data:image/')) {
        resolve(canvas);
        return;
      }
      const image = new Image();
      image.onload = () => {
        canvas.getContext('2d').drawImage(image, 0, 0, W, H);
        resolve(canvas);
      };
      image.onerror = () => resolve(canvas);
      image.src = data;
    });
  }

  function activeRecord() {
    return projects.find((project) => project.id === activeProjectId);
  }
  function activeClip() {
    return clips.find((clip) => clip.id === activeClipId);
  }
  function isVideoClipActive() {
    return activeClip()?.type === 'video';
  }
  function makeAnimationClip(name = `Animación ${clips.filter((clip) => clip.type === 'animation').length + 1}`, source = frames) {
    const clipFrames = source.length ? source.map((frame) => {
      const copy = makeCanvas();
      copy.getContext('2d').drawImage(frame, 0, 0);
      return frameData(copy);
    }) : [frameData(blankFrame())];
    return { id: createId(), name, type: 'animation', frames: clipFrames, current: 0, duration: clipFrames.length };
  }
  function saveActiveClipFrames() {
    const clip = activeClip();
    if (!clip || clip.type !== 'animation' || !frames.length) return;
    clip.frames = frames.map(frameData);
    clip.current = current;
    clip.duration = frames.length;
  }
  function syncClipHeader() {
    const clip = activeClip();
    if (!clip) return;
    $('#activeClipTitle').textContent = clip.name;
    $('#activeClipType').textContent = clip.type === 'video' ? 'CLIP DE VIDEO · BETA' : 'CLIP DE ANIMACIÓN';
    $('#videoBetaOverlay').hidden = clip.type !== 'video';
    $('#artCanvas').style.visibility = clip.type === 'video' ? 'hidden' : '';
    $('#onionCanvas').style.visibility = clip.type === 'video' ? 'hidden' : '';
    $('#previewCanvas').style.visibility = clip.type === 'video' ? 'hidden' : '';
  }
  function openDatabase() {
    if (!('indexedDB' in window)) return Promise.resolve(null);
    if (databasePromise) return databasePromise;
    databasePromise = new Promise((resolve) => {
      try {
        const request = indexedDB.open('lig-animation-projects', 1);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains('library')) request.result.createObjectStore('library');
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
        request.onblocked = () => resolve(null);
      } catch (error) {
        resolve(null);
      }
    });
    return databasePromise;
  }

  async function readProjectLibrary() {
    const db = await openDatabase();
    if (db) {
      const result = await new Promise((resolve) => {
        const transaction = db.transaction('library', 'readonly');
        const request = transaction.objectStore('library').get('state');
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => resolve(null);
      });
      if (result) return result;
    }
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    } catch (error) {
      return null;
    }
  }

  async function writeProjectLibrary(library) {
    const db = await openDatabase();
    if (db) {
      const saved = await new Promise((resolve) => {
        const transaction = db.transaction('library', 'readwrite');
        transaction.objectStore('library').put(library, 'state');
        transaction.oncomplete = () => resolve(true);
        transaction.onerror = () => resolve(false);
        transaction.onabort = () => resolve(false);
      });
      if (saved) return true;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(library));
      return true;
    } catch (error) {
      return false;
    }
  }

  function updateActiveRecord() {
    const project = activeRecord();
    if (!project) return;
    const selected = activeClip();
    if (selected?.type === 'animation' && frames.length) {
      selected.frames = frames.map(frameData);
      selected.current = current;
      selected.duration = frames.length;
    }
    const lastAnimation = selected?.type === 'animation' ? selected : clips.find((clip) => clip.type === 'animation');
    project.name = projectName;
    project.fps = fps;
    project.current = lastAnimation?.current || 0;
    project.frames = lastAnimation?.frames || (frames.length ? frames.map(frameData) : []);
    project.clips = clips.map((clip) => clip.type === 'animation'
      ? { ...clip, frames: [...(clip.frames || [])] }
      : { id: clip.id, name: clip.name, type: 'video', duration: clip.duration || 24 });
    project.activeClipId = activeClipId;
    project.fillTolerance = fillTolerance;
    project.brush = { size, opacity, smoothing, tip: brushTip, color };
    project.updatedAt = Date.now();
  }

  function setSaveStatus(message = 'Guardado') {
    const state = $('.save-state');
    if (state) state.innerHTML = `<i></i> ${message}`;
  }

  function persist() {
    updateActiveRecord();
    setSaveStatus('Guardando…');
    clearTimeout(saveDelay);
    saveDelay = setTimeout(async () => {
      const saved = await writeProjectLibrary({ activeProjectId, projects });
      if (saved) setSaveStatus('Guardado');
      else {
        console.warn('No se pudo guardar el proyecto localmente.');
        setSaveStatus('Almacenamiento lleno');
      }
    }, 250);
  }

  function drawMain() {
    ctx.clearRect(0, 0, W, H);
    if (frames[current]) ctx.drawImage(frames[current], 0, 0);
    drawOnion();
    updateBrushPreview();
  }

  function drawOnion() {
    octx.clearRect(0, 0, W, H);
    if (!onionOn || frames.length < 2) return;
    if (current > 0) {
      octx.save();
      octx.globalAlpha = 0.18;
      octx.drawImage(frames[current - 1], 0, 0);
      octx.globalCompositeOperation = 'source-atop';
      octx.fillStyle = '#f37c65';
      octx.fillRect(0, 0, W, H);
      octx.restore();
    }
    if (current < frames.length - 1) {
      octx.save();
      octx.globalAlpha = 0.12;
      octx.drawImage(frames[current + 1], 0, 0);
      octx.globalCompositeOperation = 'source-atop';
      octx.fillStyle = '#5c9bea';
      octx.fillRect(0, 0, W, H);
      octx.restore();
    }
  }

  function cloneFrames(source = frames) {
    return source.map((frame) => {
      const clone = makeCanvas();
      clone.getContext('2d').drawImage(frame, 0, 0);
      return clone;
    });
  }

  function pushHistory() {
    undoStack.push({ frames: cloneFrames(), current });
    if (undoStack.length > 15) undoStack.shift();
    redoStack = [];
  }

  function renderClips() {
    const list = $('#clipsList');
    const track = $('#clipsTrack');
    if (!list || !track) return;
    list.replaceChildren();
    track.replaceChildren();
    let offset = 0;
    clips.forEach((clip, index) => {
      const duration = Math.max(1, Number(clip.duration) || (clip.type === 'animation' ? clip.frames?.length : 24) || 1);
      const card = document.createElement('div');
      card.className = `clip-layer-card${clip.id === activeClipId ? ' selected' : ''}${clip.type === 'video' ? ' video' : ''}`;
      card.dataset.clipId = clip.id;
      const icon = document.createElement('span');
      icon.className = 'clip-layer-icon';
      icon.textContent = clip.type === 'video' ? '▶' : '▤';
      const copy = document.createElement('span');
      copy.className = 'clip-layer-copy';
      const title = document.createElement('strong');
      title.textContent = clip.name;
      const meta = document.createElement('span');
      meta.textContent = `${clip.type === 'video' ? 'VIDEO · BETA' : 'ANIMACIÓN'} · ${duration} fotogramas`;
      copy.append(title, meta);
      const actions = document.createElement('span');
      actions.className = 'clip-layer-actions';
      const select = document.createElement('button');
      select.type = 'button';
      select.dataset.action = 'select';
      select.title = 'Seleccionar clip';
      select.setAttribute('aria-label', `Seleccionar ${clip.name}`);
      select.textContent = '↗';
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'clip-delete';
      remove.dataset.action = 'delete';
      remove.title = 'Eliminar clip';
      remove.setAttribute('aria-label', `Eliminar ${clip.name}`);
      remove.textContent = '×';
      actions.append(select, remove);
      card.append(icon, copy, actions);
      list.appendChild(card);

      const block = document.createElement('button');
      block.type = 'button';
      block.className = `timeline-clip-block${clip.type === 'video' ? ' video' : ''}${clip.id === activeClipId ? ' selected' : ''}`;
      block.dataset.clipId = clip.id;
      block.style.left = `${offset}px`;
      block.style.width = `${Math.max(45, duration * 59 - 4)}px`;
      block.title = `${clip.name} · ${duration} fotogramas`;
      const blockName = document.createElement('strong');
      blockName.textContent = clip.type === 'video' ? `▶ ${clip.name}` : `▤ ${clip.name}`;
      const blockDuration = document.createElement('small');
      blockDuration.textContent = `${duration}f`;
      block.append(blockName, blockDuration);
      if (clip.type === 'animation') {
        const resize = document.createElement('span');
        resize.className = 'clip-resize';
        resize.dataset.resizeClip = clip.id;
        resize.title = 'Arrastra para cambiar la duración';
        block.appendChild(resize);
      }
      track.appendChild(block);
      offset += duration * 59;
    });
    track.style.width = `${Math.max($('#framesViewport').clientWidth, offset + 4)}px`;
    $('#clipsCountLabel').textContent = `${clips.length} ${clips.length === 1 ? 'clip' : 'clips'}`;
    syncClipHeader();
  }

  async function selectClip(id) {
    const target = clips.find((clip) => clip.id === id);
    if (!target || id === activeClipId) return;
    saveActiveClipFrames();
    activeClipId = id;
    if (target.type === 'animation') {
      const restored = await Promise.all((target.frames || []).map(restoreData));
      frames = restored.length ? restored : [blankFrame()];
      current = Math.max(0, Math.min(Number(target.current) || 0, frames.length - 1));
      drawMain();
      syncFrameData();
    } else {
      pctx.clearRect(0, 0, W, H);
      syncClipHeader();
    }
    renderClips();
    persist();
  }

  function addAnimationClip() {
    saveActiveClipFrames();
    const clip = makeAnimationClip(undefined, [blankFrame()]);
    clips.push(clip);
    activeClipId = clip.id;
    frames = [blankFrame()];
    current = 0;
    drawMain();
    syncFrameData();
    renderClips();
    $('#clipTypeMenu').hidden = true;
    persist();
    notify('Nuevo clip de animación');
  }
  function addVideoClip() {
    saveActiveClipFrames();
    const number = clips.filter((clip) => clip.type === 'video').length + 1;
    const clip = { id: createId(), name: `Video ${number}`, type: 'video', duration: 24 };
    clips.push(clip);
    activeClipId = clip.id;
    $('#clipTypeMenu').hidden = true;
    renderClips();
    persist();
    notify('Marcador beta de video añadido');
  }
  function openClips() {
    renderClips();
    $('#clipTypeMenu').hidden = true;
    $('#clipsModal').hidden = false;
  }
  function showClipTypeMenu() {
    openClips();
    $('#clipTypeMenu').hidden = false;
  }
  async function removeClip(id) {
    if (clips.length <= 1) return notify('Debe quedar al menos un clip');
    const removed = clips.find((clip) => clip.id === id);
    if (!removed) return;
    clips = clips.filter((clip) => clip.id !== id);
    if (activeClipId === id) {
      activeClipId = '';
      const next = clips.find((clip) => clip.type === 'animation') || clips[0];
      await selectClip(next.id);
    } else {
      renderClips();
    }
    persist();
    notify(`Se eliminó ${removed.name}`);
  }
  function applyClipDuration(clip, duration) {
    const oldLength = clip.frames?.length || 1;
    const nextLength = Math.max(1, Math.min(240, Math.round(duration)));
    const lastFrameData = clip.frames?.[oldLength - 1] || frameData(blankFrame());
    if (nextLength < oldLength) clip.frames.length = nextLength;
    else while (clip.frames.length < nextLength) clip.frames.push(lastFrameData);
    clip.duration = nextLength;
    clip.current = Math.min(Number(clip.current) || 0, nextLength - 1);
    if (clip.id === activeClipId) {
      if (nextLength < frames.length) frames.length = nextLength;
      else while (frames.length < nextLength) {
        const copy = makeCanvas();
        copy.getContext('2d').drawImage(frames[frames.length - 1], 0, 0);
        frames.push(copy);
      }
      current = Math.min(current, frames.length - 1);
      drawMain();
      syncFrameData();
    } else {
      renderClips();
    }
    persist();
  }

  function syncFrameData() {
    framesRow.innerHTML = '';
    ruler.innerHTML = '';
    frames.forEach((frame, index) => {
      const tick = document.createElement('div');
      tick.className = 'ruler-tick';
      tick.textContent = String(index + 1).padStart(2, '0');
      ruler.appendChild(tick);

      const cell = document.createElement('button');
      cell.className = `frame-cell${index === current ? ' selected' : ''}`;
      cell.setAttribute('aria-label', `Fotograma ${index + 1}`);
      cell.title = `Fotograma ${index + 1}`;
      const thumb = document.createElement('canvas');
      thumb.width = 160;
      thumb.height = 90;
      thumb.getContext('2d').drawImage(frame, 0, 0, 160, 90);
      cell.appendChild(thumb);
      const number = document.createElement('span');
      number.className = 'frame-number';
      number.textContent = String(index + 1).padStart(2, '0');
      cell.appendChild(number);
      cell.addEventListener('click', () => selectFrame(index));
      framesRow.appendChild(cell);
    });
    $('#frameStatus').textContent = `Fotograma ${current + 1} de ${frames.length}`;
    $('#frameCountMetric').textContent = String(frames.length).padStart(2, '0');
    $('#durationLabel').textContent = `${(frames.length / fps).toFixed(1).replace('.', ',')} s`;
    playhead.style.left = `${current * 59 + 28}px`;
    $('#playBtn').classList.toggle('playing', isPlaying);
    $('#playBtn').innerHTML = isPlaying
      ? '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zm7 0h4v14h-4z"/></svg><span>Pausar</span>'
      : '<svg viewBox="0 0 24 24"><path d="m8 5 12 7-12 7z"/></svg><span>Reproducir</span>';
    const clip = activeClip();
    if (clip?.type === 'animation') {
      clip.duration = frames.length;
      clip.current = current;
      clip.frames = frames.map(frameData);
      renderClips();
    }
  }

  function selectFrame(index) {
    current = Math.max(0, Math.min(frames.length - 1, index));
    drawMain();
    syncFrameData();
    persist();
  }

  function updateBrushPreview() {
    const diameter = Math.max(3, Math.min(42, size * 1.5));
    const previews = [$('#brushPreview'), $('#brushPreviewLarge')];
    previews.forEach((element) => {
      if (!element) return;
      element.style.width = `${diameter}px`;
      element.style.height = `${diameter}px`;
      element.style.background = color;
      element.style.opacity = opacity;
      element.style.borderRadius = brushTip === 'round' ? '50%' : '2px';
    });
    const label = $('#brushPreviewSize');
    if (label) label.textContent = `${size} px · ${Math.round(opacity * 100)}%`;
    const sizeInput = $('#brushSize');
    const modalSizeInput = $('#modalBrushSize');
    const inspectorSizeInput = $('#thicknessRange');
    if (sizeInput) sizeInput.value = size;
    if (modalSizeInput) modalSizeInput.value = size;
    if (inspectorSizeInput) inspectorSizeInput.value = size;
    if ($('#sizeValue')) $('#sizeValue').textContent = `${size} px`;
    if ($('#thicknessLabel')) $('#thicknessLabel').textContent = `${size} px`;
    if ($('#modalSizeValue')) $('#modalSizeValue').textContent = `${size} px`;
    if ($('#opacityRange')) $('#opacityRange').value = Math.round(opacity * 100);
    if ($('#modalBrushOpacity')) $('#modalBrushOpacity').value = Math.round(opacity * 100);
    if ($('#opacityValue')) $('#opacityValue').textContent = `${Math.round(opacity * 100)}%`;
    if ($('#modalOpacityValue')) $('#modalOpacityValue').textContent = `${Math.round(opacity * 100)}%`;
    if ($('#stabilizerRange')) $('#stabilizerRange').value = Math.round(smoothing * 100);
    if ($('#stabilizerValue')) $('#stabilizerValue').textContent = `${Math.round(smoothing * 100)}%`;
    $('#roundTipBtn')?.classList.toggle('active', brushTip === 'round');
    $('#squareTipBtn')?.classList.toggle('active', brushTip === 'square');
    if ($('#tipName')) $('#tipName').textContent = brushTip === 'round' ? 'Redonda' : 'Cuadrada';
  }

  function openBrushSettings() {
    updateBrushPreview();
    $('#brushSettingsModal').hidden = false;
  }
  $('#closeBrushSettings').addEventListener('click', () => { $('#brushSettingsModal').hidden = true; });
  $('#brushSettingsModal').addEventListener('click', (event) => {
    if (event.target.id === 'brushSettingsModal') event.currentTarget.hidden = true;
  });
  $('#modalBrushSize').addEventListener('input', (event) => {
    size = Number(event.target.value);
    updateBrushPreview();
    persist();
  });
  $('#modalBrushOpacity').addEventListener('input', (event) => {
    opacity = Number(event.target.value) / 100;
    updateBrushPreview();
    persist();
  });
  $('#stabilizerRange').addEventListener('input', (event) => {
    smoothing = Number(event.target.value) / 100;
    updateBrushPreview();
    persist();
  });
  $('#roundTipBtn').addEventListener('click', () => { brushTip = 'round'; updateBrushPreview(); persist(); });
  $('#squareTipBtn').addEventListener('click', () => { brushTip = 'square'; updateBrushPreview(); persist(); });
  const brushPresets = {
    pencil: { size: 3, opacity: 0.74, smoothing: 0.34, tip: 'round' },
    ink: { size: 5, opacity: 1, smoothing: 0.48, tip: 'round' },
    marker: { size: 18, opacity: 0.52, smoothing: 0.08, tip: 'square' },
  };
  $('#brushPresets').addEventListener('click', (event) => {
    const button = event.target.closest('[data-preset]');
    if (!button) return;
    const preset = brushPresets[button.dataset.preset];
    if (!preset) return;
    size = preset.size;
    opacity = preset.opacity;
    smoothing = preset.smoothing;
    brushTip = preset.tip;
    $('#brushPresets').querySelectorAll('button').forEach((item) => item.classList.toggle('selected', item === button));
    updateBrushPreview();
    persist();
  });
  $('#openColorFromBrush').addEventListener('click', openColorPicker);
  let brushHoldTimer = null;
  let brushHoldTriggered = false;
  const brushToolButton = document.querySelector('.tool[data-tool="brush"]');
  brushToolButton.addEventListener('pointerdown', () => {
    clearTimeout(brushHoldTimer);
    brushHoldTriggered = false;
    brushHoldTimer = setTimeout(() => {
      brushHoldTriggered = true;
      openBrushSettings();
    }, 475);
  });
  brushToolButton.addEventListener('pointercancel', () => {
    clearTimeout(brushHoldTimer);
    if (brushHoldTriggered) setTimeout(() => { brushHoldTriggered = false; }, 700);
  });
  brushToolButton.addEventListener('pointerup', () => {
    clearTimeout(brushHoldTimer);
    if (brushHoldTriggered) setTimeout(() => { brushHoldTriggered = false; }, 700);
  });
  brushToolButton.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    brushHoldTriggered = true;
    openBrushSettings();
    setTimeout(() => { brushHoldTriggered = false; }, 700);
  });

  function setTool(nextTool) {
    tool = nextTool;
    document.querySelectorAll('.tool[data-tool]').forEach((button) => {
      button.classList.toggle('active', button.dataset.tool === tool);
    });
    const labels = {
      brush: ['✳', 'Pincel'], eraser: ['⌫', 'Borrador'], line: ['／', 'Línea'],
      rectangle: ['□', 'Rectángulo'], ellipse: ['◯', 'Elipse'], fill: ['◈', 'Relleno'],
    };
    $('#currentToolIcon').textContent = labels[tool]?.[0] || '✳';
    $('#currentToolName').textContent = labels[tool]?.[1] || 'Pincel';
    art.style.cursor = tool === 'eraser' ? 'cell' : 'crosshair';
  }

  function cameraCenterOnScreen() {
    const wrapRect = $('#stageWrap').getBoundingClientRect();
    const stage = $('#canvasStage');
    return {
      x: wrapRect.left + stage.offsetLeft + stage.offsetWidth / 2,
      y: wrapRect.top + stage.offsetTop + stage.offsetHeight / 2,
    };
  }
  function point(event) {
    const center = cameraCenterOnScreen();
    const dx = event.clientX - (center.x + panX);
    const dy = event.clientY - (center.y + panY);
    const radians = cameraRotation * Math.PI / 180;
    const localX = (dx * Math.cos(radians) + dy * Math.sin(radians)) / zoom;
    const localY = (-dx * Math.sin(radians) + dy * Math.cos(radians)) / zoom;
    const stage = $('#canvasStage');
    return {
      x: (localX + stage.offsetWidth / 2) / stage.offsetWidth * W,
      y: (localY + stage.offsetHeight / 2) / stage.offsetHeight * H,
    };
  }

  function setStrokeStyle(context) {
    context.lineWidth = size;
    context.lineCap = tool === 'brush' && brushTip === 'square' ? 'butt' : 'round';
    context.lineJoin = 'round';
    context.strokeStyle = color;
    context.globalAlpha = opacity;
  }

  function drawSegment(from, to) {
    ctx.save();
    setStrokeStyle(ctx);
    if (tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.globalAlpha = 1;
    }
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.restore();
  }

  function renderShape(to) {
    pctx.clearRect(0, 0, W, H);
    pctx.save();
    pctx.lineWidth = size;
    pctx.lineCap = 'round';
    pctx.strokeStyle = color;
    pctx.globalAlpha = opacity;
    pctx.beginPath();
    if (tool === 'line') {
      pctx.moveTo(startPoint.x, startPoint.y);
      pctx.lineTo(to.x, to.y);
    } else if (tool === 'rectangle') {
      pctx.rect(startPoint.x, startPoint.y, to.x - startPoint.x, to.y - startPoint.y);
    } else if (tool === 'ellipse') {
      pctx.ellipse((startPoint.x + to.x) / 2, (startPoint.y + to.y) / 2,
        Math.abs(to.x - startPoint.x) / 2, Math.abs(to.y - startPoint.y) / 2, 0, 0, Math.PI * 2);
    }
    pctx.stroke();
    pctx.restore();
  }

  function commitCanvasToCurrentFrame() {
    const frameContext = frames[current].getContext('2d');
    frameContext.clearRect(0, 0, W, H);
    frameContext.drawImage(art, 0, 0);
  }

  function showGestureHud(message, timeout = 0) {
    const hud = $('#gestureHud');
    $('#gestureHudText').textContent = message;
    hud.classList.add('visible');
    clearTimeout(gestureHideTimer);
    if (timeout) gestureHideTimer = setTimeout(() => hud.classList.remove('visible'), timeout);
  }
  function rotationLabel() {
    const rounded = Math.round(cameraRotation);
    return `${Object.is(rounded, -0) ? 0 : rounded}°`;
  }
  function applyCameraView() {
    const stage = $('#canvasStage');
    stage.style.transform = `translate3d(${panX}px, ${panY}px, 0) scale(${zoom}) rotate(${cameraRotation}deg)`;
    $('#zoomValue').textContent = `${Math.round(zoom * 100)}%`;
    $('#rotationValue').textContent = rotationLabel();
    const navigating = navigationMode || gestureMode === 'pan' || gestureMode === 'pinch';
    stage.classList.toggle('navigating', navigating);
    $('#stageWrap').classList.toggle('navigation-mode', navigating);
    art.style.cursor = gestureMode === 'pan' || gestureMode === 'pinch' ? 'grabbing' : navigationMode ? 'grab' : 'crosshair';
  }
  function setNavigationMode(enabled) {
    navigationMode = enabled;
    $('#handTool').classList.toggle('active', navigationMode);
    applyCameraView();
    if (navigationMode) showGestureHud('MOVER · arrastra con un dedo o usa dos dedos para zoom y rotación');
    else if (gestureMode === 'none') $('#gestureHud').classList.remove('visible');
  }
  $('#handTool').addEventListener('click', () => setNavigationMode(!navigationMode));

  function gestureMetrics() {
    const points = [...activePointers.values()].slice(0, 2);
    if (points.length < 2) return null;
    return {
      center: { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 },
      distance: Math.max(1, Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y)),
      angle: Math.atan2(points[1].y - points[0].y, points[1].x - points[0].x),
    };
  }
  function beginPinchGesture() {
    if (gestureMode === 'pinch') return;
    if (drawing && strokeFrameSnapshot) {
      frames[current] = strokeFrameSnapshot;
      undoStack = undoStackBeforeStroke;
      redoStack = redoStackBeforeStroke;
      drawing = false;
      drawPointerId = null;
      pctx.clearRect(0, 0, W, H);
      drawMain();
    }
    const metrics = gestureMetrics();
    if (!metrics) return;
    const screenCenter = cameraCenterOnScreen();
    const startDx = metrics.center.x - (screenCenter.x + panX);
    const startDy = metrics.center.y - (screenCenter.y + panY);
    const angle = cameraRotation * Math.PI / 180;
    const anchor = {
      x: (startDx * Math.cos(angle) + startDy * Math.sin(angle)) / zoom,
      y: (-startDx * Math.sin(angle) + startDy * Math.cos(angle)) / zoom,
    };
    gestureBaseline = {
      ...metrics, zoom, rotation: cameraRotation, panX, panY, anchor,
    };
    gestureMode = 'pinch';
    navigationStart = null;
    showGestureHud(`VISTA · ${Math.round(zoom * 100)}% · ${rotationLabel()}`);
    applyCameraView();
  }
  function updatePinchGesture() {
    if (!gestureBaseline) return;
    const metrics = gestureMetrics();
    if (!metrics) return;
    const distanceRatio = metrics.distance / gestureBaseline.distance;
    zoom = Math.max(0.2, Math.min(8, gestureBaseline.zoom * distanceRatio));
    let angleDelta = metrics.angle - gestureBaseline.angle;
    while (angleDelta > Math.PI) angleDelta -= Math.PI * 2;
    while (angleDelta < -Math.PI) angleDelta += Math.PI * 2;
    cameraRotation = gestureBaseline.rotation + angleDelta * 180 / Math.PI;
    const screenCenter = cameraCenterOnScreen();
    const rotatedAnchorX = Math.cos(cameraRotation * Math.PI / 180) * gestureBaseline.anchor.x
      - Math.sin(cameraRotation * Math.PI / 180) * gestureBaseline.anchor.y;
    const rotatedAnchorY = Math.sin(cameraRotation * Math.PI / 180) * gestureBaseline.anchor.x
      + Math.cos(cameraRotation * Math.PI / 180) * gestureBaseline.anchor.y;
    panX = metrics.center.x - screenCenter.x - zoom * rotatedAnchorX;
    panY = metrics.center.y - screenCenter.y - zoom * rotatedAnchorY;
    applyCameraView();
    showGestureHud(`VISTA · ${Math.round(zoom * 100)}% · ${rotationLabel()}`);
  }
  function fillAt(location) {
    const x = Math.floor(location.x);
    const y = Math.floor(location.y);
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const image = ctx.getImageData(0, 0, W, H);
    const pixels = image.data;
    const start = (y * W + x) * 4;
    const target = [pixels[start], pixels[start + 1], pixels[start + 2], pixels[start + 3]];
    const replacement = [parseInt(color.slice(1, 3), 16), parseInt(color.slice(3, 5), 16), parseInt(color.slice(5, 7), 16), 255];
    if (target.every((channel, index) => channel === replacement[index])) return;
    const threshold = fillTolerance * 2.55;
    const thresholdSquared = threshold * threshold * 3;
    const visited = new Uint8Array(W * H);
    const matches = (pixelIndex) => {
      if (visited[pixelIndex]) return false;
      const i = pixelIndex * 4;
      if (Math.abs(pixels[i + 3] - target[3]) > threshold) return false;
      if (target[3] < 8) return pixels[i + 3] < 8;
      const dr = pixels[i] - target[0];
      const dg = pixels[i + 1] - target[1];
      const db = pixels[i + 2] - target[2];
      return dr * dr + dg * dg + db * db <= thresholdSquared;
    };
    const stack = [[x, y]];
    while (stack.length) {
      const [seedX, seedY] = stack.pop();
      const seedIndex = seedY * W + seedX;
      if (!matches(seedIndex)) continue;
      let left = seedX;
      let right = seedX;
      while (left > 0 && matches(seedY * W + left - 1)) left--;
      while (right < W - 1 && matches(seedY * W + right + 1)) right++;
      for (let fillX = left; fillX <= right; fillX++) {
        const pixelIndex = seedY * W + fillX;
        const i = pixelIndex * 4;
        visited[pixelIndex] = 1;
        pixels[i] = replacement[0];
        pixels[i + 1] = replacement[1];
        pixels[i + 2] = replacement[2];
        pixels[i + 3] = replacement[3];
      }
      for (const neighborY of [seedY - 1, seedY + 1]) {
        if (neighborY < 0 || neighborY >= H) continue;
        let inRun = false;
        for (let scanX = left; scanX <= right; scanX++) {
          const matched = matches(neighborY * W + scanX);
          if (matched && !inRun) stack.push([scanX, neighborY]);
          inRun = matched;
        }
      }
    }
    pushHistory();
    ctx.putImageData(image, 0, 0);
    commitCanvasToCurrentFrame();
    drawOnion();
    syncFrameData();
    persist();
  }

  function openFillSettings() {
    $('#fillColorPreview').style.background = color;
    $('#fillColorHex').textContent = color.toUpperCase();
    $('#fillToleranceRange').value = fillTolerance;
    $('#fillToleranceValue').textContent = `${fillTolerance}%`;
    $('#fillSettingsModal').hidden = false;
  }
  const fillToolButton = document.querySelector('.tool[data-tool="fill"]');
  fillToolButton.addEventListener('pointerdown', () => {
    clearTimeout(fillHoldTimer);
    fillHoldTriggered = false;
    fillHoldTimer = setTimeout(() => {
      fillHoldTriggered = true;
      openFillSettings();
    }, 475);
  });
  fillToolButton.addEventListener('pointerup', () => {
    clearTimeout(fillHoldTimer);
    if (fillHoldTriggered) setTimeout(() => { fillHoldTriggered = false; }, 700);
  });
  fillToolButton.addEventListener('pointercancel', () => clearTimeout(fillHoldTimer));
  fillToolButton.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    fillHoldTriggered = true;
    openFillSettings();
    setTimeout(() => { fillHoldTriggered = false; }, 700);
  });
  $('#closeFillSettings').addEventListener('click', () => { $('#fillSettingsModal').hidden = true; });
  $('#fillSettingsModal').addEventListener('click', (event) => {
    if (event.target.id === 'fillSettingsModal') event.currentTarget.hidden = true;
  });
  $('#fillToleranceRange').addEventListener('input', (event) => {
    fillTolerance = Number(event.target.value);
    $('#fillToleranceValue').textContent = `${fillTolerance}%`;
    persist();
  });

  function beginDrawing(event) {
    drawing = true;
    drawPointerId = event.pointerId;
    strokeFrameSnapshot = makeCanvas();
    strokeFrameSnapshot.getContext('2d').drawImage(frames[current], 0, 0);
    undoStackBeforeStroke = undoStack.slice();
    redoStackBeforeStroke = redoStack.slice();
    pushHistory();
    startPoint = point(event);
    previousPoint = startPoint;
    if (tool === 'brush' || tool === 'eraser') {
      ctx.save();
      setStrokeStyle(ctx);
      if (tool === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.globalAlpha = 1;
      }
      ctx.beginPath();
      if (tool === 'brush' && brushTip === 'square') {
        ctx.rect(startPoint.x - size / 2, startPoint.y - size / 2, size, size);
      } else {
        ctx.arc(startPoint.x, startPoint.y, size / 2, 0, Math.PI * 2);
      }
      if (tool === 'eraser') ctx.fill();
      else {
        ctx.fillStyle = color;
        ctx.globalAlpha = opacity;
        ctx.fill();
      }
      ctx.restore();
    }
  }
  $('#stageWrap').addEventListener('pointerdown', (event) => {
    if (isPlaying || isVideoClipActive() || event.target.closest('button,input,canvas:not(#artCanvas)')) return;
    const location = point(event);
    const insideCanvas = location.x >= 0 && location.y >= 0 && location.x < W && location.y < H;
    const startedOnSurroundingSpace = !insideCanvas || event.target === $('#stageWrap');
    const shouldPan = navigationMode || startedOnSurroundingSpace;
    $('#stageWrap').setPointerCapture(event.pointerId);
    activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (activePointers.size >= 2) {
      beginPinchGesture();
      return;
    }
    if (shouldPan) {
      gestureMode = 'pan';
      navigationStart = { x: event.clientX, y: event.clientY, panX, panY };
      showGestureHud(startedOnSurroundingSpace && !navigationMode
        ? 'MOVER · arrastra desde el espacio exterior al lienzo'
        : 'MOVER · arrastra para desplazar el lienzo');
      applyCameraView();
      return;
    }
    if (tool === 'fill') {
      gestureMode = 'fill';
      fillAt(location);
      return;
    }
    gestureMode = 'draw';
    beginDrawing(event);
  });
  $('#stageWrap').addEventListener('pointermove', (event) => {
    if (activePointers.has(event.pointerId)) activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (activePointers.size >= 2) {
      if (gestureMode !== 'pinch') beginPinchGesture();
      updatePinchGesture();
      return;
    }
    if (gestureMode === 'pan' && navigationStart && activePointers.has(event.pointerId)) {
      panX = navigationStart.panX + event.clientX - navigationStart.x;
      panY = navigationStart.panY + event.clientY - navigationStart.y;
      applyCameraView();
      return;
    }
    if (!drawing || drawPointerId !== event.pointerId) return;
    const rawLocation = point(event);
    if (tool === 'brush' || tool === 'eraser') {
      const factor = tool === 'brush' ? smoothing * 0.82 : 0;
      const location = {
        x: previousPoint.x + (rawLocation.x - previousPoint.x) * (1 - factor),
        y: previousPoint.y + (rawLocation.y - previousPoint.y) * (1 - factor),
      };
      drawSegment(previousPoint, location);
      previousPoint = location;
    } else {
      renderShape(rawLocation);
    }
  });
  function endDraw(event) {
    if (!drawing || drawPointerId !== event.pointerId) return;
    drawing = false;
    drawPointerId = null;
    if (['line', 'rectangle', 'ellipse'].includes(tool)) {
      renderShape(point(event));
      ctx.drawImage(preview, 0, 0);
      pctx.clearRect(0, 0, W, H);
    } else {
      const last = point(event);
      if (Math.hypot(last.x - previousPoint.x, last.y - previousPoint.y) > 0.5) drawSegment(previousPoint, last);
    }
    commitCanvasToCurrentFrame();
    drawOnion();
    syncFrameData();
    persist();
    strokeFrameSnapshot = null;
    gestureMode = 'none';
    applyCameraView();
  }
  function endPointer(event) {
    const wasPinching = gestureMode === 'pinch';
    activePointers.delete(event.pointerId);
    if (wasPinching) {
      if (activePointers.size < 2) {
        gestureMode = 'none';
        gestureBaseline = null;
        activePointers.clear();
        drawPointerId = null;
        drawing = false;
        applyCameraView();
        showGestureHud(`VISTA · ${Math.round(zoom * 100)}% · ${rotationLabel()}`, 1100);
      }
      return;
    }
    if (gestureMode === 'pan') {
      if (activePointers.size === 0) {
        gestureMode = 'none';
        navigationStart = null;
        applyCameraView();
        showGestureHud(`MODO NAVEGACIÓN · ${Math.round(zoom * 100)}% · ${rotationLabel()}`, 1100);
      }
      return;
    }
    if (drawing && drawPointerId === event.pointerId) endDraw(event);
    activePointers.delete(event.pointerId);
    if (activePointers.size === 0) gestureMode = 'none';
  }
  $('#stageWrap').addEventListener('pointerup', endPointer);
  $('#stageWrap').addEventListener('pointercancel', endPointer);
  $('#stageWrap').addEventListener('dblclick', () => resetCameraView());

  document.querySelectorAll('.tool[data-tool]').forEach((button) => {
    button.addEventListener('click', () => {
      if (button.dataset.tool === 'brush' && brushHoldTriggered) {
        brushHoldTriggered = false;
        return;
      }
      if (button.dataset.tool === 'fill' && fillHoldTriggered) {
        fillHoldTriggered = false;
        return;
      }
      setTool(button.dataset.tool);
    });
  });
  $('#brushSize').addEventListener('input', (event) => {
    size = Number(event.target.value);
    updateBrushPreview();
    persist();
  });
  $('#thicknessRange').addEventListener('input', (event) => {
    size = Number(event.target.value);
    updateBrushPreview();
    persist();
  });
  $('#opacityRange').addEventListener('input', (event) => {
    opacity = Number(event.target.value) / 100;
    updateBrushPreview();
    persist();
  });
  function hexToHsv(hex) {
    const value = hex.replace('#', '');
    const r = parseInt(value.slice(0, 2), 16) / 255;
    const g = parseInt(value.slice(2, 4), 16) / 255;
    const b = parseInt(value.slice(4, 6), 16) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    let h = 0;
    if (delta) {
      if (max === r) h = 60 * (((g - b) / delta) % 6);
      else if (max === g) h = 60 * ((b - r) / delta + 2);
      else h = 60 * ((r - g) / delta + 4);
    }
    if (h < 0) h += 360;
    return { h, s: max === 0 ? 0 : delta / max, v: max };
  }
  function hsvToHex(h, s, v) {
    const chroma = v * s;
    const section = (((h % 360) + 360) % 360) / 60;
    const x = chroma * (1 - Math.abs((section % 2) - 1));
    const m = v - chroma;
    let rgb;
    if (section < 1) rgb = [chroma, x, 0];
    else if (section < 2) rgb = [x, chroma, 0];
    else if (section < 3) rgb = [0, chroma, x];
    else if (section < 4) rgb = [0, x, chroma];
    else if (section < 5) rgb = [x, 0, chroma];
    else rgb = [chroma, 0, x];
    return `#${rgb.map((channel) => Math.round((channel + m) * 255).toString(16).padStart(2, '0')).join('')}`;
  }
  function rememberColor(value) {
    colorRecents = [value.toLowerCase(), ...colorRecents.filter((item) => item.toLowerCase() !== value.toLowerCase())].slice(0, 10);
    try { localStorage.setItem('lig-color-recents', JSON.stringify(colorRecents)); } catch (error) { /* optional convenience */ }
    renderColorRecents();
    persist();
  }
  function updateColor(value, remember = false, preserveHsv = false) {
    if (!/^#[0-9a-f]{6}$/i.test(value)) return;
    color = value.toLowerCase();
    if (!preserveHsv) {
      const hsv = hexToHsv(color);
      if (hsv.s > 0) hue = hsv.h;
      saturation = hsv.s;
      brightness = hsv.v;
    }
    $('#colorPicker').value = color;
    $('#hexValue').textContent = color.toUpperCase();
    $('#hexInput').value = color.toUpperCase();
    $('#colorSwatch span').style.background = color;
    $('#selectedColorChip').style.background = color;
    updateBrushPreview();
    if (!$('#colorModal').hidden) drawSaturationValue();
    if (remember) rememberColor(color);
  }
  function drawSaturationValue() {
    const canvas = $('#svCanvas');
    const context = canvas.getContext('2d');
    const width = canvas.width;
    const height = canvas.height;
    context.clearRect(0, 0, width, height);
    context.fillStyle = `hsl(${hue}, 100%, 50%)`;
    context.fillRect(0, 0, width, height);
    const white = context.createLinearGradient(0, 0, width, 0);
    white.addColorStop(0, '#fff');
    white.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = white;
    context.fillRect(0, 0, width, height);
    const black = context.createLinearGradient(0, 0, 0, height);
    black.addColorStop(0, 'rgba(0,0,0,0)');
    black.addColorStop(1, '#000');
    context.fillStyle = black;
    context.fillRect(0, 0, width, height);
    $('#svCursor').style.left = `${saturation * 100}%`;
    $('#svCursor').style.top = `${(1 - brightness) * 100}%`;
    $('#hueRange').value = Math.round(hue);
  }
  function applyHsv(commit = false) {
    updateColor(hsvToHex(hue, saturation, brightness), false, true);
    drawSaturationValue();
    if (commit) rememberColor(color);
  }
  function openColorPicker() {
    colorBeforePicker = color;
    $('#colorModal').hidden = false;
    $('#hexInput').value = color.toUpperCase();
    drawSaturationValue();
    renderColorRecents();
  }
  function closeColorPicker(restore = false) {
    if (restore) updateColor(colorBeforePicker);
    $('#colorModal').hidden = true;
  }
  function renderColorRecents() {
    const container = $('#colorRecents');
    if (!container) return;
    container.innerHTML = '';
    colorRecents.forEach((value) => {
      const swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.style.setProperty('--swatch', value);
      swatch.title = value.toUpperCase();
      swatch.setAttribute('aria-label', value.toUpperCase());
      swatch.addEventListener('click', () => updateColor(value, true));
      container.appendChild(swatch);
    });
  }
  $('#colorSwatch').addEventListener('click', openColorPicker);
  $('#colorPicker').addEventListener('input', (event) => updateColor(event.target.value, true));
  $('#nativeColorButton').addEventListener('click', () => $('#colorPicker').click());
  $('#swatches').addEventListener('click', (event) => {
    const swatch = event.target.closest('button');
    if (swatch) updateColor(getComputedStyle(swatch).getPropertyValue('--swatch').trim(), true);
  });
  $('#brushColorSwatches').addEventListener('click', (event) => {
    const swatch = event.target.closest('button');
    if (swatch) updateColor(getComputedStyle(swatch).getPropertyValue('--swatch').trim(), true);
  });
  $('#colorPaletteLarge').addEventListener('click', (event) => {
    const swatch = event.target.closest('button');
    if (swatch) updateColor(getComputedStyle(swatch).getPropertyValue('--swatch').trim(), true);
  });
  $('#randomColorBtn').addEventListener('click', () => {
    const colors = ['#f46b55', '#f2b84b', '#65b99a', '#6091e8', '#9b75db', '#e787ab'];
    updateColor(colors[Math.floor(Math.random() * colors.length)], true);
  });
  $('#svCanvas').addEventListener('pointerdown', (event) => {
    $('#svCanvas').setPointerCapture(event.pointerId);
    updateSaturationValue(event);
  });
  $('#svCanvas').addEventListener('pointermove', (event) => {
    if (event.buttons || event.pressure > 0) updateSaturationValue(event);
  });
  $('#svCanvas').addEventListener('pointerup', () => rememberColor(color));
  $('#svCanvas').addEventListener('pointercancel', () => rememberColor(color));
  function updateSaturationValue(event) {
    const rect = $('#svCanvas').getBoundingClientRect();
    saturation = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    brightness = 1 - Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    applyHsv();
  }
  $('#hueRange').addEventListener('input', (event) => {
    hue = Number(event.target.value);
    applyHsv();
  });
  $('#hueRange').addEventListener('change', () => rememberColor(color));
  $('#hexInput').addEventListener('input', (event) => {
    let value = event.target.value.trim();
    if (/^[0-9a-f]{6}$/i.test(value)) value = `#${value}`;
    if (/^#[0-9a-f]{6}$/i.test(value)) updateColor(value);
  });
  $('#hexInput').addEventListener('change', () => rememberColor(color));
  $('#applyColor').addEventListener('click', () => closeColorPicker());
  $('#cancelColor').addEventListener('click', () => closeColorPicker(true));
  $('#closeColorModal').addEventListener('click', () => closeColorPicker(true));
  $('#colorModal').addEventListener('click', (event) => {
    if (event.target.id === 'colorModal') closeColorPicker(true);
  });
  $('#clearRecentColors').addEventListener('click', () => {
    colorRecents = [];
    try { localStorage.removeItem('lig-color-recents'); } catch (error) { /* optional convenience */ }
    renderColorRecents();
  });

  $('#addFrameBtn').addEventListener('click', () => {
    pushHistory();
    frames.splice(current + 1, 0, blankFrame());
    current += 1;
    drawMain();
    syncFrameData();
    persist();
    notify('Nuevo fotograma listo');
  });
  $('#duplicateFrameBtn').addEventListener('click', () => {
    pushHistory();
    const clone = makeCanvas();
    clone.getContext('2d').drawImage(frames[current], 0, 0);
    frames.splice(current + 1, 0, clone);
    current += 1;
    drawMain();
    syncFrameData();
    persist();
    notify('Fotograma duplicado');
  });
  $('#deleteFrameBtn').addEventListener('click', () => {
    if (frames.length <= 1) return notify('Debe quedar al menos un fotograma');
    pushHistory();
    frames.splice(current, 1);
    current = Math.min(current, frames.length - 1);
    drawMain();
    syncFrameData();
    persist();
    notify('Fotograma eliminado');
  });

  $('#clipsTool').addEventListener('click', openClips);
  $('#clipsMenuBtn').addEventListener('click', openClips);
  $('#newClipQuickBtn').addEventListener('click', showClipTypeMenu);
  $('#closeClips').addEventListener('click', () => {
    $('#clipsModal').hidden = true;
    $('#clipTypeMenu').hidden = true;
  });
  $('#clipsModal').addEventListener('click', (event) => {
    if (event.target.id === 'clipsModal') {
      event.currentTarget.hidden = true;
      $('#clipTypeMenu').hidden = true;
    }
  });
  $('#clipAddBtn').addEventListener('click', (event) => {
    event.stopPropagation();
    $('#clipTypeMenu').hidden = !$('#clipTypeMenu').hidden;
  });
  $('#addAnimationClipBtn').addEventListener('click', addAnimationClip);
  $('#addVideoClipBtn').addEventListener('click', addVideoClip);
  $('#clipsList').addEventListener('click', (event) => {
    const card = event.target.closest('.clip-layer-card');
    if (!card) return;
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'delete') removeClip(card.dataset.clipId);
    else selectClip(card.dataset.clipId);
  });
  $('#clipsTrack').addEventListener('click', (event) => {
    if (event.target.closest('.clip-resize')) return;
    const block = event.target.closest('.timeline-clip-block');
    if (block) selectClip(block.dataset.clipId);
  });
  $('#clipsTrack').addEventListener('pointerdown', (event) => {
    const handle = event.target.closest('[data-resize-clip]');
    if (!handle) return;
    const clip = clips.find((item) => item.id === handle.dataset.resizeClip);
    if (!clip) return;
    event.preventDefault();
    event.stopPropagation();
    clipResizeState = { id: clip.id, startX: event.clientX, duration: clip.duration || clip.frames.length };
    document.body.classList.add('clips-track-resize-active');
    handle.setPointerCapture?.(event.pointerId);
  });
  window.addEventListener('pointermove', (event) => {
    if (!clipResizeState) return;
    const clip = clips.find((item) => item.id === clipResizeState.id);
    if (!clip) return;
    const duration = Math.max(1, Math.min(240, Math.round(clipResizeState.duration + (event.clientX - clipResizeState.startX) / 59)));
    const block = $('#clipsTrack').querySelector(`[data-clip-id="${CSS.escape(clip.id)}"]`);
    if (block) {
      block.style.width = `${Math.max(45, duration * 59 - 4)}px`;
      const label = block.querySelector('small');
      if (label) label.textContent = `${duration}f`;
    }
  });
  window.addEventListener('pointerup', (event) => {
    if (!clipResizeState) return;
    const clip = clips.find((item) => item.id === clipResizeState.id);
    const duration = Math.max(1, Math.min(240, Math.round(clipResizeState.duration + (event.clientX - clipResizeState.startX) / 59)));
    clipResizeState = null;
    document.body.classList.remove('clips-track-resize-active');
    if (clip) applyClipDuration(clip, duration);
  });

  $('#importImageBtn').addEventListener('click', () => $('#imageInput').click());
  $('#imageInput').addEventListener('change', (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      pushHistory();
      const scale = Math.min(1, (W * 0.82) / image.width, (H * 0.82) / image.height);
      const width = image.width * scale;
      const height = image.height * scale;
      frames[current].getContext('2d').drawImage(image, (W - width) / 2, (H - height) / 2, width, height);
      URL.revokeObjectURL(url);
      drawMain();
      syncFrameData();
      persist();
      notify('Imagen agregada al fotograma');
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      notify('No se pudo abrir esa imagen');
    };
    image.src = url;
  });

  $('#onionBtn').addEventListener('click', toggleOnion);
  $('#onionToggle').addEventListener('click', toggleOnion);
  function toggleOnion() {
    onionOn = !onionOn;
    $('#onionBtn').classList.toggle('active', onionOn);
    $('#onionToggle').classList.toggle('selected', onionOn);
    drawOnion();
    notify(onionOn ? 'Piel de cebolla activada' : 'Piel de cebolla desactivada');
  }
  $('#gridBtn').addEventListener('click', (event) => {
    const enabled = $('#canvasGrid').classList.toggle('visible');
    event.currentTarget.classList.toggle('active', enabled);
  });
  function playbackTick() {
    current = (current + 1) % frames.length;
    drawMain();
    syncFrameData();
  }
  function startPlaybackTimer() {
    clearInterval(playTimer);
    playTimer = setInterval(playbackTick, 1000 / fps);
  }
  function setFps(value) {
    fps = value;
    $('#fpsLabel').textContent = value;
    $('#fpsMetric').innerHTML = `${value} <small>fps</small>`;
    $('#fpsControl').innerHTML = `${value} fps <span>⌄</span>`;
    if (isPlaying) startPlaybackTimer();
    syncFrameData();
    persist();
  }
  $('#fpsControl').addEventListener('click', () => {
    const values = [6, 8, 12, 15, 24];
    setFps(values[(values.indexOf(fps) + 1) % values.length]);
    notify(`Velocidad: ${fps} fps`);
  });
  function stopPlayback() {
    isPlaying = false;
    clearInterval(playTimer);
    syncFrameData();
  }
  function togglePlayback() {
    if (isVideoClipActive()) {
      notify('La reproducción de video estará disponible en una próxima versión');
      return;
    }
    if (isPlaying) {
      stopPlayback();
      return;
    }
    isPlaying = true;
    syncFrameData();
    startPlaybackTimer();
  }
  $('#playBtn').addEventListener('click', togglePlayback);
  function safeFileName(value) {
    return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }
  async function shareFile(name, data) {
    const file = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache });
    await Share.share({ title: name, text: 'Creado con Lig Animación 2D', files: [file.uri], dialogTitle: 'Compartir archivo' });
  }
  $('#exportBtn').addEventListener('click', async () => {
    const name = `${safeFileName(projectName)}-fotograma-${String(current + 1).padStart(2, '0')}.png`;
    const dataUrl = frameData(frames[current]);
    if (Capacitor.isNativePlatform()) {
      try {
        await shareFile(name, dataUrl.split(',')[1]);
        notify('Fotograma listo para compartir o guardar');
      } catch (error) {
        notify('No se pudo compartir el fotograma');
      }
    } else {
      const link = document.createElement('a');
      link.download = name;
      link.href = dataUrl;
      link.click();
      notify('Fotograma exportado como PNG');
    }
  });
  function currentProjectFile() {
    updateActiveRecord();
    return {
      format: 'lig-animation-project', version: 1, id: activeProjectId, name: projectName,
      width: W, height: H, fps, current, fillTolerance, activeClipId,
      brush: { size, opacity, smoothing, tip: brushTip, color }, frames: frames.map(frameData),
      clips: clips.map((clip) => clip.type === 'animation'
        ? { ...clip, frames: [...(clip.frames || [])] }
        : { id: clip.id, name: clip.name, type: 'video', duration: clip.duration || 24 }),
    };
  }
  $('#saveProjectBtn').addEventListener('click', async () => {
    const content = JSON.stringify(currentProjectFile());
    const name = `${safeFileName(projectName)}.lig.json`;
    if (Capacitor.isNativePlatform()) {
      try {
        const bytes = new TextEncoder().encode(content);
        let binary = '';
        for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        await shareFile(name, btoa(binary));
        notify('Proyecto listo para compartir o guardar');
      } catch (error) {
        notify('No se pudo compartir el proyecto');
      }
    } else {
      const blob = new Blob([content], { type: 'application/json' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = name;
      link.click();
      URL.revokeObjectURL(link.href);
      notify('Proyecto exportado como JSON');
    }
  });

  function defaultBrushSettings() {
    return { size: 5, opacity: 1, smoothing: 0.18, tip: 'round', color: '#26252b' };
  }
  function applyProjectBrush(settings = {}) {
    size = Math.max(1, Math.min(80, Number(settings.size) || 5));
    opacity = Math.max(0.01, Math.min(1, Number(settings.opacity) || 1));
    smoothing = Math.max(0, Math.min(0.8, Number(settings.smoothing ?? 0.18)));
    brushTip = settings.tip === 'square' ? 'square' : 'round';
    updateColor(/^#[0-9a-f]{6}$/i.test(settings.color || '') ? settings.color : '#26252b');
    updateBrushPreview();
  }
  function newProjectRecord(name, frameCanvases = [blankFrame()], projectFps = 12) {
    const id = createId();
    const savedFrames = frameCanvases.map(frameData);
    const clip = { id: createId(), name: 'Animación 1', type: 'animation', frames: [...savedFrames], current: 0, duration: savedFrames.length };
    return {
      id, name, fps: projectFps, current: 0, brush: defaultBrushSettings(),
      frames: [...savedFrames], clips: [clip], activeClipId: clip.id, updatedAt: Date.now(),
    };
  }
  function renderProjectList() {
    const list = $('#projectList');
    list.innerHTML = '';
    if (!projects.length) {
      const empty = document.createElement('div');
      empty.className = 'project-list-empty';
      empty.textContent = 'Aún no tienes proyectos. Crea uno para empezar.';
      list.appendChild(empty);
      return;
    }
    [...projects].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).forEach((project) => {
      const card = document.createElement('div');
      card.className = `project-card${project.id === activeProjectId ? ' active' : ''}`;
      const main = document.createElement('button');
      main.className = 'project-card-main';
      main.type = 'button';
      const preview = document.createElement('span');
      preview.className = 'project-card-preview';
      const image = document.createElement('img');
      image.alt = '';
      image.loading = 'lazy';
      const projectFrameIndex = Math.min(Number(project.current) || 0, Math.max(0, (project.frames?.length || 1) - 1));
      const previewData = project.id === activeProjectId && frames[current]
        ? frameData(frames[current]) : project.frames?.[projectFrameIndex];
      if (previewData) image.src = previewData;
      preview.appendChild(image);
      const details = document.createElement('span');
      details.className = 'project-card-details';
      const title = document.createElement('strong');
      title.textContent = project.name;
      const meta = document.createElement('span');
      const frameCount = project.id === activeProjectId ? frames.length : (project.frames?.length || 1);
      meta.textContent = `${frameCount} ${frameCount === 1 ? 'fotograma' : 'fotogramas'} · ${project.id === activeProjectId ? 'Abierto' : `${project.fps || 12} fps`}`;
      details.append(title, meta);
      main.append(preview, details);
      main.addEventListener('click', () => activateProject(project.id));
      const actions = document.createElement('div');
      actions.className = 'project-card-actions';
      const rename = document.createElement('button');
      rename.type = 'button';
      rename.title = 'Renombrar proyecto';
      rename.setAttribute('aria-label', `Renombrar ${project.name}`);
      rename.textContent = '✎';
      rename.addEventListener('click', () => renameProject(project.id));
      const duplicate = document.createElement('button');
      duplicate.type = 'button';
      duplicate.title = 'Duplicar proyecto';
      duplicate.setAttribute('aria-label', `Duplicar ${project.name}`);
      duplicate.textContent = '▣';
      duplicate.addEventListener('click', () => duplicateProject(project.id));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'delete-project';
      remove.title = 'Eliminar proyecto';
      remove.setAttribute('aria-label', `Eliminar ${project.name}`);
      remove.textContent = '⌫';
      remove.addEventListener('click', () => deleteProject(project.id));
      actions.append(rename, duplicate, remove);
      card.append(main, actions);
      list.appendChild(card);
    });
  }
  function openProjects() {
    if (isPlaying) stopPlayback();
    persist();
    renderProjectList();
    $('#projectsModal').hidden = false;
  }
  $('#openProjectsBtn').addEventListener('click', openProjects);
  $('#projectSettingsBtn').addEventListener('click', () => {
    $('#settingsProjectName').textContent = projectName;
    $('#projectSettingsModal').hidden = false;
  });
  $('#closeProjectSettings').addEventListener('click', () => { $('#projectSettingsModal').hidden = true; });
  $('#projectSettingsModal').addEventListener('click', (event) => {
    if (event.target.id === 'projectSettingsModal') event.currentTarget.hidden = true;
  });
  function leaveProject() {
    persist();
    if (isPlaying) stopPlayback();
    $('#projectSettingsModal').hidden = true;
    openProjects();
  }
  $('#leaveProjectBtn').addEventListener('click', leaveProject);
  $('#changeProjectBtn').addEventListener('click', leaveProject);
  $('#closeProjects').addEventListener('click', () => { $('#projectsModal').hidden = true; });
  async function activateProject(id) {
    const record = projects.find((project) => project.id === id);
    if (!record) return;
    if (id === activeProjectId) {
      $('#projectsModal').hidden = true;
      return;
    }
    persist();
    stopPlayback();
    const sequence = ++loadSequence;
    const incoming = await Promise.all((record.frames || []).map(restoreData));
    if (sequence !== loadSequence) return;
    activeProjectId = record.id;
    projectName = record.name || 'Sin título';
    fps = Number(record.fps) || 12;
    fillTolerance = Number.isFinite(Number(record.fillTolerance)) ? Math.max(0, Math.min(100, Number(record.fillTolerance))) : 18;
    frames = incoming.length ? incoming : [blankFrame()];
    current = Math.max(0, Math.min(Number(record.current) || 0, frames.length - 1));
    clips = (record.clips || []).map((clip) => clip.type === 'animation'
      ? { ...clip, frames: [...(clip.frames || [])] }
      : { ...clip });
    if (!clips.length) {
      const fallbackClip = makeAnimationClip('Animación 1', frames);
      clips = [fallbackClip];
    }
    activeClipId = clips.some((clip) => clip.id === record.activeClipId)
      ? record.activeClipId : (clips.find((clip) => clip.type === 'animation') || clips[0]).id;
    const loadedClip = activeClip();
    if (loadedClip?.type === 'animation' && loadedClip.frames?.length) {
      frames = await Promise.all(loadedClip.frames.map(restoreData));
      current = Math.max(0, Math.min(Number(loadedClip.current) || 0, frames.length - 1));
    }
    applyProjectBrush(record.brush);
    undoStack = [];
    redoStack = [];
    $('#projectName').textContent = projectName;
    $('#settingsProjectName').textContent = projectName;
    $('.info-card strong').textContent = projectName;
    setNavigationMode(false);
    setFpsDisplay();
    drawMain();
    syncFrameData();
    renderClips();
    renderProjectList();
    $('#projectsModal').hidden = true;
    resetCameraView();
    persist();
  }
  function setFpsDisplay() {
    $('#fpsLabel').textContent = fps;
    $('#fpsMetric').innerHTML = `${fps} <small>fps</small>`;
    $('#fpsControl').innerHTML = `${fps} fps <span>⌄</span>`;
  }
  $('#newProjectBtn').addEventListener('click', async () => {
    const name = prompt('Nombre del proyecto', 'Nuevo proyecto');
    if (!name || !name.trim()) return;
    persist();
    const record = newProjectRecord(name.trim());
    projects.push(record);
    await activateProject(record.id);
    renderProjectList();
    notify('Proyecto creado');
  });
  function duplicateProject(id) {
    if (id === activeProjectId) updateActiveRecord();
    const source = projects.find((project) => project.id === id);
    if (!source) return;
    const copiedClips = (source.clips || []).map((clip) => ({
      ...clip,
      id: createId(),
      ...(clip.type === 'animation' ? { frames: [...(clip.frames || [])] } : {}),
    }));
    const activeClipIndex = (source.clips || []).findIndex((clip) => clip.id === source.activeClipId);
    const copy = {
      ...source,
      id: createId(),
      name: `${source.name} (copia)`,
      frames: [...(source.frames || [])],
      clips: copiedClips,
      activeClipId: copiedClips[activeClipIndex]?.id || copiedClips[0]?.id || '',
      current: source.current || 0,
      updatedAt: Date.now(),
    };
    projects.push(copy);
    persist();
    renderProjectList();
    notify('Proyecto duplicado');
  }
  $('#duplicateProjectBtn').addEventListener('click', () => duplicateProject(activeProjectId));
  async function deleteProject(id) {
    if (projects.length <= 1) return notify('Crea otro proyecto antes de eliminar este');
    const record = projects.find((project) => project.id === id);
    if (!record || !confirm(`¿Eliminar “${record.name}”? Esta acción no se puede deshacer.`)) return;
    const wasActive = id === activeProjectId;
    projects = projects.filter((project) => project.id !== id);
    if (wasActive) {
      const next = projects[0];
      activeProjectId = '';
      await activateProject(next.id);
    } else {
      persist();
      renderProjectList();
    }
    notify('Proyecto eliminado');
  }
  function renameProject(id) {
    const record = projects.find((project) => project.id === id);
    if (!record) return;
    const name = prompt('Nuevo nombre del proyecto', record.name);
    if (!name || !name.trim()) return;
    record.name = name.trim();
    if (id === activeProjectId) {
      projectName = record.name;
      $('#projectName').textContent = projectName;
      $('#settingsProjectName').textContent = projectName;
      $('.info-card strong').textContent = projectName;
    }
    persist();
    renderProjectList();
    notify('Proyecto renombrado');
  }
  $('#renameBtn').addEventListener('click', () => renameProject(activeProjectId));

  $('#importProjectBtn').addEventListener('click', () => $('#projectFileInput').click());
  $('#projectFileInput').addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.frames) || !data.frames.length || !data.frames.every((frame) => typeof frame === 'string' && frame.startsWith('data:image/'))) {
        throw new Error('El JSON no contiene fotogramas compatibles.');
      }
      persist();
      const imported = {
        id: createId(), name: `${data.name || file.name.replace(/\.json$/i, '')} (importado)`,
        fps: Number(data.fps) || 12, current: Math.min(Number(data.current) || 0, data.frames.length - 1),
        brush: { ...defaultBrushSettings(), ...(data.brush || {}) },
        frames: data.frames, clips: Array.isArray(data.clips) ? data.clips : undefined,
        activeClipId: data.activeClipId, fillTolerance: data.fillTolerance, updatedAt: Date.now(),
      };
      projects.push(imported);
      await activateProject(imported.id);
      renderProjectList();
      notify('Proyecto importado');
    } catch (error) {
      console.error(error);
      notify('No se pudo importar. Elige un JSON exportado desde Lig.');
    }
  });

  function setZoom(value) {
    zoom = Math.max(0.2, Math.min(8, value));
    applyCameraView();
    showGestureHud(`VISTA · ${Math.round(zoom * 100)}% · ${rotationLabel()}`, 1200);
  }
  function resetCameraView() {
    zoom = 1;
    cameraRotation = 0;
    panX = 0;
    panY = 0;
    applyCameraView();
    showGestureHud('VISTA RESTABLECIDA · 100% · 0°', 1000);
  }
  $('#zoomIn').addEventListener('click', () => setZoom(zoom * 1.2));
  $('#zoomOut').addEventListener('click', () => setZoom(zoom / 1.2));
  $('#fitCanvas').addEventListener('click', resetCameraView);

  $('#helpBtn').addEventListener('click', () => { $('#helpModal').hidden = false; });
  $('#closeHelp').addEventListener('click', () => { $('#helpModal').hidden = true; });
  $('#helpModal').addEventListener('click', (event) => {
    if (event.target.id === 'helpModal') event.currentTarget.hidden = true;
  });
  function applyHistory(from, to) {
    if (!from.length) return;
    to.push({ frames: cloneFrames(), current });
    const state = from.pop();
    frames = state.frames;
    current = Math.min(state.current, frames.length - 1);
    drawMain();
    syncFrameData();
    persist();
  }
  $('#undoBtn').addEventListener('click', () => applyHistory(undoStack, redoStack));
  $('#redoBtn').addEventListener('click', () => applyHistory(redoStack, undoStack));

  function notify(message) {
    const element = $('#toast');
    element.textContent = message;
    element.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => element.classList.remove('show'), 2100);
  }
  document.addEventListener('keydown', (event) => {
    if (event.target.matches('input, textarea')) return;
    if (event.key === 'Escape') {
      $('#helpModal').hidden = true;
      $('#projectsModal').hidden = true;
      $('#projectSettingsModal').hidden = true;
      $('#brushSettingsModal').hidden = true;
      if (!$('#colorModal').hidden) closeColorPicker(true);
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      applyHistory(event.shiftKey ? redoStack : undoStack, event.shiftKey ? undoStack : redoStack);
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      $('#addFrameBtn').click();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'o') {
      event.preventDefault();
      openProjects();
      return;
    }
    if (event.code === 'Space') {
      event.preventDefault();
      if (!spaceDown) {
        spaceDown = true;
        togglePlayback();
      }
      return;
    }
    const key = event.key.toLowerCase();
    if (key === 'b') setTool('brush');
    if (key === 'e') setTool('eraser');
    if (key === 'i') $('#imageInput').click();
    if (key === 'l') setTool('line');
    if (key === 'r') setTool('rectangle');
    if (key === 'o') setTool('ellipse');
    if (key === 'v') setNavigationMode(!navigationMode);
  });
  document.addEventListener('keyup', (event) => {
    if (event.code === 'Space') spaceDown = false;
  });

  function normalizeProjectRecord(project) {
    const id = typeof project.id === 'string' ? project.id : createId();
    const savedFrames = Array.isArray(project.frames) ? project.frames : [];
    const savedClips = Array.isArray(project.clips) ? project.clips.filter((clip) => clip && (clip.type === 'animation' || clip.type === 'video')).map((clip, index) => {
      const clipId = typeof clip.id === 'string' ? clip.id : createId();
      if (clip.type === 'video') return { id: clipId, name: typeof clip.name === 'string' ? clip.name : `Video ${index + 1}`, type: 'video', duration: Math.max(1, Math.min(240, Number(clip.duration) || 24)) };
      const clipFrames = Array.isArray(clip.frames) && clip.frames.length ? clip.frames.filter((frame) => typeof frame === 'string' && frame.startsWith('data:image/')) : savedFrames;
      return { id: clipId, name: typeof clip.name === 'string' ? clip.name : `Animación ${index + 1}`, type: 'animation', frames: clipFrames, current: Math.max(0, Number(clip.current) || 0), duration: clipFrames.length || 1 };
    }) : [];
    const clips = savedClips.length ? savedClips : [{ id: createId(), name: 'Animación 1', type: 'animation', frames: [...savedFrames], current: Number(project.current) || 0, duration: savedFrames.length || 1 }];
    return {
      id,
      name: typeof project.name === 'string' && project.name.trim() ? project.name : 'Sin título',
      fps: Number(project.fps) || 12,
      current: Number(project.current) || 0,
      fillTolerance: Number.isFinite(Number(project.fillTolerance)) ? Math.max(0, Math.min(100, Number(project.fillTolerance))) : 18,
      brush: { ...defaultBrushSettings(), ...(project.brush || {}) },
      frames: savedFrames,
      clips,
      activeClipId: clips.some((clip) => clip.id === project.activeClipId) ? project.activeClipId : clips.find((clip) => clip.type === 'animation')?.id || clips[0].id,
      updatedAt: Number(project.updatedAt) || Date.now(),
    };
  }
  async function init() {
    const stored = await readProjectLibrary();
    if (stored && Array.isArray(stored.projects) && stored.projects.length) {
      projects = stored.projects.map(normalizeProjectRecord);
      activeProjectId = projects.some((project) => project.id === stored.activeProjectId)
        ? stored.activeProjectId : projects[0].id;
    } else {
      let legacy;
      try {
        legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null');
      } catch (error) {
        legacy = null;
      }
      if (legacy && Array.isArray(legacy.frames) && legacy.frames.length) {
        const migrated = normalizeProjectRecord({ ...legacy, id: createId(), updatedAt: Date.now() });
        projects = [migrated];
        activeProjectId = migrated.id;
      } else {
        const demo = newProjectRecord('Pequeño salto', Array.from({ length: 8 }, (_, index) => seedFrame(index)));
        projects = [demo];
        activeProjectId = demo.id;
      }
    }
    const record = activeRecord();
    projectName = record.name;
    fps = Number(record.fps) || 12;
    fillTolerance = Number.isFinite(Number(record.fillTolerance)) ? Math.max(0, Math.min(100, Number(record.fillTolerance))) : 18;
    applyProjectBrush(record.brush);
    try {
      const savedRecents = JSON.parse(localStorage.getItem('lig-color-recents') || '[]');
      colorRecents = Array.isArray(savedRecents) ? savedRecents.filter((item) => /^#[0-9a-f]{6}$/i.test(item)).slice(0, 10) : [];
    } catch (error) { colorRecents = []; }
    renderColorRecents();
    frames = await Promise.all((record.frames || []).map(restoreData));
    if (!frames.length) frames = [blankFrame()];
    current = Math.max(0, Math.min(Number(record.current) || 0, frames.length - 1));
    clips = (record.clips || []).map((clip) => clip.type === 'animation'
      ? { ...clip, frames: [...(clip.frames || [])] }
      : { ...clip });
    if (!clips.length) clips = [makeAnimationClip('Animación 1', frames)];
    activeClipId = clips.some((clip) => clip.id === record.activeClipId)
      ? record.activeClipId : (clips.find((clip) => clip.type === 'animation') || clips[0]).id;
    const startupClip = activeClip();
    if (startupClip?.type === 'animation' && startupClip.frames?.length) {
      frames = await Promise.all(startupClip.frames.map(restoreData));
      current = Math.max(0, Math.min(Number(startupClip.current) || 0, frames.length - 1));
    }
    $('#projectName').textContent = projectName;
    $('#settingsProjectName').textContent = projectName;
    $('.info-card strong').textContent = projectName;
    setFpsDisplay();
    resetCameraView();
    drawMain();
    syncFrameData();
    renderClips();
    persist();
    openProjects();
  }

  init();
})();
