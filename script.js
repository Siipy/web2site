// Video Hover Player Variables
let hoverPlayer;
let hoverPlayerContainer;
let hoverTimeout;
// Contact form submissions go to Formspree (https://formspree.io), which emails them on.
// Replace YOUR_FORM_ID with the ID from your form's endpoint, e.g. https://formspree.io/f/abcdwxyz -> 'abcdwxyz'.
const FORMSPREE_FORM_ID = 'mzerldwo';
const FORMSPREE_ENDPOINT = `https://formspree.io/f/${FORMSPREE_FORM_ID}`;

// Internationalization
const translations = {
    en: {
        'nav.home': 'Home',
        'nav.gallery': 'Gallery',
        'nav.drone': 'Drone',
        'nav.contact': 'Contact',
        'nav.prints': 'Prints',
        'footer.prints': 'Prints ↗',
        'hero.subtitle': 'PHOTOGRAPHER • FILMMAKER • DRONE PILOT',
        'hero.eyebrow': 'Photography / Film / Aerial',
        'hero.title': 'Stories worth seeing.',
        'hero.description': 'Thoughtful imagery, films and aerial perspectives for people and places with a story to tell.',
        'hero.work': 'Explore the work',
        'hero.contact': "Let's work together",
        'gallery.eyebrow': 'A selection of moments',
        'gallery.intro': 'A collection of stories, captured from the ground and above.',
        'gallery.title': 'Featured Work',
        'gallery.all': 'All',
        'gallery.photo': 'Photography',
        'gallery.video': 'Videography',
        'drone.title': 'AERIAL PERSPECTIVES',
        'drone.subtitle': 'Elevating visual storytelling through drone cinematography',
        'drone.eyebrow': 'A new perspective',
        'drone.cta': 'Start a project',
        'drone.pause': 'Pause video',
        'drone.play': 'Play video',
        'drone.studio': "Property, construction or survey work? That's",
        'contact.eyebrow': 'Have something in mind?',
        'contact.heading': "Let's make something memorable.",
        'contact.intro': "Tell me a little about your idea, and let's bring it to life.",
        'contact.name': 'Name',
        'contact.email': 'Email',
        'contact.message': 'Your Project Details',
        'contact.submit': 'Send Message',
        'contact.privacy': 'I use your details to reply to you.',
        'contact.privacyLink': 'How I handle them',
        'footer.privacy': 'Privacy',
        'footer.note': 'Made to be remembered.',
        'footer.top': 'Back to top ↑',
        'footer.studio': 'Drone studio:',
        'gallery.more': 'View More',
        'gallery.less': 'View Less',
        'gallery.play': 'Play video ↗'
    },
    fr: {
        'nav.home': 'Accueil',
        'nav.gallery': 'Galerie',
        'nav.drone': 'Drone',
        'nav.contact': 'Contact',
        'nav.prints': 'Tirages',
        'footer.prints': 'Tirages ↗',
        'hero.subtitle': 'PHOTOGRAPHE • CINÉASTE • PILOTE DE DRONE',
        'hero.eyebrow': 'Photographie / Film / Aérien',
        'hero.title': 'Des histoires à découvrir.',
        'hero.description': 'Des images, des films et des perspectives aériennes pour les personnes et les lieux qui ont une histoire à raconter.',
        'hero.work': 'Découvrir les projets',
        'hero.contact': 'Travaillons ensemble',
        'gallery.eyebrow': 'Une sélection de moments',
        'gallery.intro': 'Une collection d’histoires, capturées au sol et dans les airs.',
        'gallery.title': 'Travaux récents',
        'gallery.all': 'Tous',
        'gallery.photo': 'Photographie',
        'gallery.video': 'Vidéographie',
        'drone.title': 'PERSPECTIVES AÉRIENNES',
        'drone.subtitle': 'Élevez la narration visuelle grâce à la cinématographie par drone',
        'drone.eyebrow': 'Une nouvelle perspective',
        'drone.cta': 'Démarrer un projet',
        'drone.studio': 'Immobilier, chantier ou relevé ? Rendez-vous sur',
        'contact.eyebrow': 'Une idée en tête ?',
        'contact.heading': 'Créons quelque chose de mémorable.',
        'contact.intro': 'Parlez-moi de votre idée et donnons-lui vie ensemble.',
        'contact.name': 'Nom',
        'contact.email': 'Email',
        'contact.message': 'Détails du Projet',
        'contact.submit': 'Envoyer le Message',
        'contact.privacy': 'J’utilise vos coordonnées pour vous répondre.',
        'contact.privacyLink': 'Ce que j’en fais (en anglais)',
        'footer.privacy': 'Confidentialité (en anglais)',
        'drone.pause': 'Mettre la vidéo en pause',
        'drone.play': 'Lire la vidéo',
        'footer.note': 'Créé pour marquer les esprits.',
        'footer.top': 'Retour en haut ↑',
        'footer.studio': 'Studio drone :',
        'gallery.more': 'Voir plus',
        'gallery.less': 'Voir moins',
        'gallery.play': 'Voir la vidéo ↗'
    }
};

