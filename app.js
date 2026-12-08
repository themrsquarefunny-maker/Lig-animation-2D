import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

(() => {
  const W = 1280, H = 720;
  const $ = (s) => document.querySelector(s);
  const art = $('#artCanvas'), onion = $('#onionCanvas'), preview = $('#previewCanvas');
  [art,onion,preview].forEach(c=>{c.width=W;c.height=H;});
  const ctx = art.getContext('2d'), octx = onion.getContext('2d'), pctx = preview.getContext('2d');
  const framesRow = $('#framesRow'), ruler = $('#frameRuler'), playhead = $('#playhead');
  let frames = [], current = 0, tool = 'brush', color = '#26252b', size = 5, opacity = 1;
  let drawing = false, startPoint = null, previousPoint = null, snapshot = null;
  let onionOn = false, isPlaying = false, playTimer = null, zoom = 1, spaceDown = false;
  let undoStack = [], redoStack = [], toastTimer = null, projectName = 'Pequeño salto';

  function makeCanvas(){const c=document.createElement('canvas');c.width=W;c.height=H;return c;}
  function seedFrame(index){
    const c=makeCanvas(), g=c.getContext('2d');
    // Ground and tiny motion accents give the starter project a readable animation exercise.
    g.save();g.strokeStyle='#ede7df';g.lineWidth=2;g.beginPath();g.moveTo(110,570);g.lineTo(1170,570);g.stroke();g.restore();
    const t=index/7, bounce=Math.abs(Math.sin(t*Math.PI*2));
    const x=270+t*680, y=468-bounce*175, squash= index===0||index===4 ? 1.07 : 1;
    g.save();g.translate(x,y);g.scale(1/squash,squash);
    // Soft shadow
    g.save();g.globalAlpha=.13+(1-bounce)*.12;g.fillStyle='#49454b';g.beginPath();g.ellipse(0,116,55+bounce*28,9,0,0,Math.PI*2);g.fill();g.restore();
    // Character body
    g.fillStyle='#f47d60';g.strokeStyle='#342b2a';g.lineWidth=5;g.lineJoin='round';g.beginPath();g.moveTo(-48,18);g.bezierCurveTo(-60,-18,-45,-75,-13,-88);g.bezierCurveTo(15,-101,49,-75,49,-36);g.bezierCurveTo(58,4,38,31,2,34);g.bezierCurveTo(-21,37,-40,31,-48,18);g.closePath();g.fill();g.stroke();
    // Ear / tuft
    g.fillStyle='#f47d60';g.beginPath();g.moveTo(-17,-78);g.quadraticCurveTo(-35,-124,-4,-96);g.quadraticCurveTo(2,-89,3,-82);g.fill();g.stroke();
    // Face, one blink on frame 6
    g.fillStyle='#29272a';
    if(index===5){g.lineWidth=4;g.beginPath();g.moveTo(5,-44);g.quadraticCurveTo(12,-50,19,-44);g.stroke();}
    else {g.beginPath();g.ellipse(12,-44,4,6,0,0,Math.PI*2);g.fill();}
    g.beginPath();g.ellipse(34,-39,3,4,0,0,Math.PI*2);g.fill();
    g.strokeStyle='#342b2a';g.lineWidth=3;g.beginPath();g.arc(22,-28,9,.2,1.4);g.stroke();
    // Small foot accent
    g.strokeStyle='#342b2a';g.lineWidth=4;g.lineCap='round';g.beginPath();g.moveTo(-23,27);g.lineTo(-32,39);g.moveTo(24,26);g.lineTo(34,37);g.stroke();
    g.restore();
    // Sparkle motion cues, shifting around the character
    if(index===2||index===3){g.strokeStyle='#f1bd56';g.lineWidth=4;g.lineCap='round';g.beginPath();g.moveTo(x-93,y-53);g.lineTo(x-105,y-61);g.moveTo(x+78,y-83);g.lineTo(x+91,y-94);g.stroke();}
    return c;
  }
  function blankFrame(){const c=makeCanvas();return c;}
  function frameData(c){return c.toDataURL('image/png');}
  function restoreData(data){return new Promise(resolve=>{const c=makeCanvas(),im=new Image();im.onload=()=>{c.getContext('2d').drawImage(im,0,0,W,H);resolve(c)};im.onerror=()=>resolve(c);im.src=data;});}
  function drawMain(){ctx.clearRect(0,0,W,H);ctx.drawImage(frames[current],0,0);drawOnion();updateBrushPreview();}
  function drawOnion(){octx.clearRect(0,0,W,H);if(!onionOn||frames.length<2)return;
    if(current>0){octx.save();octx.globalAlpha=.18;octx.drawImage(frames[current-1],0,0);octx.globalCompositeOperation='source-atop';octx.fillStyle='#f37c65';octx.fillRect(0,0,W,H);octx.restore();}
    if(current<frames.length-1){octx.save();octx.globalAlpha=.12;octx.drawImage(frames[current+1],0,0);octx.globalCompositeOperation='source-atop';octx.fillStyle='#5c9bea';octx.fillRect(0,0,W,H);octx.restore();}
  }
  function pushHistory(){undoStack.push({frames:frames.map(c=>{const clone=makeCanvas();clone.getContext('2d').drawImage(c,0,0);return clone}),current});if(undoStack.length>15)undoStack.shift();redoStack=[];}
  function setSaveStatus(text='Guardado'){const state=$('.save-state');state.innerHTML=`<i></i> ${text}`;}
  let saveDelay;
  function persist(){setSaveStatus('Guardando…');clearTimeout(saveDelay);saveDelay=setTimeout(()=>{try{localStorage.setItem('lig-project',JSON.stringify({name:projectName,fps,frames:frames.map(frameData),current}));setSaveStatus('Guardado');}catch(e){setSaveStatus('En este dispositivo');}},350);}
  function syncFrameData(){framesRow.innerHTML='';ruler.innerHTML='';frames.forEach((frame,i)=>{
    const tick=document.createElement('div');tick.className='ruler-tick';tick.textContent=String(i+1).padStart(2,'0');ruler.appendChild(tick);
    const cell=document.createElement('button');cell.className='frame-cell'+(i===current?' selected':'');cell.setAttribute('aria-label',`Fotograma ${i+1}`);cell.title=`Fotograma ${i+1}`;
    const thumb=document.createElement('canvas');thumb.width=160;thumb.height=90;thumb.getContext('2d').drawImage(frame,0,0,160,90);cell.appendChild(thumb);
    const num=document.createElement('span');num.className='frame-number';num.textContent=String(i+1).padStart(2,'0');cell.appendChild(num);
    cell.addEventListener('click',()=>selectFrame(i));framesRow.appendChild(cell);
  });
    $('#frameStatus').textContent=`Fotograma ${current+1} de ${frames.length}`;
    $('#frameCountMetric').textContent=String(frames.length).padStart(2,'0');
    $('#durationLabel').textContent=`${(frames.length/fps).toFixed(1).replace('.',',')} s`;
    playhead.style.left=`${current*59+28}px`;
    $('#playBtn').classList.toggle('playing',isPlaying);
    $('#playBtn').innerHTML=isPlaying?'<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zm7 0h4v14h-4z"/></svg><span>Pausar</span>':'<svg viewBox="0 0 24 24"><path d="m8 5 12 7-12 7z"/></svg><span>Reproducir</span>';
  }
  function selectFrame(i){current=Math.max(0,Math.min(frames.length-1,i));drawMain();syncFrameData();persist();}
  function updateBrushPreview(){const d=Math.max(3,Math.min(32,size*1.5));$('#brushPreview').style.width=d+'px';$('#brushPreview').style.height=d+'px';$('#brushPreview').style.background=color;$('#brushPreview').style.opacity=opacity;}
  function setTool(next){tool=next;document.querySelectorAll('.tool[data-tool]').forEach(b=>b.classList.toggle('active',b.dataset.tool===tool));const labels={brush:['✳','Pincel'],eraser:['⌫','Borrador'],line:['／','Línea'],rectangle:['□','Rectángulo'],ellipse:['◯','Elipse']};$('#currentToolIcon').textContent=labels[tool][0];$('#currentToolName').textContent=labels[tool][1];art.style.cursor=tool==='eraser'?'cell':'crosshair';}
  function point(e){const r=art.getBoundingClientRect();return {x:(e.clientX-r.left)/r.width*W,y:(e.clientY-r.top)/r.height*H};}
  function strokeStyle(c){c.lineWidth=size;c.lineCap='round';c.lineJoin='round';c.strokeStyle=color;c.globalAlpha=opacity;}
  function drawSegment(a,b){ctx.save();strokeStyle(ctx);if(tool==='eraser'){ctx.globalCompositeOperation='destination-out';ctx.globalAlpha=1;}ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();ctx.restore();}
  function renderShape(to){pctx.clearRect(0,0,W,H);pctx.save();pctx.lineWidth=size;pctx.lineCap='round';pctx.strokeStyle=color;pctx.globalAlpha=opacity;pctx.beginPath();if(tool==='line'){pctx.moveTo(startPoint.x,startPoint.y);pctx.lineTo(to.x,to.y);}else if(tool==='rectangle'){pctx.rect(startPoint.x,startPoint.y,to.x-startPoint.x,to.y-startPoint.y);}else if(tool==='ellipse'){pctx.ellipse((startPoint.x+to.x)/2,(startPoint.y+to.y)/2,Math.abs(to.x-startPoint.x)/2,Math.abs(to.y-startPoint.y)/2,0,0,Math.PI*2);}pctx.stroke();pctx.restore();}
  art.addEventListener('pointerdown',e=>{if(isPlaying)return;art.setPointerCapture(e.pointerId);drawing=true;startPoint=point(e);previousPoint=startPoint;pushHistory();snapshot=true;if(tool==='brush'||tool==='eraser'){ctx.save();strokeStyle(ctx);if(tool==='eraser'){ctx.globalCompositeOperation='destination-out';ctx.globalAlpha=1;}ctx.beginPath();ctx.arc(startPoint.x,startPoint.y,size/2,0,Math.PI*2);if(tool==='eraser')ctx.fill();else{ctx.fillStyle=color;ctx.globalAlpha=opacity;ctx.fill();}ctx.restore();}});
  art.addEventListener('pointermove',e=>{if(!drawing)return;const p=point(e);if(tool==='brush'||tool==='eraser'){drawSegment(previousPoint,p);previousPoint=p;}else renderShape(p);});
  function endDraw(e){if(!drawing)return;drawing=false;if(['line','rectangle','ellipse'].includes(tool)){renderShape(point(e));ctx.drawImage(preview,0,0);pctx.clearRect(0,0,W,H);}syncFrameData();persist();}
  art.addEventListener('pointerup',endDraw);art.addEventListener('pointercancel',endDraw);
  document.querySelectorAll('.tool[data-tool]').forEach(b=>b.addEventListener('click',()=>setTool(b.dataset.tool)));
  $('#brushSize').addEventListener('input',e=>{size=+e.target.value;$('#sizeValue').textContent=`${size} px`;$('#thicknessRange').value=size;$('#thicknessLabel').textContent=`${size} px`;updateBrushPreview();});
  $('#thicknessRange').addEventListener('input',e=>{$('#brushSize').value=e.target.value;$('#brushSize').dispatchEvent(new Event('input'));});
  $('#opacityRange').addEventListener('input',e=>{opacity=+e.target.value/100;$('#opacityValue').textContent=`${e.target.value}%`;updateBrushPreview();});
  function updateColor(value){color=value;$('#colorPicker').value=value;$('#hexValue').textContent=value.toUpperCase();$('#colorSwatch span').style.background=value;updateBrushPreview();}
  $('#colorSwatch').addEventListener('click',()=>$('#colorPicker').click());$('#colorPicker').addEventListener('input',e=>updateColor(e.target.value));
  $('#swatches').addEventListener('click',e=>{const b=e.target.closest('button');if(b)updateColor(getComputedStyle(b).getPropertyValue('--swatch').trim());});
  $('#randomColorBtn').addEventListener('click',()=>{const colors=['#f46b55','#f2b84b','#65b99a','#6091e8','#9b75db','#e787ab'];updateColor(colors[Math.floor(Math.random()*colors.length)]);});
  $('#addFrameBtn').addEventListener('click',()=>{pushHistory();frames.splice(current+1,0,blankFrame());current++;drawMain();syncFrameData();persist();notify('Nuevo fotograma listo');});
  $('#duplicateFrameBtn').addEventListener('click',()=>{pushHistory();const c=makeCanvas();c.getContext('2d').drawImage(frames[current],0,0);frames.splice(current+1,0,c);current++;drawMain();syncFrameData();persist();notify('Fotograma duplicado');});
  $('#deleteFrameBtn').addEventListener('click',()=>{if(frames.length<=1){notify('Debe quedar al menos un fotograma');return;}pushHistory();frames.splice(current,1);current=Math.min(current,frames.length-1);drawMain();syncFrameData();persist();notify('Fotograma eliminado');});
  $('#onionBtn').addEventListener('click',toggleOnion);$('#onionToggle').addEventListener('click',toggleOnion);
  function toggleOnion(){onionOn=!onionOn;$('#onionBtn').classList.toggle('active',onionOn);$('#onionToggle').classList.toggle('selected',onionOn);drawOnion();notify(onionOn?'Piel de cebolla activada':'Piel de cebolla desactivada');}
  $('#gridBtn').addEventListener('click',e=>{const enabled=$('#canvasGrid').classList.toggle('visible');e.currentTarget.classList.toggle('active',enabled);});
  function setFps(v){fps=v;$('#fpsLabel').textContent=v;$('#fpsMetric').innerHTML=`${v} <small>fps</small>`;$('#fpsControl').innerHTML=`${v} fps <span>⌄</span>`;syncFrameData();persist();}
  $('#fpsControl').addEventListener('click',()=>{const values=[6,8,12,15,24];setFps(values[(values.indexOf(fps)+1)%values.length]);notify(`Velocidad: ${fps} fps`);});
  function stopPlayback(){isPlaying=false;clearInterval(playTimer);syncFrameData();}
  function togglePlayback(){if(isPlaying){stopPlayback();return;}isPlaying=true;syncFrameData();playTimer=setInterval(()=>{current=(current+1)%frames.length;drawMain();syncFrameData();},1000/fps);}
  $('#playBtn').addEventListener('click',togglePlayback);
  $('#zoomIn').addEventListener('click',()=>setZoom(zoom+.1));$('#zoomOut').addEventListener('click',()=>setZoom(zoom-.1));$('#fitCanvas').addEventListener('click',()=>setZoom(1));
  function setZoom(v){zoom=Math.max(.6,Math.min(1.5,v));art.parentElement.style.width=`${Math.min(98,76*zoom)}%`;$('#zoomValue').textContent=`${Math.round(zoom*100)}%`;}
  function safeFileName(value){return value.toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');}
  async function shareFile(name,data){const file=await Filesystem.writeFile({path:name,data,directory:Directory.Cache});await Share.share({title:name,text:'Creado con Lig Animación 2D',files:[file.uri],dialogTitle:'Compartir archivo'});}
  $('#exportBtn').addEventListener('click',async()=>{const name=`${safeFileName(projectName)}-fotograma-${String(current+1).padStart(2,'0')}.png`;const dataUrl=frames[current].toDataURL('image/png');if(Capacitor.isNativePlatform()){try{await shareFile(name,dataUrl.split(',')[1]);notify('Fotograma listo para compartir o guardar');}catch(error){notify('No se pudo compartir el fotograma');}}else{const a=document.createElement('a');a.download=name;a.href=dataUrl;a.click();notify('Fotograma exportado como PNG');}});
  $('#saveProjectBtn').addEventListener('click',async()=>{const project={format:'lig-animation-project',version:1,name:projectName,width:W,height:H,fps,frames:frames.map(frameData)};const content=JSON.stringify(project);const name=`${safeFileName(projectName)}.lig.json`;if(Capacitor.isNativePlatform()){try{const bytes=new TextEncoder().encode(content);let binary='';for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));await shareFile(name,btoa(binary));notify('Proyecto listo para compartir o guardar');}catch(error){notify('No se pudo compartir el proyecto');}}else{const blob=new Blob([content],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();URL.revokeObjectURL(a.href);notify('Proyecto guardado en tu dispositivo');}});
  $('#renameBtn').addEventListener('click',()=>{const next=prompt('Nombre de la animación',projectName);if(next&&next.trim()){projectName=next.trim();$('#projectName').textContent=projectName;$('.info-card strong').textContent=projectName;persist();notify('Nombre actualizado');}});
  $('#helpBtn').addEventListener('click',()=>$('#helpModal').hidden=false);$('#closeHelp').addEventListener('click',()=>$('#helpModal').hidden=true);$('#helpModal').addEventListener('click',e=>{if(e.target.id==='helpModal')e.currentTarget.hidden=true;});
  function applyHistory(from,to){if(!from.length)return;to.push({frames:frames.map(c=>{const clone=makeCanvas();clone.getContext('2d').drawImage(c,0,0);return clone}),current});const state=from.pop();frames=state.frames;current=Math.min(state.current,frames.length-1);drawMain();syncFrameData();persist();}
  $('#undoBtn').addEventListener('click',()=>applyHistory(undoStack,redoStack));$('#redoBtn').addEventListener('click',()=>applyHistory(redoStack,undoStack));
  function notify(text){const el=$('#toast');el.textContent=text;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),1900);}
  document.addEventListener('keydown',e=>{if(e.target.matches('input,textarea'))return;if(e.key==='Escape')$('#helpModal').hidden=true;
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();applyHistory(e.shiftKey?redoStack:undoStack,e.shiftKey?undoStack:redoStack);return;}
    if((e.metaKey||e.ctrlKey)&&e.key==='Enter'){e.preventDefault();$('#addFrameBtn').click();return;}
    if(e.code==='Space'){e.preventDefault();if(!spaceDown){spaceDown=true;togglePlayback();}return;}
    if(e.key.toLowerCase()==='b')setTool('brush');if(e.key.toLowerCase()==='e')setTool('eraser');if(e.key.toLowerCase()==='l')setTool('line');if(e.key.toLowerCase()==='r')setTool('rectangle');if(e.key.toLowerCase()==='o')setTool('ellipse');
  });
  document.addEventListener('keyup',e=>{if(e.code==='Space')spaceDown=false;});
  let fps=12;
  async function init(){
    let saved;try{saved=JSON.parse(localStorage.getItem('lig-project')||'null');}catch{}
    if(saved&&saved.format!=='lig-animation-project'&&Array.isArray(saved.frames)&&saved.frames.length){frames=await Promise.all(saved.frames.map(restoreData));projectName=saved.name||projectName;fps=saved.fps||12;current=Math.min(saved.current||0,frames.length-1);$('#projectName').textContent=projectName;$('.info-card strong').textContent=projectName;}
    else frames=Array.from({length:8},(_,i)=>seedFrame(i));
    setFps(fps);drawMain();syncFrameData();
  }
  init();
})();
