import { paths } from '../pages';
import { rules, available, modes } from '../engine/play';
import { native, carJamEntry } from '../platform';
import { cardArt, heroArt } from './art.js';
import './library.css';

// The launch IDs are the integration contract with shelf.js; do not recreate these nodes.
const catalog = {
  ...Object.fromEntries(Object.keys(rules).map(id=>[id,[id,'Strategy','2 players',[2],id==='edges'?'gold':'teal']])),
  'green-light': ['solo', 'Puzzles', 'Solo', [1], 'olive'],
  triplet: ['local', 'Strategy', '2 players', [2], 'rust'],
  'tide-vault': ['duel', 'Strategy', '2 players', [2], 'teal', 'Hidden moves'],
  race: ['race', 'Tabletop', '2–4 players', [2, 3, 4], 'gold'],
  dice: ['dice', 'Tabletop', '2–4 players', [2, 3, 4], 'rust'],
  sonar: ['sonar', 'Puzzles', 'Solo', [1], 'teal'],
  trail: ['trail', 'Puzzles', 'Solo', [1], 'olive'],
  words: ['words', 'Word & number', 'Solo', [1], 'gold'],
  digits: ['digits', 'Word & number', 'Solo', [1], 'plum'],
  draft: ['draft', 'Tabletop', 'Solo', [1], 'rust'],
  veil: ['veil', 'Strategy', '2 players', [2], 'plum', 'Local only'],
  orbit: ['orbit', 'Puzzles', 'Solo', [1], 'teal'],
  salvo: ['salvo', 'Strategy', '2 players', [2], 'rust', 'v2 encrypted'],
  'car-jam': ['a', 'Puzzles', 'Solo', [1], 'gold', 'Puzzle studio'],
};

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function decorateCard(card, key, details, number) {
  const [action, category, players, seats, palette, extra] = details;
  card.dataset.game ||= key;
  card.dataset.palette = palette;
  card.classList.add('library-card');
  const title = card.querySelector('h2, h3');
  const label = title?.textContent.trim() || key;
  const headingId = `library-title-${key}`;
  if (title && !title.id) title.id = headingId;
  if (title) card.setAttribute('aria-labelledby', title.id);
  const cover = element('div', 'library-cover');
  const motif = element('div', 'library-motif');
  motif.innerHTML = cardArt(key);
  cover.append(motif, element('span', 'library-index', String(number).padStart(2, '0')));
  cover.lastElementChild.setAttribute('aria-hidden', 'true');
  const meta = element('div', 'library-meta');
  meta.append(element('span', 'library-category', category), element('span', 'library-players', players));
  if (extra) meta.append(element('span', 'library-extra', extra));
  card.prepend(cover, meta);
  const primary = card.querySelector(action === 'a' ? action : `#${action}`);
  primary?.classList.add('library-launch');
  if (primary?.parentElement !== card) primary?.parentElement.classList.add('library-actions');
  const id=({'car-jam':'car','green-light':'solo','tide-vault':'duel'})[key]||key;
  if(title && location.protocol!=='file:'){
    const a=element('a','game-url',label);a.href=id==='car'?carJamEntry():'/'+paths[id]+'/';title.replaceChildren(a);
  }
  return { card, action, key, label, category, seats, searchText: card.textContent.toLowerCase()+(id==='dice'?' yahtzee':'') };
}

function readPrefs() {
  const fresh = { mode:'all', q: '', category: '', players: '', favoritesOnly: false, favorites: [] };
  try {
    const saved = JSON.parse(localStorage.getItem('ogs:library:v1') || 'null');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return fresh;
    return {
      mode: typeof saved.mode==='string' && Object.hasOwn(modes,saved.mode)?saved.mode:'all',
      q: typeof saved.q === 'string' ? saved.q.slice(0, 150) : '',
      category: typeof saved.category === 'string' ? saved.category : '',
      players: ['1', '2', '3', '4'].includes(saved.players) ? saved.players : '',
      favoritesOnly: saved.favoritesOnly === true,
      favorites: Array.isArray(saved.favorites)
        ? saved.favorites.filter(id => typeof id === 'string').slice(0, 32) : [],
    };
  } catch { return fresh; }
}
function savePrefs(prefs) {
  try { localStorage.setItem('ogs:library:v1', JSON.stringify(prefs)); } catch {}
}

function addStar(entry, prefs, onFavoritesChange) {
  const { card, key, label } = entry;
  const star = element('button', 'library-star');
  star.type = 'button';
  star.textContent = '☆';
  const sync = () => {
    const on = prefs.favorites.includes(key);
    star.setAttribute('aria-pressed', String(on));
    star.setAttribute('aria-label', `Favorite ${label}`);
    star.textContent = on ? '★' : '☆';
  };
  star.addEventListener('click', () => {
    prefs.favorites = prefs.favorites.includes(key)
      ? prefs.favorites.filter(id => id !== key) : [...prefs.favorites, key];
    savePrefs(prefs);
    sync();
    onFavoritesChange();
    if (card.hidden) document.querySelector('.library-favorites')?.focus();
  });
  sync();
  card.prepend(star);
}