let currentLanguage = ['en', 'fr'].includes(localStorage.getItem('language')) ? localStorage.getItem('language') : 'en';

function setLanguage(lang) {
    currentLanguage = lang;
    localStorage.setItem('language', lang);

    // Update text content
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        if (translations[lang][key]) {
            el.textContent = translations[lang][key];
        }
    });

    // Update placeholders
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
        const key = el.getAttribute('data-i18n-placeholder');
        if (translations[lang][key]) {
            el.placeholder = translations[lang][key];
        }
    });

    // Update language toggle button text
    const toggle = document.querySelector('#lang-toggle');
    if (toggle) {
        toggle.textContent = lang === 'en' ? 'EN / FR' : 'EN / FR';
    }

    // Update HTML lang attribute
    document.documentElement.lang = lang;
    const title = document.querySelector('.hero-title');
    if (title) {
        title.innerHTML = lang === 'en' ? 'Stories worth <em>seeing.</em>' : 'Des histoires à <em>découvrir.</em>';
    }
    const more = document.querySelector('#view-more-btn');
    if (more) more.textContent = translations[lang][more.getAttribute('aria-expanded') === 'true' ? 'gallery.less' : 'gallery.more'];
}

function initLanguageToggle() {
    const toggle = document.querySelector('#lang-toggle');
    if (toggle) {
        toggle.addEventListener('click', () => {
            const newLang = currentLanguage === 'en' ? 'fr' : 'en';
            setLanguage(newLang);
        });
    }
}

document.addEventListener('DOMContentLoaded', function() {
    // Initialize video player elements after DOM is ready
    hoverPlayer = document.querySelector('.hover-video');
    hoverPlayerContainer = document.querySelector('.video-hover-player');
    
    // Set initial language
    setLanguage(currentLanguage);
    
    // Initialize all components
    initNav();
    initGallery();
    initLightbox();
    initContactForm();
    initLanguageToggle();
});

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

// Navigation
function initNav() {
    const navLinks = document.querySelectorAll('.nav-link');
    
    navLinks.forEach(link => {
        link.addEventListener('click', function(e) {
            e.preventDefault();
            
            navLinks.forEach(l => l.classList.remove('active'));
            this.classList.add('active');
            
            const targetId = this.getAttribute('href');
            const targetSection = document.querySelector(targetId);
            targetSection.scrollIntoView({
                behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
            });
        });
    });
}

// Hero Animation
function initHero() {
    const heroTitle = document.querySelector('.hero-title');
    const heroSubtitle = document.querySelector('.hero-subtitle');
    const scrollIndicator = document.querySelector('.scroll-indicator');
    const heroImage = document.querySelector('.hero-image img');
    
    setTimeout(() => {
        heroTitle.style.opacity = '1';
        heroTitle.style.transform = 'translateY(0)';
    }, 500);
    
    setTimeout(() => {
        heroSubtitle.style.opacity = '1';
        heroSubtitle.style.transform = 'translateY(0)';
    }, 800);
    
    setTimeout(() => {
        scrollIndicator.style.opacity = '1';
        scrollIndicator.style.transform = 'translateY(0)';
    }, 1100);
    
    setTimeout(() => {
        heroImage.style.opacity = '1';
        heroImage.style.transform = 'scale(1)';
    }, 1400);
}

