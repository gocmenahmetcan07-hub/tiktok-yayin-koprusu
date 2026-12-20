const express = require("express");
const http = require("http");
const WebSocket = require("ws");
const { WebcastPushConnection } = require("tiktok-live-connector");

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const PORT = process.env.PORT || 3000;
const TIKTOK_USERNAME = (process.env.TIKTOK_USERNAME || "").replace(/^@/, "").trim();

app.get("/", (req, res) => {
  res.status(200).send("TikTok Yayin Koprusu Aktif");
});

function broadcast(payload) {
  const msg = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  });
}

let tiktokConnection = null;

function startTikTok() {
  if (!TIKTOK_USERNAME) {
    console.log("TIKTOK_USERNAME tanimli degil, kopru beklemede.");
    return;
  }

  tiktokConnection = new WebcastPushConnection(TIKTOK_USERNAME, {
    enableExtendedGiftInfo: true
  });

  tiktokConnection
    .connect()
    .then((state) => {
      console.log(`TikTok baglandi: roomId=${state.roomId}`);
      broadcast({ type: "status", connected: true, user: TIKTOK_USERNAME });
    })
    .catch((err) => {
      console.log("TikTok baglanti hatasi (yeniden denenecek):", err.message || err);
      setTimeout(startTikTok, 15000);
    });

  tiktokConnection.on("chat", (data) => {
    const text = (data.comment || "").trim();
    const match = text.match(/^[abcdABCD]$/);
    broadcast({
      type: "chat",
      user: data.uniqueId,
      comment: text,
      answer: match ? match[0].toUpperCase() : null
    });
  });

  tiktokConnection.on("gift", (data) => {
    if (data.giftType === 1 && !data.repeatEnd) return;
    const isRose = /rose|gül|gul/i.test(data.giftName || "");
    broadcast({
      type: "gift",
      user: data.uniqueId,
      giftName: data.giftName,
      count: data.repeatCount || 1,
      amountPerRose: isRose ? 0.2 : 0
    });
  });

  tiktokConnection.on("disconnected", () => {
    console.log("TikTok baglantisi koptu, yeniden baglaniliyor...");
    setTimeout(startTikTok, 10000);
  });
}

wss.on("connection", (ws) => {
  ws.send(JSON.stringify({ type: "status", connected: Boolean(tiktokConnection), user: TIKTOK_USERNAME }));
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Sunucu ${PORT} portunda calisiyor`);
  startTikTok();
});
