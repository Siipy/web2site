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
        'nav.client': 'Client Portal',
        'hero.subtitle': 'PHOTOGRAPHER • FILMMAKER • DRONE PILOT',
        'hero.eyebrow': 'Photography / Film / Aerial',
        'hero.title': 'Stories worth seeing.',
        'hero.description': 'Thoughtful imagery, films and aerial perspectives for people and places with a story to tell.',
        'hero.work': 'Explore the work',
        'hero.contact': "Let's work together",
        'hero.note': 'A different point of view, always.',
        'hero.imageLabel': 'THE ART OF SEEING',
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
        'contact.eyebrow': 'Have something in mind?',
        'contact.heading': "Let's make something memorable.",
        'contact.intro': "Tell me a little about your idea, and let's bring it to life.",
        'contact.name': 'Name',
        'contact.email': 'Email',
        'contact.message': 'Your Project Details',
        'contact.submit': 'Send Message',
        'footer.note': 'Made to be remembered.',
        'footer.top': 'Back to top ↑',
        'gallery.more': 'View More',
        'gallery.less': 'View Less',
        'gallery.play': 'Play video ↗',
        'nav.about': 'About',
        'nav.services': 'Services',
        'about.eyebrow': 'Behind the lens',
        'about.title': "Hi, I'm Dylan.",
        'about.lead': "I'm a photographer, filmmaker and drone pilot who goes looking for the angle everyone else walked past.",
        'about.p1': 'Some days that means a quiet portrait in a local barbershop. Other days it means putting the drone up over a Scottish coastline to fit the whole story into one frame. From the chalk hills of Uffington to the Bangkok skyline, the goal stays the same: images that feel honest, look cinematic and actually get used.',
        'about.p2': 'You deal with me directly, from the first message to the final file. Every client gets a private portal to follow their project and collect their work, so nothing gets lost in an email thread.',
        'about.basedLabel': 'Based in',
        'about.based': '[Town, county, UK]',
        'about.workLabel': 'What I shoot',
        'about.work': 'Photography, film and aerial',
        'about.clientsLabel': 'Who I work with',
        'about.clients': 'Small businesses, brands and private clients',
        'about.recentLabel': 'Recent client',
        'about.travelLabel': 'Available for',
        'about.travel': '[Area you cover] and travel on request',
        'services.eyebrow': 'What I offer',
        'services.title': 'Services',
        'services.intro': "Clear starting points for the projects I'm asked for most. Every brief is different, so tell me what you need and I'll send a tailored quote.",
        'services.from': 'From',
        'services.photo.title': 'Photography',
        'services.photo.text': 'Portraits, brand and business shoots, events and places. Edited, high-resolution images ready for web, social and print.',
        'services.photo.i1': 'Planning call and shot list',
        'services.photo.i2': 'Professionally edited images',
        'services.photo.i3': 'Delivery through your client portal',
        'services.film.title': 'Film',
        'services.film.text': 'Brand films, promos, event highlights and social reels, shot and cut to tell your story in seconds, not minutes.',
        'services.film.i1': 'Concept and plan before the shoot',
        'services.film.i2': 'Filming, full edit, grade and music',
        'services.film.i3': 'Cuts sized for web and social',
        'services.aerial.title': 'Aerial',
        'services.aerial.text': 'Drone photo and video for properties, venues, events and landscapes. The view that makes people stop scrolling.',
        'services.aerial.i1': 'Site and airspace checks before every flight',
        'services.aerial.i2': '4K video and high-resolution stills',
        'services.aerial.i3': '[Licensed and insured drone pilot]',
        'services.bundle': 'Need more than one? Photo, film and aerial can be combined into a single package.',
        'services.cta': 'Ask for a quote'
    },
    fr: {
        'nav.home': 'Accueil',
        'nav.gallery': 'Galerie',
        'nav.drone': 'Drone',
        'nav.contact': 'Contact',
        'nav.client': 'Portail Client',
        'hero.subtitle': 'PHOTOGRAPHE • CINÉASTE • PILOTE DE DRONE',
        'hero.eyebrow': 'Photographie / Film / Aérien',
        'hero.title': 'Des histoires à découvrir.',
        'hero.description': 'Des images, des films et des perspectives aériennes pour les personnes et les lieux qui ont une histoire à raconter.',
        'hero.work': 'Découvrir les projets',
        'hero.contact': 'Travaillons ensemble',
        'hero.note': 'Un regard différent, toujours.',
        'hero.imageLabel': 'L’ART DE VOIR',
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
        'contact.eyebrow': 'Une idée en tête ?',
        'contact.heading': 'Créons quelque chose de mémorable.',
        'contact.intro': 'Parlez-moi de votre idée et donnons-lui vie ensemble.',
        'contact.name': 'Nom',
        'contact.email': 'Email',
        'contact.message': 'Détails du Projet',
        'contact.submit': 'Envoyer le Message',
        'footer.note': 'Créé pour marquer les esprits.',
        'footer.top': 'Retour en haut ↑',
        'gallery.more': 'Voir plus',
        'gallery.less': 'Voir moins',
        'gallery.play': 'Voir la vidéo ↗',
        'nav.about': 'À propos',
        'nav.services': 'Services',
        'about.eyebrow': 'Derrière l’objectif',
        'about.title': 'Moi, c’est Dylan.',
        'about.lead': 'Photographe, vidéaste et pilote de drone, je cherche l’angle que tout le monde a manqué.',
        'about.p1': 'Certains jours, c’est un portrait tout en retenue dans un barbier de quartier. D’autres, c’est le drone qui s’élève au-dessus d’une côte écossaise pour faire tenir toute l’histoire dans une seule image. Des collines de craie d’Uffington aux gratte-ciel de Bangkok, l’objectif reste le même : des images sincères, cinématographiques, et qui servent vraiment.',
        'about.p2': 'Vous travaillez directement avec moi, du premier message au fichier final. Chaque client dispose d’un portail privé pour suivre son projet et récupérer ses fichiers, sans rien perdre dans un fil d’e-mails.',
        'about.basedLabel': 'Basé à',
        'about.based': '[Ville, comté, Royaume-Uni]',
        'about.workLabel': 'Ce que je fais',
        'about.work': 'Photo, film et prises de vue aériennes',
        'about.clientsLabel': 'Avec qui je travaille',
        'about.clients': 'Petites entreprises, marques et particuliers',
        'about.recentLabel': 'Client récent',
        'about.travelLabel': 'Disponible',
        'about.travel': '[Zone couverte] et déplacements sur demande',
        'services.eyebrow': 'Ce que je propose',
        'services.title': 'Services',
        'services.intro': 'Des points de départ clairs pour les projets qu’on me demande le plus. Chaque projet est unique : dites-moi ce dont vous avez besoin et je vous enverrai un devis sur mesure.',
        'services.from': 'À partir de',
        'services.photo.title': 'Photographie',
        'services.photo.text': 'Portraits, shootings de marque et d’entreprise, événements et lieux. Des images retouchées en haute résolution, prêtes pour le web, les réseaux et l’impression.',
        'services.photo.i1': 'Appel de préparation et liste de plans',
        'services.photo.i2': 'Images retouchées avec soin',
        'services.photo.i3': 'Livraison via votre portail client',
        'services.film.title': 'Film',
        'services.film.text': 'Films de marque, vidéos promo, temps forts d’événements et reels, tournés et montés pour raconter votre histoire en quelques secondes.',
        'services.film.i1': 'Concept et préparation avant le tournage',
        'services.film.i2': 'Tournage, montage, étalonnage et musique',
        'services.film.i3': 'Formats adaptés au web et aux réseaux',
        'services.aerial.title': 'Aérien',
        'services.aerial.text': 'Photo et vidéo par drone pour biens immobiliers, lieux, événements et paysages. La vue qui arrête le défilement.',
        'services.aerial.i1': 'Repérage du site et de l’espace aérien avant chaque vol',
        'services.aerial.i2': 'Vidéo 4K et photos haute résolution',
        'services.aerial.i3': '[Pilote de drone certifié et assuré]',
        'services.bundle': 'Besoin de plusieurs prestations ? Photo, film et aérien peuvent être réunis en une seule offre.',
        'services.cta': 'Demander un devis'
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
                        <img src="${escapeHtml(item.thumbnail || '')}" alt="" loading="lazy">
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
                galleryItem.innerHTML = `<img src="${escapeHtml(item.src)}" alt="" loading="lazy"><span class="gallery-caption">${caption}<span aria-hidden="true">↗</span></span>`;
                galleryItem.addEventListener('click', () => openLightbox(item.src, item.caption, item.description));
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
    
    // Initial render (show limited set)
    currentFilteredItems = galleryItems;
    renderGallery(currentFilteredItems, true);

    // Load the gallery from the admin dashboard's database when it is connected.
    if (window.siteDb && window.siteDb.enabled()) {
        window.siteDb.request('gallery_items?select=title,description,category,src,thumbnail,priority&published=eq.true&order=priority.asc,created_at.desc')
            .then(rows => {
                if (!Array.isArray(rows) || rows.length === 0) return;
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
            .catch(err => console.warn('Could not load gallery from the database, using the built-in list.', err));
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
            formData.set('_subject', `New enquiry from ${name}`);

            // Only report success when Formspree confirms delivery.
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

            if (sent) {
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
