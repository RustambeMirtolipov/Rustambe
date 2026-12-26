/* Himoya: portal begona sayt ichida (iframe) ochilsa — ko'rsatilmaydi.
   Aks holda firibgar sahifa portalni ko'rinmas oynada ochib, tugmalarni bilmasdan bostirishi mumkin (clickjacking).
   GitHub Pages X-Frame-Options sarlavhasini qo'ya olmaydi, shuning uchun shu yerda tekshiriladi. */
if (window.top !== window.self) {
  document.documentElement.style.display = "none";
  try { window.top.location = window.self.location.href; } catch { /* brauzer ruxsat bermasa — sahifa yashirin qoladi */ }
}
/* Kutubxonalar (OpenLayers, GeoTIFF) har protsessor yadrosiga bittadan ishchi oqim ochadi: 32 yadroli kompyuterda 32 ta.
   Portal butun Chrome'ni band qilmasligi uchun ko'pi bilan 4 ta. Kutubxonalardan oldin yuklanishi shart. */
try {
  const n = Math.min(4, navigator.hardwareConcurrency || 2);
  Object.defineProperty(navigator, "hardwareConcurrency", { configurable: true, get: () => n });
} catch { /* bo'lmasa — brauzer standarti qoladi */ }
