// Общий счётчик для меню, отдельных страниц блюд и статуса оплаты.
(() => {
  if (window.__syncMetrics) return;
  try { localStorage.removeItem('adminKey'); } catch {}
  const ID = 114152765;
  const KEY = 'cookie_consent_v2';
  let started = false;
  function consent() {
    try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
  }
  function sync() {
    const allowed = consent();
    window['disableYaCounter' + ID] = !allowed;
    if (!allowed) {
      if (started) {
        document.cookie.split(';').forEach(pair => {
          const name = pair.split('=')[0].trim();
          if (/^_ym[\w-]*$/.test(name)) {
            for (const suffix of ['', '; domain=' + location.hostname])
              document.cookie = name + '=; Max-Age=0; path=/' + suffix;
          }
        });
      }
      return;
    }
    if (started) return;
    started = true;
    window.ym = window.ym || function () { (window.ym.a = window.ym.a || []).push(arguments); };
    window.ym.l = Date.now();
    const tag = document.createElement('script');
    tag.async = true;
    tag.src = 'https://mc.yandex.ru/metrika/tag.js?id=' + ID;
    document.head.appendChild(tag);
    window.ym(ID, 'init', {webvisor:false, clickmap:false, trackLinks:true, accurateTrackBounce:true});
  }
  window.__syncMetrics = sync;
  window.__goal = (event,params={},callback) => {
    try {
      if (!started || !consent()) return false;
      window.ym(ID,'reachGoal',event,params,callback);
      return true;
    } catch { return false; }
  };
  window.addEventListener('storage',e=>{ if (e.key===KEY || e.key===null) sync(); });
  window.addEventListener('pageshow',sync);
  sync();
})();

// Обновляем текущую страницу, сохраняя корзину и раздел меню.
const brandLink = document.querySelector('.site-header .brand');
if (brandLink) {
  brandLink.href = location.pathname + location.search;
  brandLink.addEventListener('click', e => {
    if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    history.scrollRestoration = 'manual';
    history.replaceState(history.state,'',location.pathname+location.search);
    window.scrollTo({top:0,left:0,behavior:'instant'});
    location.reload();
  });
}

let products = [];
let cart = {};
let cutleryCount = 0;

const THUMB_COLORS = ['#b5432a', '#c98a3d', '#7a8f5c', '#5c7a8f', '#8f5c7a'];

function colorFor(id) {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) % THUMB_COLORS.length;
  return THUMB_COLORS[hash];
}

// Возвращает CSS-стиль и текст для картинки блюда:
// если в products.json у товара заполнено поле "image" — показываем настоящее фото,
// если нет — показываем цветную плашку с первой буквой названия (как сейчас)
function thumbStyleAndText(product) {
  if (product.image) {
    return {
      style: `background-image:url('${product.image}');background-size:cover;background-position:center;`,
      text: '',
    };
  }
  return {
    style: `background:${colorFor(product.id)};`,
    text: (product.name || '?').trim()[0] || '?',
  };
}

/* ================= СОХРАНЕНИЕ КОРЗИНЫ (не пропадает при обновлении страницы) ================= */
const CART_KEY = 'dachnaya_cart_v1';
const CUSTOMER_KEY = 'dachnaya_customer_v1';
let cartRestored = false;

