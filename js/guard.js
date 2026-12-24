/* Himoya: portal begona sayt ichida (iframe) ochilsa — ko'rsatilmaydi.
   Aks holda firibgar sahifa portalni ko'rinmas oynada ochib, tugmalarni bilmasdan bostirishi mumkin (clickjacking).
   GitHub Pages X-Frame-Options sarlavhasini qo'ya olmaydi, shuning uchun shu yerda tekshiriladi. */
if (window.top !== window.self) {
  document.documentElement.style.display = "none";
  try { window.top.location = window.self.location.href; } catch { /* brauzer ruxsat bermasa — sahifa yashirin qoladi */ }
}
