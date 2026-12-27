(() => {
  const STORAGE_KEY = 'spielkompass_wishlist_v1';
  const NAME_KEY = 'spielkompass_wishlist_name_v1';

  const bootstrapEl = document.getElementById('catalog-bootstrap');
  let bootstrap = null;
  if (bootstrapEl) {
    try {
      bootstrap = JSON.parse(bootstrapEl.textContent || '{}');
    } catch {
      bootstrap = null;
    }
  }

  const BASE_PATH = (bootstrap && bootstrap.basePath) || '';
  const state = {
    products: (bootstrap && bootstrap.products) || [],
    ageMilestones: (bootstrap && bootstrap.ageMilestones) || {},
    filters: {
      age: (bootstrap && bootstrap.initialFilters && bootstrap.initialFilters.age) || 'all',
      budget: (bootstrap && bootstrap.initialFilters && bootstrap.initialFilters.budget) || 'all',
      occasion: (bootstrap && bootstrap.initialFilters && bootstrap.initialFilters.occasion) || 'all',
      quiet: Boolean(bootstrap && bootstrap.initialFilters && bootstrap.initialFilters.quiet),
      natural: Boolean(bootstrap && bootstrap.initialFilters && bootstrap.initialFilters.natural),
      travel: Boolean(bootstrap && bootstrap.initialFilters && bootstrap.initialFilters.travel),
      longLasting: Boolean(bootstrap && bootstrap.initialFilters && bootstrap.initialFilters.longLasting),
      q: (bootstrap && bootstrap.initialFilters && bootstrap.initialFilters.q) || '',
      sort: 'default'
    },
    syncUrl: Boolean(bootstrap && bootstrap.syncUrl),
    wishlist: loadWishlist(),
    childName: loadChildName()
  };

  function loadWishlist() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
    } catch {
      return [];
    }
  }

  function saveWishlist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.wishlist));
    } catch {
      // Ignore storage errors
    }
  }

  function loadChildName() {
    try {
      return localStorage.getItem(NAME_KEY) || '';
    } catch {
      return '';
    }
  }

  function saveChildName(value) {
    try {
      localStorage.setItem(NAME_KEY, value);
    } catch {
      // Ignore storage errors
    }
  }

  function esc(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function matchesFilters(item, f) {
    if (f.age && f.age !== 'all' && !item.ageGroups.includes(f.age)) return false;
    if (f.budget && f.budget !== 'all' && item.budgetTier !== f.budget) return false;
    if (f.occasion && f.occasion !== 'all' && !item.occasions.includes(f.occasion)) return false;
    if (f.quiet && !item.quiet) return false;
    if (f.natural && !item.naturalMaterial) return false;
    if (f.travel && !item.travelFriendly) return false;
    if (f.longLasting && !item.longLasting) return false;
    if (f.q) {
      const term = f.q.toLowerCase();
      const hay = `${item.title} ${item.subtitle} ${item.categoryBadge} ${item.materialLabel || ''} ${item.whyKidsLoveIt} ${item.parentRealityCheck}`.toLowerCase();
      if (!hay.includes(term)) return false;
    }
    return true;
  }

  function sortItems(items, sortMode) {
    const copy = items.slice();
    if (sortMode === 'price-asc') {
      copy.sort((a, b) => a.priceMin - b.priceMin);
    } else if (sortMode === 'price-desc') {
      copy.sort((a, b) => b.priceMax - a.priceMax);
    } else if (sortMode === 'age-asc') {
      copy.sort((a, b) => a.ageMinMonths - b.ageMinMonths || a.priceMin - b.priceMin);
    }
    return copy;
  }

  function renderCard(item) {
    const saved = state.wishlist.includes(item.id);
    const price = `ca. ${item.priceMin}–${item.priceMax} €`;
    const goHref = BASE_PATH ? `${BASE_PATH}/go/${encodeURIComponent(item.id)}/` : `/go/${encodeURIComponent(item.id)}`;
    const flags = [];
    if (item.naturalMaterial) flags.push('<span class="flag-tag flag-tag--sage">Holz / Natur</span>');
    if (item.travelFriendly) flags.push('<span class="flag-tag flag-tag--warm">Reisetauglich</span>');
    if (item.longLasting) flags.push('<span class="flag-tag">Lange nutzbar</span>');

    return `
    <article class="product-card" data-product-id="${esc(item.id)}">
      <div class="product-card__top">
        <span class="product-card__kicker">${esc(item.categoryBadge)}</span>
        <span class="product-card__age">${esc(item.ageLabel)}</span>
      </div>
      <div class="product-card__head">
        <h3 class="product-card__title">${esc(item.title)}</h3>
        <span class="product-card__price">${esc(price)}</span>
      </div>
      <p class="product-card__subtitle">${esc(item.subtitle)}</p>

      <dl class="spec-strip">
        <div class="spec-strip__cell">
          <dt>Material</dt>
          <dd>${esc(item.materialLabel || 'k. A.')}</dd>
        </div>
        <div class="spec-strip__cell">
          <dt>Geräusch</dt>
          <dd>${esc(item.noiseLabel || 'Ruhig')}</dd>
        </div>
        <div class="spec-strip__cell">
          <dt>Nutzung</dt>
          <dd>${esc(item.lifespanLabel || 'ca. 2–3 Jahre')}</dd>
        </div>
      </dl>

      <div class="product-card__notes">
        <p><strong>Im Alltag:</strong> ${esc(item.whyKidsLoveIt)}</p>
        <p class="parent-check"><strong>Worauf achten:</strong> ${esc(item.parentRealityCheck)}</p>
      </div>

      ${flags.length ? `<div class="product-card__flags">${flags.join('')}</div>` : ''}

      <div class="product-card__actions">
        <a
          href="${esc(goHref)}"
          class="btn btn--primary"
          target="_blank"
          rel="sponsored nofollow noopener"
          aria-label="${esc(item.title)} bei Amazon prüfen (Affiliate-Link)"
        >
          Bei Amazon prüfen*
        </a>
        <button
          type="button"
          class="btn btn--ghost js-toggle-wishlist${saved ? ' is-saved' : ''}"
          data-id="${esc(item.id)}"
          data-title="${esc(item.title)}"
          aria-pressed="${saved ? 'true' : 'false'}"
        >
          ${saved ? '✓ Gemerkt' : '+ Merken'}
        </button>
      </div>
    </article>`;
  }

  function syncUrlWithFilters() {
    if (!state.syncUrl) return;
    const params = new URLSearchParams();
    if (state.filters.age && state.filters.age !== 'all') params.set('age', state.filters.age);
    if (state.filters.budget && state.filters.budget !== 'all') params.set('budget', state.filters.budget);
    if (state.filters.occasion && state.filters.occasion !== 'all') params.set('occasion', state.filters.occasion);
    if (state.filters.quiet) params.set('quiet', '1');
    if (state.filters.natural) params.set('natural', '1');
    if (state.filters.travel) params.set('travel', '1');
    if (state.filters.longLasting) params.set('long', '1');
    if (state.filters.q) params.set('q', state.filters.q);
    const qs = params.toString();
    const newUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState({}, '', newUrl);
  }

  function renderFinder() {
    const grid = document.querySelector('.js-product-grid');
    if (!grid || !state.products.length) return;

    const filtered = sortItems(
      state.products.filter((item) => matchesFilters(item, state.filters)),
      state.filters.sort
    );
    grid.innerHTML = filtered.map(renderCard).join('');

    const countEl = document.querySelector('.js-results-count');
    if (countEl) countEl.textContent = String(filtered.length);

    const emptyEl = document.querySelector('.js-empty-state');
    if (emptyEl) emptyEl.hidden = filtered.length > 0;

    const milestone = state.ageMilestones[state.filters.age] || state.ageMilestones.all;
    if (milestone) {
      const mLabel = document.querySelector('.js-milestone-label');
      const mTitle = document.querySelector('.js-milestone-title');
      const mText = document.querySelector('.js-milestone-text');
      if (mLabel) mLabel.textContent = milestone.label;
      if (mTitle) mTitle.textContent = milestone.title;
      if (mText) mText.textContent = milestone.text;
    }

    document.querySelectorAll('.js-age-chip').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.value === state.filters.age);
    });
    const ageSelect = document.getElementById('filter-age');
    if (ageSelect) ageSelect.value = state.filters.age;

    syncUrlWithFilters();
  }

  function buildShareableWishlistUrl() {
    const wishlistPath = BASE_PATH ? `${BASE_PATH}/wunschzettel/` : '/wunschzettel';
    const url = new URL(wishlistPath, window.location.origin);
    if (state.wishlist.length > 0) {
      url.searchParams.set('items', state.wishlist.join(','));
    }
    const cleanName = (state.childName || '').trim();
    if (cleanName) {
      url.searchParams.set('name', cleanName);
    }
    return url.toString();
  }

  function updateWishlistUI() {
    const validIds = new Set(state.products.map((p) => p.id));
    if (validIds.size > 0) {
      state.wishlist = state.wishlist.filter((id) => validIds.has(id));
    }

    document.querySelectorAll('.js-wishlist-count').forEach((el) => {
      el.textContent = String(state.wishlist.length);
    });

    document.querySelectorAll('.js-toggle-wishlist').forEach((btn) => {
      const id = btn.dataset.id;
      const saved = state.wishlist.includes(id);
      btn.classList.toggle('is-saved', saved);
      btn.setAttribute('aria-pressed', saved ? 'true' : 'false');
      btn.textContent = saved ? '✓ Gemerkt' : '+ Merken';
    });

    const listEl = document.querySelector('.js-wishlist-items');
    if (listEl) {
      if (state.wishlist.length === 0) {
        listEl.innerHTML =
          '<div class="wishlist-empty">Noch nichts gemerkt. Klicke bei einem Tipp auf „+ Merken“, um eine Liste für die Familie zusammenzustellen.</div>';
      } else {
        const items = state.wishlist
          .map((id) => state.products.find((p) => p.id === id))
          .filter(Boolean);
        listEl.innerHTML = items
          .map(
            (item) => `
          <div class="wishlist-item">
            <div class="wishlist-item__info">
              <strong>${esc(item.title)}</strong>
              <span>${esc(item.ageLabel)} · ca. ${item.priceMin}–${item.priceMax} €</span>
            </div>
            <button type="button" class="wishlist-item__remove js-remove-wishlist" data-id="${esc(item.id)}" aria-label="${esc(item.title)} entfernen">×</button>
          </div>`
          )
          .join('');
      }
    }

    const shareUrl = buildShareableWishlistUrl();
    const openPageBtn = document.querySelector('.js-open-wishlist-page');
    if (openPageBtn) openPageBtn.setAttribute('href', shareUrl);

    const waBtn = document.querySelector('.js-whatsapp-wishlist');
    if (waBtn) {
      const label = state.childName ? `Hier ist unser Wunschzettel (${state.childName}):` : 'Hier ist unser Wunschzettel:';
      const msg = `${label}\n${shareUrl}`;
      waBtn.setAttribute('href', `https://wa.me/?text=${encodeURIComponent(msg)}`);
    }
  }

  function showFeedback(text) {
    const fb = document.querySelector('.js-wishlist-feedback');
    if (!fb) return;
    fb.textContent = text;
    window.clearTimeout(showFeedback._t);
    showFeedback._t = window.setTimeout(() => {
      fb.textContent = '';
    }, 2800);
  }

  function setDrawerOpen(isOpen) {
    const drawer = document.querySelector('.js-wishlist-drawer');
    if (!drawer) return;
    drawer.classList.toggle('is-open', isOpen);
    drawer.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
    if (isOpen) {
      updateWishlistUI();
    }
  }

  async function copyText(text, triggerBtn) {
    try {
      await navigator.clipboard.writeText(text);
      if (triggerBtn) {
        const original = triggerBtn.textContent;
        triggerBtn.textContent = '✓ Kopiert';
        window.setTimeout(() => {
          triggerBtn.textContent = original;
        }, 2000);
      }
      showFeedback('Link wurde kopiert.');
    } catch {
      window.prompt('Diesen Link kopieren:', text);
    }
  }

  function resetAllFilters() {
    state.filters = {
      age: 'all',
      budget: 'all',
      occasion: 'all',
      quiet: false,
      natural: false,
      travel: false,
      longLasting: false,
      q: '',
      sort: 'default'
    };
    const budgetEl = document.getElementById('filter-budget');
    const occasionEl = document.getElementById('filter-occasion');
    const sortEl = document.getElementById('filter-sort');
    const searchEl = document.getElementById('filter-search');
    const quietEl = document.getElementById('filter-quiet');
    const naturalEl = document.getElementById('filter-natural');
    const travelEl = document.getElementById('filter-travel');
    const longEl = document.getElementById('filter-long');
    if (budgetEl) budgetEl.value = 'all';
    if (occasionEl) occasionEl.value = 'all';
    if (sortEl) sortEl.value = 'default';
    if (searchEl) searchEl.value = '';
    if (quietEl) quietEl.checked = false;
    if (naturalEl) naturalEl.checked = false;
    if (travelEl) travelEl.checked = false;
    if (longEl) longEl.checked = false;
    renderFinder();
  }

  function wireEvents() {
    const menuBtn = document.querySelector('.js-menu-toggle');
    const mobileNav = document.querySelector('.js-mobile-nav');
    if (menuBtn && mobileNav) {
      menuBtn.addEventListener('click', () => {
        const expanded = menuBtn.getAttribute('aria-expanded') === 'true';
        menuBtn.setAttribute('aria-expanded', String(!expanded));
        mobileNav.hidden = expanded;
      });
    }

    document.querySelectorAll('.js-age-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.filters.age = btn.dataset.value || 'all';
        renderFinder();
      });
    });

    const ageSelect = document.getElementById('filter-age');
    if (ageSelect) {
      ageSelect.addEventListener('change', () => {
        state.filters.age = ageSelect.value || 'all';
        renderFinder();
      });
    }

    const budgetEl = document.getElementById('filter-budget');
    if (budgetEl) {
      budgetEl.addEventListener('change', () => {
        state.filters.budget = budgetEl.value;
        renderFinder();
      });
    }
    const occasionEl = document.getElementById('filter-occasion');
    if (occasionEl) {
      occasionEl.addEventListener('change', () => {
        state.filters.occasion = occasionEl.value;
        renderFinder();
      });
    }
    const sortEl = document.getElementById('filter-sort');
    if (sortEl) {
      sortEl.addEventListener('change', () => {
        state.filters.sort = sortEl.value;
        renderFinder();
      });
    }
    const searchEl = document.getElementById('filter-search');
    if (searchEl) {
      searchEl.addEventListener('input', () => {
        state.filters.q = searchEl.value.trim();
        renderFinder();
      });
    }
    const quietEl = document.getElementById('filter-quiet');
    if (quietEl) {
      quietEl.addEventListener('change', () => {
        state.filters.quiet = quietEl.checked;
        renderFinder();
      });
    }
    const naturalEl = document.getElementById('filter-natural');
    if (naturalEl) {
      naturalEl.addEventListener('change', () => {
        state.filters.natural = naturalEl.checked;
        renderFinder();
      });
    }
    const travelEl = document.getElementById('filter-travel');
    if (travelEl) {
      travelEl.addEventListener('change', () => {
        state.filters.travel = travelEl.checked;
        renderFinder();
      });
    }
    const longEl = document.getElementById('filter-long');
    if (longEl) {
      longEl.addEventListener('change', () => {
        state.filters.longLasting = longEl.checked;
        renderFinder();
      });
    }

    document.addEventListener('click', (event) => {
      const target = event.target.closest('button, a');
      if (!target) return;

      if (target.classList.contains('js-reset-filters')) {
        resetAllFilters();
      } else if (target.classList.contains('js-toggle-wishlist')) {
        const id = target.dataset.id;
        if (!id) return;
        const idx = state.wishlist.indexOf(id);
        if (idx === -1) state.wishlist.push(id);
        else state.wishlist.splice(idx, 1);
        saveWishlist();
        updateWishlistUI();
      } else if (target.classList.contains('js-remove-wishlist')) {
        const id = target.dataset.id;
        state.wishlist = state.wishlist.filter((x) => x !== id);
        saveWishlist();
        updateWishlistUI();
      } else if (target.classList.contains('js-open-wishlist')) {
        setDrawerOpen(true);
      } else if (target.classList.contains('js-close-wishlist')) {
        setDrawerOpen(false);
      } else if (target.classList.contains('js-clear-wishlist')) {
        state.wishlist = [];
        saveWishlist();
        updateWishlistUI();
        showFeedback('Liste geleert.');
      } else if (target.classList.contains('js-copy-wishlist-link')) {
        copyText(buildShareableWishlistUrl(), target);
      } else if (target.classList.contains('js-copy-current-url')) {
        copyText(window.location.href, target);
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        setDrawerOpen(false);
      }
    });

    const nameInput = document.querySelector('.js-wishlist-name');
    if (nameInput) {
      nameInput.value = state.childName;
      nameInput.addEventListener('input', () => {
        state.childName = nameInput.value.slice(0, 40);
        saveChildName(state.childName);
        updateWishlistUI();
      });
    }
  }

  function hydrateWishlistPage() {
    const pageGrid = document.querySelector('.js-wishlist-page-grid');
    if (!pageGrid || !state.products.length) return;
    const params = new URLSearchParams(window.location.search);
    const rawItems = params.get('items') || '';
    const childName = (params.get('name') || '').trim().slice(0, 40);
    if (!rawItems && !childName) return;

    const ids = rawItems
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const selected = state.products.filter((p) => ids.includes(p.id));
    const titleEl = document.querySelector('.js-wishlist-page-title');
    const leadEl = document.querySelector('.js-wishlist-page-lead');
    const emptyEl = document.querySelector('.js-wishlist-page-empty');
    const copyBtn = document.querySelector('.js-copy-current-url');

    if (titleEl) {
      titleEl.textContent = childName ? `Wunschzettel: ${childName}` : 'Familien-Wunschzettel';
    }
    if (selected.length > 0) {
      pageGrid.innerHTML = selected.map(renderCard).join('');
      pageGrid.hidden = false;
      if (emptyEl) emptyEl.hidden = true;
      if (copyBtn) copyBtn.hidden = false;
      if (leadEl) {
        leadEl.textContent = `Hier stehen ${selected.length} ausgesuchte Ideen. Einfach kurz absprechen, wer was übernimmt.`;
      }
    } else {
      pageGrid.innerHTML = '';
      pageGrid.hidden = true;
      if (emptyEl) emptyEl.hidden = false;
      if (copyBtn) copyBtn.hidden = true;
    }
  }

  hydrateWishlistPage();
  wireEvents();
  updateWishlistUI();
})();