function saveCart() {
  if (!cartRestored) return;
  try { localStorage.setItem(CART_KEY, JSON.stringify({ cart, cutleryCount })); } catch (e) {}
}
function saveCustomer() {
  try {
    sessionStorage.setItem(CUSTOMER_KEY, JSON.stringify({
      name: document.getElementById('name').value,
      phone: document.getElementById('phone').value,
    }));
  } catch (e) {}
}
function restoreCart() {
  try { localStorage.removeItem(CUSTOMER_KEY); } catch {}
  try {
    const saved = JSON.parse(localStorage.getItem(CART_KEY) || 'null');
    if (saved && saved.cart) {
      Object.keys(saved.cart).forEach((key) => {
        const line = saved.cart[key];
        if (!line || typeof line !== 'object' || !/^[\w.:|-]{1,120}$/.test(key)) return; // защита: чужие/испорченные данные пропускаем
        const product = products.find((p) => p.id === line.productId);
        if (!product || !Number.isInteger(line.qty) || line.qty < 1 || line.qty > 50) return; // блюда больше нет в меню — пропускаем
        // в корзину попадают только названия из нашего меню, а не то, что лежит в памяти браузера
        line.name = String(line.name || product.name).replace(/[<>&"'`]/g, '').slice(0, 160);
        if (Array.isArray(line.comboSelections)) {
          line.comboSelections = line.comboSelections
            .filter((s) => s && (product.options || []).some((o) => o.name === s.name) && Number.isInteger(s.count) && s.count > 0)
            .map((s) => ({ name: (product.options.find((o) => o.name === s.name)).name, count: s.count }));
        }
        if (line.type === 'variant') {
          const v = (product.variants || []).find((x) => x.id === line.variantId);
          if (!v) return;
          line.price = v.price; // цену берём актуальную
        } else if (typeof product.price === 'number') {
          line.price = product.price;
        } else return;
        cart[key] = line;
      });
      if (Number.isFinite(saved.cutleryCount)) cutleryCount = Math.max(0, saved.cutleryCount);
    }
    const cust = JSON.parse(sessionStorage.getItem(CUSTOMER_KEY) || 'null');
    if (cust) {
      if (cust.name) document.getElementById('name').value = cust.name;
      if (cust.phone) document.getElementById('phone').value = cust.phone;
    }
  } catch (e) {}
  cartRestored = true;
  renderCutlery();
  renderCartWidgets();
  cartArmed = true;
}
['name', 'phone'].forEach((id) => document.getElementById(id).addEventListener('input', saveCustomer));

const sections = window.MENU_SECTIONS || {};
const sectionOrder = Object.keys(sections);
const sectionRank = p => {
  const idx = sectionOrder.indexOf(p.category);
  return idx < 0 ? sectionOrder.length : idx;
};
function cardName(p) {
  const short = {
    'pizza-3myasa': 'Мясная', 'pizza-4cheese': '4 сыра', 'pizza-margarita': 'Маргарита',
    'pizza-baklazhan': 'С баклажанами гриль', 'pizza-chicken-griby': 'С цыплёнком и грибами',
    'set-meat-6': 'Мясной сет на шестерых', 'set-assorti-4': 'Ассорти на четверых',
    'shashlyk-lamb': 'Шашлык из баранины', 'lyulya-lamb-turkey': 'Люля из баранины и индейки',
    'salat-caprese-chicken': 'Капрезе с цыплёнком гриль'
  };
  return short[p.id] || p.name.replace('Чуду тонкое с ', 'Чуду с ');
}
function itemSize(p) {
  return [p.category === 'Неаполитанская пицца' ? '30 см' : '', p.weight].filter(Boolean).join(' · ');
}
function safeText(value) {
  const span = document.createElement('span');
  span.textContent = value ?? '';
  return span.innerHTML;
}
function descriptionBlock(p) {
  const description = String(p.description || '').trim();
  if (!description || (p.category === 'Неаполитанская пицца' && /^30\s*см$/i.test(description))) return '';
  return `<div class="picker-description">${safeText(description)}</div>`;
}

async function loadProducts() {
  const res = await fetch('/api/products');
  products = (await res.json()).filter(p => !p.stop).sort((a,b) => sectionRank(a) - sectionRank(b));
  renderCategoryNav();
  renderMenu();
  restoreCart();
  cleanCategoryHash();
  openDishFromLink();
}

// Ссылка вида /?dish=shashlyk-lamb (со страницы блюда в поиске): открываем карточку этого блюда
function openDishFromLink() {
  let id = null;
  try { id = new URLSearchParams(location.search).get('dish'); } catch (e) {}
  if (!id) return;
  const p = products.find((x) => x.id === id);
  try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) {}
  if (p) openDetailFor(p);
}

function renderCategoryNav() {
  const categories = [...new Set(products.map((p) => p.category || 'Меню'))];

  const nav = document.getElementById('category-nav');
  nav.innerHTML = '';
  categories.forEach((cat, index) => {
    const a = document.createElement('a');
    a.className = 'category-chip' + (index === 0 ? ' active' : '');
    a.href = '#cat-' + slug(cat);
    a.textContent = cat === 'Шашлык' ? 'Шашлык и люля' : sections[cat] || cat;
    // не меняем адрес страницы: ссылка всегда одна
    a.addEventListener('click', (e) => { e.preventDefault(); goToCategory(a.getAttribute('href')); });
    nav.appendChild(a);
  });

  const mobileList = document.getElementById('mobile-menu-list');
  mobileList.innerHTML = '';
  categories.forEach((cat) => {
    const a = document.createElement('a');
    a.href = '#cat-' + slug(cat);
    a.textContent = cat === 'Шашлык' ? 'Шашлык и люля' : sections[cat] || cat;
    a.addEventListener('click', (e) => {
      e.preventDefault();
      closeMobileMenu();
      goToCategory(a.getAttribute('href'));
    });
    mobileList.appendChild(a);
  });

  setupCategoryScrollSpy();
}

// Прокрутка к разделу меню без изменения адреса страницы
function goToCategory(hash) {
  const el = document.getElementById(String(hash).replace(/^#/, ''));
  if (el) el.scrollIntoView({ block: 'start' });
}

// Если человек пришёл по старой ссылке вида /#cat-...: показываем раздел и убираем «хвост» из адреса
function cleanCategoryHash() {
  let h = location.hash;
  if (!h) return;
  try { h = decodeURIComponent(h); } catch (e) {}
  if (!/^#cat-/.test(h)) return;
  goToCategory(h);
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
}

let lastActiveCat = null;
function setActiveCategoryChip(catSlug) {
  if (catSlug === lastActiveCat) return;
  lastActiveCat = catSlug;
  const nav = document.getElementById('category-nav');
  document.querySelectorAll('.category-chip').forEach((chip) => {
    const isActive = chip.getAttribute('href') === '#cat-' + catSlug;
    chip.classList.toggle('active', isActive);
    if (isActive && nav) {
      // прокручиваем только саму полосу категорий (не всю страницу), чтобы активная была по центру
      const c = chip.getBoundingClientRect();
      const n = nav.getBoundingClientRect();
      nav.scrollBy({ left: c.left - n.left - (n.width - c.width) / 2, behavior: 'smooth' });
    }
  });
}

// Подсвечиваем категорию, в разделе которой сейчас находимся при прокрутке
let categorySpyBound = false;
function setupCategoryScrollSpy() {
  if (categorySpyBound) return;
  categorySpyBound = true;
  let ticking = false;
  const update = () => {
    ticking = false;
    if (scrollLockY !== null) return; // страница заморожена под открытым окном
    const sections = [...document.querySelectorAll('.menu-section')];
    if (!sections.length) return;
    const line = 160; // линия чуть ниже шапки и панели категорий
    let current = sections[0];
    for (const sec of sections) {
      if (sec.getBoundingClientRect().top <= line) current = sec;
      else break;
    }
    const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
    if (atBottom) current = sections[sections.length - 1];
    setActiveCategoryChip(current.id.replace('cat-', ''));
  };
  window.addEventListener('scroll', () => {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }, { passive: true });
  window.addEventListener('resize', update);
  update();
}

function openMobileMenu() {
  document.getElementById('mobile-menu-drawer').classList.add('open');
  document.getElementById('mobile-menu-overlay').classList.add('open');
  updateScrollLock();
}
function closeMobileMenu() {
  document.getElementById('mobile-menu-drawer').classList.remove('open');
  document.getElementById('mobile-menu-overlay').classList.remove('open');
  updateScrollLock();
}
document.getElementById('mobile-menu-btn').addEventListener('click', openMobileMenu);
document.getElementById('mobile-menu-close').addEventListener('click', closeMobileMenu);
document.getElementById('mobile-menu-overlay').addEventListener('click', closeMobileMenu);

function slug(text) {
  return text.toLowerCase().replace(/[^a-zа-я0-9]+/gi, '-');
}

function renderMenu() {
  const container = document.getElementById('menu-sections');
  container.innerHTML = '';
  // страница категории (/menu/...): показываем только одну категорию, заголовок уже есть сверху страницы
  const only = window.ONLY_CATEGORY || null;
  const categories = [...new Set(products.map((p) => p.category || 'Меню'))].filter((c) => !only || c === only);

  if (only && !categories.length) {
    container.innerHTML = '<p class="empty-menu">В этом разделе пока нет доступных блюд. Выберите другой раздел ниже.</p>';
  }
  categories.forEach((cat) => {
    const section = document.createElement('section');
    section.className = 'menu-section';
    section.id = 'cat-' + slug(cat);

    if (!only) {
      const heading = document.createElement('h2');
      heading.textContent = sections[cat] || cat;
      section.appendChild(heading);
    }

    const grid = document.createElement('div');
    grid.className = 'products-grid';
    products.filter((p) => (p.category || 'Меню') === cat).forEach((p) => {
      grid.appendChild(renderProductCard(p));
    });

    section.appendChild(grid);
    container.appendChild(section);
  });
}

/* ================= КАРТОЧКА ТОВАРА ================= */
function renderProductCard(p) {
  const card = document.createElement('div');
  card.className = 'product-card';
  card.dataset.id = p.id;

  const thumb = document.createElement('div');
  thumb.className = 'product-thumb';
  const thumbData = thumbStyleAndText(p);
  thumb.style.cssText = thumbData.style;
  thumb.textContent = thumbData.text;

  const body = document.createElement('div');
  body.className = 'product-body';
  body.innerHTML = `
    <h3><a class="card-link" href="/dish/${p.id}">${safeText(cardName(p))}</a></h3>
    <div class="product-meta">${safeText(itemSize(p))}</div>
    <div class="product-footer">
      <div class="card-action"></div>
    </div>
  `;

  // При изменении количества кнопка заменяется в DOM до всплытия клика.
  body.querySelector('.card-action').addEventListener('click', e => e.stopPropagation());
  card.appendChild(thumb);
  card.appendChild(body);

  card.addEventListener('click', (e) => {
    if (e.target.closest('.card-action')) return;
    if (e.target.closest('a')) e.preventDefault(); // ссылка на страницу блюда нужна поисковикам; людям открываем окно блюда
    openDetailFor(p);
  });

  renderCardAction(card, p);
  return card;
}

function openDetailFor(p) {
  if (p.type === 'variant') openVariantPicker(p);
  else if (p.type === 'combo') openComboPicker(p);
  else openSimpleDetail(p);
}

/* Кнопка/счётчик внутри карточки — объединённая "цена + плюс" */
function renderCardAction(card, product) {
  const slot = card.querySelector('.card-action');

  if (typeof product.price !== 'number' && product.type !== 'combo') {
    slot.innerHTML = `<span class="no-price-note">уточняйте</span>`;
    return;
  }

  if (product.type === 'combo') {
    const old = product.oldPrice ? `<span class="old-price">${product.oldPrice} ₽</span>` : '';
    slot.innerHTML = `<button class="view-btn">${old}<span class="cur-price">${product.price} ₽</span><span class="btn-arrow">→</span></button>`;
    slot.querySelector('.view-btn').addEventListener('click', () => openComboPicker(product));
    return;
  }

  if (product.type === 'variant') {
    const totalQty = totalQtyForProduct(product.id);
    const variants = product.variants.map(v => v.price).filter(Number.isFinite);
    const startingPrice = variants.length ? Math.min(...variants) : product.price;
    if (totalQty === 0) {
      slot.innerHTML = `<button class="view-btn"><span class="cur-price">от ${startingPrice} ₽</span><span class="btn-arrow">→</span></button>`;
      slot.querySelector('.view-btn').addEventListener('click', () => openVariantPicker(product));
    } else {
      slot.innerHTML = `<div class="qty-stepper" title="Изменить в корзине"><span>${totalQty}</span></div>`;
      slot.querySelector('.qty-stepper').addEventListener('click', () => openVariantPicker(product));
    }
    return;
  }

  const key = product.id;
  const qty = cart[key] ? cart[key].qty : 0;

  if (qty === 0) {
    slot.innerHTML = `<button class="view-btn"><span class="cur-price">${product.price} ₽</span><span class="btn-arrow">→</span></button>`;
    const add = slot.querySelector('.view-btn');
    add.querySelector('.btn-arrow').textContent = '+';
    add.setAttribute('aria-label', `Добавить ${product.name}, ${money(product.price)}`);
    add.addEventListener('click', () => addSimpleToCart(product));
  } else {
    slot.innerHTML = `
      <div class="qty-stepper">
        <button data-action="minus">−</button>
        <span>${qty}</span>
        <button data-action="plus">+</button>
      </div>
    `;
    slot.querySelector('[data-action="minus"]').addEventListener('click', () => {
      changeSimpleQty(product, -1);
      renderCardAction(card, product);
    });
    slot.querySelector('[data-action="plus"]').addEventListener('click', () => {
      changeSimpleQty(product, 1);
      renderCardAction(card, product);
    });
  }
}

function totalQtyForProduct(productId) {
  return Object.values(cart)
    .filter((line) => line.productId === productId)
    .reduce((sum, line) => sum + line.qty, 0);
}

/* ================= ОБЫЧНЫЕ ТОВАРЫ ================= */
function addSimpleToCart(product, amount = 1) {
  const key = product.id;
  if (!cart[key]) {
    cart[key] = { productId: product.id, type: 'simple', name: product.name, price: product.price, qty: 0 };
  }
  cart[key].qty += amount;
  if (window.__goal) window.__goal('add_to_cart', { item: product.name, price: product.price });
  renderCartWidgets();
}

function changeSimpleQty(product, delta) {
  const key = product.id;
  if (!cart[key]) return;
  if (delta>0 && cart[key].qty>=50) return;
  cart[key].qty += delta;
  if (cart[key].qty <= 0) delete cart[key];
  renderCartWidgets();
}

/* ================= ОБЩЕЕ: показать/скрыть окно с анимацией ================= */
let scrollLockY = null;
function updateScrollLock() {
  // на компьютере корзина закреплена справа и не блокирует страницу — меню можно листать
  const deskCart = window.matchMedia('(min-width: 900px)').matches;
  const anyOpen = !!document.querySelector('.picker-modal.open, ' + (deskCart ? '' : '.cart-drawer.open, ') + '.address-modal.open, .legal-modal.open, .mobile-menu-drawer.open, .info-modal.open');
  // пока открыто окно — страница под ним не прокручивается (листается только само окно).
  // На iPhone одного overflow:hidden мало, поэтому страницу «замораживаем» на месте (position:fixed)
  if (anyOpen && scrollLockY === null) {
    scrollLockY = window.scrollY || document.documentElement.scrollTop || 0;
    document.body.style.top = (-scrollLockY) + 'px';
  }
  document.documentElement.classList.toggle('no-scroll', anyOpen);
  document.body.classList.toggle('no-scroll', anyOpen);
  if (!anyOpen && scrollLockY !== null) {
    const y = scrollLockY;
    scrollLockY = null;
    document.body.style.top = '';
    const root = document.documentElement;
    const prev = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto'; // вернуться на то же место мгновенно, без прокрутки
    window.scrollTo(0, y);
    root.style.scrollBehavior = prev;
  }
}
/* Карточка блюда «вылетает» из того места, где нажали (компьютер) */
let lastOpenRect = null;
document.addEventListener('click', (e) => {
  const c = e.target.closest && e.target.closest('.product-card, .upsell-card');
  lastOpenRect = c ? c.getBoundingClientRect() : null;
}, true);
function setFlyFrom(modal) {
  const desk = window.matchMedia('(min-width: 641px)').matches;
  if (!desk || !lastOpenRect || modal.classList.contains('open')) { modal.style.setProperty('--fx', '0px'); modal.style.setProperty('--fy', '0px'); modal.style.setProperty('--fs', '0.9'); return; }
  const cartShift = document.body.classList.contains('cart-open') && window.matchMedia('(min-width: 900px)').matches ? 420 : 0;
  const cx = (window.innerWidth - cartShift) / 2, cy = window.innerHeight / 2;
  const r = lastOpenRect;
  const fx = r.left + r.width / 2 - cx, fy = r.top + r.height / 2 - cy;
  const fs = Math.max(0.3, Math.min(0.8, r.width / (modal.offsetWidth || 900)));
  modal.style.setProperty('--fx', fx.toFixed(0) + 'px');
  modal.style.setProperty('--fy', fy.toFixed(0) + 'px');
  modal.style.setProperty('--fs', fs.toFixed(3));
}
function showPicker() {
  const modal = document.getElementById('picker-modal');
  if (!modal.classList.contains('open')) { setFlyFrom(modal); void modal.offsetWidth; }
  document.getElementById('picker-overlay').classList.add('open');
  modal.classList.add('open');
  updateScrollLock();
}
function closePicker() {
  document.getElementById('picker-overlay').classList.remove('open');
  const pm = document.getElementById('picker-modal');
  pm.style.setProperty('--fx', '0px'); pm.style.setProperty('--fy', '0px'); pm.style.setProperty('--fs', '0.94');
  document.getElementById('picker-modal').classList.remove('open');
  document.getElementById('picker-modal').dataset.pid = '';
  updateScrollLock();
  refreshAllCards();
}
document.getElementById('picker-overlay').addEventListener('click', closePicker);

/* ================= КБЖУ ================= */
function formatWeightGrams(g) {
  if (!g) return '';
  if (g >= 1000) {
    const kg = g / 1000;
    return (Number.isInteger(kg) ? kg : kg.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')) + ' кг';
  }
  return Math.round(g) + ' г';
}

function nutritionHtml(nutrition) {
  if (!nutrition || !nutrition.per100) return '';
  const hasPortion = !!nutrition.perPortion;
  const initial = hasPortion ? nutrition.perPortion : nutrition.per100;
  return `
    <div class="nutrition-block">
      <div class="nutrition-tabs">
        ${hasPortion ? `<button type="button" class="nutrition-tab active" data-mode="portion">На позицию ${formatWeightGrams(nutrition.perPortion.weight)}</button>` : ''}
        <button type="button" class="nutrition-tab ${hasPortion ? '' : 'active'}" data-mode="100">На 100 г</button>
      </div>
      <div class="nutrition-tiles">
        <div class="nutrition-tile"><span class="nutrition-value" data-field="kcal">${safeText(initial.kcal)}</span><span class="nutrition-label">ккал</span></div>
        <div class="nutrition-tile"><span class="nutrition-value" data-field="protein">${safeText(initial.protein)}</span><span class="nutrition-label">белки</span></div>
        <div class="nutrition-tile"><span class="nutrition-value" data-field="fat">${safeText(initial.fat)}</span><span class="nutrition-label">жиры</span></div>
        <div class="nutrition-tile"><span class="nutrition-value" data-field="carbs">${safeText(initial.carbs)}</span><span class="nutrition-label">углеводы</span></div>
      </div>
    </div>
  `;
}

function attachNutritionBlock(nutrition) {
  if (!nutrition) return;
  const block = document.querySelector('.nutrition-block');
  if (!block) return;
  const tabs = block.querySelectorAll('.nutrition-tab');
  const values = {
    kcal: block.querySelector('[data-field="kcal"]'),
    protein: block.querySelector('[data-field="protein"]'),
    fat: block.querySelector('[data-field="fat"]'),
    carbs: block.querySelector('[data-field="carbs"]'),
  };
  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const mode = tab.dataset.mode;
      const src = mode === '100' ? nutrition.per100 : (nutrition.perPortion || nutrition.per100);
      values.kcal.textContent = src.kcal;
      values.protein.textContent = src.protein;
      values.fat.textContent = src.fat;
      values.carbs.textContent = src.carbs;
      tabs.forEach((t) => t.classList.toggle('active', t === tab));
    });
  });
}

function pickerShell(product, bodyHtml, footerHtml) {
  const modal = document.getElementById('picker-modal');
  const thumbData = thumbStyleAndText(product);
  // при перерисовке (нажали + или −) сохраняем положение прокрутки, чтобы окно не прыгало вверх
  const same = modal.classList.contains('open') && modal.dataset.pid === product.id;
  const prevScroller = modal.querySelector('.picker-scroll');
  const prevBody = modal.querySelector('.picker-body');
  const prevScrollTop = same && prevScroller ? prevScroller.scrollTop : 0;
  const prevBodyTop = same && prevBody ? prevBody.scrollTop : 0;
  modal.dataset.pid = product.id;
  modal.innerHTML = `
    <button class="cart-close" id="picker-close" aria-label="Закрыть">✕</button>
    <div class="picker-scroll">
      <div class="picker-photo" style="${thumbData.style}">${thumbData.text}</div>
      <div class="picker-header">
        <h3>${safeText(product.name)}</h3>
      </div>
      <div class="picker-body">${bodyHtml}</div>
    </div>
    <div class="picker-footer">${footerHtml}</div>
  `;
  // при перерисовке (нажали + или −) возвращаем прокрутку на прежнее место, чтобы окно не прыгало вверх
  const newScroller = modal.querySelector('.picker-scroll');
  if (newScroller) newScroller.scrollTop = prevScrollTop;
  const newBody = modal.querySelector('.picker-body');
  if (newBody) newBody.scrollTop = prevBodyTop;
  document.getElementById('picker-close').addEventListener('click', closePicker);
}

/* ================= ОПИСАНИЕ ОБЫЧНОГО ТОВАРА ================= */
function openSimpleDetail(product) {
  const noPrice = typeof product.price !== 'number';

  function render() {
    const qty = cart[product.id] ? cart[product.id].qty : 0;
    const body = `
      ${descriptionBlock(product)}
      <div class="product-meta">${safeText(itemSize(product))}</div>
      ${nutritionHtml(product.nutrition)}
    `;
    const footer = noPrice
      ? `<div class="no-price-note">Цену уточняйте при оформлении заказа</div>`
      : qty === 0
        ? `<button class="buy-btn wide" id="detail-add"><span class="cur-price">${product.price} ₽</span><span class="btn-plus">+</span></button>`
        : `<div style="display:flex;align-items:center;justify-content:space-between;">
             <div class="qty-stepper" style="background:var(--accent);">
               <button id="detail-minus" style="color:white;">−</button>
               <span style="color:white;">${qty}</span>
               <button id="detail-plus" style="color:white;">+</button>
             </div>
             <span style="font-weight:700;color:var(--accent);">${product.price * qty} ₽</span>
           </div>`;

    pickerShell(product, body, footer);
    attachNutritionBlock(product.nutrition);

    if (!noPrice) {
      if (qty === 0) {
        document.getElementById('detail-add').addEventListener('click', () => { addSimpleToCart(product); closePicker(); });
      } else {
        document.getElementById('detail-plus').addEventListener('click', () => { changeSimpleQty(product, 1); closePicker(); });
        document.getElementById('detail-minus').addEventListener('click', () => { changeSimpleQty(product, -1); render(); });
      }
    }
    showPicker();
  }
  render();
}

/* Пустой квадратик → после нажатия счётчик «− 1 +» (для вариантов и наборов) */
function choiceControl(count, optId, plusDisabled) {
  const dis = plusDisabled ? 'disabled' : '';
  if (count === 0) {
    return `<button type="button" class="choice-box" data-opt="${optId}" data-action="plus" ${dis} aria-label="Выбрать"></button>`;
  }
  return `<div class="choice-stepper">
    <button type="button" data-opt="${optId}" data-action="minus" aria-label="Меньше">−</button>
    <span>${count}</span>
    <button type="button" data-opt="${optId}" data-action="plus" ${dis} aria-label="Больше">+</button>
  </div>`;
}

/* ================= ХИНКАЛ (ВАРИАНТЫ) ================= */
function openVariantPicker(product) {
  function render() {
    const rows = product.variants.map((v) => {
      const key = product.id + '::' + v.id;
      const qty = cart[key] ? cart[key].qty : 0;
      return `
        <div class="variant-option" data-variant-id="${v.id}">
          <div class="variant-option-info">
            <div>${safeText(v.label)}</div>
            <div class="product-meta">${safeText(v.weight)}</div>
          </div>
          <div style="display:flex;align-items:center;gap:12px;">
            <span class="variant-option-price">${v.price} ₽</span>
            ${choiceControl(qty, v.id, false)}
          </div>
        </div>
      `;
    }).join('');

    const body = (descriptionBlock(product)) + rows + nutritionHtml(product.nutrition);
    pickerShell(product, body, `<button class="checkout-btn" id="picker-done">Готово</button>`);
    attachNutritionBlock(product.nutrition);

    document.querySelectorAll('.variant-option').forEach((row) => {
      const variantId = row.dataset.variantId;
      const variant = product.variants.find((v) => v.id === variantId);
      const key = product.id + '::' + variantId;

      const addOne = (e) => {
        if (e) e.stopPropagation();
        if (!cart[key]) cart[key] = { productId: product.id, type: 'variant', variantId, name: product.name + ' (' + variant.label + ')', price: variant.price, qty: 0 };
        cart[key].qty += 1;
        if (window.__goal) window.__goal('add_to_cart', { item: product.name, price: variant.price });
        renderCartWidgets();
        closePicker();
      };
      row.querySelector('[data-action="plus"]').addEventListener('click', addOne);
      if (!cart[key]) row.addEventListener('click', (e) => { if (!e.target.closest('button')) addOne(); });
      row.querySelector('[data-action="minus"]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!cart[key]) return;
        cart[key].qty -= 1;
        if (cart[key].qty <= 0) delete cart[key];
        renderCartWidgets();
        render();
      });
    });

    document.getElementById('picker-done').addEventListener('click', closePicker);
    showPicker();
  }
  render();
}

