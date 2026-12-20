const express = require("express");
const http = require("http");
const WebSocket = require("ws");
const TikTokConnector = require("tiktok-live-connector");

const WebcastPushConnection =
  TikTokConnector.WebcastPushConnection || TikTokConnector.default || TikTokConnector;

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

let isConnected = false;

function startTikTok() {
  if (!TIKTOK_USERNAME || typeof WebcastPushConnection !== "function") {
    console.log("TikTok baglantisi beklemede (kullanici adi veya connector kontrol).");
    return;
  }

  try {
    const conn = new WebcastPushConnection(TIKTOK_USERNAME, {
      enableExtendedGiftInfo: true
    });

    conn
      .connect()
      .then((state) => {
        isConnected = true;
        console.log(`TikTok baglandi: roomId=${state.roomId}`);
        broadcast({ type: "status", connected: true, user: TIKTOK_USERNAME });
      })
      .catch((err) => {
        isConnected = false;
        console.log("TikTok baglanti hatasi:", err && err.message ? err.message : err);
        setTimeout(startTikTok, 20000);
      });

    conn.on("chat", (data) => {
      const text = (data.comment || "").trim();
      const match = text.match(/^[abcdABCD]$/);
      broadcast({
        type: "chat",
        user: data.uniqueId,
        comment: text,
        answer: match ? match[0].toUpperCase() : null
      });
    });

    conn.on("gift", (data) => {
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

    conn.on("disconnected", () => {
      isConnected = false;
      setTimeout(startTikTok, 15000);
    });

    conn.on("error", () => {});
  } catch (err) {
    console.log("Connector baslatilamadi:", err && err.message ? err.message : err);
  }
}

wss.on("connection", (ws) => {
  ws.send(JSON.stringify({ type: "status", connected: isConnected, user: TIKTOK_USERNAME }));
});

process.on("uncaughtException", (err) => {
  console.log("Yakalanan hata:", err && err.message ? err.message : err);
});

process.on("unhandledRejection", (reason) => {
  console.log("Yakalanan promise hatasi:", reason);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Sunucu ${PORT} portunda calisiyor`);
  startTikTok();
});
