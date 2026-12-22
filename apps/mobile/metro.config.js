// Metro: монорепозиторий настраивается Expo автоматически. Дополнительно — поддержка веб-версии
// expo-sqlite (wasm и заголовки для SharedArrayBuffer), нужна только для `expo start --web`.
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

config.resolver.assetExts.push("wasm");
config.server.enhanceMiddleware = (middleware) => (req, res, next) => {
  res.setHeader("Cross-Origin-Embedder-Policy", "credentialless");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  middleware(req, res, next);
};

module.exports = config;