/* ================= НАБОРЫ (ЧУДУ) ================= */
function openComboPicker(product) {
  const selection = {};
  product.options.forEach((o) => { selection[o.id] = 0; });

  function totalCount() { return Object.values(selection).reduce((a, b) => a + b, 0); }
  function meatCount() { return product.options.filter((o) => o.isMeat).reduce((s, o) => s + selection[o.id], 0); }

  function render() {
    const rows = product.options.map((o) => {
      const count = selection[o.id];
      const atMeatLimit = o.isMeat && meatCount() >= product.meatMax;
      const atTotalLimit = totalCount() >= product.totalSlots;
      const plusDisabled = atTotalLimit || atMeatLimit;
      return `
        <div class="combo-option-row" data-opt-row="${o.id}">
          <span class="combo-option-name">${safeText(o.name)}</span>
          ${choiceControl(count, o.id, plusDisabled)}
        </div>
      `;
    }).join('');

    const body = `
      ${descriptionBlock(product)}
      <div class="combo-progress">Выбрано: <b>${totalCount()} / ${product.totalSlots}</b></div>
      ${rows}
      ${nutritionHtml(product.nutrition)}
    `;
    const footer = `
      <button class="buy-btn wide" id="picker-done" ${totalCount() === product.totalSlots ? '' : 'disabled style="opacity:0.5"'}>
        <span class="cur-price">${product.price} ₽</span><span class="btn-plus">+</span>
      </button>
    `;
    pickerShell(product, body, footer);
    attachNutritionBlock(product.nutrition);

    document.querySelectorAll('#picker-modal [data-action="plus"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.opt;
        const opt = product.options.find((o) => o.id === id);
        if (totalCount() >= product.totalSlots) return;
        if (opt.isMeat && meatCount() >= product.meatMax) return;
        selection[id] += 1;
        render();
      });
    });
    document.querySelectorAll('#picker-modal [data-action="minus"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.opt;
        if (selection[id] > 0) selection[id] -= 1;
        render();
      });
    });

    // нажатие на всю строку (не только на квадратик) тоже выбирает позицию
    document.querySelectorAll('[data-opt-row]').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        const id = row.dataset.optRow;
        const opt = product.options.find((o) => o.id === id);
        if (selection[id] > 0 || totalCount() >= product.totalSlots) return;
        if (opt.isMeat && meatCount() >= product.meatMax) return;
        selection[id] += 1;
        render();
      });
    });

    if (totalCount() === product.totalSlots) {
      document.getElementById('picker-done').addEventListener('click', () => {
        const comboSelections = product.options.filter((o) => selection[o.id] > 0).map((o) => ({ name: o.name, count: selection[o.id] }));
        const key = product.id + '::' + Date.now();
        cart[key] = { productId: product.id, type: 'combo', name: product.name, price: product.price, qty: 1, comboSelections };
        if (window.__goal) window.__goal('add_to_cart', { item: product.name, price: product.price });
        renderCartWidgets();
        closePicker();
      });
    }
    showPicker();
  }
  render();
}

function refreshAllCards() {
  document.querySelectorAll('.product-card').forEach((card) => {
    const product = products.find((p) => p.id === card.dataset.id);
    if (product) renderCardAction(card, product);
  });
}

/* ================= ИТОГИ КОРЗИНЫ ================= */
function cartTotal() {
  return Object.values(cart).reduce((sum, line) => sum + line.price * line.qty, 0);
}
function cartCount() {
  return Object.values(cart).reduce((sum, line) => sum + line.qty, 0);
}

/* ================= ДОСТАВКА: минимальный заказ, стоимость, бесплатно от суммы ================= */
let zones = [];
let KITCHEN_COORDS;
let giftFrom;
let giftProductId;
let deliveryStatus = 'Загружаем условия доставки…';

async function loadDeliveryConfig() {
  try {
    const response = await fetch('/api/config', { cache: 'no-store' });
    if (!response.ok) throw new Error('config unavailable');
    const config = await response.json();
    syncKitchenClock(config.serverTime);
    if (!config.zones?.length || !Array.isArray(config.kitchen) || !config.giftFrom) {
      throw new Error('config incomplete');
    }
    KITCHEN_COORDS = config.kitchen;
    giftFrom = config.giftFrom;
    giftProductId = config.giftProductId;
    zones = config.zones;
    if (!window.ONLY_CATEGORY && document.getElementById('gift-wrap')) {
      document.getElementById('gift-price').textContent = money(giftFrom);
      document.getElementById('gift-wrap').hidden = false;
    }
  } catch {
    deliveryStatus = 'Не удалось загрузить условия доставки. Обновите страницу.';
  }
  renderCartWidgets();
}
function feeFor(zone, subtotal) {
  return subtotal >= zone.freeFrom ? 0 : zone.fee;
}

