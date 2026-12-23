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
  brandLink.href='/';
  brandLink.setAttribute('aria-label','Дачная Беседка — на главную');
  brandLink.addEventListener('click',e=>{
    if(e.button||e.ctrlKey||e.shiftKey||e.altKey||e.metaKey)return;
    history.scrollRestoration='manual';
    if(location.pathname==='/')window.scrollTo({top:0,behavior:'instant'});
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
  return [p.category === 'Неаполитанская пицца' ? '30 см' : '', p.weight?.replace(/(\d)\.(\d)/g,'$1,$2')].filter(Boolean).join(' · ');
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

let lastMenuFetch=0;
async function loadProducts() {
  const res = await fetch('/api/products');
  if(!res.ok)throw Error('menu');
  products=sortProducts(await res.json());lastMenuFetch=Date.now();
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
  try { const url = new URL(location.href); url.searchParams.delete('dish'); history.replaceState(history.state, '', url.href); } catch (e) {}
  if (p) openDetailFor(p);
}


function renderCategoryNav(){
  const categories=[...new Set(products.map(p=>p.category||'Меню'))];
  const nav=byId('category-nav'), list=byId('mobile-menu-list'), more=byId('mobile-menu-btn');
  nav.replaceChildren();list.replaceChildren();
  more.innerHTML='<span class="wide-more">•••</span><span class="small-more">☰ Меню</span>';
  more.setAttribute('aria-label','Все разделы меню');
  more.setAttribute('aria-controls','mobile-menu-drawer');
  more.setAttribute('aria-expanded','false');
  nav.before(more);
  const links=[...document.querySelectorAll('.footer-menu a[href*="/menu/"],.cat-more nav a[href*="/menu/"]')];
  const urls=['akcii-i-nabory','shashlyk','hinkal','chudu','pizza','kurze','uzbekskie-blyuda','vypechka','supy','salaty','deserty','sousy','napitki'];
  const only=window.ONLY_CATEGORY;
  if(only && !categories.includes(only)) categories.push(only);
  for(const cat of (only ? [null,...categories] : categories)){
    const label=cat===null?'Всё меню':cat==='Шашлык'?'Шашлык и люля':sections[cat]||cat;
    const hash=cat?'#cat-'+slug(cat):'';
    const match=links.find(a=>a.textContent.trim()===(sections[cat]||cat));
    const url=cat===null?'/':cat===only?location.pathname:match?.pathname || (urls[sectionOrder.indexOf(cat)]?'/menu/'+urls[sectionOrder.indexOf(cat)]:'/'+hash);
    for(const parent of [nav,list]){
      const a=document.createElement('a');
      a.textContent=label;
      a.setAttribute('href',only?url:hash);
      if(parent===nav)a.className='category-chip';
      if(cat===only || (!only && cat===categories[0])){a.classList.add('active');a.setAttribute('aria-current','true')}
      a.addEventListener('click',e=>{
        if(e.ctrlKey||e.metaKey||e.shiftKey)return;
        if(parent===list)closeMobileMenu();
        if(!only||cat===only){e.preventDefault();goToCategory(hash)}
      });
      parent.append(a);
    }
  }
  const chat=document.createElement('button');
  chat.className='menu-chat';chat.textContent='Чат с оператором';chat.type='button';
  chat.onclick=()=>{closeMobileMenu();byId('dbchat-btn')?.click()};
  list.prepend(chat);
  lastActiveCat=null;
  if(!only)setupCategoryScrollSpy();
  requestAnimationFrame(()=>keepCategoryVisible(false));
}
function keepCategoryVisible(smooth){
  const nav=byId('category-nav'), a=nav.querySelector('.active');
  if(!a)return;
  const c=a.getBoundingClientRect(), n=nav.getBoundingClientRect();
  if(c.left<n.left-1 || c.right>n.right+1)
    nav.scrollBy({left:c.left-n.left-(n.width-c.width)/2,behavior:smooth?'smooth':'instant'});
}
window.addEventListener('resize',()=>keepCategoryVisible(false));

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
  requestAnimationFrame(()=>keepCategoryVisible(true));
  const nav = document.getElementById('category-nav');
  document.querySelectorAll('.category-chip').forEach((chip) => {
    const isActive=chip.getAttribute('href')==='#cat-'+catSlug;
    chip.classList.toggle('active',isActive);
    if(isActive)chip.setAttribute('aria-current','true');else chip.removeAttribute('aria-current');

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
  byId('mobile-menu-btn').setAttribute('aria-expanded','true');
  byId('mobile-menu-drawer').inert=false;
  requestAnimationFrame(()=>byId('mobile-menu-close').focus({preventScroll:true}));
  document.getElementById('mobile-menu-drawer').classList.add('open');
  document.getElementById('mobile-menu-overlay').classList.add('open');
  updateScrollLock();
}
function closeMobileMenu() {
  byId('mobile-menu-btn').setAttribute('aria-expanded','false');
  byId('mobile-menu-drawer').inert=true;
  byId('mobile-menu-btn').focus({preventScroll:true});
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

const menuCards=new Map();
const photoObserver=typeof IntersectionObserver==='undefined'?null:new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries){
    if(!isIntersecting)continue;
    target.style.cssText=target.dataset.photoStyle;
    delete target.dataset.photoStyle;
    photoObserver.unobserve(target);
  }
},{rootMargin:'480px 0px'});
function renderMenu() {
  photoObserver?.disconnect();
  menuCards.clear();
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
  if(p.image&&photoObserver&&menuCards.size>=4){
    thumb.dataset.photoStyle=thumbData.style;
    photoObserver.observe(thumb);
  }else thumb.style.cssText=thumbData.style;
  menuCards.set(p.id,{product:p,card});
  thumb.textContent = thumbData.text;
  const labels = {'set-meat-2':'На двоих','set-assorti-4':'На компанию','set-meat-6':'На компанию'};
  if(p.id==='combo-chudu-two' && p.oldPrice>p.price) labels[p.id]='−'+money(p.oldPrice-p.price);
  if(labels[p.id]){
    const tag=document.createElement('span');
    tag.className='set-label';
    tag.textContent=labels[p.id];
    thumb.append(tag);
  }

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
  const short={'set-meat-2':'Шашлык, два люля, овощи и соус','set-assorti-4':'Два шашлыка, три люля и две плескавицы','set-meat-6':'Три шашлыка, пять люля и две плескавицы'};
  if(short[p.id]){
    const summary=document.createElement('p');
    summary.className='set-summary';summary.textContent=short[p.id];body.querySelector('h3').after(summary);
  }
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

  const qty=totalQtyForProduct(product.id);
  const combo=product.type==='combo', variant=product.type==='variant';
  if(!qty){
    const prices=variant ? product.variants.map(v=>v.price).filter(Number.isFinite) : [];
    const price=prices.length ? Math.min(...prices) : product.price;
    const old=combo && product.oldPrice>price ? '<span class="old-price">'+money(product.oldPrice)+'</span>' : '';
    const action=combo||variant ? 'Выбрать' : 'Добавить';
    slot.innerHTML='<button type="button" class="view-btn">'+old+'<span class="cur-price">'+
      (variant?'от ':'')+money(price)+'</span><span class="btn-arrow">'+(combo||variant?'→':'+')+'</span></button>';
    const add=slot.querySelector('button');
    add.setAttribute('aria-label',action+' '+product.name+', '+(variant?'от ':'')+money(price));
    add.onclick=()=>combo||variant ? openDetailFor(product) : addSimpleToCart(product);
    return;
  }
  const lines=Object.entries(cart).filter(([,line])=>line.productId===product.id);
  const samePrice=lines.every(([,line])=>line.price===lines[0][1].price);
  const sum=lines.reduce((n,[,line])=>n+line.qty*line.price,0);
  const label=samePrice ? qty+' × '+money(lines[0][1].price) : qty+' шт. · '+money(sum);
  slot.innerHTML='<div class="qty-stepper"><button type="button" data-action="minus">−</button><span></span><button type="button" data-action="plus">+</button></div>';
  const minus=slot.querySelector('[data-action="minus"]'),plus=slot.querySelector('[data-action="plus"]');
  const counter=slot.querySelector('span');
  counter.textContent=label;
  counter.title='Итого '+money(sum);
  const mixed=lines.some(([,line])=>line.variantId!==lines[0][1].variantId ||
    JSON.stringify(line.comboSelections)!==JSON.stringify(lines[0][1].comboSelections));
  minus.setAttribute('aria-label',(mixed?'Выбрать, что убрать из корзины':'Уменьшить количество')+' — '+product.name);
  plus.setAttribute('aria-label','Добавить ещё — '+product.name);
  plus.disabled=!combo && !variant && qty>=50;
  minus.onclick=()=>{
    if(mixed)return openCart();
    if(!combo && !variant)return changeSimpleQty(product,-1);
    const [key,line]=lines[lines.length-1];
    if(--line.qty===0)delete cart[key];
    renderCartWidgets();
  };
  plus.onclick=()=>combo||variant ? openDetailFor(product) : changeSimpleQty(product,1);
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
             <div class="qty-stepper">
               <button id="detail-minus" aria-label="Уменьшить количество">−</button>
               <span>${qty} × ${money(product.price)}</span>
               <button id="detail-plus" aria-label="Увеличить количество">+</button>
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

// Обновляются только позиции, у которых сменилось количество, цена или состав.
let previousLines=new Map();
function refreshChangedCards(){
  const next=new Map();
  for(const [key,line] of Object.entries(cart)){
    const id=line.productId;
    next.set(id,(next.get(id)||'')+JSON.stringify([key,line.qty,line.price,line.comboSelections]));
  }
  for(const id of new Set([...next.keys(),...previousLines.keys()])){
    if(next.get(id)===previousLines.get(id))continue;
    const item=menuCards.get(id);
    if(item)renderCardAction(item.card,item.product);
  }
  previousLines=next;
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
    syncKitchenClock(config.serverTime,config.openUntil);
    if (!config.zones?.length || !Array.isArray(config.kitchen) || !config.giftFrom) {
      throw new Error('config incomplete');
    }
    KITCHEN_COORDS = config.kitchen;
    giftFrom = config.giftFrom;
    giftProductId = config.giftProductId;
    zones = config.zones;
    restoreBuilding();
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


// Передаём только тип события и фиксированные обозначения, без данных формы.
function trackAction(event,kind='yes'){
  try{
    if(localStorage.getItem('cookie_consent_v2')!=='1'||typeof window.ym!=='function')return false;
    window.ym(114152765,'params',{delivery_menu:{[event]:kind}});
    return true;
  }catch{return false}
}

const deliveryDuration='40–60 минут';
let returnButton=null;
function beginDialog(id,button){
  returnButton=button||document.activeElement;
  const modal=byId(id+'-modal');
  modal.setAttribute('role','dialog');
  modal.setAttribute('aria-modal','true');
  modal.setAttribute('aria-label',id==='address'?'Адрес доставки':'Условия доставки');
  byId(id+'-overlay').classList.add('open');
  modal.classList.add('open');
  modal.scrollTop=0;
  updateScrollLock();
  byId(id==='address'?'addr-street':'info-close').focus({preventScroll:true});
}
function finishDialog(id){
  const modal=byId(id+'-modal');
  if(!modal.classList.contains('open'))return;
  modal.classList.remove('open');
  byId(id+'-overlay').classList.remove('open');
  updateScrollLock();
  returnButton?.focus({preventScroll:true});
  returnButton=null;
}
function openDeliveryInfo(e){
  const modal=byId('info-modal');
  const rows=zones.map(z=>`<div class="info-row${z===deliveryZone?' now':''}"><span><b>${safeText(z.label)}</b><br>Заказ от ${money(z.minimum)}<br>Бесплатно от ${money(z.freeFrom)}</span><b>${money(z.fee)}</b></div>`).join('');
  modal.innerHTML=`<button type="button" class="cart-close info-close" id="info-close" aria-label="Закрыть">×</button>
    <h3 class="info-addr">Условия доставки</h3>
    <p class="zone-intro">${deliveryDuration} · ${kitchenHours().text}</p>
    ${deliveryZone?`<section class="local-terms"><b>${safeText(building)}</b><p>${zoneSummary(deliveryZone)}</p></section>
      <button type="button" id="all-zones" aria-expanded="false" aria-controls="zone-list">Все зоны</button>`:''}
    <div id="zone-list" class="info-rows" ${deliveryZone?'hidden':''}>${rows||safeText(deliveryStatus)}</div>
    ${giftFrom?`<p class="zone-gift">Чуду в подарок от ${money(giftFrom)}</p>`:''}
    <button type="button" class="info-ok" id="info-ok">${deliveryZone?'Понятно':'Указать адрес доставки'}</button>`;
  byId('info-close').onclick=closeDeliveryInfo;
  if(deliveryZone)byId('all-zones').onclick=()=>{
    const list=byId('zone-list');list.hidden=!list.hidden;
    byId('all-zones').setAttribute('aria-expanded',String(!list.hidden));
    byId('all-zones').textContent=list.hidden?'Все зоны':'Скрыть зоны';
  };
  byId('info-ok').onclick=()=>{
    const origin=returnButton;
    closeDeliveryInfo();
    if(!deliveryZone)openAddressModal({currentTarget:origin});
  };
  beginDialog('info',e?.currentTarget);
}
function closeDeliveryInfo(){finishDialog('info')}
document.getElementById('info-overlay').addEventListener('click',closeDeliveryInfo);
document.addEventListener('keydown',e=>{
  const modal=document.querySelector('#address-modal.open,#info-modal.open');
  if(!modal)return;
  if(e.key==='Escape'){
    e.stopImmediatePropagation();e.preventDefault();
    modal.id==='info-modal'?closeDeliveryInfo():closeAddressModal();
  }
  if(e.key==='Tab'){
    const nodes=[...modal.querySelectorAll('button:not(:disabled),input,a[href],[tabindex="0"]')].filter(n=>n.getClientRects().length);
    if(!nodes.length)return;
    const a=nodes[0], b=nodes.at(-1);
    if(!modal.contains(document.activeElement)||document.activeElement===(e.shiftKey?a:b)){
      e.preventDefault();(e.shiftKey?b:a).focus();
    }
  }
},true);

function renderTotals() {
  refreshLocation();
  const sub = cartTotal();
  const fee = deliveryCost();
  const subEl = document.getElementById('cart-sub');
  if (subEl) {
    subEl.innerHTML = sub === 0 ? '' :
      `<span>Сумма корзины <b>${money(sub)}</b></span><span>Доставка ${deliveryDuration.replace(/^Доставка /i,"")} <b>${deliveryZone ? (fee === 0 ? 'бесплатно' : money(fee)) : 'по адресу'}</b></span>`;
  }
  document.getElementById('cart-total').textContent = (deliveryZone || sub === 0 ? '' : 'от ') + money(sub + fee);
  const btn = document.getElementById('checkout-submit');
  if (btn) {
    if(byId('checkout-form').dataset.sending)return;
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
    if(!deliveryZone && sub>0){
      btn.disabled=!!byId('checkout-form').dataset.sending;
      btn.textContent='Продолжить';
      return;
    }
    const belowMin = sub < minimum;
    btn.disabled=!sub||!!byId('checkout-form').dataset.sending;
    btn.textContent=!sub?'Корзина пуста':belowMin?(picksAvailable?'Подобрать на '+money(minimum-sub):'Открыть меню'):(paymentChoice==='sbp'?'Оплатить СБП':paymentChoice==='sberbank'?'Оплатить SberPay':paymentChoice==='bank_card'?'Оплатить картой':'Оплатить');

  }
}

function renderCartWidgets() {
  const fab=byId('cart-fab'),count=cartCount();
  document.body.classList.toggle('has-items',count>0);
  if (count === 0) {
    fab.hidden = true;
  } else {
    fab.hidden = false;
    document.getElementById('cart-fab-count').textContent = count;
    document.getElementById('cart-fab-total').textContent = cartTotal() + ' ₽';
  }

  if(document.body.classList.contains('cart-open')){
    const scroller=document.querySelector('.cart-scroll');
    const anchor=byId('cart-upsell');
    const top=anchor.getBoundingClientRect().top;
    const visible=top<scroller.getBoundingClientRect().bottom && anchor.childElementCount>0;
    const offset=scroller.scrollTop;
    const before=anchor.offsetTop;
    renderCartLines();
    renderUpsell();
    if(visible && offset>0 && anchor.childElementCount)scroller.scrollTop=offset+anchor.offsetTop-before;
  }
  renderTotals();
  refreshChangedCards();
  saveCart();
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
          <span class="gift-badge">Чуду в подарок уже в корзине</span>
        </div>
        <div class="cart-line-side"><span class="cart-line-price gift-free">0 ₽</span></div>`;
      container.appendChild(g);
    }
  }

  totalEl.textContent = cartTotal() + ' ₽';
}

// Группы дополнений указаны в порядке предпочтения. Цены и наличие — из текущего меню.

const pairings={
  grill:['sauce','drink','grilled','salad','chudu','dessert'],
  lula:['drink','sauce','salad','grilled','dessert'],
  lamb:['grilled','sauce','drink','salad','dessert'],
  hinkal:['drink','salad','chudu','dessert'],
  kurze:['drink','sauce','salad','dessert'],
  chudu:['drink','salad','dessert'],bread:['drink','salad','dessert'],
  pizza:['drink','sauce','dessert','salad'],
  plov:['salad','drink','dessert'],manty:['sauce','drink','salad','dessert'],
  soup:['bread','drink','salad'],meatSet:['drink','salad','dessert'],
  chuduSet:['drink','salad','dessert'],
  salad:['main','drink','grilled'],drink:['main','grilled','dessert','salad'],
  dessert:['drink','salad','main'],sauce:['main','grilled','drink'],
  other:['drink','salad','dessert','grilled']
};
function mealKind(p){
  if(p.id==='veggie-grill')return 'grilled';
  if(p.id==='koreika-lamb')return 'lamb';
  if(p.id.startsWith('set-'))return 'meatSet';
  if(p.id.startsWith('combo-chudu'))return 'chuduSet';
  if(p.id.startsWith('lyulya-'))return 'lula';
  if(/^(lagman|shurpa)/.test(p.id))return 'soup';
  if(p.id.startsWith('manty-'))return 'manty';
  if(p.id.startsWith('plov-'))return 'plov';
  return ({'Неаполитанская пицца':'pizza','Выпечка':'bread','Курзе':'kurze',
    'Супы':'soup','Шашлык':'grill','Хинкал':'hinkal','Чуду':'chudu','Закуски':'grilled',
    'Салаты':'salad','Десерты':'dessert','Напитки':'drink','Соусы':'sauce'})[p.category]||'other';
}
function extraGoal(sub,zone){
  if(!zone)return {target:'address',gap:0};
  if(sub<zone.minimum)return {target:'min',gap:zone.minimum-sub};
  if(sub<zone.freeFrom && zone.freeFrom-sub<=500)return {target:'free',gap:zone.freeFrom-sub};
  if(sub<giftFrom && giftFrom-sub<=500)return {target:'gift',gap:giftFrom-sub};
  return {target:'pair',gap:0};
}
function extraOptions(){
  if(Object.keys(cart).length>=40)return [];
  const exclude=new Set(Object.values(cart).map(l=>l.productId));
  exclude.add(giftProductId);
  return products.filter(p=>{
    if(!p?.id||exclude.has(p.id)||p.stop||p.type&&p.type!=='simple'||!Number.isFinite(p.price)||p.price<=0||p.id.startsWith('set-'))return false;
    exclude.add(p.id);return true;
  });
}
function recommendations(sub,zone,options=extraOptions()){
  const {target,gap}=extraGoal(sub,zone);
  const counts=new Map();
  for(const l of Object.values(cart))counts.set(l.productId,(counts.get(l.productId)||0)+l.qty);
  const ordered=products.filter(p=>counts.has(p.id));
  const sides=['drink','dessert','salad','sauce','grilled'];
  const mains=ordered.filter(p=>!sides.includes(mealKind(p)));
  const meals=mains.length?mains:ordered;
  const kinds=new Set(meals.map(mealKind));
  const portions={'set-meat-2':2,'set-assorti-4':4,'set-meat-6':6,'combo-chudu-big':4,'combo-chudu-two':2};
  const guests=Math.max(1,meals.reduce((n,p)=>n+counts.get(p.id)*(portions[p.id]||1),0));
  const amount=type=>ordered.reduce((n,p)=>n+(mealKind(p)===type?counts.get(p.id):0),0);
  const group=kinds.has('meatSet')||kinds.has('chuduSet');
  const included=mains.some(p=>/соус|аджик/i.test(p.description||'')||mealKind(p)==='meatSet');
  const fullDrink=amount('drink')>=guests;
  const preferred=Array.from(kinds,k=>pairings[k]||pairings.other);
  const boosts=gap<=100?['sauce','drink']:gap<=200?['drink','sauce']:gap<=350?['drink','dessert','salad']:
    gap<=500?['salad','dessert','grilled','bread']:gap<=700?['salad','grilled','drink']:['main','grilled','salad'];
  const all=options.map(p=>{
    const type=mealKind(p);
    const main=!sides.includes(type);
    const scores=preferred.map(list=>list.findIndex(x=>x===type||main&&x==='main')).filter(r=>r>=0);
    const fit=scores.length>0;
    let rank=fit?Math.min(...scores)*10-(scores.length-1)*4:60+(main?20:sides.indexOf(type));
    if(p.id==='salat-ovoshnoy'||p.id==='pahlava'&&kinds.has('plov')||p.id==='sous-slivochny-chesnok'&&kinds.has('pizza'))rank-=3;
    if(type==='drink'&&p.id==='napitok-saperavi')rank-=2;
    if(type==='sauce'&&p.id==='sous-bbq'&&kinds.has('grill'))rank-=3;
    if(type==='drink'&&kinds.has('grill')&&kinds.has('lula'))rank-=8;
    if(type==='dessert'&&kinds.has('hinkal')&&kinds.has('chudu'))rank=5;
    const surplus=type==='drink'?fullDrink:type==='sauce'?included||amount(type)>0:!main&&amount(type)>0;
    if(surplus)rank+=100;
    if(gap&&boosts.includes(main?'main':type))rank-=5;
    const avoid=main&&(kinds.has(type)||type==='bread'&&(kinds.has('chudu')||kinds.has('pizza'))||type==='chudu'&&(kinds.has('bread')||kinds.has('pizza')));
    return {p,type,rank,main,eligible:!avoid&&!surplus&&(fit||!main||gap>500),avoid};
  });
  const candidates=[];
  function offer(a,b){
    const total=a.p.price+(b?.p.price||0);
    const bothDrinks=b&&a.type==='drink'&&b.type==='drink';
    const parts=b?[a,b]:[a];
    let score=b?(a.rank+b.rank)/2+4:a.rank;
    if(bothDrinks){
      if(group&&guests-amount('drink')>=2)score-=20;
      if(a.p.id==='napitok-mors'&&b.p.id==='napitok-kompot'||a===b&&a.p.id==='napitok-saperavi')score-=8;
    }
    const closes=gap>0&&total>=gap&&a.eligible&&(!b||b.eligible);
    candidates.push({parts,total,score,closes,final:sub+total+(zone?feeFor(zone,sub+total):0)});
  }
  const slots=40-Object.keys(cart).length;
  for(let i=0;i<all.length;i++){
    const a=all[i];offer(a);
    if(!a.eligible||(!gap&&!group)||gap&&a.p.price>=gap)continue;
    for(let j=i;j<all.length;j++){
      const b=all[j];
      if(!b.eligible||a!==b&&slots<2)continue;
      const drinks=a.type==='drink'&&b.type==='drink';
      if(drinks){
        if(!gap&&guests-amount('drink')<2)continue;
      }else if(!gap||a.type===b.type||a.main&&b.main||a.type==='sauce'||b.type==='sauce')continue;
      if(gap&&(b.p.price>=gap||a.p.price+b.p.price<gap))continue;
      offer(a,b);
    }
  }
  candidates.sort((a,b)=>Number(b.closes)-Number(a.closes)||(a.closes?a.total-b.total:0)||a.score-b.score||a.total-b.total);
  const selected=[],used=new Set(),shown=new Map();
  // Сначала разнообразные сочетания, затем заполняем оставшиеся места одиночными блюдами.
  for(const limit of [1,2,8]){
    for(const c of candidates){
      if(selected.length===8)break;
      if(c.parts.some(o=>used.has(o.p.id)))continue;
      if(c.parts.length>1&&selected.length>=3)continue;
      if(limit<8 && c.parts.some(o=>o.avoid||o.rank>=90||o.main&&!o.eligible))continue;
      if(limit===1&&!c.closes&&c.parts.some(o=>o.rank>=60))continue;
      const types=[...new Set(c.parts.map(o=>o.type))];
      const drinkPair=c.closes&&types.length===1&&types[0]==='drink'&&c.parts.length===2;
      if(types.some(t=>(shown.get(t)||0)>=(drinkPair?Math.max(limit,2):limit)))continue;
      selected.push(c);
      c.parts.forEach(o=>used.add(o.p.id));
      types.forEach(t=>shown.set(t,(shown.get(t)||0)+1));
    }
  }
  const kind=kinds.size===1?[...kinds][0]:'other';
  const dish=({pizza:'пицце',grill:'шашлыку',hinkal:'хинкалу',chudu:'чуду',chuduSet:'чуду',bread:'хачапури'})[kind]||'заказу';
  if(gap)selected.sort((a,b)=>Number(b.closes)-Number(a.closes)||(a.closes?a.total-b.total:0));
  // Не отдаём весь первый экран разным вкусам одного напитка.
  if(selected.length>2 && selected[0].parts.length===1){
    const type=selected[0].parts[0].type;
    const different=selected.findIndex(c=>c.closes===selected[0].closes&&c.parts.some(o=>o.type!==type));
    if(different>1)selected.splice(1,0,selected.splice(different,1)[0]);
  }
  return {target,gap,selected,dish};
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



let picksAvailable=false, impressionKey='', impressionObserver;
function renderUpsell(){
  const container=byId('cart-upsell'),sub=cartTotal();
  const oldLeft=byId('cart-upsell-row')?.scrollLeft||0;
  impressionObserver?.disconnect();
  picksAvailable=false;
  if(!sub){container.replaceChildren();return}
  try{
    const options=extraOptions();
    let result;
    try{result=recommendations(sub,deliveryZone,options)}catch{}
    if(!result?.selected?.length){
      result={...extraGoal(sub,deliveryZone),dish:'заказу',selected:options.slice(0,8).map(p=>({
        parts:[{p}],total:p.price,final:sub+p.price+(deliveryZone?feeFor(deliveryZone,sub+p.price):0)
      }))};
    }
    const {target,gap,selected,dish}=result;
    if(!selected.length){container.replaceChildren();return}
    picksAvailable=selected.some(c=>c.total>=gap);
    const header=document.createElement('div');
    header.className='extra-header';
    header.innerHTML='<h3 class="cart-upsell-title">Добавить ещё</h3>';
    const row=document.createElement('div');
    row.className='cart-upsell-row';row.id='cart-upsell-row';
    row.setAttribute('aria-label','Дополнения к заказу');
    row.setAttribute('role','group');
    if(selected.length>3){
      for(const dir of [-1,1]){
        const arrow=document.createElement('button');
        arrow.type='button';arrow.className='extra-arrow';
        arrow.textContent=dir<0?'‹':'›';
        arrow.setAttribute('aria-label',dir<0?'Назад':'Дальше');
        arrow.onclick=()=>row.scrollBy({left:dir*(row.firstElementChild.offsetWidth+9)*2,behavior:'smooth'});
        header.append(arrow);
      }
    }
    const signature=[deliveryZone?.id,target,sub,...selected.map(x=>x.parts.map(o=>o.p.id).join('+'))].join('|');
    for(const {parts,total} of selected){
      const card=document.createElement('button');
      card.type='button';card.className='upsell-card';
      const items=[...new Set(parts.map(o=>o.p))];
      card.dataset.id=items.map(p=>p.id).join(',');
      const name=items.map(p=>{
        const qty=parts.filter(o=>o.p===p).length;
        return (qty>1?qty+' × ':'')+extraName(p);
      }).join(' + ');
      card.innerHTML='<div class="suggestion-photos"></div><div class="upsell-name"></div><div class="upsell-price"></div>';
      for(const p of items){
        const tile=document.createElement('div'),thumb=thumbStyleAndText(p);
        tile.className='upsell-thumb';tile.style.cssText=thumb.style;tile.textContent=thumb.text;
        card.firstChild.append(tile);
      }
      card.children[1].textContent=name;

      card.lastChild.innerHTML=money(total)+' <b aria-hidden="true">+</b>';
      card.setAttribute('aria-label',`Добавить ${name} за ${money(total)}`);
      card.onclick=()=>{
        if(!card.isConnected)return;
        trackAction('recommendation_added',target);
        addSuggestion(parts);
      };
      row.append(card);
    }
    container.replaceChildren(header,row);
    if(oldLeft)row.scrollLeft=oldLeft;
    if('IntersectionObserver' in window){
      impressionObserver=new IntersectionObserver(entries=>{
        if(!entries.some(e=>e.isIntersecting&&e.target===row)||!row.isConnected||!document.body.classList.contains('cart-open')||signature===impressionKey)return;
        if(trackAction('recommendation_view',target))impressionKey=signature;
      },{root:document.querySelector('.cart-scroll'),threshold:0.2});
      impressionObserver.observe(row);
    }
  }catch(error){console.warn('Дополнения временно недоступны');picksAvailable=false}
}
function extraName(p){
  return ({'napitok-mors':'Морс','napitok-kompot':'Компот','salat-ovoshnoy':'Овощной салат','tort-kapriz':'Дамский каприз'})[p.id]||cardName(p);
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
  if(document.body.classList.contains('cart-open'))return;
  trackAction('cart_open');impressionKey='';
  byId('cart-drawer').inert=false;
  byId('cart-drawer').setAttribute('aria-hidden','false');
  loadMethods();
  refreshKitchen();
  if(Date.now()-lastMenuFetch>30000)refreshProducts();
  renderCartLines();
  renderUpsell();
  byId('cart-close').focus({preventScroll:true});
  checkWorkingHours();
  document.getElementById('cart-drawer').classList.add('open');
  document.getElementById('cart-overlay').classList.add('open');
  document.body.classList.add('cart-open');
  updateScrollLock();
}
function closeCart() {
  byId('cart-drawer').inert=true;
  byId('cart-drawer').setAttribute('aria-hidden','true');

  document.getElementById('cart-drawer').classList.remove('open');
  document.getElementById('cart-overlay').classList.remove('open');
  document.body.classList.remove('cart-open');
  closeAddressModal();
  updateScrollLock();
  if(!byId('cart-fab').hidden)byId('cart-fab').focus({preventScroll:true});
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
const byId = id => document.getElementById(id);
const streetInput = byId('addr-street');

const modes = {
  flat: ['Квартира', ['Квартира', 'Подъезд', 'Этаж', 'Домофон']],
  office: ['Офис', ['Компания или БЦ', 'Офис', 'Этаж', 'Вход или проходная']],
  outside: ['У входа', []]
};
let building='',details=null;
const sheet=document.createElement('section');
sheet.id='handoff';sheet.hidden=true;
sheet.innerHTML=`<h3>Детали для курьера</h3>
    <div class="modes">${Object.entries(modes).map(([key,[label]])=>`<button type="button" data-mode="${key}">${label}</button>`).join('')}</div>
    <p class="optional"></p>
    <div class="fields"></div>
    <textarea maxlength="300" aria-label="Комментарий курьеру" placeholder="Комментарий курьеру"></textarea>
    <div class="handoff-error" role="alert"></div>`;
byId('address-modal').querySelector('.picker-body').append(sheet);
const courierNote = sheet.querySelector('textarea');
let mode, drafts;
function chooseMode(key) {
  if (mode) drafts[mode] = {values:Array.from(sheet.querySelectorAll('input'),i=>i.value), note:courierNote.value};
  mode = key;
  sheet.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===key)));
  sheet.querySelector('.optional').textContent = key==='outside' ? 'Встречу у входа, позвоните по прибытии' : 'Заполните, если нужно';
  sheet.querySelector('.fields').replaceChildren(...modes[key][1].map((label,i)=>{
    const input = document.createElement('input');
    input.placeholder = label;
    input.setAttribute('aria-label',label);
    input.maxLength = key==='office' && (i===0 || i===3) ? 48 : 12;
    if(input.maxLength===48) input.className='full';
    input.value = drafts[key]?.values[i] || '';
    return input;
  }));
  if(key==='flat'){
    const flat = sheet.querySelector('input');
    const hint = sheet.querySelector('.optional');
    const explain = () => {
      hint.textContent = flat.value.trim() ? 'Заполните, если нужно' :
        'Если встречаете курьера у входа, выберите «У входа».';
    };
    flat.addEventListener('input',explain);
    explain();
  }
  courierNote.placeholder = key==='outside' ? 'Где вас ждать?' :
    key==='office' ? 'Например, позвоните у шлагбаума, я выйду' : 'Комментарий курьеру';
  courierNote.value = drafts[key]?.note || '';
}

function saveHandoff(){
  if(!building || !mode)return;
  const values=Array.from(sheet.querySelectorAll('input'),i=>i.value.trim());
  const next={key:mode,values,note:courierNote.value.trim()};
  const address=formatHandoff(building,next);
  const warning=sheet.querySelector('.handoff-error');
  warning.textContent=address.length>300?'Сократите адрес на '+(address.length-300)+' симв.':'';
  details=next;byId('address').value=address;
  rememberBuilding();
}
function resetHandoff(){
  drafts=details?{[details.key]:details}:{};
  mode=null;
  chooseMode(details?.key||'flat');
}
sheet.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{chooseMode(b.dataset.mode)});


function formatHandoff(street, choice){
  const {key,values}=choice;
  const labels=key==='office'?['','офис ','этаж ','вход ']:['кв. ','подъезд ','этаж ','домофон '];
  const parts=values.map((v,i)=>v ? labels[i]+v : '').filter(Boolean);
  const title=key==='outside'?'Встречу у входа, позвоните по прибытии':modes[key][0];
  return [street,title,...parts].join(', ');
}
function rememberBuilding(){
  if(!deliveryGeo)return;
  const coords=[deliveryGeo.lat,deliveryGeo.lon];
  try {sessionStorage.setItem('deliveryBuilding',JSON.stringify({street:building,coords,details}))} catch {}
}
streetInput.placeholder='Улица и дом';
streetInput.maxLength=150;
streetInput.setAttribute('aria-label','Улица и дом');
byId('addr-flat').closest('.address-grid').remove();
byId('addr-comment').remove();
streetInput.nextElementSibling.textContent='Проверим, доставляем ли мы к вам и сколько это стоит.';
byId('addr-save').textContent='Сохранить адрес';
byId('promo-open').hidden=false;
const paymentBox=document.createElement('fieldset');
paymentBox.id='pay-options';
paymentBox.innerHTML='<legend>Способ оплаты</legend><div></div><small>Выбор способа на странице ЮKassa</small>';
const payLabels={sbp:'СБП',bank_card:'Картой',sberbank:'SberPay',auto:'Другой'};
let paymentChoice='auto',payLoading=false,loadedAt=0;
const payIcons={
 sbp:'',
 bank_card:'<rect x="1" y="4" width="22" height="16" rx="3" fill="#435e52"/><path stroke="white" stroke-width="2" d="M1 9h22M5 16h5"/>',
 sberbank:'',
 auto:'<circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/>'};
function methodIcon(code){
  if(code==='sbp'||code==='sberbank'){
    const file=code==='sbp'?'sbp':'sberpay';
    return '<span class="pay-mark '+file+'"><img alt="" width="68" height="38" src="/'+file+'.jpg"></span>';
  }
  return '<svg viewBox="0 0 24 24" width="23" height="23" aria-hidden="true">'+payIcons[code]+'</svg>';
}
async function loadMethods(){
  if(payLoading||Date.now()-loadedAt<300000)return;
  payLoading=true;
  try{
    const res=await fetch('/api/payment-methods',{cache:'no-store'});
    if(!res.ok)return;
    const {methods}=await res.json();
    if(!Array.isArray(methods))return;
    const codes=['sbp','bank_card','sberbank'].filter(m=>methods.includes(m));
    if(!codes.length)return;
    if(!loadedAt||!codes.includes(paymentChoice)&&paymentChoice!=='auto')paymentChoice=codes[0];
    loadedAt=Date.now();
    paymentBox.querySelector('small').hidden=true;
    paymentBox.querySelector('div').innerHTML=[...codes,'auto'].map(code=>
      '<label><input type="radio" name="pay-type" value="'+code+'" '+(code===paymentChoice?'checked':'')+'>'+methodIcon(code)+payLabels[code]+'</label>').join('');
    renderTotals();
  }catch{}finally{payLoading=false}
}
paymentBox.onchange=e=>{paymentChoice=e.target.value;renderTotals()};
const checkout=byId('checkout-form');
const extraComment=document.createElement('details');
extraComment.className='order-note';
extraComment.innerHTML='<summary>Комментарий к заказу</summary>';
extraComment.append(byId('comment'));
checkout.before(extraComment);
const block=document.createElement('div');
block.id='billing';
block.append(paymentBox,byId('promo-open'),byId('cart-sub'));
checkout.querySelector('.agree').before(block);
document.querySelector('.cart-total-row span').textContent='К оплате';

const courierIcon=`<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="14" cy="4" r="2"/><path d="m8 13 3-5 3 1 2 4h4m-7-4-2 6 4 3v4M10 15l-2 4-4 2M4 6h4v6H3z"/></svg>`;
function addressRow(id){
  const button=document.createElement('button');
  button.id=id;button.type='button';button.className='address-row';
  button.innerHTML=courierIcon+'<span>Указать адрес доставки</span><i aria-hidden="true"></i>';
  button.onclick=openAddressModal;
  return button;
}
document.querySelector('.cart-drawer-header h2').textContent='Корзина';
const cartAddress=addressRow('cart-location');
const deliveryBox=byId('delivery-bar');
deliveryBox.innerHTML='<div class="cart-terms-head"><strong>Доставка</strong><button type="button">Условия ›</button></div>';
deliveryBox.querySelector('button').onclick=openDeliveryInfo;
deliveryBox.append(cartAddress);
byId('open-address-btn').remove();
const backMenu=document.createElement('button');
backMenu.type='button';backMenu.id='back-to-menu';backMenu.textContent='Вернуться в меню';
backMenu.onclick=closeCart;
byId('cart-upsell').after(backMenu);
function zoneSummary(zone){
  const fee=feeFor(zone,cartTotal());
  return 'Заказ от '+money(zone.minimum)+' · '+(fee?'Доставка '+money(fee):'Доставка бесплатно')+' · Бесплатно от '+money(zone.freeFrom);
}
function refreshLocation(){
  for(const btn of [cartAddress,byId('home-location')]){
    btn.disabled=!zones.length;
    btn.querySelector('span').textContent=building||'Указать адрес доставки';
  }
  sheet.hidden=false;
}

function selectBuilding(street,coords){
  const zone=zoneOf(coords);
  if(!zone) return;
  if(building!==street || deliveryGeo?.lat!==coords[0] || deliveryGeo?.lon!==coords[1]){
    details=null;
    byId('address').value=formatHandoff(street,{key:'flat',values:[]});
  }
  building=street;
  deliveryGeo={lat:coords[0],lon:coords[1]};
  deliveryZone=zone;
  resetHandoff();
}
function restoreBuilding(){
  try{
    const saved=JSON.parse(sessionStorage.getItem('deliveryBuilding')||'{}');
    const {street,coords,details:choice}=saved;
    if(typeof street!=='string'|| !street.trim() || street.length>150 || !Array.isArray(coords) ||
      coords.length!==2 || !coords.every(Number.isFinite) || Math.abs(coords[0])>90 || Math.abs(coords[1])>180 ||
      !zoneOf(coords))return;
    selectBuilding(street,coords);
    if(!choice || !Object.hasOwn(modes,choice.key) || !Array.isArray(choice.values) ||
      choice.values.length!==modes[choice.key][1].length || !choice.values.every(v=>typeof v==='string' && v.length<=48) ||
      typeof choice.note!=='string' || choice.note.length>300)return;
    const full=formatHandoff(street,choice);
    if(full.length>300)return;
    details=choice;
    resetHandoff();saveHandoff();
  }catch{}
}
const mapState=document.createElement('div');
mapState.id='map-state';
mapState.setAttribute('role','status');
byId('delivery-map').before(mapState);
let mapTimer;
function mapSlow(){
  if(addressMarkerRef) return;
  if(!mapState.querySelector('button'))trackAction('map_error','load');
  mapState.innerHTML='<span>Карта загружается дольше обычного</span><button type="button">Повторить</button><a href="tel:+79670359843">Позвонить</a>';
  mapState.querySelector('button').onclick=()=>{
    if(ymapsLoading && typeof ymaps==='undefined'){
      pendingScript?.remove();
      ymapsLoading=false;
    }
    waitForMap();
  };
}
function waitForMap(){
  clearTimeout(mapTimer);
  if(addressMarkerRef){restorePin();return}
  mapState.textContent='Загружаем карту…';
  mapTimer=setTimeout(mapSlow,8000);
  initDeliveryMap();
}
function restorePin(){
  clearTimeout(mapTimer);
  mapState.hidden=true;
  if(!byId('address-modal').classList.contains('open'))return;
  if(streetInput.value!==building){
    clearTimeout(streetTimer);
    moveMapToTypedAddress();
    return;
  }
  const point=deliveryGeo?[deliveryGeo.lat,deliveryGeo.lon]:KITCHEN_COORDS;
  addressMarkerRef.geometry.setCoordinates(point);
  deliveryMap.setCenter(point,deliveryGeo?16:12);
  markerPicked=!!deliveryGeo;
  if(markerPicked)showZone(deliveryZone);
}
const confirmHouse=document.createElement('button');
confirmHouse.id='confirm-house';
confirmHouse.type='button';
confirmHouse.hidden=true;
byId('zone-info').before(confirmHouse);
function houseNumbers(value){
  return (value.toLowerCase().replace(/(\d)\s*(строение|стр\.?|с)\s*(?=\d)/g,'$1с')
    .replace(/(\d)\s*(корпус|корп\.?|к)\s*(?=\d)/g,'$1к')
    .match(/\d+[а-яa-z]?/g)||[]).join('-');
}
function cancelLookup(){
  confirmHouse.hidden=true;
  confirmHouse.onclick=null;
  clearTimeout(streetTimer);
  ++streetSeq;
  markerPicked=false;
  byId('addr-save').disabled=true;
  byId('zone-info').hidden=true;
  byId('zone-warning').hidden=true;
  streetHint('');
}

let pendingScript;
let ymapsLoading = false;
function loadYandexMaps(done) {
  if (typeof ymaps !== 'undefined') { done(); return; }
  if (ymapsLoading) return;
  ymapsLoading = true;
  const s = document.createElement('script');
  s.src = 'https://api-maps.yandex.ru/2.1/?apikey=' + GEOCODER_API_KEY + '&lang=ru_RU';
  pendingScript=s;
  s.onload = () => {
    if(pendingScript!==s)return;
    ymapsLoading=false;
    if(typeof ymaps==='undefined')mapSlow();
    else done();
  };
  s.onerror = () => { if(pendingScript!==s)return; ymapsLoading = false; mapSlow(); };
  document.head.appendChild(s);
}

function initDeliveryMap() {
  if (deliveryMap) return;
  if (typeof ymaps === 'undefined') { loadYandexMaps(initDeliveryMap); return; }
  ymaps.ready(() => {
    if(deliveryMap || !byId('address-modal').classList.contains('open'))return;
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
    restorePin();

    // Определяем адрес по точке напрямую через HTTP Геокодер (со своим отдельным ключом) —
    // это надёжнее встроенной ymaps.geocode(), которая требует специфичный тип ключа.
    // Пробуем оба варианта адреса геокодера на случай, если один из них не подходит для ключа.
    function tryGeocode(url) {
      return fetch(url)
        .then((res) => res.json())
        .then((data) => {
          const member = data?.response?.GeoObjectCollection?.featureMember?.[0];
          if (!member) throw new Error('empty result: ' + JSON.stringify(data));
          const geo=member.GeoObject;
          if(geo.metaDataProperty?.GeocoderMetaData?.kind && geo.metaDataProperty.GeocoderMetaData.kind!=='house')throw Error('house required');
          return geo.name;
        });
    }

    function updateAddressFromCoords(coords) {
      cancelLookup();
      streetInput.value='';
      streetHint('Уточняем адрес…');
      const seq = streetSeq;
      const [lat, lon] = coords; // Яндекс.Карты отдают координаты как [широта, долгота]
      const geocodeParam = `${lon},${lat}`;
      const urlOld = `https://geocode-maps.yandex.ru/1.x/?apikey=${GEOCODER_API_KEY}&geocode=${geocodeParam}&format=json&results=1`;
      const urlNew = `https://geocode-maps.yandex.ru/v1/?apikey=${GEOCODER_API_KEY}&geocode=${geocodeParam}&format=json&results=1`;

      tryGeocode(urlOld)
        .catch(() => tryGeocode(urlNew))
        .then((address) => {
          if(seq!==streetSeq)return;
          if(!address)throw Error('empty');
          streetInput.value=address;
          markerPicked=true;
          streetHint('Проверьте улицу и номер дома.', 'ok');
          showZone(zoneOf(coords));
        })
        .catch(()=>{
          if(seq===streetSeq)streetHint('Не удалось определить дом. Введите улицу и номер дома.', 'bad');
        });
    }

    addressMark.events.add('dragstart',cancelLookup);
    addressMark.events.add('dragend', () => {
      const coords = addressMark.geometry.getCoordinates();
      updateAddressFromCoords(coords);
    });
    deliveryMap.events.add('click', (e) => {
      const coords = e.get('coords');
      addressMark.geometry.setCoordinates(coords);
      updateAddressFromCoords(coords);
    });

    // Клик по кнопке геопозиции — переставляем метку на найденное место
    geoControl.events.add('locationchange', (e) => {
      const coords = e.get('position');
      addressMark.geometry.setCoordinates(coords);
      updateAddressFromCoords(coords);
      deliveryMap.setCenter(coords, 15);
    });
  });
}

