/* RAR arxivni alohida oqimda ochadi. UnRAR moduli ichida "new Function" ishlatadi — sahifaning CSP himoyasi
   uni bloklaydi. Shu sabab u sahifadan ajratilgan: bu yerda sahifaga va login ma'lumotiga yo'l yo'q. */
importScripts("unrar.js");
onmessage = async e => {
  try {
    const r = await fetch("unrar.wasm"); if (!r.ok) throw new Error("RAR moduli (wasm) yuklanmadi");
    const ex = await Unrar.createExtractorFromData({ wasmBinary: await r.arrayBuffer(), data: e.data });
    const files = [];
    for (const it of ex.extract().files) {
      const h = it.fileHeader;
      if (!h.flags.directory) files.push({ name: h.name.replace(/\\/g, "/"), blob: new Blob([it.extraction]) });
    }
    postMessage({ files });
  } catch (x) { postMessage({ error: String(x?.message || x) }); }
};