let deliveryGeo = null;
let deliveryZone = null;

function roundCoords(c) { return [Math.round(c[0] * 1e6) / 1e6, Math.round(c[1] * 1e6) / 1e6]; }
function zoneOf(coords) {
  const [lat, lon] = roundCoords(coords);
  const rad = Math.PI / 180;
  const dLat = (lat - KITCHEN_COORDS[0]) * rad;
  const dLon = (lon - KITCHEN_COORDS[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(KITCHEN_COORDS[0] * rad) * Math.cos(lat * rad) * Math.sin(dLon / 2) ** 2;
  const metres = 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
  return zones.find(zone => metres <= zone.radius) || null;
}

function money(n) {
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + '\u00a0₽';
}
function deliveryCost() {
  const sub = cartTotal();
  if (sub === 0 || !deliveryZone) return 0;
  return feeFor(deliveryZone, sub);
}

/* Круглый индикатор: кольцо заполняется по мере набора суммы */
function ringSvg(pct, done) {
  const C = 2 * Math.PI * 17;
  const p = Math.max(0, Math.min(100, pct));
  return `<svg class="db-ring" viewBox="0 0 40 40" aria-hidden="true">
    <circle cx="20" cy="20" r="17" fill="none" stroke="#ebe8e1" stroke-width="4"></circle>
    <circle cx="20" cy="20" r="17" fill="none" stroke="${done ? '#2e9e4f' : '#f15a24'}" stroke-width="4" stroke-linecap="round"
      stroke-dasharray="${(C * p / 100).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 20 20)"></circle>
  </svg>`;
}

function renderDeliveryBar() {
  const box = document.getElementById('delivery-bar');
  if (!box) return;
  const sub = cartTotal();
  box.hidden = !sub;
  if (!sub) { box.innerHTML = ''; return; }
  if (!zones.length) { box.textContent = deliveryStatus; return; }
  const minimum = deliveryZone?.minimum ?? zones[0].minimum;
  const chips = [];
  if (sub < minimum) {
    chips.push({ pct: sub / minimum * 100, ico: '⚡', warn: true,
      title: `Ещё ${money(minimum - sub)}`,
      text: deliveryZone ? `до заказа от ${money(minimum)}` : `до минимума в зоне до 1 км` });
  } else if (deliveryZone || zones.every(zone => sub >= zone.minimum)) {
    chips.push({ pct: 100, ico: '✓', done: true, title: 'Минимум набран',
      text: deliveryZone ? `заказ от ${money(minimum)}` : 'во всех трёх зонах' });
  } else {
    chips.push({ pct: 100, ico: '📍', title: `Минимум от ${money(minimum)}`,
      text: 'выберите адрес для уточнения' });
  }
  if (deliveryZone && sub >= minimum && sub < deliveryZone.freeFrom && deliveryZone.freeFrom - sub <= 500) {
    const { freeFrom } = deliveryZone;
    chips.push({ pct: sub / freeFrom * 100, ico: '🛵', title: `Ещё ${money(freeFrom - sub)}`, text: 'до бесплатной доставки' });
  }
  if (sub >= giftFrom - 500) chips.push(sub >= giftFrom
    ? { pct: 100, done: true, ico: '🎁', title: 'Чуду в подарок', text: 'доставка бесплатно в пределах 3 км' }
    : { pct: sub / giftFrom * 100, ico: '🎁', title: `Ещё ${money(giftFrom - sub)}`, text: 'до чуду в подарок' });
  const feeText = deliveryZone ? (deliveryCost() ? money(deliveryCost()) : 'бесплатно') : 'по адресу';
  box.innerHTML = `
    <div class="db-chips">
      ${chips.map((c) => `
        <button type="button" class="db-chip${c.warn ? ' warn' : ''}" data-info="1">
          <span class="db-ring-wrap">${ringSvg(c.pct, c.done)}<span class="db-ring-ico">${c.ico}</span></span>
          <span class="db-chip-text"><b>${c.title}</b><span>${c.text}</span></span>
        </button>`).join('')}
    </div>
    ${sub >= giftFrom - 1000 && sub < giftFrom - 500 ? `<p class="gift-note">Чуду в подарок при заказе от ${money(giftFrom)}</p>` : ''}
    <button type="button" class="db-line" data-info="1">🛵 Доставка ${feeText}<span>Условия доставки ›</span></button>
  `;
  box.querySelectorAll('[data-info]').forEach((b) => b.addEventListener('click', openDeliveryInfo));
}

const deliveryDuration = '40–60 минут';
function deliveryEstimate() {
  return `<div class="delivery-estimate" style="display:flex;align-items:center;gap:12px;padding:12px 14px;margin:0 0 14px;border-radius:14px;background:var(--soft-bg);color:var(--ink);text-align:left;line-height:1.35">
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--accent-dark)" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></svg>
    <div><strong style="font-size:16px">Доставка за ${deliveryDuration}</strong>
    <div style="font-size:13px;color:#60645d">Примерное время с учётом готовки</div></div>
  </div>`;
}

/* Окно «Условия доставки» */
function openDeliveryInfo() {
  const sub = cartTotal();
  const addr = document.getElementById('address').value.trim();
  const rows = zones.map(zone => `
    <div class="info-row${deliveryZone === zone ? ' now' : ''}">
      <span><b style="color:${zone.color}">${zone.label}</b><br>Заказ от ${money(zone.minimum)}<br>Бесплатно от ${money(zone.freeFrom)}</span>
      <b>${money(zone.fee)}</b>
    </div>`);
  rows.push(`<div class="info-row"><span>🎁 Чуду в подарок и бесплатная доставка</span><b>от ${money(giftFrom)}</b></div>`);
  const head = deliveryZone && sub < deliveryZone.minimum
    ? `<p>До минимального заказа ещё ${money(deliveryZone.minimum - sub)}</p>` : '';
  const modal = document.getElementById('info-modal');
  modal.innerHTML = `
    <button class="cart-close info-close" id="info-close" aria-label="Закрыть">✕</button>
    ${head}
    <h3 class="info-addr">${addr ? addr.replace(/[<>&]/g, '') : 'Условия доставки'}</h3>
    ${addr ? '' : '<div class="info-note">Точная цена зависит от адреса — выберите его на карте при оформлении.</div>'}
    ${deliveryEstimate()}
    <div class="info-rows">${rows.join('')}</div>
    <button type="button" class="info-ok" id="info-ok">Понятно</button>
  `;
  document.getElementById('info-overlay').classList.add('open');
  modal.classList.add('open');
  document.getElementById('info-close').addEventListener('click', closeDeliveryInfo);
  document.getElementById('info-ok').addEventListener('click', closeDeliveryInfo);
  updateScrollLock();
}
function closeDeliveryInfo() {
  document.getElementById('info-overlay').classList.remove('open');
  document.getElementById('info-modal').classList.remove('open');
  updateScrollLock();
}
document.getElementById('info-overlay').addEventListener('click', closeDeliveryInfo);

const checkAddress = document.getElementById('check-address');
checkAddress?.addEventListener('click', openAddressModal);

function renderTotals() {
  if (checkAddress) {
    checkAddress.disabled = !zones.length;
    const zone = deliveryZone || zones[0];
    const hint = document.getElementById('delivery-hint');
    hint.textContent = !zone ? deliveryStatus : deliveryZone
      ? `${zone.label} · Заказ от ${money(zone.minimum)} · Доставка ${feeFor(zone,cartTotal()) ? money(zone.fee) : 'бесплатно'}`
      : `Доставка от ${money(zone.fee)} · Заказ от ${money(zone.minimum)}`;
  }
  const sub = cartTotal();
  const fee = deliveryCost();
  const subEl = document.getElementById('cart-sub');
  if (subEl) {
    subEl.innerHTML = sub === 0 ? '' :
      `<span>Товары ${money(sub)}</span><span>Доставка ${deliveryZone ? (fee === 0 ? 'бесплатно' : money(fee)) : 'по адресу'}</span>`;
  }
  document.getElementById('cart-total').textContent = (deliveryZone || sub === 0 ? '' : 'от ') + money(sub + fee);
  const btn = document.getElementById('checkout-submit');
  if (btn) {
    document.getElementById('open-address-btn').disabled = !zones.length;
    if (!zones.length) {
      btn.disabled = true;
      btn.textContent = deliveryStatus;
      return;
    }
    const minimum = deliveryZone?.minimum ?? zones[0].minimum;
    const hours = kitchenHours();
    if (!hours.open) {
      btn.disabled = true;
      btn.textContent = hours.text;
      return;
    }
    const belowMin = sub < minimum;
    btn.disabled = belowMin || !!document.getElementById('checkout-form').dataset.sending;
    btn.textContent = belowMin
      ? (sub === 0 ? 'Корзина пуста' : `Добавьте ещё на ${money(minimum - sub)}`)
      : 'Оформить и оплатить';
  }
}

let lastCartCount = 0;
let cartArmed = false; // включается после загрузки сохранённой корзины, чтобы она не открывалась сама при входе на сайт
function renderCartWidgets() {
  const fab = document.getElementById('cart-fab');
  const count = cartCount();
  // Компьютер: добавили блюдо — корзина сама выезжает справа
  const grew = cartArmed && count > lastCartCount;
  lastCartCount = count;

  if (count === 0) {
    fab.hidden = true;
  } else {
    fab.hidden = false;
    document.getElementById('cart-fab-count').textContent = count;
    document.getElementById('cart-fab-total').textContent = cartTotal() + ' ₽';
  }

  renderCartLines();
  renderDeliveryBar();
  renderTotals();
  renderUpsell();
  refreshAllCards();
  saveCart();
  if (grew && window.matchMedia('(min-width: 900px)').matches && !document.getElementById('cart-drawer').classList.contains('open')) openCart();
}

function renderCartLines() {
  const container = document.getElementById('cart-lines');
  const totalEl = document.getElementById('cart-total');
  const keys = Object.keys(cart);

  if (keys.length === 0) {
    container.innerHTML = 'Корзина пуста';
    totalEl.textContent = '0 ₽';
    return;
  }

  container.replaceChildren();
  const groups = new Map();
  for (const key of keys) {
    const line = cart[key];
    // Одинаковый состав показываем одной строкой. На сервер каждый набор уходит отдельно.
    const group = line.type === 'combo'
      ? JSON.stringify([line.productId, line.price, line.comboSelections]) : key;
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(key);
  }

  const header = document.createElement('div');
  header.className = 'cart-list-heading';
  header.innerHTML = '<span></span><button type="button">Очистить</button>';
  const endings = { one: 'позиция', few: 'позиции', many: 'позиций' };
  const form = new Intl.PluralRules('ru').select(groups.size);
  header.firstElementChild.textContent = groups.size + ' ' + endings[form];
  header.lastElementChild.onclick = () => {
    if (!window.confirm('Очистить корзину?')) return;
    cart = {};
    renderCartWidgets();
  };
  container.insertAdjacentHTML('beforeend', deliveryEstimate());
  container.appendChild(header);

  for (const groupKeys of groups.values()) {
    const key = groupKeys[0];
    const line = cart[key];
    const combo = line.type === 'combo';
    const qty = combo ? groupKeys.length : line.qty;
    const product = products.find(p => p.id === line.productId);
    const thumb = thumbStyleAndText(product || { id: line.productId, name: line.name });
    const row = document.createElement('div');
    row.className = 'cart-line cart-dish';
    row.innerHTML = `
      <div class="cart-line-thumb"></div>
      <div class="cart-line-info">
        <strong class="cart-line-name"></strong>
        <div class="cart-dish-details"></div>
        <div class="cart-dish-meta"><b class="cart-line-price">${money(line.price * qty)}</b><span></span></div>
      </div>
      <div class="cart-dish-controls">
        <div class="cart-quantity">
          <button type="button" data-action="minus" aria-label="Уменьшить количество">−</button>
          <span>${qty}</span>
          <button type="button" data-action="plus" aria-label="Увеличить количество">+</button>
        </div>
        <button type="button" class="dish-remove">Убрать</button>
      </div>`;
    row.querySelector('.cart-line-thumb').style.cssText = thumb.style;
    row.querySelector('.cart-line-thumb').textContent = thumb.text;
    row.querySelector('.cart-line-name').textContent = product?.category === 'Неаполитанская пицца'
      ? 'Пицца «' + cardName(product) + '»' : line.name;
    const variant = product?.variants?.find(v => v.id === line.variantId);
    row.querySelector('.cart-dish-meta span').textContent = variant?.weight || (product ? itemSize(product) : '');
    row.querySelector('.cart-dish-details').textContent = (line.comboSelections || []).map(s => s.name + ' ×' + s.count).join(' · ');
    row.querySelector('[data-action="minus"]').onclick = () => {
      if (combo) delete cart[groupKeys[groupKeys.length - 1]];
      else if (--line.qty === 0) delete cart[key];
      renderCartWidgets();
    };
    const plus = row.querySelector('[data-action="plus"]');
    plus.disabled = combo ? keys.length >= 40 : qty >= 50;
    plus.onclick = () => {
      if (combo) {
        let stamp = Date.now();
        while (cart[line.productId + '::' + stamp]) stamp++;
        cart[line.productId + '::' + stamp] = { ...line, qty: 1 };
      } else {
        line.qty++;
      }
      renderCartWidgets();
    };
    row.querySelector('.dish-remove').onclick = () => {
      for (const itemKey of groupKeys) delete cart[itemKey];
      renderCartWidgets();
    };
    container.appendChild(row);
  }

  // Подарок: от giftFrom ₽ чуду добавляется само (сервер добавит его в заказ)
  if (cartTotal() >= giftFrom) {
    const gp = products.find((p) => p.id === giftProductId) || { id: giftProductId, name: 'Чуду' };
    if (gp) {
      const t = thumbStyleAndText(gp);
      const g = document.createElement('div');
      g.className = 'cart-line cart-gift';
      g.innerHTML = `
        <div class="cart-line-thumb" style="${t.style}">${t.text}</div>
        <div class="cart-line-info">
          <span class="cart-line-name">${safeText(gp.name)}</span>
          <span class="gift-badge">🎁 В подарок</span>
        </div>
        <div class="cart-line-side"><span class="cart-line-price gift-free">0 ₽</span></div>`;
      container.appendChild(g);
    }
  }

  totalEl.textContent = cartTotal() + ' ₽';
}

// Группы дополнений указаны в порядке предпочтения. Цены и наличие — из текущего меню.
const pairings = {
  grill: ['adjika','garlic','vegetables','drink','sauce','grilled','greens'],
  lula: ['adjika','garlic','mors','salad','drink'],
  hinkal: ['mors','kompot','lemonade','greens','dessert'],
  chudu: ['mors','kompot','lemonade','salad','dessert'],
  bread: ['lemonade','mors','kompot','vegetables','greek','dessert','salad'],
  pizza: ['cola','lemonade','garlic','dessert','salad','drink'],
  plov: ['vegetables','kompot','mors','pahlava'],
  manty: ['cream','adjika','drink','salad'],
  kurze: ['cream','drink','salad','dessert'],
  lagman: ['drink','vegetables','dessert'],
  soup: ['greens','drink','salad'],
  meatSet: ['drink','salad','sauce'],
  chuduSet: ['drink','dessert'],
  salad: ['hot','drink'],
  dessert: ['drink','dessert'],
  other: ['drink','salad']
};
function mealKind(p) {
  if (p.id.startsWith('set-')) return 'meatSet';
  if (p.id.startsWith('combo-chudu')) return 'chuduSet';
  if (p.id.startsWith('lyulya-')) return 'lula';
  if (p.id.startsWith('lagman-')) return 'lagman';
  if (p.id.startsWith('manty-')) return 'manty';
  if (p.id.startsWith('plov-')) return 'plov';
  return ({'Неаполитанская пицца':'pizza', 'Выпечка':'bread','Курзе':'kurze',
    'Супы':'soup','Шашлык':'grill','Хинкал':'hinkal','Чуду':'chudu',
    'Салаты':'salad','Десерты':'dessert','Напитки':'drink','Соусы':'sauce'})[p.category] || 'other';
}
function recommendations(sub, zone) {
  const count = p => totalQtyForProduct(p.id);
  const ordered = products.filter(p => count(p));
  const mains = ordered.filter(p => !['salad','drink','dessert','sauce'].includes(mealKind(p)));
  const kinds = new Set((mains.length ? mains : ordered).map(mealKind));
  const portions = {'set-meat-6':6,'set-assorti-4':4,'set-meat-2':2,'combo-chudu-two':2,'combo-chudu-big':4};
  const guests = Math.max(1,(mains.length ? mains : ordered.filter(p=>['salad','dessert'].includes(mealKind(p))))
    .reduce((n,p) => n + count(p)*(portions[p.id] || 1),0));
  const already = type => ordered.filter(p=>mealKind(p)===type).reduce((n,p)=>n+count(p),0);
  const drinks = already('drink'), sweets = already('dessert'), salads = already('salad');
  const pref = [...kinds].filter(k=>pairings[k]).map(k => pairings[k]);
  if (!pref.length) pref.push(pairings.other);
  const minimum = zone?.minimum ?? zones[0]?.minimum;
  const toFree = zone ? zone.freeFrom - sub : 0;
  let gap = 0, save = 0, heading = 'К вашему заказу', target = '';
  if (sub < minimum) {
    target = 'min'; gap = minimum - sub;
    heading = `Ещё ${money(gap)} до минимума${zone ? '' : ' в зоне до 1 км'}`;
  } else if (giftFrom > sub && giftFrom - sub <= 500) {
    target = 'gift'; gap = giftFrom - sub;
    heading = `Ещё ${money(gap)} до чуду в подарок`;
  } else if (toFree > 0 && toFree <= 500) {
    target = 'free'; gap = toFree; save = zone.fee;
    heading = `Ещё ${money(gap)} до бесплатной доставки`;
  }
  const quick = {
    'sous-adjika':'adjika','sous-slivochny-chesnok':'garlic','sous-smetana':'cream',
    'napitok-mors':'mors','napitok-kompot':'kompot','napitok-cola':'cola',
    'salat-ovoshnoy':'vegetables','salat-grechesky':'greek','veggie-grill':'grilled',
    'chudu-zelen':'greens','pahlava':'pahlava'
  };
  const options = [];
  for (const p of products) {
    if (p.stop || (p.type && p.type !== 'simple') || !Number.isFinite(p.price) || p.price <= 0) continue;
    if (count(p) || (p.id === giftProductId && sub >= giftFrom)) continue;
    const type = mealKind(p);
    if (type === 'drink' && drinks >= guests && target !== 'gift') continue;
    if (type === 'dessert' && sweets && guests < 4) continue;
    if (type === 'salad' && salads >= guests) continue;
    if (type === 'sauce' && already('sauce') >= guests) continue;
    if (type === 'chudu' && (kinds.has('pizza') || kinds.has('bread'))) continue;
    if (p.id==='veggie-grill' && ordered.some(x=>x.id==='koreika-lamb')) continue;
    const tag = quick[p.id] || (p.id.startsWith('napitok-') && /натахтари|лимонад/i.test(p.name) ? 'lemonade' : '');
    const keys = [tag,type];
    if (/^(plov-|shashlyk-|lyulya-|manty-)/.test(p.id) && !kinds.has('dessert')) keys.push('hot');
    if (target === 'gift' && gap <= 200 && type === 'drink') keys.push('bonus');
    const ranks = pref.map(list=>list.findIndex(x=>keys.includes(x))).filter(n=>n>=0);
    if (!ranks.length && !keys.includes('bonus')) continue;
    let rank = Math.min(8,...ranks);
    if (type==='drink' && drinks>=guests) rank+=6;
    if (type==='dessert' && sweets) rank+=7;
    if (p.id==='tort-kapriz') rank-=0.5;
    if (type==='grill' && kinds.has('salad') && p.id!=='shashlyk-chicken') rank+=2;
    if (kinds.has('pizza') && drinks>=guests && !sweets && type==='dessert') rank=p.id==='tort-kapriz' ? -1 : 0;
    options.push({p,type,tag,rank});
  }
  const candidates = [];
  const groupDrink = (kinds.has('chuduSet') || kinds.has('meatSet')) && guests-drinks>=2;
  function consider(parts) {
    const total = parts.reduce((sum,o)=>sum+o.p.price,0);
    if (total < gap) return;
    const nDrink = parts.filter(o=>o.type==='drink').length;
    if (parts.length > 1 && parts.some(o=>o.type==='sauce' || o.type==='grill')) return;
    if (nDrink && nDrink < 2 && groupDrink && !gap) return;
    if (nDrink > 2 && guests < 3) return;
    if (parts.length>1 && new Set(parts.filter(o=>o.type!=='drink').map(o=>o.type)).size !== parts.length-nDrink) return;
    if (nDrink===2 && parts.length===2 && parts[0].p===parts[1].p && parts[0].tag!=='lemonade' && options.filter(o=>o.type==='drink').length>1) return;
    if (nDrink===3 && parts.some(o=>o.tag!==parts[0].tag)) return;
    const signature = parts.map(o=>o.type).sort().join('+');
    const ids = parts.map(o=>o.p.id);
    let score = parts.reduce((n,o)=>n+o.rank*9,0);
    if (gap) score += total-gap + (parts.length-1)*22;
    if (nDrink===2 && ids.includes('napitok-mors') && ids.includes('napitok-kompot')) score-=40;
    if (nDrink===2 && parts.length===2 && parts.every(o=>o.tag==='lemonade') && parts[0].p!==parts[1].p) return;
    if (nDrink===2 && parts.some(o=>o.tag==='lemonade') && parts[0].tag!==parts[1].tag) score+=18;
    if (parts.length===1 && parts[0].tag==='mors') score-=2;
    if (signature==='dessert+salad' && ids.includes('pahlava') && ids.includes('salat-ovoshnoy')) score-=35;
    if (signature==='drink+salad' && ids.includes('salat-baklazhany') && ids.includes('napitok-mors')) score-=30;
    candidates.push({parts,total,signature,score});
  }
  for (let i=0;i<options.length;i++) {
    const a=options[i];
    consider([a]);
    if ((!gap && !groupDrink) || (gap && a.p.price>=gap)) continue;
    for (let k=i;k<options.length;k++) {
      const b=options[k];
      if (!gap && (a.type!=='drink'||b.type!=='drink')) continue;
      if (gap && b.p.price>=gap) continue;
      consider([a,b]);
      if (!gap || a.p.price+b.p.price>=gap) continue;
      for(let m=k;m<options.length;m++) {
        const c=options[m];
        if (a.p.price+c.p.price>=gap || b.p.price+c.p.price>=gap) continue;
        consider([a,b,c]);
      }
    }
  }
  candidates.sort((a,b)=>a.score-b.score);
  const selected = [];
  const used = new Set();
  for (const pick of candidates) {
    if (selected.length===4) break;
    if (target==='gift' && gap<=150 && selected.some(x=>x.signature==='drink') && pick.signature!=='drink') continue;
    if (gap && gap<=100 && selected.length && pick.total > gap+120) continue;
    const single = pick.parts.length===1;
    const signature=pick.signature;
    const limit = single ? (signature==='drink' ? (gap<=200 ? 3 : 1) : 2) : (signature==='drink+drink'?2:1);
    if (selected.filter(x=>x.signature===signature).length>=limit) continue;
    if (pick.parts.every(o=>used.has(o.p.id))) continue;
    if (!gap && kinds.has('salad') && signature!=='drink' && selected.filter(x=>x.signature!=='drink').length>=2) continue;
    if (signature==='drink+drink' && selected.some(x=>x.signature===signature && x.parts.every(o=>o.tag==='lemonade')) && pick.parts.every(o=>o.tag==='lemonade')) continue;
    if (signature==='drink+drink' && selected.some(x=>x.signature===signature && !x.parts.every(o=>o.tag==='lemonade')) &&
        !pick.parts.every(o=>o.tag==='lemonade')) continue;
    if (gap && selected.length && pick.total > gap + 160) continue;
    if (signature==='drink' && selected.some(x=>x.signature==='drink' && x.parts[0].tag===pick.parts[0].tag)) continue;
    selected.push(pick);
    pick.parts.forEach(o=>used.add(o.p.id));
  }
  if (!gap && kinds.has('pizza') && drinks>=guests && !sweets && selected.some(x=>x.signature==='dessert')) {
    heading='Оставили место для десерта?';
    return {heading,save,selected:selected.filter(x=>x.signature==='dessert')};
  }
  if (!gap && (kinds.has('grill') || kinds.has('lula'))) heading='К мясу рекомендуем';
  if (!gap && kinds.has('hinkal') && selected[0]?.signature==='drink') {
    heading='Что будете пить?';
    return {heading,save,selected:selected.filter(x=>x.signature==='drink')};
  }
  if (target==='gift' && selected[0]?.signature==='drink') heading='Добавьте напиток и получите чуду в подарок';
  if (target==='min' && kinds.size===1 && kinds.has('pizza')) heading='Что добавить к пицце?';
  if (target==='min' && kinds.size===1 && kinds.has('plov')) heading='Что добавить к плову?';
  if (target==='min' && kinds.has('bread')) {
    if (kinds.size===1) heading='Что добавить к хачапури?';
    selected.sort((a,b)=>Number(a.signature==='drink+drink' && a.parts[0].tag==='lemonade') - Number(b.signature==='drink+drink' && b.parts[0].tag==='lemonade'));
  }
  return {heading,save,selected};
}

// Каждое дополнение остаётся отдельной позицией заказа, цены проверяет сервер.
function addSuggestion(parts) {
  const quantities = new Map();
  for (const {p} of parts) quantities.set(p,(quantities.get(p)||0)+1);
  if (Object.keys(cart).length + [...quantities.keys()].filter(p=>!cart[p.id]).length>40 ||
      [...quantities].some(([p,n]) => !products.includes(p) || p.stop || totalQtyForProduct(p.id)+n>50)) return;

  for (const [p,n] of quantities) {
    if (!cart[p.id]) cart[p.id]={productId:p.id,type:'simple',name:p.name,price:p.price,qty:0};
    cart[p.id].qty+=n;
  }
  renderCartWidgets();
  window.__goal?.('add_to_cart',{item:parts.map(o=>o.p.name).join(' + '),price:parts.reduce((s,o)=>s+o.p.price,0)});
}

function renderUpsell() {
  const container = document.getElementById('cart-upsell');
  const sub = cartTotal();
  container.replaceChildren();
  if (!sub) return;
  const {heading,save,selected} = recommendations(sub,deliveryZone);
  const picks=selected.filter(x=>Object.keys(cart).length+new Set(x.parts.map(o=>o.p.id)).size<=40);
  if (!picks.length) return;
  container.innerHTML = `
    <div class="cart-upsell-title">${heading}</div>
    <div class="cart-upsell-viewport">
      <div class="cart-upsell-row" id="cart-upsell-row"></div>
      <button type="button" class="upsell-arrow upsell-arrow-prev" id="upsell-arrow-prev" aria-label="Назад">‹</button>
      <button type="button" class="upsell-arrow upsell-arrow-next" id="upsell-arrow-next" aria-label="Вперёд">›</button>
    </div>`;
  const row = document.getElementById('cart-upsell-row');
  for (const {parts,total} of picks) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'upsell-card';
    const items = [...new Set(parts.map(o=>o.p))];
    card.dataset.id=items.map(p=>p.id).join(',');
    const name=items.map(p=>{
      const qty=parts.filter(o=>o.p===p).length;
      const title=items.length>1 ? ({'napitok-mors':'Морс','napitok-kompot':'Компот','salat-ovoshnoy':'Овощной салат','tort-kapriz':'Дамский каприз'})[p.id] : '';
      return (qty>1 ? qty+' × ' : '') + (title || cardName(p));
    }).join(' + ');
    const delta=total-save;
    const benefit = save ? (delta > 0 ? `Доплата ${money(delta)} с учётом доставки` : delta===0 ? 'Итог не изменится' : `Итог ниже на ${money(-delta)}`) : '';
    const caption = parts[0].type==='sauce' ? 'Доп. порция · ' + name : name;
    card.setAttribute('aria-label',`Добавить ${caption} за ${money(total)}. ${benefit}`);
    const photos=document.createElement('div');
    photos.className='suggestion-photos';
    for (const p of items) {
      const thumb=thumbStyleAndText(p), tile=document.createElement('div');
      tile.className='upsell-thumb'; tile.style.cssText=thumb.style; tile.textContent=thumb.text;
      photos.appendChild(tile);
    }
    card.innerHTML=`<div class="upsell-name">${safeText(caption)}</div>
      ${benefit ? `<div class="upsell-benefit">${benefit}</div>` : ''}
      <div class="upsell-price">${money(total)} <b aria-hidden="true">+</b></div>`;
    card.prepend(photos);
    card.addEventListener('click',()=>addSuggestion(parts),{once:true});
    row.appendChild(card);
  }

  const prevBtn = document.getElementById('upsell-arrow-prev');
  const nextBtn = document.getElementById('upsell-arrow-next');
  const scrollStep = () => Math.round(row.clientWidth * 0.8) || 120;
  const updateArrows = () => {
    const maxScroll = row.scrollWidth - row.clientWidth - 1;
    prevBtn.classList.toggle('is-hidden', row.scrollLeft <= 2);
    nextBtn.classList.toggle('is-hidden', row.scrollLeft >= maxScroll || maxScroll <= 0);
  };
  prevBtn.addEventListener('click', () => {
    row.scrollBy({ left: -scrollStep(), behavior: 'smooth' });
  });
  nextBtn.addEventListener('click', () => {
    row.scrollBy({ left: scrollStep(), behavior: 'smooth' });
  });
  row.addEventListener('scroll', updateArrows);
  updateArrows();
}

/* ================= ПРОМОКОД ================= */
const promoDialog = document.getElementById('promo-dialog');
const promoInput = document.getElementById('promo-code');
const promoMessage = document.getElementById('promo-message');
document.getElementById('promo-open').addEventListener('click', () => {
  promoMessage.textContent = '';
  promoDialog.showModal();
  promoInput.focus();
});
document.getElementById('promo-close').onclick = () => promoDialog.close();
promoDialog.addEventListener('click', event => {
  if (event.target === promoDialog) promoDialog.close();
});
promoInput.oninput = () => { promoMessage.textContent = ''; };
document.getElementById('promo-form').onsubmit = event => {
  event.preventDefault();
  promoMessage.textContent = promoInput.value.trim()
    ? 'Сейчас действующих промокодов нет.' : 'Введите промокод.';
};

/* ================= ПРИБОРЫ ================= */
function renderCutlery() {
  document.getElementById('cutlery-count').textContent = cutleryCount;
  saveCart();
}
document.getElementById('cutlery-plus').addEventListener('click', () => {
  cutleryCount += 1;
  renderCutlery();
});
document.getElementById('cutlery-minus').addEventListener('click', () => {
  if (cutleryCount > 0) cutleryCount -= 1;
  renderCutlery();
});

/* ================= КОРЗИНА (ПАНЕЛЬ) ================= */
function openCart() {
  checkWorkingHours();
  document.getElementById('cart-drawer').classList.add('open');
  document.getElementById('cart-overlay').classList.add('open');
  document.body.classList.add('cart-open');
  updateScrollLock();
}
function closeCart() {
  document.getElementById('cart-drawer').classList.remove('open');
  document.getElementById('cart-overlay').classList.remove('open');
  document.body.classList.remove('cart-open');
  closeAddressModal();
  updateScrollLock();
}
document.getElementById('cart-fab').addEventListener('click', openCart);
document.getElementById('cart-close').addEventListener('click', closeCart);
document.getElementById('cart-overlay').addEventListener('click', closeCart);

/* ================= АДРЕС ДОСТАВКИ ================= */
let markerPicked = false; // человек сам поставил/передвинул метку (а не оставил её на лавке по умолчанию)
const GEOCODER_API_KEY = 'f9e25577-c9c0-49ce-b057-04356e083b98';
let deliveryMap = null;
let addressMarkerRef = null;

// Яндекс Карты подгружаются только когда человек открыл окно адреса:
// до этого браузер ничего не отправляет в Яндекс (политика конфиденциальности это и обещает).
let ymapsLoading = false;
function loadYandexMaps(done) {
  if (typeof ymaps !== 'undefined') { done(); return; }
  if (ymapsLoading) return;
  ymapsLoading = true;
  const s = document.createElement('script');
  s.src = 'https://api-maps.yandex.ru/2.1/?apikey=' + GEOCODER_API_KEY + '&lang=ru_RU';
  s.onload = () => { ymapsLoading = false; done(); };
  s.onerror = () => { ymapsLoading = false; };
  document.head.appendChild(s);
}

function initDeliveryMap() {
  if (deliveryMap) return;
  if (typeof ymaps === 'undefined') { loadYandexMaps(initDeliveryMap); return; }
  ymaps.ready(() => {
    deliveryMap = new ymaps.Map('delivery-map', {
      center: KITCHEN_COORDS,
      zoom: 12,
      controls: [],
    }, {
      suppressMapOpenBlock: true, // убираем нижнюю плашку-ссылку "Открыть в Яндекс Картах"
    });

    // Отключаем зум по двойному клику/тапу — карта должна приближаться только щипком двумя пальцами
    deliveryMap.behaviors.disable('dblClickZoom');

    // Аккуратные контролы масштаба и геопозиции
    const zoomControl = new ymaps.control.ZoomControl({ options: { size: 'large', float: 'right' } });
    const geoControl = new ymaps.control.GeolocationControl({ options: { float: 'right', noPlacemark: true } });
    deliveryMap.controls.add(zoomControl);
    deliveryMap.controls.add(geoControl);

    for (const zone of [...zones].reverse()) {
      deliveryMap.geoObjects.add(new ymaps.Circle([KITCHEN_COORDS, zone.radius], {}, {
        strokeColor: zone.color, fillColor: zone.color + '25', strokeWidth: 2,
        interactivityModel: 'default#transparent',
      }));
    }

    // Метка адреса — её можно перетаскивать, а клик по карте переставляет её на новое место.
    // Сплошной оранжевый круг вместо стандартной синей капли.
    const addressMark = new ymaps.Placemark(KITCHEN_COORDS, {}, {
      preset: 'islands#icon',
      iconColor: '#ff6900',
      draggable: true,
    });
    deliveryMap.geoObjects.add(addressMark);
    addressMarkerRef = addressMark;

    // Определяем адрес по точке напрямую через HTTP Геокодер (со своим отдельным ключом) —
    // это надёжнее встроенной ymaps.geocode(), которая требует специфичный тип ключа.
    // Пробуем оба варианта адреса геокодера на случай, если один из них не подходит для ключа.
    function tryGeocode(url) {
      return fetch(url)
        .then((res) => res.json())
        .then((data) => {
          const member = data?.response?.GeoObjectCollection?.featureMember?.[0];
          if (!member) throw new Error('empty result: ' + JSON.stringify(data));
          return member.GeoObject.name;
        });
    }

    function updateAddressFromCoords(coords) {
      clearTimeout(streetTimer);
      const seq = ++streetSeq;
      const [lat, lon] = coords; // Яндекс.Карты отдают координаты как [широта, долгота]
      const geocodeParam = `${lon},${lat}`;
      const urlOld = `https://geocode-maps.yandex.ru/1.x/?apikey=${GEOCODER_API_KEY}&geocode=${geocodeParam}&format=json&results=1`;
      const urlNew = `https://geocode-maps.yandex.ru/v1/?apikey=${GEOCODER_API_KEY}&geocode=${geocodeParam}&format=json&results=1`;

      tryGeocode(urlOld)
        .catch(() => tryGeocode(urlNew))
        .then((address) => {
          if (address && seq === streetSeq) document.getElementById('addr-street').value = address;
        })
        .catch((err) => {
          console.error('Не удалось определить адрес по точке на карте (оба варианта запроса не сработали):', err);
        });
    }

    // Проверяем, попадает ли точка в зону доставки, и блокируем сохранение, если нет
    function checkDeliveryZone(coords) {
      markerPicked = true;
      showZone(zoneOf(coords));
    }

    addressMark.events.add('dragend', () => {
      const coords = addressMark.geometry.getCoordinates();
      updateAddressFromCoords(coords);
      checkDeliveryZone(coords);
    });
    deliveryMap.events.add('click', (e) => {
      const coords = e.get('coords');
      addressMark.geometry.setCoordinates(coords);
      updateAddressFromCoords(coords);
      checkDeliveryZone(coords);
    });

    // Клик по кнопке геопозиции — переставляем метку на найденное место
    geoControl.events.add('locationchange', (e) => {
      const coords = e.get('position');
      addressMark.geometry.setCoordinates(coords);
      updateAddressFromCoords(coords);
      checkDeliveryZone(coords);
      deliveryMap.setCenter(coords, 15);
    });
  });
}

// Подсказка под картой: в какой зоне выбранная точка и сколько стоит доставка
function showZone(zone) {
  const warning = document.getElementById('zone-warning');
  const info = document.getElementById('zone-info');
  warning.textContent = 'Дальше 3 км от кухни доставки нет. Выберите другой адрес.';
  warning.hidden = !!zone;
  document.getElementById('addr-save').disabled = !zone;
  info.hidden = !zone;
  if (zone) {
    const sub = cartTotal();
    const fee = feeFor(zone, sub);
    info.style.color = zone.color;
    info.textContent = `${zone.label}. Заказ от ${money(zone.minimum)}. Доставка ${fee ? money(fee) : 'бесплатная'}. Бесплатно от ${money(zone.freeFrom)}.`;
  }
}

function openAddressModal() {
  if (!zones.length) return;
  document.getElementById('address-overlay').classList.add('open');
  document.getElementById('address-modal').classList.add('open');
  initDeliveryMap();
  // Карта иногда рисуется криво, если контейнер был скрыт в момент инициализации —
  // на всякий случай пересчитываем размер после появления окна
  setTimeout(() => { if (deliveryMap) deliveryMap.container.fitToViewport(); }, 250);
  updateScrollLock();
}
function closeAddressModal() {
  document.getElementById('address-overlay').classList.remove('open');
  document.getElementById('address-modal').classList.remove('open');
  updateScrollLock();
}
/* Ввели адрес текстом — метка на карте сама переезжает на этот адрес */
let streetTimer = null;
let streetSeq = 0;
function streetHint(text, kind) {
  let h = document.getElementById('addr-hint');
  if (!h) {
    h = document.createElement('div');
    h.id = 'addr-hint';
    h.className = 'product-meta';
    h.style.margin = '-4px 0 8px';
    document.getElementById('addr-street').insertAdjacentElement('afterend', h);
  }
  h.textContent = text || '';
  h.style.color = kind === 'bad' ? '#805000' : (kind === 'ok' ? '#2e7d32' : '');
  h.hidden = !text;
}
// Ищем адрес только по Москве и ближайшим окрестностям лавки
function geocodeUrls(text) {
  const q = encodeURIComponent('Москва, ' + text);
  const tail = `geocode=${q}&format=json&results=1&lang=ru_RU&ll=${KITCHEN_COORDS[1]},${KITCHEN_COORDS[0]}&spn=0.5,0.35&rspn=1`;
  return [
    `https://geocode-maps.yandex.ru/1.x/?apikey=${GEOCODER_API_KEY}&${tail}`,
    `https://geocode-maps.yandex.ru/v1/?apikey=${GEOCODER_API_KEY}&${tail}`,
  ];
}
async function forwardGeocode(text) {
  let lastErr = null;
  for (const url of geocodeUrls(text)) {
    try {
      const data = await (await fetch(url)).json();
      const m = data?.response?.GeoObjectCollection?.featureMember?.[0];
      if (!m) { if (data?.response) return null; throw new Error('bad response'); }
      const [lon, lat] = String(m.GeoObject.Point.pos).split(' ').map(Number);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error('bad point');
      return { coords: [lat, lon], precision: m.GeoObject.metaDataProperty?.GeocoderMetaData?.precision || '' };
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('geocode failed');
}
async function moveMapToTypedAddress(tries = 0) {
  const text = document.getElementById('addr-street').value.trim();
  if (text.length < 5) { streetHint(''); return; }
  if (!addressMarkerRef || !deliveryMap) { // карта ещё загружается — попробуем чуть позже
    if (tries < 8) streetTimer = setTimeout(() => moveMapToTypedAddress(tries + 1), 800);
    return;
  }
  const seq = ++streetSeq;
  streetHint('Ищем адрес на карте…');
  try {
    const r = await forwardGeocode(text);
    if (seq !== streetSeq) return; // человек уже ввёл что-то новое
    if (!r) { streetHint('Не нашли такой адрес. Отметьте точку на карте вручную.', 'bad'); return; }
    addressMarkerRef.geometry.setCoordinates(r.coords);
    deliveryMap.setCenter(r.coords, 17, { duration: 500 });
    if (['exact', 'number', 'near'].includes(r.precision)) {
      markerPicked = true;
      showZone(zoneOf(r.coords));
      streetHint('Метка поставлена на ваш адрес. Проверьте её на карте — при необходимости передвиньте.', 'ok');
    } else {
      streetHint('Нашли улицу, но не точный дом. Добавьте номер дома или поставьте метку на карте.', 'bad');
    }
  } catch (e) {
    if (seq === streetSeq) streetHint('Не удалось найти адрес. Отметьте точку на карте вручную.', 'bad');
  }
}
document.getElementById('addr-street').addEventListener('input', () => {
  clearTimeout(streetTimer);
  streetSeq++;
  markerPicked = false;
  document.getElementById('addr-save').disabled = true;
  document.getElementById('zone-info').hidden = true;
  document.getElementById('zone-warning').hidden = true;
  streetHint('');
  streetTimer = setTimeout(() => moveMapToTypedAddress(0), 800);
});

document.getElementById('open-address-btn').addEventListener('click', openAddressModal);
document.getElementById('address-close').addEventListener('click', closeAddressModal);
document.getElementById('address-overlay').addEventListener('click', closeAddressModal);

document.getElementById('addr-save').addEventListener('click', () => {
  const streetEl = document.getElementById('addr-street');
  const flatEl = document.getElementById('addr-flat');
  const entranceEl = document.getElementById('addr-entrance');
  const intercomEl = document.getElementById('addr-intercom');
  const floorEl = document.getElementById('addr-floor');

  const street = streetEl.value.trim();
  const flat = flatEl.value.trim();
  const entrance = entranceEl.value.trim();
  const intercom = intercomEl.value.trim();
  const floor = floorEl.value.trim();

  // Все поля адреса обязательны, кроме комментария курьеру
  const requiredFields = [streetEl, flatEl, entranceEl, intercomEl, floorEl];
  let firstEmpty = null;
  requiredFields.forEach((el) => {
    const empty = !el.value.trim();
    el.classList.toggle('input-missing', empty);
    if (empty && !firstEmpty) firstEmpty = el;
  });
  if (firstEmpty) {
    firstEmpty.focus();
    return;
  }

  // Точка на карте обязательна: по ней сервер определяет зону и стоимость доставки.
  // Зону проверяем заново по текущему положению метки — не полагаемся на то, что выставлено раньше.
  const warn = document.getElementById('zone-warning');
  if (!addressMarkerRef || typeof ymaps === 'undefined') {
    warn.textContent = 'Карта не загрузилась. Обновите страницу и отметьте адрес на карте';
    warn.hidden = false;
    return;
  }
  if (!markerPicked) {
    warn.textContent = 'Отметьте адрес на карте: нажмите на карту или перетащите метку';
    warn.hidden = false;
    return;
  }
  const pickedCoords = roundCoords(addressMarkerRef.geometry.getCoordinates());
  const pickedZone = zoneOf(pickedCoords);
  if (!pickedZone) {
    showZone(null);
    return;
  }
  deliveryGeo = { lat: pickedCoords[0], lon: pickedCoords[1] };
  deliveryZone = pickedZone;
  warn.hidden = true;

  const parts = [street];
  if (flat) parts.push('кв. ' + flat);
  if (entrance) parts.push('подъезд ' + entrance);
  if (intercom) parts.push('домофон ' + intercom);
  if (floor) parts.push('этаж ' + floor);
  const fullAddress = parts.join(', ');

  document.getElementById('address').value = fullAddress;
  document.getElementById('address-summary').textContent = fullAddress;
  closeAddressModal();
  renderCartWidgets();
});

// Убираем подсветку "не заполнено" как только пользователь начал вводить значение
['addr-street', 'addr-flat', 'addr-entrance', 'addr-intercom', 'addr-floor'].forEach((id) => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('input', () => el.classList.remove('input-missing'));
});

/* ================= ОФОРМЛЕНИЕ ЗАКАЗА ================= */
document.getElementById('checkout-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errorEl = document.getElementById('form-error');
  errorEl.textContent = '';
  if (!kitchenHours().open) {
    checkWorkingHours();
    return;
  }

  const keys = Object.keys(cart);
  if (keys.length === 0) {
    errorEl.textContent = 'Добавьте хотя бы одно блюдо в корзину';
    return;
  }

  if (deliveryZone && cartTotal() < deliveryZone.minimum) {
    errorEl.textContent = `Минимальный заказ — ${money(deliveryZone.minimum)}`;
    return;
  }

  if (!document.getElementById('address').value.trim() || !deliveryGeo) {
    errorEl.textContent = 'Укажите адрес доставки, отметив точку на карте';
    return;
  }

  const items = keys.map((key) => {
    const line = cart[key];
    const payload = { id: line.productId, qty: line.qty };
    if (line.type === 'variant') payload.variantId = line.variantId;
    if (line.type === 'combo') payload.comboSelections = line.comboSelections;
    return payload;
  });

  const courierComment = document.getElementById('addr-comment').value.trim();
  const orderComment = document.getElementById('comment').value.trim();

  const customer = {
    name: document.getElementById('name').value.trim(),
    phone: document.getElementById('phone').value.trim(),
    address: document.getElementById('address').value.trim(),
    comment: [orderComment, courierComment ? 'Курьеру: ' + courierComment : ''].filter(Boolean).join(' / '),
  };

  if (e.currentTarget.dataset.sending) return;
  const form = e.currentTarget;
  const button = document.getElementById('checkout-submit');
  form.dataset.sending = '1';
  button.disabled = true;
  function unlock() {
    delete form.dataset.sending;
    renderTotals();
  }
  window.addEventListener('pageshow', unlock, {once:true});
  try {
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items, customer, geo: deliveryGeo, cutleryCount, expectedTotal:cartTotal()+deliveryCost(), consentPd: document.getElementById('agree-pd').checked }),
    });
    const data = await res.json();

    syncKitchenClock(data.serverTime);
    if (data.code === 'KITCHEN_CLOSED' || !kitchenHours().open) {
      unlock();
      checkWorkingHours();
      return;
    }
    if (!res.ok || !data.confirmationUrl || new URL(data.confirmationUrl).protocol !== 'https:') {
      unlock();
      errorEl.textContent = data.error || 'Не удалось оформить заказ';
      return;
    }

    // Цель «нажал оплатить»: даём Метрике долю секунды отправить событие перед переходом на оплату
    let went = false;
    const goPay = () => {
      if (went) return;
      went = true;
      if (!kitchenHours().open) {
        unlock();
        checkWorkingHours();
        return;
      }
      window.location.href = data.confirmationUrl;
    };
    if (!window.__goal?.('order_submit', { order_price: data.total || cartTotal() }, goPay)) goPay();
    else setTimeout(goPay, 650);
  } catch (err) {
    unlock();
    errorEl.textContent = 'Ошибка сети, попробуйте ещё раз';
  }
});