// Google Drive images (lh3.googleusercontent.com/d/<id>) can be served at a chosen width.
// Asking for the size we display saves a lot of data compared to the full original.
function sizedImage(url, width) {
    if (typeof url !== 'string') return url;
    return /^https:\/\/lh3\.googleusercontent\.com\/d\/[\w-]+$/.test(url) ? `${url}=w${width}` : url;
}

// Gallery
function initGallery() {
    const galleryGrid = document.querySelector('.gallery-grid');
    const filterBtns = document.querySelectorAll('.filter-btn');
    const viewMoreBtn = document.querySelector('#view-more-btn');
    let showingAll = false;
    let currentFilteredItems = [];
    
    // Built-in list, used until the admin dashboard's database is connected (see site-config.js).
    let galleryItems = [
        {
            src: 'https://lh3.googleusercontent.com/d/132NFYG6BvFY8foy_OofHj0cnwyo3hpbt',
            category: 'photo',
            caption: 'Mountain Landscape - 2025',
            type: 'image'
        },
        {
            src: 'https://ia801502.us.archive.org/24/items/0333_20250505/0333.mp4',
            category: 'video',
            caption: 'Chalk Horse - 2024',
            type: 'video',
            thumbnail: 'https://lh3.googleusercontent.com/d/1hIFDmfV2TrZK6j2ENrT4Y7xlYuLsVRl2'
        },
        {
            src: 'https://archive.org/download/httpsarchive.orgdownloadwb2-0296dji_0296.png/DJI_0317.png',
            category: 'photo',
            caption: 'Temple - 2024',
            type: 'image'
        },
        {
            src: 'https://villagebarbers.s3.eu-north-1.amazonaws.com/Initial-Photo-Gallery-WM5mb/VillageB-WM-8.JPG',
            category: 'photo',
            caption: 'Sunninghill Village Barbers - 2026',
            type: 'image'
        },
        {
            src: 'https://lh3.googleusercontent.com/d/1Kk9quq-AbN6vVwiWTyCWEwpL0ATkf1Vf',
            category: 'photo',
            caption: 'Coast - 2025',
            type: 'image'
        },
        {
            src: 'https://ia601205.us.archive.org/13/items/0505_20250505_20250505/0505.mp4',
            category: 'video',
            caption: 'Temple',
            type: 'video',
            thumbnail: 'https://lh3.googleusercontent.com/d/1b3TKmvPvk9O-o4FxqIPco6hWTi-t4K07'
        },
        {
            src: 'https://lh3.googleusercontent.com/d/1rn9agTGPCUsY3ffemDkj_z8hvx22gj11',
            category: 'photo',
            caption: 'Uffington Castle',
            type: 'image'
        },
        {
            src: 'https://lh3.googleusercontent.com/d/1oL-9UZZSReYd29v6-HfGlmzNyjV5Zigg',
            category: 'photo',
            caption: 'Countryside',
            type: 'image'
        },
        {
            src: 'https://lh3.googleusercontent.com/d/1MEDlVQIK8ntJXN1Gxbqw9Q4fmK0S0e4t',
            category: 'photo',
            caption: 'Countryside',
            type: 'image'
        },
        {
            src: 'https://lh3.googleusercontent.com/d/1NRkTAA1dadthHB8cFJqNV8JRSsmh8sFb',
            category: 'photo',
            caption: 'Scottish coast',
            type: 'image'
        },
        {
            src: 'https://lh3.googleusercontent.com/d/1qZZ_jgodaYhPJPr01e_UcF4N399FY1nv',
            category: 'photo',
            caption: 'Bangkok Skyline',
            type: 'image'
        }
    ];
    
    // Render gallery items (if limited=true show up to 6 items)
    // Items can include an optional numeric `priority` field where 1 = highest priority.
    // Items with lower priority values appear before higher ones. Items without a priority
    // are treated as lowest priority.
    function renderGallery(items, limited = false) {
        galleryGrid.innerHTML = '';

        // Sort by priority (ascending). Treat missing/non-numeric priority as very large.
        const sortedItems = items.slice().sort((a, b) => {
            const pa = (typeof a.priority === 'number') ? a.priority : 9999;
            const pb = (typeof b.priority === 'number') ? b.priority : 9999;
            if (pa === pb) return 0;
            return pa - pb;
        });

        const displayItems = (limited && sortedItems.length > 6) ? sortedItems.slice(0, 6) : sortedItems;

        displayItems.forEach(item => {
            const galleryItem = document.createElement('button');
            galleryItem.type = 'button';
            galleryItem.className = `gallery-item ${item.category}`;
            galleryItem.setAttribute('aria-label', `${item.caption} (${item.type === 'video' ? 'video' : 'photo'})`);
            galleryItem.dataset.category = item.category;
            galleryItem.dataset.caption = item.caption;
            const caption = escapeHtml(item.caption);
            
            if (item.type === 'video') {
                galleryItem.innerHTML = `
                    <div class="video-thumbnail">
                        <img src="${escapeHtml(sizedImage(item.thumbnail || '', 900))}" alt="" loading="lazy" decoding="async">
                        <div class="video-hover-player">
                            <video muted loop class="hover-video"></video>
                        </div>
                        <div class="video-overlay">
                            <div class="overlay-label" data-i18n="gallery.play">${translations[currentLanguage]['gallery.play']}</div>
                        </div>
                    </div>
                `;

                const videoContainer = galleryItem.querySelector('.video-hover-player');
                const videoElement = galleryItem.querySelector('.hover-video');
                const overlay = galleryItem.querySelector('.video-overlay');

                // Hover effects for videos
                galleryItem.addEventListener('mouseenter', () => {
                    clearTimeout(hoverTimeout);
                    hoverTimeout = setTimeout(() => {
                        // set src then show video and hide overlay
                        videoElement.src = item.src;
                        overlay.classList.add('hidden');
                        videoContainer.classList.add('visible');
                        videoElement.play().catch(e => console.log("Autoplay prevented:", e));
                    }, 300);
                });

                galleryItem.addEventListener('mouseleave', () => {
                    clearTimeout(hoverTimeout);
                    videoContainer.classList.remove('visible');
                    videoElement.pause();
                    videoElement.currentTime = 0;
                    // restore overlay after short delay for smoother UX
                    setTimeout(() => overlay.classList.remove('hidden'), 150);
                });

                galleryItem.addEventListener('click', () => {
                    clearTimeout(hoverTimeout);
                    window.open(item.src, '_blank', 'noopener,noreferrer');
                });
                
            } else {
                galleryItem.innerHTML = `<img src="${escapeHtml(item.thumbnail || sizedImage(item.src, 900))}" alt="" loading="lazy" decoding="async"><span class="gallery-caption">${caption}<span aria-hidden="true">↗</span></span>`;
                galleryItem.addEventListener('click', () => openLightbox(sizedImage(item.src, 2400), item.caption, item.description));
            }
            
            galleryGrid.appendChild(galleryItem);
        });

        // Show or hide view-more button depending on total items
        if (viewMoreBtn) {
            if (items.length > 6) {
                viewMoreBtn.style.display = 'inline-flex';
                viewMoreBtn.setAttribute('aria-expanded', showingAll ? 'true' : 'false');
                viewMoreBtn.textContent = translations[currentLanguage][showingAll ? 'gallery.less' : 'gallery.more'];
            } else {
                viewMoreBtn.style.display = 'none';
            }
        }
    }
    
    // Filter gallery
    filterBtns.forEach(btn => {
        btn.addEventListener('click', function() {
            filterBtns.forEach(b => { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false'); });
            this.classList.add('active');
            this.setAttribute('aria-pressed', 'true');

            const filter = this.dataset.filter;
            currentFilteredItems = filter === 'all' ? galleryItems : galleryItems.filter(item => item.category === filter);
            // Reset to limited view when changing filters
            showingAll = false;
            renderGallery(currentFilteredItems, true);
        });
    });
    
    // Initial render (show limited set). When the database is connected, wait for it instead,
    // so visitors don't download the built-in photos only to have them replaced a moment later.
    currentFilteredItems = galleryItems;
    const useDb = Boolean(window.siteDb && window.siteDb.enabled());
    if (!useDb) renderGallery(currentFilteredItems, true);
    const showBuiltIn = () => { if (!galleryGrid.children.length) renderGallery(currentFilteredItems, !showingAll); };

    // Load the gallery from the admin dashboard's database when it is connected.
    if (useDb) {
        window.siteDb.request('gallery_items?select=title,description,category,src,thumbnail,priority&published=eq.true&order=priority.asc,created_at.desc')
            .then(rows => {
                if (!Array.isArray(rows) || rows.length === 0) { showBuiltIn(); return; }
                galleryItems = rows.map(row => ({
                    src: row.src,
                    category: row.category,
                    caption: row.title,
                    description: row.description || '',
                    type: row.category === 'video' ? 'video' : 'image',
                    thumbnail: row.thumbnail || '',
                    priority: row.priority
                }));
                const active = document.querySelector('.filter-btn.active');
                const filter = active ? active.dataset.filter : 'all';
                currentFilteredItems = filter === 'all' ? galleryItems : galleryItems.filter(item => item.category === filter);
                renderGallery(currentFilteredItems, !showingAll);
            })
            .catch(err => { console.warn('Could not load gallery from the database, using the built-in list.', err); showBuiltIn(); });
    }

    // View more/less toggle
    if (viewMoreBtn) {
        viewMoreBtn.addEventListener('click', function() {
            showingAll = !showingAll;
            this.setAttribute('aria-expanded', showingAll ? 'true' : 'false');
            renderGallery(currentFilteredItems, !showingAll);
        });
    }
}

// Lightbox
function initLightbox() {
    const lightbox = document.querySelector('.lightbox');
    const lightboxImg = document.querySelector('.lightbox-img');
    const lightboxCaption = document.querySelector('.lightbox-caption');
    const closeBtn = document.querySelector('.close-btn');
    let previousFocus;
    
    function openLightbox(src, caption, description) {
        lightboxImg.src = src;
        lightboxImg.alt = caption;
        lightboxCaption.textContent = caption;
        if (description) {
            const desc = document.createElement('span');
            desc.className = 'lightbox-description';
            desc.textContent = description;
            lightboxCaption.appendChild(desc);
        }
        previousFocus = document.activeElement;
        lightbox.classList.add('active');
        lightbox.setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden';
        closeBtn.focus();
    }
    
    function closeLightbox() {
        lightbox.classList.remove('active');
        lightbox.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = '';
        if (previousFocus) previousFocus.focus();
    }
    
    closeBtn.addEventListener('click', closeLightbox);
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && lightbox.classList.contains('active')) closeLightbox();
        if (e.key === 'Tab' && lightbox.classList.contains('active')) {
            e.preventDefault();
            closeBtn.focus();
        }
    });
    lightbox.addEventListener('click', function(e) {
        if (e.target === lightbox) {
            closeLightbox();
        }
    });
    
    window.openLightbox = openLightbox;
}

