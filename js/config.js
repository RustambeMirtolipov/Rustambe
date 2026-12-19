/* Portal sozlamalari: nomi, fon xaritalari va qatlam guruhlari shu yerda o'zgartiriladi. */
window.PORTAL = {
  name: "Geoportal",
  subtitle: "Elektron xarita portali · WGS-84",
  center: [64.6, 41.4],   // [uzunlik, kenglik] — O'zbekiston markazi
  zoom: 6,

  // Server (Supabase): Project Settings → API (Data API) dagi "Project URL" va "anon / publishable" kalit.
  // Bu kalit ochiq bo'lishi mumkin — ma'lumotni RLS qoidalari himoya qiladi. "service_role" (secret) kalitni HECH QACHON bu yerga qo'ymang!
  // Bo'sh qoldirilsa, portal serversiz (faqat brauzer xotirasi bilan) ishlaydi.
  // SK-42 → WGS-84 o'tish parametrlari (7 ta: dX,dY,dZ metr; rX,rY,rZ sekund; dS ppm; proj4 "towgs84" tartibida).
  // Hozirgisi — umumiy (EPSG:1267 ga yaqin), xatoligi bir necha metrgacha. Palataning rasmiy parametrlari kelganda shu yerga yoziladi.
  sk42: { towgs84: "23.92,-141.27,-80.9,0,0.35,0.82,-0.12", source: "umumiy parametrlar (rasmiy emas)" },

  supabase: { url: "https://bdnsgvkadgqteklaswwx.supabase.co", key: "sb_publishable_X5lOP69cu6Uw_RoEs2QeQA__4PNgzW3" },

  // Fon (asos) xaritalar. Bir vaqtda bittasi yoqiladi.
  // Eslatma: Google plitalarini ochiq saytda ishlatish uchun Google Maps Platform litsenziyasi kerak.
  basemaps: [
    { id: "g_sat",  group: "Google xarita", title: "Sputnik (rastr)",       url: "https://mt{0-3}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}", max: 21, attr: "© Google" },
    { id: "g_hyb",  group: "Google xarita", title: "Sputnik + yozuvlar",     url: "https://mt{0-3}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}", max: 21, attr: "© Google" },
    { id: "g_ter",  group: "Google xarita", title: "Relyef",                 url: "https://mt{0-3}.google.com/vt/lyrs=p&x={x}&y={y}&z={z}", max: 20, attr: "© Google" },
    { id: "g_map",  group: "Google xarita", title: "Oddiy xarita",           url: "https://mt{0-3}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}", max: 21, attr: "© Google" },
    { id: "topo",   group: "Boshqa manbalar", title: "Topografik xarita (OpenTopoMap)", url: "https://{a-c}.tile.opentopomap.org/{z}/{x}/{y}.png", max: 17, attr: "© OpenStreetMap, SRTM | © OpenTopoMap (CC-BY-SA)" },
    { id: "esri",   group: "Boshqa manbalar", title: "Sputnik (Esri)",        url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", max: 19, attr: "© Esri, Maxar" },
    { id: "hill",   group: "Boshqa manbalar", title: "Relyef soyasi (Esri)",  url: "https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}", max: 16, attr: "© Esri" },
    { id: "osm",    group: "Boshqa manbalar", title: "OpenStreetMap",         url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", max: 19, attr: "© OpenStreetMap" },
    { id: "none",   group: "Boshqa manbalar", title: "Fonsiz",                url: null }
  ],
  defaultBasemap: "g_sat",

  // Ma'lumot qatlamlari guruhlari. accept — qabul qilinadigan fayl turlari.
  groups: [
    { id: "imp",    title: "Import (DXF, Panorama, KML, TXT, Excel…)", short: "IM", color: "#8e24aa", split: "auto",
      accept: ".sit,.shd,.sda,.sse,.rsc,.hdr,.dat,.sem,.dxf,.dwg,.kml,.kmz,.gpx,.geojson,.json,.txt,.csv,.xyz,.xlsx,.xls,.ods,.zip,.shp,.dbf,.shx,.prj,.cpg,.map,.tab,.gpkg,.qgz,.qgs,.lyr,.lyrx,.mxd,.aprx" },
    { id: "qx",     title: "Qishloq xo'jaligi kartasi", short: "QX", color: "#2e9e5b",
      accept: ".tif,.tiff,.tfw,.prj,.zip,.shp,.dbf,.shx,.cpg,.jpg,.jpeg,.jgw,.jpgw,.png,.pgw,.pngw,.wld,.x-feat,.rar" },
    { id: "orto",   title: "Ortofotoplan",              short: "OF", color: "#2f6fe0",
      accept: ".tif,.tiff,.tfw,.prj,.zip,.shp,.dbf,.shx,.cpg,.jpg,.jpeg,.jgw,.jpgw,.png,.pgw,.pngw,.wld,.x-feat,.rar" },
    { id: "uzkad",  title: "UZKAD ma'lumotlari",        short: "UK", color: "#f08a00", split: true,
      accept: ".shp,.dbf,.shx,.prj,.cpg,.zip" }
  ]
};