/* ================= Часы работы ================= */
const kitchenClock = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow', hour: '2-digit', hourCycle: 'h23',
});
let clockOffset = 0;
let hoursTimer;
function syncKitchenClock(serverTime) {
  if (!Number.isFinite(serverTime)) return;
  clockOffset = serverTime - Date.now();
  checkWorkingHours();
}
function kitchenHours(now = Date.now() + clockOffset) {
  const hour = Number(kitchenClock.format(now));
  if (hour < 10) return { open:false, text:'Откроемся сегодня в 10:00' };
  if (hour >= 22) return { open:false, text:'Откроемся завтра в 10:00' };
  return { open:true, text:'Принимаем заказы до 22:00' };
}
// Срок доставки и условия доступны до добавления первого блюда.
const deliveryBanner = document.getElementById('hours-banner');
deliveryBanner.classList.remove('hours-banner');
deliveryBanner.style.cssText = 'max-width:1100px;margin:12px auto 0;padding:0 clamp(12px,2vw,20px)';
deliveryBanner.innerHTML = `
  <button type="button" aria-controls="info-modal" style="width:100%;display:flex;align-items:center;gap:clamp(10px,2vw,16px);padding:13px clamp(12px,2vw,20px);background:#edf4e9;border:0;border-radius:16px;text-align:left;font:inherit;color:var(--brand-dark);cursor:pointer">
    <span style="display:grid;place-items:center;flex:none;width:clamp(36px,10vw,46px);aspect-ratio:1;border-radius:50%;background:var(--accent);color:white">
      <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></svg>
    </span>
    <span style="flex:1;line-height:1.25">
      <strong style="display:block;font-size:clamp(16px,4.7vw,23px);font-weight:800;letter-spacing:-.025em">Доставка ${deliveryDuration}</strong>
      <span data-hours style="display:block;margin-top:3px;font-size:clamp(13px,3.5vw,15px);color:#445c42"></span>
    </span>
    <span style="font-size:clamp(0px,calc(100vw - 510px),15px);font-weight:600;color:var(--accent-dark)">Условия доставки</span>
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4l6 6-6 6"/></svg>
  </button>`;