// Animations
function initAnimations() {
    const droneTitle = document.querySelector('.drone-overlay h2');
    const droneText = document.querySelector('.drone-overlay p');
    
    setTimeout(() => {
        droneTitle.style.opacity = '1';
        droneTitle.style.transform = 'translateY(0)';
    }, 500);
    
    setTimeout(() => {
        droneText.style.opacity = '1';
        droneText.style.transform = 'translateY(0)';
    }, 800);
}

// Parallax Effects
function initParallax() {
    const parallaxElements = document.querySelectorAll('[data-speed]');
    
    window.addEventListener('scroll', function() {
        const scrollPosition = window.pageYOffset;
        
        parallaxElements.forEach(element => {
            const speed = parseFloat(element.dataset.speed);
            const offset = scrollPosition * speed;
            
            if (element.classList.contains('hero-title') || 
                element.classList.contains('hero-subtitle') ||
                element.classList.contains('scroll-indicator')) {
                element.style.transform = `translateY(${offset}px)`;
            } else if (element.classList.contains('hero-image')) {
                element.style.transform = `translateY(${offset}px)`;
            } else if (element.classList.contains('drone-overlay') && 
                      element.querySelector('h2')) {
                element.querySelector('h2').style.transform = `translateY(${offset * 0.7}px)`;
                element.querySelector('p').style.transform = `translateY(${offset * 0.5}px)`;
            }
        });
    });
}

