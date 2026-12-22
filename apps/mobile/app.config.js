// HTTP разрешён только в отдельной сборке для локальной сети.
module.exports = ({ config }) => {
  const local = process.env.LOCAL_PREVIEW === "1";
  const url = process.env.EXPO_PUBLIC_API_URL;
  const profile = process.env.EAS_BUILD_PROFILE;
  if (local && profile && profile !== "preview") {
    throw new Error("LOCAL_PREVIEW допустим только в профиле preview");
  }
  if (profile === "demo" || profile === "production") {
    if (!url || new URL(url).protocol !== "https:") {
      throw new Error("Для сборки укажите HTTPS-адрес EXPO_PUBLIC_API_URL");
    }
  }
  if (!local) return config;
  const host = new URL(url).hostname;
  if (!/^(localhost$|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
      || (host !== "localhost" && !/^\d+\.\d+\.\d+\.\d+$/.test(host))) {
    throw new Error("Профиль preview требует локальный адрес");
  }
  return {
    ...config,
    plugins: config.plugins.map((plugin) =>
      Array.isArray(plugin) && plugin[0] === "expo-build-properties"
        ? [plugin[0], { ...plugin[1], android: { ...plugin[1].android, usesCleartextTraffic: true } }]
        : plugin
    ),
  };
};
