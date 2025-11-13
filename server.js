// server.js
const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http);

// طباعة كل الأخطاء غير المعالجة في السيرفر
process.on('uncaughtException', err => console.error('Uncaught Exception:', err && err.stack ? err.stack : err));
process.on('unhandledRejection', (reason, promise) => console.error('Unhandled Rejection at:', promise, 'reason:', reason && reason.stack ? reason.stack : reason));

// ملفات ثابتة
app.use(express.static('public'));

// حالة الغرف بسيطة في الذاكرة
const rooms = {}; // { roomId: { users: { socketId: username } } }

io.on('connection', socket => {
  console.log('Socket connected:', socket.id);

  // استقبال أخطاء المراقبة من الـ client لطباعتها في CMD
  socket.on('client-error', (err) => {
    try {
      console.error(`Client error from ${socket.id}:`, err);
    } catch (e) {
      console.error('Error logging client-error:', e && e.stack ? e.stack : e);
    }
  });

  // انضمام لغرفة
  socket.on('join-room', (payload) => {
    try {
      const { roomId, username } = payload || {};
      if (!roomId) {
        socket.emit('error-msg', { msg: 'roomId required' });
        return;
      }
      if (!rooms[roomId]) rooms[roomId] = { users: {} };
      rooms[roomId].users[socket.id] = username || 'مستخدم';
      socket.join(roomId);

      // أخبر الآخرين في الغرفة
      socket.to(roomId).emit('user-joined', { id: socket.id, username: rooms[roomId].users[socket.id] });

      // أرسل قائمة المشاركين الحالية (باستثناء الراجع الجديد)
      const participants = Object.entries(rooms[roomId].users)
        .filter(([id]) => id !== socket.id)
        .map(([id, name]) => ({ id, username: name }));
      socket.emit('room-participants', participants);

      console.log(`Socket ${socket.id} joined room ${roomId} as ${rooms[roomId].users[socket.id]}`);
    } catch (err) {
      console.error('Error in join-room handler:', err && err.stack ? err.stack : err);
    }
  });

  // تمرير إشارات WebRTC بين العملاء
  socket.on('signal', (payload) => {
    try {
      const { to, signal } = payload || {};
      if (!to) {
        console.warn('signal missing "to" field from', socket.id);
        return;
      }
      io.to(to).emit('signal', { from: socket.id, signal });
    } catch (err) {
      console.error('Error in signal handler:', err && err.stack ? err.stack : err);
    }
  });

  // شات نصّي في الغرفة
  socket.on('message', (payload) => {
    try {
      const { roomId, text } = payload || {};
      if (!roomId) return;
      const username = rooms[roomId]?.users[socket.id] || 'مستخدم';
      io.to(roomId).emit('message', { id: socket.id, username, text });
    } catch (err) {
      console.error('Error in message handler:', err && err.stack ? err.stack : err);
    }
  });

  // تنظيف عند قطع الاتصال
  socket.on('disconnect', () => {
    try {
      console.log('Socket disconnected:', socket.id);
      for (const roomId in rooms) {
        if (rooms[roomId].users[socket.id]) {
          socket.to(roomId).emit('user-left', socket.id);
          delete rooms[roomId].users[socket.id];
          if (Object.keys(rooms[roomId].users).length === 0) {
            delete rooms[roomId];
            console.log(`Room ${roomId} deleted (empty)`);
          }
        }
      }
    } catch (err) {
      console.error('Error in disconnect handler:', err && err.stack ? err.stack : err);
    }
  });
});

const PORT = process.env.PORT || 3000;
http.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