function addFilters(library, shelf, cards, prefs) {
  const tools = element('section', 'library-tools');
  tools.setAttribute('aria-labelledby', 'library-browse');
  tools.innerHTML = `<div class="library-tools-head"><h2 id="library-browse">Browse games</h2><button type="button" class="library-favorites" aria-pressed="false" aria-label="Favorites only">★ Favorites only</button></div>
    <div class="play-types" role="group" aria-label="Play type">${Object.entries(modes).map(([id,label])=>`<button type="button" data-mode="${id}">${label}</button>`).join('')}</div>
    <div class="library-filters">
      <div class="library-field library-search"><label for="library-search">Search games</label><input id="library-search" type="search" placeholder="Titles, clues, or modes" maxlength="150" autocomplete="off"></div>
      <div class="library-field"><label for="library-category">Category</label><select id="library-category"><option value="">All categories</option></select></div>
      <div class="library-field"><label for="library-players">Player count</label><select id="library-players"><option value="">Any count</option><option value="1">Solo</option><option value="2">2 players</option><option value="3">3 players</option><option value="4">4 players</option></select></div>
    </div>
    <div class="library-results"><p role="status" aria-label="Library results" aria-atomic="true"></p><button type="button" class="library-reset">Clear filters</button></div>`;
  const [category, players] = tools.querySelectorAll('select');
  const search = tools.querySelector('input');
  const results = tools.querySelector('[role=status]');
  const reset = tools.querySelector('.library-reset');
  const favToggle = tools.querySelector('.library-favorites');
  search.value = prefs.q;
  players.value = prefs.players;
  for (const value of new Set(cards.map(card => card.category))) category.add(new Option(value, value));
  if (prefs.category && [...category.options].some(o => o.value === prefs.category)) category.value = prefs.category;
  const empty = element('div', 'library-empty');
  const emptyTitle = element('p', 'library-empty-title', 'No favorites yet.');
  empty.append(emptyTitle, element('p', null, 'Try another search or clear your filters to see every game.'));
  const rail=element('aside','library-rail');rail.append(tools);library.insertBefore(rail,shelf);
  shelf.after(empty);

  function persist() {
    prefs.q = search.value;
    prefs.category = category.value;
    prefs.players = players.value;
    savePrefs(prefs);
  }
  function update() {
    const query = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    for(const btn of tools.querySelectorAll('[data-mode]'))btn.setAttribute('aria-pressed',String(btn.dataset.mode===prefs.mode));
    const seatCount = prefs.mode === 'live' ? '2' : players.value;
    let count = 0;
    for (const entry of cards) {
      const match = (!category.value || category.value === entry.category)
        && available(entry.action,prefs.mode,Number(players.value),native)
        && (!prefs.favoritesOnly || prefs.favorites.includes(entry.key))
        && query.every(term => entry.searchText.includes(term));
      entry.card.hidden = !match;
      const select = entry.card.querySelector('select');
      if (select) {
        if (entry.seats.includes(Number(seatCount))) {
          if (!select.disabled) entry.freeSeatCount = select.value;
          select.value = seatCount;
          select.disabled = true;
        } else if (select.disabled) {
          select.value = entry.freeSeatCount;
          select.disabled = false;
        }
        select.onchange();
      }
      for(const b of entry.card.querySelectorAll('.row button')){
        const mode=/live$/i.test(b.id)?'live':/mail$/i.test(b.id)?'mail':'local';
        b.classList.toggle('preferred',mode===prefs.mode);
      }
      if (match) count++;
    }
    const summary = `${count} ${count === 1 ? 'game' : 'games'}`;
    if (results.textContent !== summary) results.textContent = summary;
    emptyTitle.textContent = prefs.favoritesOnly && prefs.favorites.length === 0
      ? 'No favorites yet.' : 'No games match your filters.';
    favToggle.setAttribute('aria-pressed', String(prefs.favoritesOnly));
    empty.hidden = count > 0;
    shelf.hidden = count === 0;
  }
  for(const btn of tools.querySelectorAll('[data-mode]'))btn.onclick=()=>{prefs.mode=btn.dataset.mode;persist();update()};
  search.addEventListener('input', () => { persist(); update(); });
  category.addEventListener('change', () => { persist(); update(); });
  players.addEventListener('change', () => { persist(); update(); });
  favToggle.addEventListener('click', () => {
    prefs.favoritesOnly = !prefs.favoritesOnly;
    savePrefs(prefs);
    update();
  });
  reset.addEventListener('click', () => {
    search.value = category.value = players.value = '';
    prefs.mode='all';prefs.favoritesOnly = false;
    persist();
    update();
    search.focus();
  });
  update();
  return update;
}

export function renderLibrary() {
  const view = document.getElementById('view');
  const shelf = view?.querySelector(':scope > .shelf');
  if (!shelf) return;

  const library = element('div', 'game-library');
  const hero = element('div', 'library-hero');
  const intro = element('div', 'library-intro');
  const heading = view.querySelector(':scope > h1') || element('h1');
  const description = view.querySelector(':scope > p') || element('p');
  const illustration = element('div', 'library-hero-art');
  const car = view.querySelector(':scope > article.car');
  heading.textContent = 'Game Library';
  description.textContent = 'Solve a puzzle on your own or bring a friend to the table. Pick a game and start playing.';
  intro.append(element('p', 'library-eyebrow', 'Open Game Shelf  /  The collection'), heading, description);
  illustration.innerHTML = heroArt();
  hero.append(intro, illustration);
  view.insertBefore(library, shelf);
  library.append(hero, shelf);
  if (car) shelf.append(car);

  const cards = [...shelf.querySelectorAll(':scope > article')].flatMap((card, i) => {
    const key = Object.keys(catalog).find(key => card.dataset.game === key
      || (key === 'car-jam' ? card === car : card.querySelector(`#${catalog[key][0]}`)));
    return key ? [decorateCard(card, key, catalog[key], i + 1)] : [];
  });
  const prefs = readPrefs();
  const refresh = addFilters(library, shelf, cards, prefs);
  for (const entry of cards) addStar(entry, prefs, refresh);
}
