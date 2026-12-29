(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  $('#currentYear').textContent = String(new Date().getFullYear());
  const fmt = new Intl.DateTimeFormat('en-GB', {timeZone:'Europe/London',weekday:'long',day:'numeric',month:'long',year:'numeric'});
  const fullPrayerDate = $('#todayDate');
  if (fullPrayerDate) fullPrayerDate.textContent = fmt.format(new Date()) + ' · Bolton';

  // Responsive menu
  const toggle = $('#menuToggle'), mobileNav = $('#mobileMenu');
  toggle.addEventListener('click', () => {
    const opening = mobileNav.hidden;
    mobileNav.hidden = !opening;
    toggle.setAttribute('aria-expanded', String(opening));
    toggle.setAttribute('aria-label', opening ? 'Close menu' : 'Open menu');
  });
  $$('#mobileMenu a').forEach((a) => a.addEventListener('click', () => {
    mobileNav.hidden = true; toggle.setAttribute('aria-expanded','false'); toggle.setAttribute('aria-label','Open menu');
  }));
  // Accessible Services dropdown, including touch, keyboard and click-away dismissal.
  const desktopServices = document.querySelector('.nav-services');
  const mobileServices = document.querySelector('.mobile-services');
  document.addEventListener('click', e => {
    if (desktopServices?.open && !desktopServices.contains(e.target)) desktopServices.open = false;
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (desktopServices?.open) {desktopServices.open = false; desktopServices.querySelector('summary')?.focus();}
    if (mobileServices?.open) mobileServices.open = false;
  });
  document.querySelectorAll('.nav-services-menu a').forEach(a => a.addEventListener('click', () => {desktopServices.open = false;}));
  document.querySelectorAll('.mobile-services-items a').forEach(a => a.addEventListener('click', () => {if(mobileServices)mobileServices.open = false;}));

  // Scroll-based appearance. Accessible fallback for browsers without IntersectionObserver.
  if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches){
    const observer=new IntersectionObserver(entries=>{
      for(const entry of entries){if(entry.isIntersecting){entry.target.classList.add('visible');observer.unobserve(entry.target);}}
    },{threshold:.07,rootMargin:'0px 0px 30px 0px'});
    $$('.reveal').forEach(el=>observer.observe(el));
  } else $$('.reveal').forEach(el=>el.classList.add('visible'));
  const sections=['home','prayer-times','videos','services','visit','give'];
  const navLinks=$$('.desktop-nav .nav-link');
  function updateActive(){
    let current='home';
    for(const id of sections){const s=document.getElementById(id);if(s&&s.getBoundingClientRect().top<220)current=id;}
    navLinks.forEach(link=>link.classList.toggle('active',(link.getAttribute('href')||link.dataset.nav)==='#'+current));
  }
  window.addEventListener('scroll',updateActive,{passive:true});updateActive();
})();