// Подсказка под картой: в какой зоне выбранная точка и сколько стоит доставка
function showZone(zone) {
  const warning = document.getElementById('zone-warning');
  const info = document.getElementById('zone-info');
  warning.textContent = 'Пока сюда не доставляем. Работаем в радиусе 3 км от кухни у м. Нагорная.';
  if(!zone && warning.hidden)trackAction('zone_result','outside');
  warning.hidden = !!zone;
  document.getElementById('addr-save').disabled = !zone;
  info.hidden = !zone;
  if (zone) {
    info.textContent='Доставляем · '+zoneSummary(zone);
  }
}

function openAddressModal(e){
  if(!zones.length)return;
  resetHandoff();sheet.hidden=false;
  beginDialog('address',e?.currentTarget);
  sheet.querySelector('.handoff-error').textContent='';
  cancelLookup();
  streetInput.value=building;
  waitForMap();
  // Карта иногда рисуется криво, если контейнер был скрыт в момент инициализации —
  // на всякий случай пересчитываем размер после появления окна
  setTimeout(() => { if (deliveryMap) deliveryMap.container.fitToViewport(); }, 250);
  updateScrollLock();
}
function closeAddressModal(){
  if(!byId('address-modal').classList.contains('open'))return;
  cancelLookup();streetInput.value=building;clearTimeout(mapTimer);
  finishDialog('address');
}
/* Ввели адрес текстом — метка на карте сама переезжает на этот адрес */
let streetTimer = null;
let streetSeq = 0;
function streetHint(text, kind) {
  streetInput.parentElement.querySelector('.product-meta:not(#addr-hint):not(#zone-info)').hidden=!!text;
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
  const q = encodeURIComponent(/^Москва[ ,]/i.test(text) ? text : 'Москва, ' + text);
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
      return { address:m.GeoObject.name, coords: [lat, lon], precision: m.GeoObject.metaDataProperty?.GeocoderMetaData?.precision || '' };
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('geocode failed');
}
async function moveMapToTypedAddress() {
  const text = document.getElementById('addr-street').value.trim();
  if (text.length < 3) { streetHint(''); return; }
  if(!addressMarkerRef || !deliveryMap) return;
  const seq = ++streetSeq;
  streetHint('Ищем адрес на карте…');
  try {
    const r = await forwardGeocode(text);
    if (seq !== streetSeq) return; // человек уже ввёл что-то новое
    if (!r) { streetHint('Не нашли такой адрес. Отметьте точку на карте вручную.', 'bad'); return; }
    addressMarkerRef.geometry.setCoordinates(r.coords);
    deliveryMap.setCenter(r.coords, 17, { duration: 500 });
    if (['exact','number'].includes(r.precision)) {
      const zone=zoneOf(r.coords);
      const accept=()=>{
        if(seq!==streetSeq)return;
        if(r.address && r.address.length<=150)streetInput.value=r.address;
        markerPicked=true;
        confirmHouse.hidden=true;
        showZone(zone);
        streetHint('Проверьте дом на карте.', 'ok');
      };
      if(zone && r.address && (houseNumbers(text)!==houseNumbers(r.address) || r.precision==='number')){
        streetHint('Карта предложила другой вариант. Подтвердите дом или уточните адрес.', 'bad');
        confirmHouse.textContent='Выбрать: '+r.address;
        confirmHouse.hidden=false;
        confirmHouse.onclick=accept;
        byId('zone-info').hidden=false;
        byId('zone-info').textContent=zoneSummary(zone);
        return;
      }
      accept();
    } else {
      streetHint('Нашли улицу, но не точный дом. Добавьте номер дома или поставьте метку на карте.', 'bad');
    }
  } catch (e) {
    if (seq === streetSeq) streetHint('Не удалось найти адрес. Отметьте точку на карте вручную.', 'bad');
  }
}
streetInput.addEventListener('input',()=>{
  cancelLookup();
  streetTimer=setTimeout(moveMapToTypedAddress,550);
});

