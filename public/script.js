// public/script.js
const socket = io();

// عناصر DOM
const localVideo = document.getElementById('localVideo');
const placeholder = document.getElementById('videoPlaceholder');
const micBtn = document.getElementById('micBtn');
const camBtn = document.getElementById('camBtn');
const messagesEl = document.getElementById('messages');
const msgInput = document.getElementById('msgInput');
const sendBtn = document.getElementById('sendBtn');
const roomNameInput = document.getElementById('roomName');
const createBtn = document.getElementById('createBtn');
const joinRoomInput = document.getElementById('joinRoomInput');
const joinBtn = document.getElementById('joinBtn');
const currentRoomEl = document.getElementById('currentRoom');
const roomStatusEl = document.getElementById('roomStatus');
const videoGrid = document.querySelector('.video-grid');

let localStream = null;
let micOn = true;
let camOn = true;
let currentRoomId = null;
const peers = {}; // RTCPeerConnections indexed by socketId

// إرسال الأخطاء للسيرفر
window.onerror = (msg, src, line, col, err) => {
  try { socket.emit('client-error', { message: msg, source: src, line, col, stack: err?.stack }); } catch(_) {}
};
window.onunhandledrejection = (e) => {
  try { socket.emit('client-error', { message: e.reason?.message || String(e.reason), stack: e.reason?.stack }); } catch(_) {}
};

// بدء الستريم المحلي
async function startLocalStream() {
  try {
    if (localStream) return localStream;
    localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    if (localVideo) {
      localVideo.srcObject = localStream;
      localVideo.autoplay = true;
      localVideo.muted = true;
      localVideo.style.display = 'block';
    }
    if (placeholder) placeholder.style.display = 'none';
    return localStream;
  } catch (err) {
    alert('فشل الوصول للكاميرا/الميك: ' + (err.message || err));
    try { socket.emit('client-error', { message: 'getUserMedia error', stack: err?.stack }); } catch(_) {}
    throw err;
  }
}
startLocalStream().catch(()=>{});

// زر المايك
micBtn.onclick = () => {
  try {
    if (!localStream) return alert('الستريم المحلي غير جاهز بعد');
    micOn = !micOn;
    localStream.getAudioTracks().forEach(t => t.enabled = micOn);
    micBtn.classList.toggle('active', !micOn);
  } catch (err) {
    try { socket.emit('client-error', { message: 'micBtn error', stack: err?.stack }); } catch(_) {}
  }
};

// زر الكاميرا
camBtn.onclick = () => {
  try {
    if (!localStream) return alert('الستريم المحلي غير جاهز بعد');
    camOn = !camOn;
    localStream.getVideoTracks().forEach(t => t.enabled = camOn);
    if (camOn) { localVideo.style.display='block'; placeholder.style.display='none'; }
    else { localVideo.style.display='none'; placeholder.style.display='flex'; }
    camBtn.classList.toggle('active', !camOn);
  } catch (err) {
    try { socket.emit('client-error', { message: 'camBtn error', stack: err?.stack }); } catch(_) {}
  }
};

// شات: إرسال رسالة (الآن لا نضيفها محلياً مباشرة)
sendBtn.onclick = () => {
  try {
    const text = msgInput.value.trim();
    if (!text) return;
    if (!currentRoomId) { alert('لم تنضم لأي غرفة'); return; }
    socket.emit('message', { roomId: currentRoomId, text });
    msgInput.value = '';
  } catch (err) {
    try { socket.emit('client-error', { message: 'sendBtn error', stack: err?.stack }); } catch(_) {}
  }
};

// إنشاء/دخول غرفة
createBtn.onclick = () => {
  const name = roomNameInput.value.trim();
  if (!name) return alert('اكتب اسم الغرفة!');
  joinRoom(name);
};
joinBtn.onclick = () => {
  const id = joinRoomInput.value.trim();
  if (!id) return alert('اكتب معرف الغرفة!');
  joinRoom(id);
};