// Contact Form
function initContactForm() {
    async function saveEnquiry(name, email, message) {
        if (!window.siteDb || !window.siteDb.enabled()) return false;
        try {
            await window.siteDb.request('rpc/submit_enquiry', {
                method: 'POST',
                body: JSON.stringify({ p_site: 'dylanalcoy', p_name: name, p_email: email, p_message: message })
            });
            return true;
        } catch (err) {
            console.warn('Could not save the enquiry to the dashboard.', err);
            return false;
        }
    }

    const contactForm = document.querySelector('#contactForm');

    if (contactForm) {
        contactForm.addEventListener('submit', async function (e) {
            e.preventDefault();

            const submitBtn = document.querySelector('#contact-submit');
            const name = document.querySelector('#contact-name').value.trim();
            const email = document.querySelector('#contact-email').value.trim();
            const message = document.querySelector('#contact-message').value.trim();

            if (!name || !email || !message) return;

            submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sending...';
            submitBtn.disabled = true;

            const formData = new FormData(contactForm);
            formData.set('_subject', `[dylanalcoy.com] New enquiry from ${name}`);
            formData.set('site', 'dylanalcoy.com');
            formData.set('language', currentLanguage);

            // Also save it to the dashboard's Enquiries tab (tagged as dylanalcoy.com).
            const saved = formData.get('_gotcha') ? Promise.resolve(false) : saveEnquiry(name, email, message);

            // Report success when Formspree confirms delivery, or the dashboard saved it.
            let sent = false;
            try {
                const res = await fetch(FORMSPREE_ENDPOINT, {
                    method: 'POST',
                    headers: { 'Accept': 'application/json' },
                    body: formData
                });

                if (res.ok) {
                    sent = true;
                } else {
                    const data = await res.json().catch(() => ({}));
                    console.warn('Formspree returned status', res.status, data.errors || '');
                }
            } catch (err) {
                console.warn('Contact form request failed.', err);
            }

            if (!sent) sent = await saved;

            if (sent) {
                if (window.track) window.track('Enquiry sent', { form: 'contact' }, true);
                document.querySelector('#contact-status').textContent = currentLanguage === 'fr' ? 'Message envoyé !' : 'Message sent!';
                submitBtn.innerHTML = '<i class="fas fa-check"></i> Message Sent!';
                setTimeout(() => {
                    contactForm.reset();
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = `<span data-i18n="contact.submit">${translations[currentLanguage]['contact.submit']}</span><i class="fas fa-paper-plane"></i>`;
                }, 1800);
            } else {
                document.querySelector('#contact-status').textContent = currentLanguage === 'fr' ? 'Envoi impossible. Veuillez réessayer.' : 'Message could not be sent. Please try again.';
                submitBtn.innerHTML = '<i class="fas fa-exclamation-triangle"></i> Send Failed';
                setTimeout(() => {
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = `<span data-i18n="contact.submit">${translations[currentLanguage]['contact.submit']}</span><i class="fas fa-paper-plane"></i>`;
                }, 2500);
            }
        });
    }
}

// The drone video loops, so it needs a pause button. It stays still for people who ask for less motion.
(function () {
    const video = document.querySelector('.drone-video video');
    const button = document.querySelector('#drone-toggle');
    if (!video || !button) return;
    const label = () => {
        button.dataset.i18n = video.paused ? 'drone.play' : 'drone.pause';
        button.textContent = translations[currentLanguage][button.dataset.i18n];
    };
    ['play', 'pause'].forEach(event => video.addEventListener(event, label));
    button.addEventListener('click', () => {
        if (video.paused) video.play().catch(() => {});
        else video.pause();
    });
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        video.removeAttribute('autoplay');
        video.pause();
    }
    label();
})();