document.getElementById('address-close').addEventListener('click', closeAddressModal);
document.getElementById('address-overlay').addEventListener('click', closeAddressModal);

document.getElementById('addr-save').addEventListener('click', () => {
  const street=streetInput.value.trim();
  if(!street || street.length>150 || !markerPicked || !addressMarkerRef)return;
  const point=roundCoords(addressMarkerRef.geometry.getCoordinates());
  if(!zoneOf(point)){showZone(null);return}
  const choice={key:mode,values:Array.from(sheet.querySelectorAll('input'),i=>i.value.trim()),note:courierNote.value.trim()};
  const full=formatHandoff(street,choice);
  if(full.length>300){sheet.querySelector('.handoff-error').textContent='Сократите адрес на '+(full.length-300)+' симв.';return}
  selectBuilding(street,point);
  details=choice;resetHandoff();saveHandoff();
  closeAddressModal();
  renderCartWidgets();
  trackAction('zone_result',deliveryZone.id);
});

/* ================= ОФОРМЛЕНИЕ ЗАКАЗА ================= */
// Выбор адреса доступен до проверки имени и телефона.
byId('checkout-submit').addEventListener('click',event=>{
  if(!deliveryZone || cartTotal()<deliveryZone.minimum){
    event.preventDefault();
    if(!kitchenHours().open)return checkWorkingHours();
    if(!deliveryZone)openAddressModal(event);
    else if(picksAvailable)jumpToExtras();else closeCart();
  }
});
byId('checkout-form').addEventListener('invalid',e=>{
  if(byId('checkout-form').querySelector(':invalid')===e.target)trackAction('checkout_error','required');
},true);
document.getElementById('checkout-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errorEl = document.getElementById('form-error');
  errorEl.textContent = '';
  if(byId('address-modal').classList.contains('open') || byId('info-modal').classList.contains('open')) return;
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

  if (!document.getElementById('address').value.trim() || !deliveryGeo || !deliveryZone || zoneOf([deliveryGeo.lat,deliveryGeo.lon])!==deliveryZone) {
    openAddressModal({currentTarget:byId('checkout-submit')});
    return;
  }

  if(byId('address').value.length>300){
    sheet.scrollIntoView({block:'center'});trackAction('checkout_error','address');return;
  }
  const items = keys.map((key) => {
    const line = cart[key];
    const payload = { id: line.productId, qty: line.qty };
    if (line.type === 'variant') payload.variantId = line.variantId;
    if (line.type === 'combo') payload.comboSelections = line.comboSelections;
    return payload;
  });

  const courierComment = details?.note || '';
  const orderComment = document.getElementById('comment').value.trim();

  const customer = {
    name: document.getElementById('name').value.trim(),
    phone: document.getElementById('phone').value.trim(),
    address: document.getElementById('address').value.trim(),
    comment: [orderComment!==courierComment ? orderComment : '', courierComment ? 'Курьеру: ' + courierComment : ''].filter(Boolean).join(' / '),
  };

  if(customer.comment.length>600){
    trackAction('checkout_error','comment');
    errorEl.textContent='Сократите комментарии до 600 символов.';
    return;
  }
  if (e.currentTarget.dataset.sending) return;
  const form = e.currentTarget;
  const button = document.getElementById('checkout-submit');
  form.dataset.sending = '1';
  button.disabled = true;
  button.textContent='Готовим оплату…';
  function unlock() {
    delete form.dataset.sending;
    renderTotals();
  }
  window.addEventListener('pageshow', unlock, {once:true});
  try {
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items, customer, paymentMethod:paymentChoice, geo: deliveryGeo, cutleryCount, expectedTotal:cartTotal()+deliveryCost(), consentPd: document.getElementById('agree-pd').checked }),
    });
    const data = await res.json();

    syncKitchenClock(data.serverTime,data.openUntil);
    if (data.code === 'KITCHEN_CLOSED' || !kitchenHours().open) {
      unlock();
      checkWorkingHours();
      return;
    }
    if (!res.ok || !data.confirmationUrl || new URL(data.confirmationUrl).protocol !== 'https:') {
      unlock();
      trackAction('checkout_error','server');refreshProducts();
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
    trackAction('checkout_error','network');
    errorEl.textContent = 'Ошибка сети, попробуйте ещё раз';
  }
});

