const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const { WebcastPushConnection } = require('tiktok-live-connector');

const PORT = process.env.PORT || 3000;
const TIKTOK_USERNAME = (process.env.TIKTOK_USERNAME || '').replace(/^@/, '').trim();

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.get('/', (req, res) => {
  res.status(200).send('TikTok Yayin Koprusu Aktif');
});

function broadcast(payload) {
  const data = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  });
}

function extractAnswer(commentText = '') {
  const clean = commentText.toUpperCase().trim();
  const match = clean.match(/\b([ABCD])\b/);
  return match ? match[1] : null;
}

if (!TIKTOK_USERNAME) {
  console.warn('UYARI: TIKTOK_USERNAME ortam degiskeni ayarlanmadi!');
} else {
  const tiktokLive = new WebcastPushConnection(TIKTOK_USERNAME, {
    enableExtendedGiftInfo: true
  });

  function connectTikTok() {
    tiktokLive.connect()
      .then((state) => {
        console.log(`@${TIKTOK_USERNAME} canli yayinina baglanildi (Room ID: ${state.roomId})`);
        broadcast({ type: 'status', connected: true, username: TIKTOK_USERNAME });
      })
      .catch((err) => {
        console.error('TikTok baglanti hatasi:', err.message || err);
        broadcast({ type: 'status', connected: false, error: err.message || 'Baglanamadi' });
        setTimeout(connectTikTok, 8000);
      });
  }

  connectTikTok();

  tiktokLive.on('chat', (msg) => {
    const user = msg.uniqueId || msg.nickname || 'Izleyici';
    const text = msg.comment || '';
    const answer = extractAnswer(text);

    broadcast({
      type: 'chat',
      user,
      comment: text,
      answer
    });
  });

  tiktokLive.on('gift', (data) => {
    if (data.giftType === 1 && !data.repeatEnd) {
      return;
    }

    const giftName = (data.giftName || '').toLowerCase();
    const count = Number(data.repeatCount || 1);
    const isRose = giftName.includes('rose') || giftName.includes('gül') || giftName.includes('gul');

    if (isRose) {
      broadcast({
        type: 'gift',
        user: data.uniqueId || data.nickname || 'Izleyici',
        giftName: data.giftName || 'Rose',
        count,
        amountPerRose: 0.20
      });
    }
  });

  tiktokLive.on('streamEnd', () => {
    console.log('Canli yayin sona erdi, yeniden baglanmak icin bekleniyor...');
    broadcast({ type: 'status', connected: false });
    setTimeout(connectTikTok, 10000);
  });
}

server.listen(PORT, () => {
  console.log(`Sunucu ${PORT} portunda calisiyor`);
});
