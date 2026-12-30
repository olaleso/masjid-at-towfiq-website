/* Load the mosque's approved prayer-hall photograph independently of any gallery page.
   Keeps the existing architectural illustration as a fallback if the photo service is down. */
(() => {
  'use strict';

  const hero = document.querySelector('.hero');
  const background = document.querySelector('.hero-photography');
  if (!hero || !background) return;

  const idPattern = /^[a-f0-9-]{36}$/;
  const storageKey = 'at-towfiiq-verified-hero-photo-v1';
  const baseUrl = '/api/public/gallery/photo/';

  function readLastPhotoId() {
    try {
      const id = localStorage.getItem(storageKey);
      return idPattern.test(id || '') ? id : null;
    } catch { return null; }
  }

  function rememberPhotoId(id) {
    try { localStorage.setItem(storageKey, id); } catch { /* Private mode is fine. */ }
  }

  function forgetPhotoId() {
    try { localStorage.removeItem(storageKey); } catch { /* Storage is optional. */ }
  }

  function activatePhoto(id) {
    if (!idPattern.test(id)) return Promise.reject(new Error('Invalid masjid photograph ID'));
    const url = baseUrl + encodeURIComponent(id);
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        if (img.naturalWidth && img.naturalWidth < 150) {
          reject(new Error('Photograph is too small for the hero'));
          return;
        }
        // Keep the left side dark enough for readable headlines and preserve
        // the right side so the masjid prayer hall remains recognisable.
        background.style.backgroundImage =
          'linear-gradient(90deg,rgba(4,17,36,.93) 0%,rgba(5,27,57,.79) 30%,rgba(6,28,58,.14) 66%,rgba(5,17,37,.06) 100%),url("'+url+'")';
        background.style.backgroundPosition = '64% 48%';
        hero.classList.add('hero--real-photo');
        const heroCredit = document.querySelector('.hero-photo-credit');
        if (heroCredit) heroCredit.textContent = 'Inside Masjid At-Towfiq · authentic community photography';
        const footerCredit = document.querySelector('.footer-credit');
        if (footerCredit) footerCredit.textContent = 'Authentic photography of Masjid At-Towfiq · published with permission.';
        rememberPhotoId(id);
        resolve();
      };
      img.onerror = () => reject(new Error('Masjid prayer-hall photograph unavailable'));
      img.src = url;
    });
  }

  async function restoreHeroPhoto() {
    const savedId = readLastPhotoId();
    if (savedId) {
      try { await activatePhoto(savedId); }
      catch { forgetPhotoId(); }
    }

    try {
      const response = await fetch('/api/public/gallery', { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error('Published masjid photograph feed unavailable');
      const data = await response.json();
      if (!Array.isArray(data.items)) throw new Error('Invalid masjid photograph feed');
      const photos = data.items.filter(p => p && idPattern.test(p.id) && typeof p.title === 'string');
      const featured = photos.find(p => p.featured === true) || photos[0];
      if (!featured || featured.id === readLastPhotoId()) return;
      await activatePhoto(featured.id);
    } catch (err) {
      // Retain any already verified photograph; otherwise keep the architectural fallback.
      console.warn('Masjid hero photograph not available:', err instanceof Error ? err.message : String(err));
    }
  }

  restoreHeroPhoto();
})();