function joinRoom(roomId) {
  currentRoomId = roomId;
  currentRoomEl.textContent = roomId;
  roomStatusEl.textContent = 'متصل بالغرفة: ' + roomId;
  socket.emit('join-room', { roomId, username: 'أنت' });
}

// إضافة رسالة في الواجهة
function addMessage(text, fromMe=false, username='أنت') {
  try {
    if (messagesEl.children.length === 1 && messagesEl.children[0].innerText.includes('لا توجد رسائل')) messagesEl.innerHTML = '';
    const m = document.createElement('div');
    m.className = 'msg' + (fromMe ? ' me' : '');
    m.textContent = username + ': ' + text;
    messagesEl.appendChild(m);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  } catch (err) {
    try { socket.emit('client-error', { message: 'addMessage error', stack: err?.stack }); } catch(_) {}
  }
}

// WebRTC
function createPeer(remoteId) {
  if (peers[remoteId]) return peers[remoteId];
  if (!localStream) {
    startLocalStream().then(() => createPeer(remoteId)).catch(()=>{});
    return null;
  }

  const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
  localStream.getTracks().forEach(track => pc.addTrack(track, localStream));

  pc.ontrack = (e) => addRemoteVideo(remoteId, e.streams[0]);
  pc.onicecandidate = (e) => { if (e.candidate) socket.emit('signal', { to: remoteId, signal: { candidate: e.candidate } }); };
  pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') removeRemoteVideo(remoteId); };

  peers[remoteId] = pc;
  return pc;
}

function addRemoteVideo(id, stream) {
  if (document.getElementById('video-' + id)) return;
  const container = document.createElement('div');
  container.className = 'video-tile';
  container.id = 'video-' + id;

  const label = document.createElement('div');
  label.textContent = id;
  label.style.fontSize = '13px';
  label.style.color = '#9aa4b2';
  label.style.marginBottom = '8px';
  container.appendChild(label);

  const videoEl = document.createElement('video');
  videoEl.autoplay = true;
  videoEl.playsInline = true;
  videoEl.srcObject = stream;
  videoEl.style.width = '100%';
  videoEl.style.height = '100%';
  videoEl.style.objectFit = 'cover';
  container.appendChild(videoEl);

  videoGrid.appendChild(container);
}

function removeRemoteVideo(id) {
  const el = document.getElementById('video-' + id);
  if (el) el.remove();
  if (peers[id]) { try { peers[id].close(); } catch(_) {} delete peers[id]; }
}

// استقبال المشاركين الحاليين
socket.on('room-participants', (participants) => {
  (async () => {
    for (const p of participants || []) {
      if (!p.id || p.id === socket.id) continue;
      const pc = createPeer(p.id);
      if (!pc) continue;
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socket.emit('signal', { to: p.id, signal: { sdp: pc.localDescription } });
    }
  })();
});

// مستخدم جديد دخل الغرفة
socket.on('user-joined', async ({ id }) => {
  if (!id || id === socket.id) return;
  const pc = createPeer(id);
  if (!pc) return;
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  socket.emit('signal', { to: id, signal: { sdp: pc.localDescription } });
});

// استقبال إشارات WebRTC
socket.on('signal', async ({ from, signal }) => {
  if (!from) return;
  let pc = peers[from];
  if (!pc) pc = createPeer(from);
  if (!pc) return;

  if (signal.sdp) {
    await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
    if (signal.sdp.type === 'offer') {
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit('signal', { to: from, signal: { sdp: pc.localDescription } });
    }
  } else if (signal.candidate) {
    await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
  }
});

// مستخدم خرج
socket.on('user-left', id => removeRemoteVideo(id));

// استقبال الرسائل من السيرفر
socket.on('message', ({ id, username, text }) => {
  const fromMe = id === socket.id;
  addMessage(text, fromMe, username);
});

// تنظيف قبل إغلاق التبويب
window.addEventListener('beforeunload', () => {
  for (const id in peers) { try { peers[id].close(); } catch(_) {} delete peers[id]; }
  if (localStream) localStream.getTracks().forEach(t => t.stop());
});