/* ================= Часы работы ================= */
const kitchenClock = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow', hour: '2-digit', hourCycle: 'h23',
});
let clockOffset = 0;
let hoursTimer;
let openUntil=0,checkingKitchen=false,lastHoursCheck=0,clockRevision=0;
function syncKitchenClock(serverTime,until){
  if(!Number.isFinite(serverTime))return;
  clockRevision++;
  clockOffset=serverTime-Date.now();
  if(Number.isFinite(until))openUntil=until;
  lastHoursCheck=Date.now();
  checkWorkingHours();
}
async function refreshKitchen(){
  if(checkingKitchen||document.hidden||Date.now()-lastHoursCheck<5000)return;
  checkingKitchen=true;
  const revision=clockRevision;
  try{
    const res=await fetch('/api/kitchen',{cache:'no-store',signal:AbortSignal.timeout(7000)});
    if(!res.ok)return;
    const state=await res.json();
    if(revision===clockRevision)syncKitchenClock(state.serverTime,state.openUntil);
  }catch{}finally{checkingKitchen=false}
}
setInterval(()=>{if(!kitchenHours().open||openUntil>Date.now()+clockOffset||document.body.classList.contains('cart-open'))refreshKitchen()},30000);
document.addEventListener('visibilitychange',refreshKitchen);
function kitchenHours(now = Date.now() + clockOffset) {
  const hour = Number(kitchenClock.format(now));
  if(now<openUntil){
    const end=new Date(openUntil).toLocaleTimeString('ru-RU',{timeZone:'Europe/Moscow',hour:'2-digit',minute:'2-digit'});
    const untilClose=(22-hour)*3600000-(now%3600000);
    if(hour<10&&openUntil-now>=(10-hour)*3600000-(now%3600000)||hour>=10&&hour<22&&openUntil-now<=untilClose)
      return {open:true,text:'Принимаем заказы до 22:00'};
    return {open:true,text:'Принимаем заказы до '+end};
  }
  if (hour < 10) return { open:false, text:'Откроемся сегодня в 10:00' };
  if (hour >= 22) return { open:false, text:'Откроемся завтра в 10:00' };
  return { open:true, text:'Принимаем заказы до 22:00' };
}
// Срок доставки и условия доступны до добавления первого блюда.

