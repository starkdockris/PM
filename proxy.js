const express = require("express");
const { createProxyMiddleware } = require("http-proxy-middleware");

const app = express();
const PORT = process.env.PORT || 3000;
const TARGET = process.env.PROXY_TARGET || "http://localhost:8001";

app.use(
  "/",
  createProxyMiddleware({
    target: TARGET,
    changeOrigin: true,
    ws: true,
    logLevel: "warn",
    onError(err, req, res) {
      if (res && !res.headersSent) {
        res.status(502).send(`Backend not ready yet: ${err.message}`);
      }
    }
  })
);

app.listen(PORT, "0.0.0.0", () => {
  console.log(`[proxy] listening on ${PORT}, forwarding to ${TARGET}`);
});