deliveryBanner.querySelector('button').addEventListener('click', openDeliveryInfo);
function checkWorkingHours() {
  const now = Date.now() + clockOffset;
  const banner = deliveryBanner;
  banner.querySelector('[data-hours]').textContent = kitchenHours(now).text;
  banner.hidden = false;
  renderTotals();
  clearTimeout(hoursTimer);
  hoursTimer = setTimeout(checkWorkingHours, 60000 - (now % 60000));
}
checkWorkingHours();
window.addEventListener('pageshow', checkWorkingHours);
document.addEventListener('visibilitychange', checkWorkingHours);

/* ================= Оферта и политика: открываются поверх страницы ================= */
function openLegal(url) {
  document.getElementById('legal-frame').src = url;
  document.getElementById('legal-overlay').classList.add('open');
  document.getElementById('legal-modal').classList.add('open');
  updateScrollLock();
}
function closeLegal() {
  document.getElementById('legal-overlay').classList.remove('open');
  document.getElementById('legal-modal').classList.remove('open');
  updateScrollLock();
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="/legal/"]');
  if (!a) return;
  e.preventDefault();
  openLegal(a.getAttribute('href'));
});
document.getElementById('legal-close').addEventListener('click', closeLegal);
document.getElementById('legal-overlay').addEventListener('click', closeLegal);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLegal(); });