const deliveryBanner=byId('hours-banner');
deliveryBanner.className='delivery-panel';
deliveryBanner.innerHTML=`<button type="button" class="delivery-time" aria-controls="info-modal">
 <span><strong>Доставка ${deliveryDuration}</strong><span data-hours></span></span>
 <span class="terms-link">Условия доставки <span aria-hidden="true">›</span></span></button>`;
deliveryBanner.querySelector('button').onclick=openDeliveryInfo;
deliveryBanner.append(addressRow('home-location'));
document.querySelector('.delivery-quick')?.remove();
document.querySelector('.cat-intro .back')?.remove();
if(window.ONLY_CATEGORY)byId('category-nav-row').after(document.querySelector('.cat-intro'));
const gift=document.querySelector('.gift-hero');
if(gift&&!window.ONLY_CATEGORY){
  const link=document.createElement('a');
  link.href='/menu/akcii-i-nabory';link.className=gift.className;
  link.setAttribute('aria-label','Чуду в подарок. Перейти к наборам');
  link.append(...gift.childNodes);gift.replaceWith(link);
  link.onclick=e=>{
    const target=document.querySelector('[data-id="set-assorti-4"]')||document.querySelector('.menu-section');
    if(target && !e.ctrlKey && !e.metaKey){e.preventDefault();target.scrollIntoView({block:'start'})}
  };
}

