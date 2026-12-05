/// <reference types="vite/client" />

// CRXJS: `?script` içe aktarımı, derlenmiş content script'in yolunu döndürür
// (chrome.scripting.executeScript ile dinamik enjeksiyon için).
declare module '*?script' {
  const path: string;
  export default path;
}