/* ================= Плашка про cookies ================= */
(function () {
  const KEY = 'cookie_consent_v2'; // '1' — аналитика разрешена, '0' — только необходимые
  const banner = document.getElementById('cookie-banner');
  const main = document.getElementById('cookie-main');
  const panel = document.getElementById('cookie-panel');
  const chk = document.getElementById('cookie-analytics');

  function getChoice() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }
  function save(analytics) {
    try { localStorage.setItem(KEY, analytics ? '1' : '0'); } catch (e) {}
    banner.hidden = true;
    window.__syncMetrics?.();
  }
  function showMain() { panel.hidden = true; main.hidden = false; banner.hidden = false; }
  function showSettings() {
    chk.checked = getChoice() === '1';
    main.hidden = true; panel.hidden = false; banner.hidden = false;
  }

  // При первом посещении не перекрываем кнопку корзины уведомлением.
  const adjustCart = () => document.documentElement.style.setProperty('--cookie-space',
    banner.hidden ? '0px' : (banner.offsetHeight + 10) + 'px');
  if (window.ResizeObserver) new ResizeObserver(adjustCart).observe(banner);
  const choice = getChoice();
  if (choice === null) showMain();
  adjustCart();

  document.getElementById('cookie-accept').addEventListener('click', () => save(true));
  document.getElementById('cookie-decline').addEventListener('click', () => save(false));
  document.getElementById('cookie-necessary').addEventListener('click', () => save(false));
  document.getElementById('cookie-save').addEventListener('click', () => save(chk.checked));
  document.getElementById('cookie-settings').addEventListener('click', showSettings);
  // Ссылка «Настройки cookie» внизу сайта: изменить выбор можно в любой момент
  document.getElementById('cookie-open').addEventListener('click', (e) => { e.preventDefault(); showSettings(); });
})();