const mobileBar=document.createElement('div');
mobileBar.id='order-dock';
const floatingCart=byId('cart-fab');
floatingCart.before(mobileBar);
mobileBar.append(floatingCart);
const chatAction=()=>{
  const btn=byId('dbchat-btn');
  if(btn)btn.title='Чат с оператором';
};
window.addEventListener('load',chatAction);
function jumpToExtras(){
  const target=byId('cart-upsell'),scroll=document.querySelector('.cart-scroll');
  const first=target.querySelector('button');
  first?.focus({preventScroll:true});
  scroll.scrollTop+=target.getBoundingClientRect().top-scroll.getBoundingClientRect().top-10;
}

function sortProducts(list){
  const featured=['set-meat-2','combo-chudu-two','set-assorti-4','combo-chudu-big','set-meat-6'];
  const rank=p=>{const i=featured.indexOf(p.id);return i<0?featured.length:i};
  return list.filter(p=>!p.stop).sort((a,b)=>sectionRank(a)-sectionRank(b)||rank(a)-rank(b));
}
let refreshing=false;
async function refreshProducts(){
  if(!cartRestored||refreshing||byId('checkout-form').dataset.sending)return;
  refreshing=true;
  try{
    const res=await fetch('/api/products',{cache:'no-store'});
    if(!res.ok)return;
    const updated=sortProducts(await res.json());lastMenuFetch=Date.now();
    if(JSON.stringify(updated)===JSON.stringify(products)||byId('checkout-form').dataset.sending)return;
    const notices=[];
    for(const [key,line] of Object.entries(cart)){
      const p=updated.find(p=>p.id===line.productId);
      const price=line.type==='variant'?p?.variants?.find(v=>v.id===line.variantId)?.price:p?.price;
      if(!Number.isFinite(price)||price<=0){
        notices.push(line.name+' больше нет в продаже');delete cart[key];
      }else if(line.price!==price){
        line.price=price;notices.push('Цена изменилась: '+line.name);
      }
    }
    products=updated;
    if(byId('picker-modal').classList.contains('open'))closePicker();
    renderCategoryNav();renderMenu();renderCartWidgets();
    if(notices.length)byId('form-error').textContent=notices.join('. ');
  }catch{}finally{refreshing=false}
}
setInterval(()=>{if(!document.hidden && document.body.classList.contains('cart-open'))refreshProducts()},60000);
window.addEventListener('pageshow',e=>{
  if(!e.persisted)return;
  try{
    if(!localStorage.getItem(CART_KEY)){cart={};cutleryCount=0;closeCart()}
    else cart={};
    restoreCart();restoreBuilding();renderCartWidgets();
  }catch{}
  refreshProducts();
});

