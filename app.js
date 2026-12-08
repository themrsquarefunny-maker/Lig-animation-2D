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
  let current = 0;
  let fps = 12;
  let tool = 'brush';
  let color = '#26252b';
  let size = 5;
  let opacity = 1;
  let drawing = false;
  let startPoint = null;
  let previousPoint = null;
  let onionOn = false;
  let isPlaying = false;
  let playTimer = null;
  let zoom = 1;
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
    if (!project || !frames.length) return;
    project.name = projectName;
    project.fps = fps;
    project.current = current;
    project.frames = frames.map(frameData);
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
  }

  function selectFrame(index) {
    current = Math.max(0, Math.min(frames.length - 1, index));
    drawMain();
    syncFrameData();
    persist();
  }

  function updateBrushPreview() {
    const diameter = Math.max(3, Math.min(32, size * 1.5));
    $('#brushPreview').style.width = `${diameter}px`;
    $('#brushPreview').style.height = `${diameter}px`;
    $('#brushPreview').style.background = color;
    $('#brushPreview').style.opacity = opacity;
  }

  function setTool(nextTool) {
    tool = nextTool;
    document.querySelectorAll('.tool[data-tool]').forEach((button) => {
      button.classList.toggle('active', button.dataset.tool === tool);
    });
    const labels = {
      brush: ['✳', 'Pincel'], eraser: ['⌫', 'Borrador'], line: ['／', 'Línea'],
      rectangle: ['□', 'Rectángulo'], ellipse: ['◯', 'Elipse'],
    };
    $('#currentToolIcon').textContent = labels[tool][0];
    $('#currentToolName').textContent = labels[tool][1];
    art.style.cursor = tool === 'eraser' ? 'cell' : 'crosshair';
  }

  function point(event) {
    const rect = art.getBoundingClientRect();
    return { x: ((event.clientX - rect.left) / rect.width) * W, y: ((event.clientY - rect.top) / rect.height) * H };
  }

  function setStrokeStyle(context) {
    context.lineWidth = size;
    context.lineCap = 'round';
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

  art.addEventListener('pointerdown', (event) => {
    if (isPlaying) return;
    art.setPointerCapture(event.pointerId);
    drawing = true;
    startPoint = point(event);
    previousPoint = startPoint;
    pushHistory();
    if (tool === 'brush' || tool === 'eraser') {
      ctx.save();
      setStrokeStyle(ctx);
      if (tool === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.globalAlpha = 1;
      }
      ctx.beginPath();
      ctx.arc(startPoint.x, startPoint.y, size / 2, 0, Math.PI * 2);
      if (tool === 'eraser') ctx.fill();
      else {
        ctx.fillStyle = color;
        ctx.globalAlpha = opacity;
        ctx.fill();
      }
      ctx.restore();
    }
  });
  art.addEventListener('pointermove', (event) => {
    if (!drawing) return;
    const location = point(event);
    if (tool === 'brush' || tool === 'eraser') {
      drawSegment(previousPoint, location);
      previousPoint = location;
    } else {
      renderShape(location);
    }
  });
  function endDraw(event) {
    if (!drawing) return;
    drawing = false;
    if (['line', 'rectangle', 'ellipse'].includes(tool)) {
      renderShape(point(event));
      ctx.drawImage(preview, 0, 0);
      pctx.clearRect(0, 0, W, H);
    }
    // Keep the visible canvas and the frame model in sync; previously only the visible
    // canvas changed, so switching frames discarded the user's drawing.
    commitCanvasToCurrentFrame();
    drawOnion();
    syncFrameData();
    persist();
  }
  art.addEventListener('pointerup', endDraw);
  art.addEventListener('pointercancel', endDraw);

  document.querySelectorAll('.tool[data-tool]').forEach((button) => {
    button.addEventListener('click', () => setTool(button.dataset.tool));
  });
  $('#brushSize').addEventListener('input', (event) => {
    size = Number(event.target.value);
    $('#sizeValue').textContent = `${size} px`;
    $('#thicknessRange').value = size;
    $('#thicknessLabel').textContent = `${size} px`;
    updateBrushPreview();
  });
  $('#thicknessRange').addEventListener('input', (event) => {
    $('#brushSize').value = event.target.value;
    $('#brushSize').dispatchEvent(new Event('input'));
  });
  $('#opacityRange').addEventListener('input', (event) => {
    opacity = Number(event.target.value) / 100;
    $('#opacityValue').textContent = `${event.target.value}%`;
    updateBrushPreview();
  });
  function updateColor(value) {
    color = value;
    $('#colorPicker').value = value;
    $('#hexValue').textContent = value.toUpperCase();
    $('#colorSwatch span').style.background = value;
    updateBrushPreview();
  }
  $('#colorSwatch').addEventListener('click', () => $('#colorPicker').click());
  $('#colorPicker').addEventListener('input', (event) => updateColor(event.target.value));
  $('#swatches').addEventListener('click', (event) => {
    const swatch = event.target.closest('button');
    if (swatch) updateColor(getComputedStyle(swatch).getPropertyValue('--swatch').trim());
  });
  $('#randomColorBtn').addEventListener('click', () => {
    const colors = ['#f46b55', '#f2b84b', '#65b99a', '#6091e8', '#9b75db', '#e787ab'];
    updateColor(colors[Math.floor(Math.random() * colors.length)]);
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
    if (isPlaying) {
      stopPlayback();
      return;
    }
    isPlaying = true;
    syncFrameData();
    startPlaybackTimer();
  }
  $('#playBtn').addEventListener('click', togglePlayback);
  $('#zoomIn').addEventListener('click', () => setZoom(zoom + 0.1));
  $('#zoomOut').addEventListener('click', () => setZoom(zoom - 0.1));
  $('#fitCanvas').addEventListener('click', () => setZoom(1));
  function setZoom(value) {
    zoom = Math.max(0.6, Math.min(1.5, value));
    art.parentElement.style.width = `${Math.min(98, 76 * zoom)}%`;
    $('#zoomValue').textContent = `${Math.round(zoom * 100)}%`;
  }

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
    return {
      format: 'lig-animation-project', version: 1, id: activeProjectId, name: projectName,
      width: W, height: H, fps, current, frames: frames.map(frameData),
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

  function newProjectRecord(name, frameCanvases = [blankFrame()], projectFps = 12) {
    return {
      id: createId(), name, fps: projectFps, current: 0,
      frames: frameCanvases.map(frameData), updatedAt: Date.now(),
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
      const title = document.createElement('strong');
      title.textContent = project.name;
      const meta = document.createElement('span');
      const frameCount = project.id === activeProjectId ? frames.length : (project.frames?.length || 1);
      meta.textContent = `${frameCount} ${frameCount === 1 ? 'fotograma' : 'fotogramas'} · ${project.id === activeProjectId ? 'Abierto' : `${project.fps || 12} fps`}`;
      main.append(title, meta);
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
  $('#closeProjects').addEventListener('click', () => { $('#projectsModal').hidden = true; });
  $('#projectsModal').addEventListener('click', (event) => {
    if (event.target.id === 'projectsModal') event.currentTarget.hidden = true;
  });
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
    frames = incoming.length ? incoming : [blankFrame()];
    current = Math.max(0, Math.min(Number(record.current) || 0, frames.length - 1));
    undoStack = [];
    redoStack = [];
    $('#projectName').textContent = projectName;
    $('.info-card strong').textContent = projectName;
    setFpsDisplay();
    drawMain();
    syncFrameData();
    renderProjectList();
    $('#projectsModal').hidden = true;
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
    const copy = {
      ...source,
      id: createId(),
      name: `${source.name} (copia)`,
      frames: [...(source.frames || [])],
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
        frames: data.frames, updatedAt: Date.now(),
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
    zoom = Math.max(0.6, Math.min(1.5, value));
    art.parentElement.style.width = `${Math.min(98, 76 * zoom)}%`;
    $('#zoomValue').textContent = `${Math.round(zoom * 100)}%`;
  }
  $('#zoomIn').addEventListener('click', () => setZoom(zoom + 0.1));
  $('#zoomOut').addEventListener('click', () => setZoom(zoom - 0.1));
  $('#fitCanvas').addEventListener('click', () => setZoom(1));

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
  });
  document.addEventListener('keyup', (event) => {
    if (event.code === 'Space') spaceDown = false;
  });

  function normalizeProjectRecord(project) {
    return {
      id: typeof project.id === 'string' ? project.id : createId(),
      name: typeof project.name === 'string' && project.name.trim() ? project.name : 'Sin título',
      fps: Number(project.fps) || 12,
      current: Number(project.current) || 0,
      frames: Array.isArray(project.frames) ? project.frames : [],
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
    frames = await Promise.all((record.frames || []).map(restoreData));
    if (!frames.length) frames = [blankFrame()];
    current = Math.max(0, Math.min(Number(record.current) || 0, frames.length - 1));
    $('#projectName').textContent = projectName;
    $('.info-card strong').textContent = projectName;
    setFpsDisplay();
    drawMain();
    syncFrameData();
    persist();
  }

  init();
})();