loadDeliveryConfig();
loadProducts();

/* ================= ОТКЛИК, ВЫСОТА ШАПКИ, СВАЙП ШТОРКИ ================= */

// Чтобы на iPhone срабатывал :active (кнопка сжимается сразу при касании)
document.addEventListener('touchstart', function () {}, { passive: true });

// Лёгкая вибрация "клика" на основных кнопках (там, где телефон это поддерживает; iPhone — нет)
document.addEventListener('pointerdown', function (e) {
  if (!navigator.vibrate) return;
  const b = e.target.closest && e.target.closest('.add-btn, .buy-btn, .checkout-btn, .qty-stepper button, .choice-stepper button, .choice-box');
  if (b && !b.disabled) navigator.vibrate(8);
}, { passive: true });

// Высота шапки → в CSS, чтобы строка категорий всегда ровно под шапкой, без щели и перекрытия
(function () {
  const header = document.querySelector('.site-header');
  if (!header) return;
  function setHeaderHeight() {
    document.documentElement.style.setProperty('--header-h', header.offsetHeight + 'px');
  }
  setHeaderHeight();
  window.addEventListener('resize', setHeaderHeight);
  window.addEventListener('load', setHeaderHeight);
  if (window.ResizeObserver) new ResizeObserver(setHeaderHeight).observe(header);
})();

// Смахнуть карточку блюда вниз, как шторку на iPhone. Работает ТОЛЬКО за фото
// (описание и кнопки внизу не реагируют на свайп) и только на телефоне.
(function () {
  const modal = document.getElementById('picker-modal');
  const overlay = document.getElementById('picker-overlay');
  if (!modal || !overlay) return;
  let tracking = false, dragging = false, startX = 0, startY = 0, startT = 0, dy = 0;

  const isPhone = () => window.matchMedia('(max-width: 640px)').matches;

  function reset() {
    modal.style.transform = '';
    overlay.style.opacity = '';
    modal.classList.remove('dragging');
  }

  modal.addEventListener('touchstart', function (e) {
    if (!isPhone() || !modal.classList.contains('open') || e.touches.length !== 1) return;
    if (!e.target.closest('.picker-photo')) return;           // только зона фото
    const scroller = modal.querySelector('.picker-scroll');
    if (scroller && scroller.scrollTop > 0) return;            // содержимое прокручено — не мешаем
    tracking = true; dragging = false; dy = 0;
    startX = e.touches[0].clientX; startY = e.touches[0].clientY; startT = Date.now();
  }, { passive: true });

  modal.addEventListener('touchmove', function (e) {
    if (!tracking) return;
    const t = e.touches[0];
    const mx = t.clientX - startX, my = t.clientY - startY;
    if (!dragging) {
      if (Math.abs(mx) < 6 && Math.abs(my) < 6) return;        // ещё не понятно, куда
      if (my > 0 && my > Math.abs(mx)) { dragging = true; modal.classList.add('dragging'); }
      else { tracking = false; return; }                        // вверх или вбок — это не закрытие
    }
    dy = Math.max(0, my);
    modal.style.transform = 'translateY(' + dy + 'px)';
    overlay.style.opacity = String(Math.max(0, 1 - dy / 450));
    if (e.cancelable) e.preventDefault();
  }, { passive: false });

  function finish() {
    if (!tracking) return;
    const wasDragging = dragging;
    tracking = false; dragging = false;
    if (!wasDragging) return;
    const speed = dy / Math.max(1, Date.now() - startT);        // пикселей в миллисекунду
    const close = dy > 110 || (speed > 0.4 && dy > 30);
    reset();                                                     // анимацию дальше ведёт CSS
    if (close) closePicker();
  }
  modal.addEventListener('touchend', finish);
  modal.addEventListener('touchcancel', finish);
})();