byId('mobile-menu-drawer').inert=true;
byId('cart-drawer').inert=true;
byId('address-close').setAttribute('aria-label','Закрыть');
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||byId('legal-modal').classList.contains('open'))return;
  if(byId('mobile-menu-drawer').classList.contains('open'))closeMobileMenu();
  else if(byId('picker-modal').classList.contains('open'))closePicker();
  else if(document.body.classList.contains('cart-open'))closeCart();
},true);

function checkWorkingHours() {
  const now = Date.now() + clockOffset;
  const banner = deliveryBanner;
  banner.querySelector('[data-hours]').textContent = kitchenHours(now).text;
  banner.hidden = false;
  renderTotals();
  clearTimeout(hoursTimer);
  hoursTimer = setTimeout(checkWorkingHours, Math.min(60000 - (now % 60000),openUntil>now?openUntil-now:60000));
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
async function startCatalog(){
  try{await loadProducts()}
  catch{
    const target=byId('menu-sections');
    const retry=document.createElement('button');
    retry.type='button';retry.className='checkout-btn';
    retry.textContent='Не загрузилось меню. Повторить';
    retry.onclick=()=>{
      retry.disabled=true;retry.textContent='Загружаем меню…';
      if(!zones.length)loadDeliveryConfig();
      startCatalog();
    };
    target.replaceChildren(retry);
  }
}
startCatalog();
window.addEventListener('online',()=>{
  if(!zones.length)loadDeliveryConfig();
  if(!products.length && byId('menu-sections').querySelector('button.checkout-btn:enabled'))startCatalog();
});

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

