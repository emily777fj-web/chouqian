import { SIGN_SOURCE, SIGN_BANK, PLAIN_SIGNS, STORY_NOTES, QUESTION_MAX, QUESTION_CATEGORIES } from './data.js';

const ASSETS={bamboo:'./assets/bamboo.webp',stick:'./assets/stick.webp'};
const LOTUS_FIGURE = './assets/lotus-figure.webp';
const RITE_MEDIA = {"wash": "./assets/wash.mp4", "purify": "./assets/purify.mp4", "temple": "./assets/temple.mp4"};
const TEMPLE_POSTER = "./assets/temple-poster.webp";
const SIGN_VERSION = 'iowi/guanyin@' + SIGN_SOURCE.commit.slice(0, 12);
const TEMPLE_SETTLED_POSTER = "./assets/temple-settled.webp";
const TEMPLE_BREATH_POSTER = "./assets/temple-breath.webp";
const SIGN_INDEX = new Map(SIGN_BANK.map(lot => [lot.id, lot]));
const KEY = 'guanyin-ritual-records-v2';
const LEGACY_KEY = 'guanyin-final-records-v1';
const PREF = 'guanyin-final-preferences-v1';
const LOCK = 'guanyin-seal-and-save';
const SHAKE_TIME = 3000;
const LOTUS_OPEN_TIME = 14500;
const LOTUS_BREATH_TIME = 3800;
const LOTUS_WAIT_BREATH_TIME = 5600;
const CONTEMPLATION_TIME = LOTUS_OPEN_TIME + LOTUS_BREATH_TIME;
const STICK_FALL_TIME = 640;
const CONTEMPLATION_LINES = ['合掌默祷', '默念所求'];
const WASH_HOLD = 5.4;
const BREATH_CUES = [[0.7, '吸气', 1], [2.9, '停顿', 1], [3.8, '呼气', 1], [6.8, '吸气', 2], [9.3, '停顿', 2], [10.3, '呼气', 2], [13.3, '吸气', 3], [15.8, '停顿', 3], [16.8, '呼气', 3], [19.9, '净心已毕', 4]];
const app = document.querySelector('#app');
const toast = document.querySelector('#toast');
const aiEnabled = document.querySelector('meta[name="guanyin-ai"]').content === 'on' && /^https?:$/.test(location.protocol);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const dateFormatter = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' });
const icons = {
  back: '<path d="m14.5 5-7 7 7 7"/>',
  next: '<path d="m9.5 5 7 7-7 7"/>',
  more: '<circle cx="5" cy="12" r="1.25"/><circle cx="12" cy="12" r="1.25"/><circle cx="19" cy="12" r="1.25"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  book: '<path d="M5.5 4.5h12.8v15H6.5a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2Zm0 12.1h12.8M8.1 5v11.5m3-7h4"/>',
  settings: '<path d="M4 7h16M4 12h16M4 17h16"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="9" cy="17" r="2"/>'
};
const icon = name => `<svg viewBox="0 0 24 24" class="icon icon-${name}" aria-hidden="true">${icons[name]}</svg>`;
const escapeText = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dayKey = () => dateFormatter.format(new Date());
const fullDate = day => day.replace(/^(.+)-(\d+)-(\d+)$/, (_, y, m, d) => `${y}年${Number(m)}月${Number(d)}日`);
const idFor = () => globalThis.crypto?.randomUUID?.() ?? `lot-${Date.now()}-${Math.random()}`;

function readStore(key, fallback = null) {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
}

function writeStore(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function normalizeRecords(data) {
  const result = Object.create(null);
  for (const value of Object.values(data ?? {})) {
    const lot = SIGN_INDEX.get(Number(value?.signId));
    if (!lot || !value.revealed || !/^\d{4}-\d{2}-\d{2}$/.test(value.day) || typeof value.id !== 'string') continue;
    if (value.sourceCommit !== SIGN_SOURCE.commit && value.version !== SIGN_VERSION) continue;
    result[value.id] = makeRecord(lot.id, value.day, {
      id: value.id, generatedAt: value.generatedAt,
      opened: value.opened ?? true, hidden: Boolean(value.hidden),
      theme: value.theme, question: cleanQuestion(value.question), category: value.category,
      note: String(value.note ?? '').slice(0, 200),
      aiAnswer: validAIAnswer(lot.id, value.aiAnswer) ? value.aiAnswer : undefined
    });
  }
  return result;
}

function makeRecord(signId, day, previous = {}) {
  return {
    id: previous.id ?? idFor(), day, signId, title: SIGN_INDEX.get(signId).story,
    version: SIGN_VERSION, sourceCommit: SIGN_SOURCE.commit,
    generatedAt: previous.generatedAt ?? new Date().toISOString(),
    revealed: true, opened: previous.opened ?? false, hidden: previous.hidden ?? false,
    note: previous.note ?? '', question: previous.question ?? '', theme: previous.theme ?? '今日',
    category: QUESTION_CATEGORIES.has(previous.category) ? previous.category : '',
    ...(previous.question && previous.aiAnswer ? { aiAnswer: previous.aiAnswer } : {})
  };
}

function loadRecords() {
  return normalizeRecords(readStore(KEY) ?? readStore(LEGACY_KEY) ?? readStore('guanyin-prototype-v1-records', {}));
}

function randomLot() {
  const upper = Math.floor(0x100000000 / SIGN_BANK.length) * SIGN_BANK.length;
  let n;
  do {
    n = globalThis.crypto?.getRandomValues ? crypto.getRandomValues(new Uint32Array(1))[0] : Math.floor(Math.random() * 0x100000000);
  } while (n >= upper);
  return SIGN_BANK[n % SIGN_BANK.length].id;
}

let records = loadRecords();
let pending = false;
const recordedPrefs = readStore(PREF) ?? readStore('guanyin-prototype-v1-prefs', {});
const prefs = {
  sound: Boolean(recordedPrefs.sound), vibration: recordedPrefs.vibration !== false,
  simple: Boolean(recordedPrefs.simple), noticeSeen: Boolean(recordedPrefs.noticeSeen)
};
let currentPage = 'home';
let activeRecord = null;
let origin = 'stage';
let month = dayKey().slice(0, 7);
const aiReadings = new Map();
let ritual = null;
let contemplation = null;
let rite = null;
let intention = { finished: false, category: '', question: '' };
let toastTimer;
let audio;
let motionPermission = typeof globalThis.DeviceMotionEvent?.requestPermission === 'function' ? 'ask' : 'auto';

function refreshRecords() {
  if (!pending) records = loadRecords();
}

function persistRecords() {
  pending = !writeStore(KEY, records);
  return !pending;
}

async function editRecords(edit) {
  const update = () => {
    refreshRecords();
    return edit();
  };
  if (navigator.locks?.request) {
    try { return await navigator.locks.request(LOCK, update); }
    catch { return update(); }
  }
  return update();
}

function updateActive(patch) {
  const entry = activeRecord;
  if (!entry) return Promise.resolve(false);
  return editRecords(() => {
    const latest = records[entry.id];
    if (!latest) {
      activeRecord = null;
      return false;
    }
    Object.assign(latest, patch);
    activeRecord = latest;
    return persistRecords();
  });
}

function notify(message) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.hidden = false;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3000);
}

function reduced() {
  return prefs.simple || reduceMotion.matches;
}

function button(label, action, className = 'primary') {
  return `<button type="button" class="${className}" data-action="${action}">${escapeText(label)}</button>`;
}

const lotusMark = `<svg class="lotus-mark" viewBox="0 0 96 65" fill="none" aria-hidden="true">
  <path d="M48 56C31 45 31 27 48 7C65 27 65 45 48 56Z"/>
  <path d="M48 56C24 56 12 41 11 24C24 25 34 32 38 41M48 56C72 56 84 41 85 24C72 25 62 32 58 41"/>
  <path d="M24 46C19 43 11 41 5 42C13 55 29 61 48 56C67 61 83 55 91 42C85 41 77 43 72 46"/>
</svg>`;

function lotusAction(label, action) {
  return `<button type="button" class="lotus-gate ritual-lotus" data-action="${action}">${lotusMark}<span>${escapeText(label)}</span></button>`;
}

function cleanQuestion(value) {
  return String(value ?? '').trim().slice(0, QUESTION_MAX);
}

function nav(back, title = '') {
  return `<header class="app-navbar">
    <button type="button" class="icon-button nav-back" data-go="${back}" aria-label="返回">${icon('back')}</button>
    ${title ? `<span class="nav-title">${escapeText(title)}</span>` : ''}
  </header>`;
}

const RITUAL_FLOW = [
  ['wash', '净手'],
  ['incense', '敬香'],
  ['breathing', '静心'],
  ['contemplation', '禀告'],
  ['shake', '摇签'],
  ['read', '读签']
];

function ritualProgress(active) {
  const current = RITUAL_FLOW.findIndex(([key]) => key === active);
  return `<ol class="ritual-flow" aria-label="求签进度">
    ${RITUAL_FLOW.map(([, label], index) => `<li class="ritual-flow-step${index < current ? ' is-past' : ''}"${index === current ? ' aria-current="step"' : ''}>
      <span class="ritual-flow-label">${label}</span>
    </li>`).join('')}
  </ol>`;
}


function paper(title, back, content, footer = '', className = '', flowStep = '') {
  return `<section class="app-screen paper entering ${className}${flowStep ? ' has-ritual-flow' : ''}" aria-label="${escapeText(title)}">
    ${nav(back, title)}${flowStep ? ritualProgress(flowStep) : ''}<div class="paper-scroll"><div class="paper-content">${content}</div></div>
    ${footer ? `<footer class="scroll-footer">${footer}</footer>` : ''}
  </section>`;
}

function homePage() {
  return `<section class="app-screen home entering" aria-labelledby="home-title">
    <div class="home-photo" role="img" aria-label="宣纸上的观音菩萨工笔坐像"></div>
    <header class="app-navbar home-nav">
      <button type="button" class="icon-button menu-trigger" data-action="menu" aria-label="更多" aria-haspopup="dialog">${icon('more')}</button>
    </header>
    <div class="home-art"><div class="home-calligraphy">
      <h1 id="home-title">莲下问签</h1>
      <p class="home-inscription" aria-label="若有一事想问，先静一静。"><span aria-hidden="true">若有一事想问</span><span aria-hidden="true">先静一静</span></p>
    </div></div>
    <footer class="home-bottom"><button type="button" class="lotus-gate" data-action="enter">${lotusMark}<span>求签</span></button></footer>
    <dialog class="menu-sheet" aria-label="更多">
      <div class="sheet-top"><button type="button" class="icon-button" data-action="close-menu" aria-label="关闭">${icon('close')}</button></div>
      <button type="button" class="menu-row" data-go="journal">${icon('book')}<span>签册</span>${icon('next')}</button>
      <button type="button" class="menu-row" data-go="settings">${icon('settings')}<span>偏好设置</span>${icon('next')}</button>
    </dialog>
    <dialog class="menu-sheet notice-sheet" aria-labelledby="notice-title">
      <div class="sheet-top"><button type="button" class="icon-button" data-action="close-menu" aria-label="关闭">${icon('close')}</button></div>
      <h2 id="notice-title">求签须知</h2>
      <ul class="notice-list">
        <li><strong>一事一求</strong><span>每次只问一件事，所求可默念，也可写下。</span></li>
        <li><strong>入殿准备</strong><span>净手、敬香后随莲光静心，再禀告所求。</span></li>
        <li><strong>摇签读签</strong><span>落签后展开签文，即可读签诗和白话解签。</span></li>
      </ul>
      <p class="notice-foot">签文仅供传统文化体验参考</p>
      <div class="notice-actions">${lotusAction('入殿净手', 'notice-ok')}</div>
    </dialog>
  </section>`;
}

function contemplationPage() {
  const categories = [...QUESTION_CATEGORIES].map(([value, label]) => `<label>
    <input class="sr-only" type="radio" name="category" value="${value}" aria-label="${label}" required>
    <span>${value === 'children' ? '求子' : label}</span>
  </label>`).join('');
  return `<section class="app-screen contemplation" aria-labelledby="contemplation-title">
    ${nav('home')}
    <h1 id="contemplation-title" class="sr-only">默祷问事</h1>
    <div class="contemplation-body">
      <div class="contemplation-visual">
        <canvas class="petal" aria-hidden="true"></canvas>
        <div class="contemplation-figure" aria-hidden="true">
          <img src="${LOTUS_FIGURE}" alt="" draggable="false">
        </div>
      </div>
      <div class="contemplation-note">
        <p class="contemplation-line" aria-live="polite">${CONTEMPLATION_LINES[0]}</p>
        <div class="contemplation-actions" hidden>
          <button type="button" class="intention-gate" data-action="edit-intention" aria-haspopup="dialog">我的所求</button>
        </div>
      </div>
    </div>
    <dialog class="menu-sheet intention-sheet" aria-labelledby="intention-title">
      <button type="button" class="icon-button intention-close" data-action="close-menu" aria-label="关闭">${icon('close')}</button>
      <h2 id="intention-title" tabindex="-1" autofocus>所求之事</h2>
      <form class="intention-form">
        <fieldset class="intention-categories">
          <legend>择一类</legend>
          <div class="intention-options">${categories}</div>
        </fieldset>
        <label class="sr-only" for="ritual-question">所求之事</label>
        <textarea class="ritual-question" id="ritual-question" name="question" placeholder="写下一件想问的事" maxlength="${QUESTION_MAX}" rows="4" required></textarea>
        <div class="intention-actions">
          <button type="submit" class="intention-submit"><span>取签筒</span>${icon('next')}</button>
        </div>
      </form>
    </dialog>
  </section>`;
}

function ritualPage() {
  return `<section class="app-screen ritual entering" data-phase="rest">
    ${nav(activeRecord ? 'home' : 'contemplation')}
    <div class="ritual-body">
      <div class="ritual-heading"><h1 id="ritual-title" tabindex="-1" aria-live="polite">拿起签筒</h1></div>
      <div class="ritual-visual">
        <div class="table-surface" aria-hidden="true"></div>
        <div class="bamboo-shadow" aria-hidden="true"></div>
        <button type="button" class="bamboo-target" data-action="cup" aria-label="拿起签筒" aria-describedby="ritual-guide">
          <img class="bamboo-object" src="${ASSETS.bamboo}" alt="" draggable="false">
        </button>
        <div class="drawn-stick" aria-hidden="true" hidden>
          <img src="${ASSETS.stick}" alt="" draggable="false">
          <span class="stick-inscription"></span>
        </div>
      </div>
      <div class="ritual-note">
        <div class="ritual-progress" role="progressbar" aria-label="摇签进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" hidden>
          <span><i></i></span><span><i></i></span><span><i></i></span>
        </div>
        <p id="ritual-guide">轻点签筒，把它拿起来。</p>
        <div class="ritual-tools" hidden></div>
        <button type="button" class="primary lot-ticket" data-action="expand" hidden></button>
      </div>
    </div>
  </section>`;
}

function signPage() {
  const lot = SIGN_INDEX.get(activeRecord.signId);
  const poem = signPoemLines(lot).map(line => `<p aria-label="${escapeText(line)}">${Array.from(line, glyph => `<span aria-hidden="true">${escapeText(glyph)}</span>`).join('')}</p>`).join('');
  return paper('签文', origin === 'journal' ? 'journal' : 'ritual', `
    <article class="sign-leaf" aria-labelledby="sign-ranking">
      <header class="sign-caption sign-ink">
        <span class="lot-number">${escapeText(lot.title)}</span>
        <h1 class="sign-class" id="sign-ranking"><span class="lot-grade">${escapeText(lot.luck_level)}</span><span class="lot-palace">${escapeText(lot.palace)}</span></h1>
      </header>
      <div class="sign-heading sign-ink">
        <div class="poem-columns" aria-label="签诗">${poem}</div>
      </div>
      <footer class="sign-colophon sign-ink">
        <div class="sign-impression" aria-hidden="true"></div>
        <p>典故 <span>${escapeText(lot.story)}</span></p>
      </footer>
    </article>
    ${signReading(lot)}`, '', 'sign-page sign-result', origin === 'journal' ? '' : 'read');
}

function signReading(lot) {
  const editorial = PLAIN_SIGNS[lot.id];
  const hasQuestion = Boolean(activeRecord.question.trim());
  const story = STORY_NOTES[lot.id];
  return `<div class="sign-reading reading-page">
    ${hasQuestion ? `${readingQuestion(activeRecord)}
      <div id="reading-interpretation">${readingInterpretation(activeRecord, editorial)}</div>` : ''}
    <section class="reading-section sign-story">
      <h2>签文典故</h2>
      <p class="story-name">${escapeText(lot.story)}</p>
      ${story ? `<p class="story-body">${escapeText(story)}</p>` : ''}
    </section>
    ${aiEnabled && hasQuestion ? `<p class="sr-only" id="reading-ai-status" role="status">${readingAIStatus(activeRecord)}</p>` : ''}
  </div>`;
}

function signPoemLines(lot) {
  return lot.poem.trim().split(/\s+/u);
}

function localReadingQuote(lot, editorial) {
  const lines = signPoemLines(lot);
  const explanation = editorial.summary + editorial.plain;
  let quote = lines[0];
  let bestScore = -1;
  for (const line of lines) {
    const characters = Array.from(line.replace(/[^\p{Script=Han}]/gu, ''));
    let score = 0;
    characters.forEach((character, index) => {
      if (explanation.includes(character)) score += 1;
      if (index > 0 && explanation.includes(characters[index - 1] + character)) score += 4;
    });
    if (score > bestScore) {
      bestScore = score;
      quote = line;
    }
  }
  return quote;
}

function localReading(record, lot, editorial) {
  const { question, category } = record;
  if (lot.id === 24 && /^(?:请问[，, ]*)?今年(?:能|会|可以)?(?:不能|不会)?(?:脱单|找到对象|遇到合适的人)吗?[？?。]*$/.test(question)) {
    return {
      quote: '到头方见事如麻',
      plain: '你想知道今年有没有机会脱单。「事如麻」写的是越猜越理不清的局面。放到认识新的人这件事上，可以把注意力放在实际的来往：有没有机会见面、相处是否舒服、彼此是否愿意继续联系。签文里没有可以据此判断的时间点。',
      advice: [
        '这两周挑一次你本来就想参加的活动，给自己一个自然认识新人的机会。',
        '如果已经在接触某个人，可以提一次具体邀约，看看对方是否愿意赴约或另约时间。'
      ]
    };
  }

  const quote = localReadingQuote(lot, editorial);
  if (['health', 'children'].includes(category) ||
      /病情|就医|诊断|吃药|停药|手术|怀孕|自杀|自残|起诉|合同纠纷|杠杆|买股票|卖股票|重仓|炒币/.test(question)) {
    return {
      quote,
      plain: editorial.plain,
      advice: ['写下你已经知道的情况和最想确认的问题，再向能提供专业帮助的人核实。']
    };
  }

  const themes = {
    career: '事业', study: '事业', wealth: '今日', relationship: '关系',
    family: '生活', travel: '生活', lost: '生活'
  };
  const inferred = [
    ['事业', /工作|求职|面试|考研|考试|同事|升职|调岗|团队|跳槽|转行|创业|项目|客户|学习/],
    ['关系', /感情|脱单|约会|分手|复合|恋爱|朋友|家人|父母|伴侣|丈夫|妻子|沟通|争吵|吵架/],
    ['生活', /日常|旅行|搬家|照顾|生活|作息|习惯|家务|休息|出门|丢了/]
  ];
  const theme = themes[category] ?? inferred.find(([, pattern]) => pattern.test(question))?.[0] ?? '今日';
  const categoryLabel = QUESTION_CATEGORIES.get(category);
  const bridge = categoryLabel ? `放到你所问的${categoryLabel}上，可以先从「${editorial.summary}」这个角度来想。` : '';
  return { quote, plain: editorial.plain + bridge, advice: [editorial.themes[theme]] };
}

function readingQuestion(record) {
  const { question } = record;
  const category = QUESTION_CATEGORIES.get(record.category);
  const preview = Array.from(question.replace(/\s+/gu, ' ')).slice(0, 60).join('');
  const quotedQuestion = `<blockquote>${escapeText(question)}</blockquote>`;
  const hasLongQuestion = question.length > 56 || question.includes('\n');
  return `<section class="question-card">
    <header class="question-card-head">
      <h2>所求之事</h2>
      ${category ? `<span class="question-category">${category}</span>` : ''}
    </header>
    ${hasLongQuestion ? `<details class="question-disclosure">
      <summary>
        <span class="question-preview" aria-hidden="true">${escapeText(preview)}${question.length > preview.length ? '…' : ''}</span>
        <span class="question-toggle">
          <span class="question-closed-label">展开全文</span><span class="question-open-label">收起全文</span>
          <span class="disclosure-arrow">${icon('next')}</span>
        </span>
      </summary>
      ${quotedQuestion}
    </details>` : quotedQuestion}
  </section>`;
}

function sameReadingRecord(record, other) {
  return record?.id === other.id && record.signId === other.signId &&
    record.question === other.question && record.category === other.category;
}

function displayedAI(record) {
  const request = aiReadings.get(record.id);
  return request && sameReadingRecord(record, request.record) ? request : null;
}

function readingAIStatus(record) {
  if (record.aiAnswer) return '已生成签文解读和建议。';
  if (!aiEnabled) return '';
  if (displayedAI(record)?.error) return 'AI 解签暂未生成，可以重试。';
  return '正在结合所求与签文解读。';
}

function readingInterpretation(record, editorial) {
  const result = displayedAI(record);
  const answer = record.aiAnswer;
  const loading = aiEnabled && !answer && !result?.error;
  const heading = '<h2 tabindex="-1">白话解签</h2>';
  if (loading) {
    return `<section class="reading-section plain-reading" aria-busy="true">
      ${heading}
      <div class="reading-progress"><p class="reading-pending">正在结合所求与签文解读…</p></div>
    </section>`;
  }

  const reading = answer ?? localReading(record, SIGN_INDEX.get(record.signId), editorial);
  return `<section class="reading-section plain-reading">
    <div class="plain-reading-heading">
      ${heading}<span class="reading-source">${answer ? 'AI 解签' : '离线简读'}</span>
    </div>
    ${aiEnabled && result?.error && !answer ? `<div class="reading-retry">
      <p class="reading-source">${readingAIStatus(record)}</p>
      ${button('重试 AI 解签', 'ask-ai', 'text-link reading-retry-button')}
    </div>` : ''}
    <figure class="reading-anchor">
      <figcaption>签文点题</figcaption>
      <blockquote>${escapeText(reading.quote)}</blockquote>
    </figure>
    ${reading.plain.split(/\n+/u).map(paragraph => paragraph.trim()).filter(Boolean)
      .map(paragraph => `<p class="personal-reading">${escapeText(paragraph)}</p>`).join('')}
  </section>
  <section class="reading-section practical-advice">
    <h2>可以考虑的做法</h2>
    ${reading.advice.length === 1 ? `<p>${escapeText(reading.advice[0])}</p>`
      : `<ol class="advice-steps">${reading.advice.map(item => `<li>${escapeText(item)}</li>`).join('')}</ol>`}
  </section>`;
}

function refreshReadingInterpretation(record) {
  const region = app.querySelector('#reading-interpretation');
  if (!region) return;
  const restoreFocus = region.contains(document.activeElement);
  region.innerHTML = readingInterpretation(record, PLAIN_SIGNS[record.signId]);
  const status = app.querySelector('#reading-ai-status');
  if (status) status.textContent = readingAIStatus(record);
  if (restoreFocus) (region.querySelector('[data-action="ask-ai"]') ?? region.querySelector('h2'))?.focus({ preventScroll: true });
}

function validAIAnswer(signId, answer) {
  const lot = SIGN_INDEX.get(signId);
  return Boolean(lot && signPoemLines(lot).includes(answer?.quote) &&
    typeof answer.plain === 'string' && answer.plain.trim() && answer.plain.trim().length <= 650 &&
    Array.isArray(answer.advice) && answer.advice.length >= 1 && answer.advice.length <= 4 &&
    answer.advice.every(item => typeof item === 'string' && item.trim() && item.trim().length <= 220));
}

async function fetchAIReading(record, controller) {
  const timer = setTimeout(() => controller.abort(), 50000);
  try {
    const response = await fetch('/api/reading', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ signId: record.signId, question: record.question, category: record.category }),
      signal: controller.signal
    });
    if (!response.ok) throw new Error('Model unavailable');
    const answer = await response.json();
    if (!validAIAnswer(record.signId, answer)) throw new Error('Invalid reading');
    return { quote: answer.quote, plain: answer.plain.trim(), advice: answer.advice.map(item => item.trim()) };
  } finally {
    clearTimeout(timer);
  }
}

async function askAI(retry = false) {
  const record = activeRecord;
  if (!aiEnabled || !record?.question.trim() || record.aiAnswer) return;
  const prior = displayedAI(record);
  if (prior && (!retry || !prior.error)) return;

  const controller = new AbortController();
  const request = { record, controller, error: false };
  aiReadings.set(record.id, request);
  if (retry) refreshReadingInterpretation(record);

  const generate = async () => {
    if (controller.signal.aborted) return;
    refreshRecords();
    const saved = records[record.id];
    if (!sameReadingRecord(saved, record)) return;

    const answer = saved.aiAnswer ?? await fetchAIReading(record, controller);
    await editRecords(() => {
      const latest = records[record.id];
      if (controller.signal.aborted || !sameReadingRecord(latest, record)) return;
      if (!latest.aiAnswer) {
        latest.aiAnswer = answer;
        persistRecords();
      }
      if (sameReadingRecord(activeRecord, record)) activeRecord = latest;
    });
  };

  try {
    if (navigator.locks?.request) {
      await navigator.locks.request(`${LOCK}-ai-${record.id}`, { signal: controller.signal }, generate);
    } else {
      await generate();
    }
  } catch {
    request.error = true;
  } finally {
    if (aiReadings.get(record.id) === request) {
      if (!request.error) aiReadings.delete(record.id);
      if (currentPage === 'sign' && sameReadingRecord(activeRecord, record)) {
        refreshReadingInterpretation(activeRecord);
      }
    }
  }
}

function journalPage() {
  const [year, m] = month.split('-');
  const list = Object.values(records).filter(entry => !entry.hidden && entry.day.startsWith(month))
    .sort((a, b) => b.day.localeCompare(a.day) || (Date.parse(b.generatedAt) || 0) - (Date.parse(a.generatedAt) || 0));
  const monthNav = `<div class="month-switch">
    <button type="button" class="icon-button" data-month="-1" aria-label="上个月">${icon('back')}</button>
    <p>${year} 年 ${Number(m)} 月</p>
    <button type="button" class="icon-button" data-month="1" aria-label="下个月" ${month >= dayKey().slice(0, 7) ? 'disabled' : ''}>${icon('next')}</button>
    </div>`;
  const rows = list.map(entry => {
    const lot = SIGN_INDEX.get(entry.signId);
    return `<button type="button" class="journal-entry" data-record="${escapeText(entry.id)}" aria-label="${fullDate(entry.day)} ${escapeText(lot.title)} ${escapeText(lot.story)}">
      <span class="journal-day"><b>${Number(entry.day.slice(-2))}</b><small>${Number(m)} 月</small></span>
      <span class="journal-info"><span class="entry-topic">${escapeText(lot.title)}</span><strong>${escapeText(lot.story)}</strong>
      ${entry.note ? `<span class="journal-note">${escapeText(entry.note)}</span>` : ''}</span>${icon('next')}
    </button>`;
  }).join('');
  return paper('签册', 'home', `<div class="journal-head"><h1>签册</h1></div>${monthNav}
    ${rows || `<div class="empty-state">${icon('book')}<h2>还没有签页</h2>${button('求签', 'enter', 'text-link')}</div>`}`);
}

function settingsPage() {
  const choice = (key, label) => `<button type="button" class="setting-row" role="switch" aria-checked="${key === 'simple' ? reduced() : prefs[key]}" data-pref="${key}" ${key === 'simple' && reduceMotion.matches ? 'aria-disabled="true"' : ''}>
      <strong>${label}</strong><span class="switch" aria-hidden="true"></span></button>`;
  return paper('偏好设置', 'home', `<div class="page-head"><h1>偏好设置</h1></div>
    <div class="settings-group">${choice('sound', '声音')}${choice('vibration', '触感反馈')}${choice('simple', '减少动效')}</div>
    ${reduceMotion.matches ? '<p class="preference-note">已跟随系统减少动效。</p>' : ''}
    <div class="settings-group settings-links"><button type="button" class="setting-row" data-go="privacy"><strong>记录与隐私</strong>${icon('next')}</button>
    <button type="button" class="setting-row" data-go="about"><strong>关于签文</strong>${icon('next')}</button></div>`);
}

function privacyPage() {
  return paper('记录与隐私', 'settings', `<div class="page-head"><h1>记录与隐私</h1></div>
    <p class="privacy-local">签页、所求、AI 解签与感想保存在当前浏览器。启用 AI 后，展开有填写所求的签页时，所求与本签会发给解签服务。</p>
    <div class="settings-group"><button type="button" class="setting-row" data-action="clear-notes-ask"><strong>清除所求、解签与感想</strong>${icon('next')}</button>
    <button type="button" class="setting-row" data-action="clear-all-ask"><strong>清空签册</strong>${icon('next')}</button></div><div id="inline-confirm"></div>`);
}

function aboutPage() {
  return paper('关于签文', 'settings', `<div class="page-head"><h1>关于签文</h1></div>
    <a class="source-credit" href="${SIGN_SOURCE.repositoryUrl}" rel="noopener noreferrer" target="_blank"><span>曾参照的传本</span><span>iowi/guanyin ↗</span></a>
    <p class="preference-note">观音百签有不同传本。本页保留传统签诗和流传的典故题名，白话简读由本项目编写。</p>`);
}


function washPage() {
  return `<section class="app-screen rite wash entering" aria-labelledby="wash-title">
    ${nav('home', '莲下问签')}
    ${ritualProgress('wash')}
    <div class="rite-body">
      <header class="rite-heading"><h1 id="wash-title">净手</h1><p>入殿之前，先以清水净手。</p></header>
      <div class="rite-visual"><video class="rite-video" muted playsinline preload="auto" disablepictureinpicture disableremoteplayback aria-hidden="true"></video></div>
      <div class="rite-note">
        ${lotusAction('净手', 'wash')}
        <p class="rite-status" id="wash-status" aria-live="polite"></p>
        <p class="rite-links">${button('跳过净手', 'skip-wash', 'text-link')}</p>
      </div>
    </div>
  </section>`;
}

function incensePage() {
  return `<section class="app-screen rite incense entering" aria-labelledby="incense-title">
    ${nav('purify', '观音灵签')}
    <div class="rite-body">
      <header class="rite-heading"><h1 id="incense-title">敬香</h1><p>香已插好，恭敬三拜。</p></header>
      <div class="rite-visual">
        <video class="rite-video" muted playsinline preload="auto" disablepictureinpicture disableremoteplayback aria-hidden="true"></video>
        <canvas class="rite-video incense-smoke" aria-hidden="true"></canvas>
      </div>
      <div class="rite-note">
        <div class="bow-dots" aria-hidden="true"><i class="now"></i><i></i><i></i></div>
        <p class="bow-count" aria-live="polite">已拜 0 / 3</p>
        <button type="button" class="primary bow-button" data-action="bow">拜</button>
        <button type="button" class="read-sign-button" data-action="after-incense" hidden><span>默念所求</span>${icon('next')}</button>
        ${button('跳过敬香', 'skip-incense', 'text-link')}
      </div>
    </div>
  </section>`;
}

const TEMPLE_CUES = {
  incenseStart: 0,
  incenseEnd: 6.2,
  prayAt: 8.4,
  drawStart: 10.55,
  landTap: 16.45,
  settledAt: 19.35
};

let temple = null;

function templePage() {
  return `<section class="app-screen temple entering" data-stage="incense" aria-labelledby="temple-title">
    ${nav('wash', '莲下问签')}
    <div class="temple-progress"></div>
    <div class="temple-stage" aria-hidden="true">
      <video class="temple-video" poster="${TEMPLE_POSTER}" muted playsinline preload="auto" disablepictureinpicture disableremoteplayback></video>
      <img class="temple-still" alt="" hidden>
      <div class="temple-scrim-top"></div>
      <div class="temple-scrim-bottom"></div>
      <div class="temple-meditation">
        <video poster="${TEMPLE_BREATH_POSTER}" muted playsinline preload="auto" disablepictureinpicture disableremoteplayback></video>
      </div>
    </div>
    <div class="temple-body">
      <header class="temple-heading">
        <h1 id="temple-title" tabindex="-1" aria-live="polite">敬香</h1>
        <p id="temple-subtitle">跪于佛前，持香敬献。</p>
      </header>
      ${requestForm()}
      <div class="temple-space" aria-hidden="true"></div>
      <div class="temple-note">
        <div class="temple-actions"></div>
        <div class="temple-sublinks"></div>
      </div>
    </div>
  </section>`;
}

function releaseTemple() {
  if (!temple) return;
  const run = temple;
  temple = null;
  cancelAnimationFrame(run.raf);
  clearTimeout(run.timer);
  run.video.pause();
  run.breathVideo.pause();
  releaseVideoAudio(run.video);
  releaseVideoAudio(run.breathVideo);
  run.breathVideo.removeAttribute('src');
  run.breathVideo.load();
  run.video.removeAttribute('src');
  run.video.load();
}

function seekTemple(run, time) {
  run.seekAt = time;
  if (!run.mediaUnavailable && run.video.readyState >= 1) {
    run.video.currentTime = time;
    run.seekAt = undefined;
  }
}

function requestForm() {
  const options = [...QUESTION_CATEGORIES].map(([value, label]) => `<label class="request-topic">
    <input class="sr-only" type="radio" name="category" value="${value}">
    <span>${label}</span>
  </label>`).join('');
  return `<div class="request-panel" hidden>
    <form id="ritual-intention" class="request-paper">
      <div class="request-fields">
        <fieldset class="request-categories">
          <legend>所问主题 <span>选填</span></legend>
          <div class="request-options">${options}</div>
          <button type="button" class="text-link request-clear" data-action="clear-request-topic" hidden>清除主题</button>
        </fieldset>
        <div class="request-question">
          <label for="request-question">想问的事 <span>选填</span></label>
          <textarea id="request-question" name="question" maxlength="${QUESTION_MAX}" rows="4" aria-describedby="request-question-count${aiEnabled ? ' request-ai-note' : ''}" placeholder="例如：怎样准备下一次面试？"></textarea>
          ${aiEnabled ? '<p class="request-ai-note" id="request-ai-note">展签时，所求会发送至解签服务。</p>' : ''}
          <span class="request-count" id="request-question-count">0 / ${QUESTION_MAX}</span>
        </div>
      </div>
      <div class="request-actions">
        <button type="submit" class="request-submit">${lotusMark}<span class="request-submit-label">开始摇签</span></button>
      </div>
    </form>
  </div>`;
}

function syncRequestForm(form) {
  const question = form.elements.question.value;
  const category = form.elements.category.value;
  form.querySelector('.request-count').textContent = `${question.length} / ${QUESTION_MAX}`;
  form.querySelector('[data-action="clear-request-topic"]').hidden = !category;
  const submitLabel = form.querySelector('.request-submit-label');
  const next = category || question.trim() ? '确认并摇签' : '开始摇签';
  if (submitLabel.textContent !== next) submitLabel.textContent = next;
}

function fitRequestForm() {
  if (temple?.stage !== 'contemplation') return;
  const panel = temple.request;
  const viewport = window.visualViewport;
  const visibleBottom = viewport
    ? Math.min(innerHeight, viewport.offsetTop + viewport.height)
    : innerHeight;
  const available = Math.max(0, visibleBottom - panel.getBoundingClientRect().top);
  panel.style.maxHeight = `${available}px`;

  const input = document.activeElement;
  if (input?.id === 'request-question') {
    const fields = input.closest('.request-fields');
    const overflow = input.getBoundingClientRect().bottom + 4 - fields.getBoundingClientRect().bottom;
    if (overflow > 0) fields.scrollTop += overflow;
  }
}

function showRequestForm(run) {
  run.request.hidden = false;
  const form = run.request.querySelector('form');
  form.querySelector('.request-fields').scrollTop = 0;
  form.reset();
  form.elements.category.value = intention.category;
  form.elements.question.value = intention.question;
  syncRequestForm(form);
  fitRequestForm();
}

function saveRequestDraft(form) {
  const category = form.elements.category.value;
  intention.category = QUESTION_CATEGORIES.has(category) ? category : '';
  intention.question = form.elements.question.value;
  syncRequestForm(form);
}

function submitTempleIntention(form) {
  if (temple?.stage !== 'contemplation') return;
  saveRequestDraft(form);
  intention.question = cleanQuestion(intention.question);
  makeAudio();
  setTempleStage(temple, 'ritual-drawing');
}

function setTempleStage(run, stage) {
  if (temple !== run) return;
  if (stage === 'breathing' && reduced()) stage = 'breath-ready';
  cancelAnimationFrame(run.raf);
  clearTimeout(run.timer);
  run.raf = 0;
  run.breathVideo.pause();
  run.stage = stage;
  run.element.dataset.stage = stage;
  run.actions.replaceChildren();
  run.sublinks.replaceChildren();

  const navBack = run.element.querySelector('.nav-back');
  delete navBack.dataset.action;
  run.request.hidden = true;
  run.subtitle.hidden = false;

  if (stage === 'incense' || stage === 'incense-playing') {
    const playing = stage === 'incense-playing';
    run.progress.innerHTML = ritualProgress('incense');
    navBack.dataset.go = 'wash';
    run.title.textContent = '敬香';
    run.subtitle.textContent = playing ? '持香躬身，插炉归位。' : '跪于佛前，持香敬献。';
    run.sublinks.innerHTML = button('跳过敬香', 'temple-skip-incense', 'text-link');
    if (!playing) {
      run.actions.innerHTML = lotusAction('上香敬礼', 'temple-incense');
      run.video.pause();
      seekTemple(run, TEMPLE_CUES.incenseStart);
      return;
    }
    if (reduced() || run.mediaUnavailable) {
      run.timer = setTimeout(() => setTempleStage(run, 'breathing'), 380);
      return;
    }
    startTemplePlayback(run, TEMPLE_CUES.incenseStart);
    return;
  }

  if (stage === 'breathing' || stage === 'breath-ready') {
    run.progress.innerHTML = ritualProgress('breathing');
    navBack.dataset.go = 'incense';
    run.title.textContent = '静心';
    run.subtitle.textContent = '随莲光起落，慢慢呼吸。';
    run.video.pause();

    if (stage === 'breath-ready') {
      seekTemple(run, TEMPLE_CUES.prayAt);
      run.subtitle.textContent = '想好这次要问的一件事。';
      run.actions.innerHTML = lotusAction('禀告所求', 'temple-breath-next');
      return;
    }

    run.actions.innerHTML = `<div class="temple-breath-caption">
      <strong role="status">吸气</strong>
      <small>第 1 轮 · 共 3 轮</small>
    </div>`;
    run.sublinks.innerHTML = button('跳过静心', 'temple-breath-next', 'text-link');
    if (run.breathVideo.error) {
      breathMediaFailed(run);
      return;
    }
    if (!run.breathVideo.hasAttribute('src')) run.breathVideo.src = mediaURL('purify');
    if (run.breathVideo.readyState >= 1) run.breathVideo.currentTime = 0;
    startTemplePlayback(run);
    return;
  }

  if (stage === 'contemplation') {
    run.progress.innerHTML = ritualProgress('contemplation');
    delete navBack.dataset.go;
    navBack.dataset.action = 'temple-back-breath';
    run.title.textContent = '禀告所求';
    run.subtitle.textContent = '一事一问，也可只在心里默念。';
    showRequestForm(run);
    run.video.pause();
    seekTemple(run, TEMPLE_CUES.prayAt);
    return;
  }

  run.progress.innerHTML = ritualProgress('shake');
  if (stage === 'ritual-drawing') {
    navBack.dataset.go = 'contemplation';
    run.title.textContent = '摇签';
    run.subtitle.textContent = '默念所求，静候落签。';
    if (reduced() || run.mediaUnavailable) {
      finishTempleDraw(run);
      return;
    }
    startTemplePlayback(run, TEMPLE_CUES.drawStart);
    return;
  }

  navBack.dataset.go = 'home';
  run.video.pause();
  run.title.textContent = '签已落定';
  run.subtitle.hidden = true;
  if (reduced() || run.mediaUnavailable || !run.video.hasAttribute('src')) {
    run.still.src = TEMPLE_SETTLED_POSTER;
    run.still.hidden = false;
    run.video.hidden = true;
  } else if (!run.landedTap) {
    seekTemple(run, TEMPLE_CUES.settledAt);
  }
  if (activeRecord) {
    run.actions.innerHTML = lotusAction('展开签文', 'expand');
    run.actions.querySelector('button').focus({ preventScroll: true });
  }
}

function startTemplePlayback(run, time) {
  if (time !== undefined) seekTemple(run, time);
  const video = run.stage === 'breathing' ? run.breathVideo : run.video;
  run.lastVideoTime = video.currentTime;
  run.lastPlaybackProgress = performance.now();
  playVideo(video);
  run.raf = requestAnimationFrame(now => checkTemplePlayback(run, now));
}

function checkTemplePlayback(run, now) {
  run.raf = 0;
  if (temple !== run || document.hidden) return;
  const video = run.stage === 'breathing' ? run.breathVideo : run.video;
  const time = video.currentTime;
  if (!video.seeking && time !== run.lastVideoTime) {
    run.lastVideoTime = time;
    run.lastPlaybackProgress = now;
  }
  if (now - run.lastPlaybackProgress > 3500) {
    if (run.stage === 'breathing') breathMediaFailed(run);
    else templeMediaFailed(run);
    return;
  }
  if (run.stage === 'breathing') {
    const [, cue, round] = BREATH_CUES.findLast(([at]) => time >= at) ?? BREATH_CUES[0];
    if (round > 3) {
      setTempleStage(run, 'breath-ready');
      return;
    }
    const caption = run.actions.querySelector('.temple-breath-caption');
    if (caption.querySelector('strong').textContent !== cue) caption.querySelector('strong').textContent = cue;
    const roundText = `第 ${round} 轮 · 共 3 轮`;
    if (caption.querySelector('small').textContent !== roundText) caption.querySelector('small').textContent = roundText;
  }
  if (run.stage === 'incense-playing' && time >= TEMPLE_CUES.incenseEnd && !run.video.seeking) {
    if (prefs.vibration) navigator.vibrate?.(16);
    setTempleStage(run, 'breathing');
    return;
  }
  if (run.stage === 'ritual-drawing' && !run.video.seeking) {
    if (!run.landedTap && time >= TEMPLE_CUES.landTap) {
      run.landedTap = true;
      if (run.video.muted) woodTap(true);
      if (prefs.vibration) navigator.vibrate?.(22);
    }
    if (time >= TEMPLE_CUES.settledAt) {
      finishTempleDraw(run);
      return;
    }
  }
  run.raf = requestAnimationFrame(next => checkTemplePlayback(run, next));
}

function breathMediaFailed(run) {
  if (temple !== run || run.stage !== 'breathing') return;
  run.breathVideo.removeAttribute('src');
  run.breathVideo.load();
  setTempleStage(run, 'breath-ready');
}

function templeMediaFailed(run) {
  if (temple !== run) return;
  run.mediaUnavailable = true;
  run.video.pause();
  if (run.stage === 'incense-playing') setTempleStage(run, 'breathing');
  if (run.stage === 'ritual-drawing') finishTempleDraw(run);
  if (run.stage === 'ritual-settled') setTempleStage(run, 'ritual-settled');
}

async function finishTempleDraw(run) {
  if (temple !== run || run.stage !== 'ritual-drawing' || run.saving) return;
  run.saving = true;
  cancelAnimationFrame(run.raf);
  run.raf = 0;
  run.video.pause();
  const entry = makeRecord(randomLot(), dayKey(), {
    question: intention.question,
    category: intention.category
  });
  const saved = await editRecords(() => {
    if (temple !== run) return false;
    records[entry.id] = entry;
    return persistRecords();
  });
  if (temple !== run) return;
  activeRecord = entry;
  setTempleStage(run, 'ritual-settled');
  if (!saved) notify('暂时无法保存，请先读完这支签。');
}

function mountTemple(initialStage) {
  origin = 'stage';
  refreshRecords();
  const element = app.querySelector('.temple');
  const run = {
    element,
    video: element.querySelector('.temple-video'),
    breathVideo: element.querySelector('.temple-meditation video'),
    still: element.querySelector('.temple-still'),
    title: element.querySelector('#temple-title'),
    subtitle: element.querySelector('#temple-subtitle'),
    request: element.querySelector('.request-panel'),
    progress: element.querySelector('.temple-progress'),
    actions: element.querySelector('.temple-actions'),
    sublinks: element.querySelector('.temple-sublinks'),
    landedTap: false,
    mediaUnavailable: false,
    saving: false,
    raf: 0,
    timer: 0
  };
  temple = run;
  run.video.addEventListener('loadedmetadata', () => {
    if (temple === run && run.seekAt !== undefined) seekTemple(run, run.seekAt);
  });
  run.video.addEventListener('error', () => templeMediaFailed(run));
  run.video.addEventListener('ended', () => {
    if (temple !== run) return;
    if (run.stage === 'incense-playing') setTempleStage(run, 'breathing');
    if (run.stage === 'ritual-drawing') finishTempleDraw(run);
  });
  run.breathVideo.addEventListener('error', () => breathMediaFailed(run));
  run.breathVideo.addEventListener('ended', () => {
    if (temple === run && run.stage === 'breathing') setTempleStage(run, 'breath-ready');
  });
  if (initialStage !== 'ritual-settled') run.video.src = mediaURL('temple');
  if (initialStage === 'incense' && !reduced()) run.breathVideo.src = mediaURL('purify');
  setTempleStage(run, initialStage);
}


const pages = { home: homePage, wash: washPage, incense: templePage, contemplation: templePage, ritual: templePage, sign: signPage, journal: journalPage, settings: settingsPage, privacy: privacyPage, about: aboutPage };

function go(page, focus = true) {
  if (!pages[page]) return;
  if (page === 'sign' && !activeRecord) page = 'home';
  if (page === 'ritual' && !activeRecord) page = 'contemplation';
  if (currentPage === 'ritual') releaseRitual();
  if (rite) releaseRite();
  if (temple) releaseTemple();
  if (contemplation) {
    pauseContemplation(contemplation);
    contemplation.observer.disconnect();
    contemplation = null;
  }
  app.querySelector('dialog[open]')?.close();
  if (page === 'home') activeRecord = null;
  if (page === 'journal') refreshRecords();
  currentPage = page;
  app.dataset.screen = page;
  app.classList.toggle('reduce-motion', reduced());
  app.innerHTML = pages[page]();
  if (page === 'sign') {
    app.querySelector('.sign-page').classList.add('is-unfolding');
    askAI();
  }
  if (page === 'wash') mountWash();
  if (page === 'incense') mountTemple('incense');
  if (page === 'contemplation') mountTemple('contemplation');
  if (page === 'ritual') mountTemple('ritual-settled');
  const heading = app.querySelector('h1, .empty-state h2');
  if (focus && heading) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
}


function mediaURL(name) {
  return RITE_MEDIA[name];
}

const videoAudioChannels = new WeakMap();
const VIDEO_EXIT_FADE = 0.24;

function connectVideoAudio(video) {
  const existing = videoAudioChannels.get(video);
  if (existing || !audio) return existing;
  try {
    const gain = audio.createGain();
    const source = audio.createMediaElementSource(video);
    source.connect(gain);
    gain.connect(audio.destination);
    const channel = { source, gain, exitTimer: 0 };
    videoAudioChannels.set(video, channel);
    return channel;
  } catch {
    return undefined;
  }
}

function playVideo(video) {
  video.muted = !prefs.sound;
  const channel = prefs.sound ? connectVideoAudio(video) : videoAudioChannels.get(video);
  if (channel && !channel.exitTimer) {
    channel.gain.gain.cancelScheduledValues(audio.currentTime);
    channel.gain.gain.value = video.muted ? 0 : 1;
  }
  return video.play().catch(() => {
    if (video.muted) return;
    video.muted = true;
    if (channel) channel.gain.gain.value = 0;
    return video.play().catch(() => {});
  });
}

function leaveRitualAudio(action) {
  const video = temple?.stage === 'breathing' ? temple.breathVideo : temple?.video ?? rite?.video;
  const channel = video && videoAudioChannels.get(video);
  if (!channel || video.paused || video.muted || audio.state !== 'running') {
    action();
    return;
  }
  if (channel.exitTimer) return;

  const gain = channel.gain.gain;
  const now = audio.currentTime;
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(gain.value, now);
  gain.linearRampToValueAtTime(0, now + VIDEO_EXIT_FADE);
  channel.exitTimer = setTimeout(() => {
    channel.exitTimer = 0;
    action();
  }, VIDEO_EXIT_FADE * 1000);
}

function releaseVideoAudio(video) {
  const channel = videoAudioChannels.get(video);
  if (!channel) return;
  clearTimeout(channel.exitTimer);
  channel.source.disconnect();
  channel.gain.disconnect();
  videoAudioChannels.delete(video);
}


function beginRites() {
  refreshRecords();
  origin = 'stage';
  activeRecord = null;
  intention = { finished: false, category: '', question: '' };
  const notice = currentPage === 'home' && app.querySelector('.notice-sheet');
  if (notice && !prefs.noticeSeen) {
    placeMenu(notice);
    notice.showModal();
    notice.onclick = e => {
      if (e.target !== notice) return;
      const { top, bottom, left, right } = notice.getBoundingClientRect();
      if (e.clientY < top || e.clientY > bottom || e.clientX < left || e.clientX > right) notice.close();
    };
    return;
  }
  go('wash');
}

function acknowledgeNotice() {
  prefs.noticeSeen = true;
  writeStore(PREF, prefs);
  go('wash');
}

function releaseRite() {
  const run = rite;
  rite = null;
  cancelAnimationFrame(run.raf);
  clearTimeout(run.timer);
  run.video.pause();
  releaseVideoAudio(run.video);
  run.video.removeAttribute('src');
  run.video.load();
}

const INCENSE_TIPS = [[.676, .5662, 0], [.7217, .5286, 1], [.7633, .558, 2]];

function mountIncense() {
  const element = app.querySelector('.incense');
  const run = {
    kind: 'incense', element, video: element.querySelector('video'), canvas: element.querySelector('canvas'),
    dots: [...element.querySelectorAll('.bow-dots i')], count: element.querySelector('.bow-count'),
    bowButton: element.querySelector('.bow-button'), next: element.querySelector('.read-sign-button'),
    bows: 0, bowing: false, done: false, raf: 0, timer: 0, start: performance.now(), puff: 0, puffAt: 0
  };
  rite = run;
  run.video.src = mediaURL('incense');
  run.video.addEventListener('ended', () => finishBow(run));
  playSmoke(run);
}

function playSmoke(run) {
  if (run.raf) return;
  const tick = now => {
    run.raf = 0;
    if (rite !== run) return;
    drawSmoke(run, (now - run.start) / 1000);
    if (!reduced() && !document.hidden) run.raf = requestAnimationFrame(tick);
  };
  run.raf = requestAnimationFrame(tick);
}

function drawSmoke(run, t) {
  const { width, height } = run.canvas.getBoundingClientRect();
  if (width < 1 || height < 1) return;
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const w = Math.round(width * ratio), h = Math.round(height * ratio);
  if (run.canvas.width !== w || run.canvas.height !== h) { run.canvas.width = w; run.canvas.height = h; }
  const ctx = run.canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const scale = w / 780;
  const strength = 1 + .55 * run.puff * Math.max(0, 1 - (t - run.puffAt) / 2.4);
  ctx.lineCap = 'round';
  for (const [blur, widthScale, alpha, color] of [[7, 3.4, .42, '250, 246, 236'], [1.1, 1.15, .58, '128, 118, 106']]) {
    ctx.filter = `blur(${(blur * scale).toFixed(2)}px)`;
    for (const [nx, ny, i] of INCENSE_TIPS) {
      const tx = nx * w, ty = ny * h, phase = i * 1.9;
      let px = tx, py = ty;
      for (let k = 1; k < 80; k++) {
        const s = k / 80;
        const y = ty - s * (310 + 25 * i) * scale;
        const x = tx + (Math.sin(s * 5.2 - t * 1.15 + phase) * 22 * s ** 1.2
          + Math.sin(s * 11 - t * 2.1 + phase * 2) * 6 * s + (i - 1) * 38 * s ** 1.6) * scale;
        const a = Math.min(1, strength * alpha * (1 - s) ** 1.25 * Math.min(1, s * 10));
        ctx.strokeStyle = `rgba(${color}, ${a.toFixed(3)})`;
        ctx.lineWidth = Math.max(1, (1.3 + 6 * s ** 1.4) * widthScale * scale);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(x, y);
        ctx.stroke();
        px = x; py = y;
      }
    }
  }
  ctx.filter = 'none';
}

function bowIncense(run) {
  if (!run || run.kind !== 'incense' || run.bowing || run.done) return;
  makeAudio();
  run.bowing = true;
  run.element.classList.add('is-bowing');
  run.bowButton.setAttribute('aria-disabled', 'true');
  run.count.textContent = `第 ${run.bows + 1} 拜`;
  if (reduced()) { run.timer = setTimeout(() => finishBow(run), 500); return; }
  run.video.currentTime = 0;
  playVideo(run.video);
}

function finishBow(run) {
  if (rite !== run || !run.bowing) return;
  run.bowing = false;
  run.bows += 1;
  run.element.classList.remove('is-bowing');
  run.bowButton.removeAttribute('aria-disabled');
  run.puff = 1;
  run.puffAt = (performance.now() - run.start) / 1000;
  woodTap(true);
  if (prefs.vibration && !document.hidden) navigator.vibrate?.(18);
  run.dots.forEach((dot, i) => {
    dot.classList.toggle('done', i < run.bows);
    dot.classList.toggle('now', i === run.bows);
  });
  if (run.bows < 3) {
    run.count.textContent = `已拜 ${run.bows} / 3`;
    return;
  }
  run.done = true;
  run.element.classList.add('is-complete');
  run.count.textContent = '敬香已毕';
  run.bowButton.hidden = true;
  run.next.hidden = false;
  run.next.focus({ preventScroll: true });
}

function mountWash() {
  const element = app.querySelector('.wash');
  const run = {
    kind: 'wash',
    element,
    video: element.querySelector('video'),
    action: element.querySelector('[data-action="wash"]'),
    status: element.querySelector('.rite-status'),
    started: false,
    done: false,
    timer: 0
  };
  rite = run;
  run.video.src = mediaURL('wash');
  run.video.addEventListener('timeupdate', () => {
    if (run.video.currentTime >= WASH_HOLD) completeWash(run);
  });
  run.video.addEventListener('ended', () => completeWash(run));
  run.video.addEventListener('error', () => completeWash(run));
}

function startWash(run) {
  if (rite !== run || run.started) return;
  run.started = true;
  run.action.disabled = true;
  run.status.textContent = '清水净手中';
  if (reduced() || run.video.error) {
    completeWash(run);
    return;
  }
  makeAudio();
  playVideo(run.video).then(() => {
    if (run.video.paused && !document.hidden) completeWash(run);
  });
}

function completeWash(run) {
  if (rite !== run || !run.started || run.done) return;
  run.done = true;
  run.status.textContent = '双手已净，入殿敬香';
  run.element.querySelector('[data-action="skip-wash"]').hidden = true;
  if (prefs.vibration && !document.hidden) navigator.vibrate?.(22);
  run.timer = setTimeout(() => { if (rite === run) go('incense'); }, reduced() ? 500 : 750);
}


function enterContemplation() {
  activeRecord = null;
  go('contemplation');
}

function mountContemplation() {
  const element = app.querySelector('.contemplation');
  const run = {
    element, visual: element.querySelector('.contemplation-visual'), canvas: element.querySelector('.petal'),
    line: element.querySelector('.contemplation-line'), actions: element.querySelector('.contemplation-actions'),
    time: 0, elapsed: 0, raf: 0
  };
  contemplation = run;
  run.observer = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    run.visual.style.setProperty('--figure-width', `${Math.min(width * .84, height * .69, 349)}px`);
    if (!intention.finished) drawPetal(run, run.time);
  });
  run.observer.observe(run.visual);
  if (intention.finished || reduced()) finishContemplation(run);
  else updateContemplation(run);
  playContemplation(run);
}

function playContemplation(run) {
  if (run.raf || reduced() || document.hidden) return;
  let lastFrame = performance.now();
  let lastPaint = lastFrame;
  const tick = now => {
    run.raf = 0;
    if (contemplation !== run || reduced() || document.hidden) return;
    run.elapsed += Math.max(0, Math.min(100, now - lastFrame));
    lastFrame = now;
    run.time = run.elapsed / CONTEMPLATION_TIME;
    if (!intention.finished && run.time >= 1) {
      finishContemplation(run);
      lastPaint = now;
    } else if (!intention.finished || now - lastPaint >= 30) {
      updateContemplation(run);
      lastPaint = now;
    }
    run.raf = requestAnimationFrame(tick);
  };
  run.raf = requestAnimationFrame(tick);
}

function pauseContemplation(run) {
  cancelAnimationFrame(run.raf);
  run.raf = 0;
}

function updateContemplation(run) {
  const { opening: t, restingBreath } = lotusPhase(run.time);
  const dissolve = eased(LOTUS_OPEN_TIME / CONTEMPLATION_TIME, .985, run.time);
  const imprint = eased(.818, 1, run.time);
  const paperLight = .27 * eased(.16, .40, t) - .16 * eased(.40, .55, t)
    + .43 * eased(.55, .94, t) + .46 * restingBreath;
  run.element.style.setProperty('--lotus-light', `${(100 * paperLight * (1 - .30 * dissolve)).toFixed(2)}%`);
  run.element.style.setProperty('--lotus-halo', `${(11 * restingBreath).toFixed(2)}%`);
  run.visual.style.setProperty('--petal-opacity', (1 - dissolve).toFixed(3));
  run.visual.style.setProperty('--petal-scale', (1 - .08 * dissolve).toFixed(4));
  run.visual.style.setProperty('--figure-opacity', (imprint * (.79 + .21 * restingBreath)).toFixed(3));
  run.visual.style.setProperty('--figure-scale', (.96 + .04 * imprint + .025 * imprint * restingBreath).toFixed(4));
  run.visual.style.setProperty('--figure-drift', `${((imprint - 1) * 44).toFixed(1)}px`);
  const step = t < .34 ? 0 : 1;
  const appear = step === 0 ? eased(.042, .12, t) : eased(.35, .43, t);
  const recede = step === 0 ? eased(.26, .34, t) : eased(.72, .85, t);
  const line = t < .85 ? CONTEMPLATION_LINES[step] : '';
  if (run.line.textContent !== line) run.line.textContent = line;
  run.line.style.opacity = (appear * (1 - recede)).toFixed(3);
  if (dissolve < 1) drawPetal(run, run.time);
}

function finishContemplation(run) {
  if (!run || contemplation !== run) return;
  intention.finished = true;
  run.elapsed = Math.max(run.elapsed, CONTEMPLATION_TIME);
  run.time = run.elapsed / CONTEMPLATION_TIME;
  updateContemplation(run);
  run.element.classList.add('is-complete');
  run.actions.hidden = false;
}

function editIntention() {
  if (!contemplation || !intention.finished) return;
  const dialog = contemplation.element.querySelector('.intention-sheet');
  const form = dialog.querySelector('form');
  form.reset();
  const question = form.elements.question;
  question.value = intention.question;
  question.setCustomValidity('');
  form.elements.category.value = intention.category;
  placeMenu(dialog);
  dialog.showModal();
}

function submitIntention(form) {
  if (currentPage !== 'contemplation' || !intention.finished || !form.closest('dialog')?.open) return;
  const category = form.elements.category.value;
  const questionField = form.elements.question;
  const question = cleanQuestion(questionField.value);
  if (!QUESTION_CATEGORIES.has(category)) return;
  if (!question) {
    questionField.setCustomValidity('写下一件想问的事。');
    questionField.reportValidity();
    return;
  }
  intention.category = category;
  intention.question = question;
  go('ritual');
}

function openMenu() {
  const modal = app.querySelector('.menu-sheet');
  if (!modal || modal.open) return;
  placeMenu(modal);
  modal.showModal();
  modal.querySelector('.menu-row').focus();
  modal.onclick = e => {
    if (e.target === modal) {
      const { top, bottom, left, right } = modal.getBoundingClientRect();
      if (e.clientY < top || e.clientY > bottom || e.clientX < left || e.clientX > right) modal.close();
    }
  };
}

function placeMenu(modal) {
  const box = document.querySelector('.device').getBoundingClientRect();
  modal.style.setProperty('--sheet-bottom', `${Math.max(0, innerHeight - box.bottom)}px`);
  modal.style.setProperty('--sheet-width', `${Math.min(box.width, 450)}px`);
}

function makeAudio() {
  if (!prefs.sound) return;
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    audio ??= new Audio();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
  } catch {}
}

function woodTap(landing = false) {
  if (!prefs.sound || audio?.state !== 'running') return;
  const t = audio.currentTime;
  const note = audio.createOscillator();
  const gain = audio.createGain();
  note.type = 'sine';
  note.frequency.setValueAtTime(landing ? 710 : 890 + Math.random() * 210, t);
  note.frequency.exponentialRampToValueAtTime(landing ? 290 : 480, t + .075);
  gain.gain.setValueAtTime(.0001, t);
  gain.gain.exponentialRampToValueAtTime(landing ? .10 : .042, t + .005);
  gain.gain.exponentialRampToValueAtTime(.0001, t + .09);
  note.connect(gain).connect(audio.destination);
  note.start(t);
  note.stop(t + .105);
}

function mountRitual() {
  origin = 'stage';
  refreshRecords();
  const element = app.querySelector('.ritual');
  const run = {
    element, target: element.querySelector('.bamboo-target'),
    title: element.querySelector('#ritual-title'), guide: element.querySelector('#ritual-guide'),
    tools: element.querySelector('.ritual-tools'), progress: element.querySelector('.ritual-progress'),
    fills: [...element.querySelectorAll('.ritual-progress i')],
    ticket: element.querySelector('.lot-ticket'),
    stick: element.querySelector('.drawn-stick'),
    phase: 'rest', question: intention.question, category: intention.category,
    value: 0, tapMode: false, auto: false, holding: false, raf: 0, previous: 0,
    angle: 0, swingAt: 0, motionUntil: 0, lastTap: 0, touched: false
  };
  ritual = run;
  run.target.addEventListener('pointerdown', event => {
    if (run.phase !== 'ready' || run.tapMode || !event.isPrimary || event.button !== 0) return;
    makeAudio();
    run.holding = true;
    try { run.target.setPointerCapture?.(event.pointerId); } catch {}
    wake(run);
  });
  for (const event of ['pointerup','pointercancel','lostpointercapture']) {
    run.target.addEventListener(event, () => { run.holding = false; });
  }
  run.target.addEventListener('contextmenu', event => event.preventDefault());
  run.motionListener = event => {
    if (run.phase !== 'ready' || run.tapMode || motionPermission === 'denied' || document.hidden) return;
    const acceleration = event.accelerationIncludingGravity || event.acceleration;
    if (!acceleration || [acceleration.x, acceleration.y, acceleration.z].every(v => v == null)) return;
    const now = performance.now();
    const current = [acceleration.x ?? 0, acceleration.y ?? 0, acceleration.z ?? 0];
    const previous = run.previousAcceleration;
    run.previousAcceleration = current;
    if (!previous) return;
    const impulse = Math.hypot(...current.map((v, i) => v - previous[i]));
    if (impulse >= 1.7 && impulse <= 45) {
      run.motionUntil = now + 290;
      wake(run);
    }
  };
  if (activeRecord) showLot(run, activeRecord, false);
}

function releaseRitual() {
  if (!ritual) return;
  cancelAnimationFrame(ritual.raf);
  window.removeEventListener('devicemotion', ritual.motionListener);
  ritual = null;
}

function phase(run, value) {
  run.phase = value;
  run.element.dataset.phase = value;
}

function canUseMotion() {
  return isSecureContext && matchMedia('(pointer: coarse)').matches && typeof window.DeviceMotionEvent !== 'undefined';
}

function renderShakeHelp(run) {
  const hasMotion = canUseMotion() && ['auto', 'granted'].includes(motionPermission);
  if (run.tapMode) {
    run.guide.textContent = '心里想着要问的事。';
    run.tools.innerHTML = button(run.auto ? '暂停摇签' : run.value ? '继续摇签' : '开始摇签', 'toggle-shake', 'primary shake-button');
    run.target.disabled = true;
  } else {
    run.guide.textContent = hasMotion ? '轻摇手机，或按住签筒。' : '按住签筒开始摇签。';
    run.tools.innerHTML = button('改用点按', 'tap-mode', 'text-link')
      + (canUseMotion() && motionPermission === 'ask' ? button('启用摇手机', 'enable-motion', 'text-link') : '');
    run.target.setAttribute('aria-label', '按住签筒摇签');
  }
}

function liftCup(run) {
  if (run.phase !== 'rest') return;
  makeAudio();
  phase(run, 'ready');
  run.title.textContent = '轻摇签筒';
  run.progress.hidden = false;
  run.tools.hidden = false;
  renderShakeHelp(run);
  if (canUseMotion() && ['auto','granted'].includes(motionPermission)) {
    window.addEventListener('devicemotion', run.motionListener);
  }
}

async function enableMotion(run) {
  if (!run || motionPermission !== 'ask') return;
  try {
    motionPermission = await DeviceMotionEvent.requestPermission() === 'granted' ? 'granted' : 'denied';
  } catch {
    motionPermission = 'denied';
  }
  if (ritual !== run || run.phase !== 'ready') return;
  renderShakeHelp(run);
  if (motionPermission === 'granted') window.addEventListener('devicemotion', run.motionListener);
  else notify('仍可按住签筒摇签。');
  run.target.focus({ preventScroll: true });
}

function tapMode(run, start) {
  if (!run || run.phase !== 'ready') return;
  run.tapMode = true;
  run.holding = false;
  run.motionUntil = 0;
  renderShakeHelp(run);
  if (start) toggleShake(run);
  else run.tools.querySelector('button').focus({ preventScroll: true });
}

function toggleShake(run) {
  if (!run || run.phase !== 'ready') return;
  makeAudio();
  run.auto = !run.auto;
  renderShakeHelp(run);
  run.tools.querySelector('button').focus({ preventScroll: true });
  wake(run);
}

function syncProgress(run) {
  const amount = Math.min(run.value / SHAKE_TIME, 1);
  run.fills.forEach((bar, i) => {
    bar.style.transform = `scaleX(${Math.max(0, Math.min(amount * 3 - i, 1))})`;
  });
  const percent = Math.floor(amount * 100 / 5) * 5;
  if (run.progress.getAttribute('aria-valuenow') !== String(percent)) run.progress.setAttribute('aria-valuenow', percent);
}

function wake(run) {
  if (!run.raf) {
    run.previous = performance.now();
    run.raf = requestAnimationFrame(now => shakeTick(run, now));
  }
}

function shakeTick(run, now) {
  run.raf = 0;
  if (ritual !== run || run.phase !== 'ready' || document.hidden) return;
  const moving = run.auto || run.holding || now < run.motionUntil;
  const delta = Math.max(0, Math.min(now - run.previous, 80));
  run.previous = now;
  if (moving) {
    run.value += delta;
    run.swingAt += delta;
    if (run.swingAt - run.lastTap > 300) {
      run.lastTap = run.swingAt;
      woodTap();
    }
    syncProgress(run);
  }
  run.angle = moving ? Math.sin(run.swingAt / 101) * (4 + 2.4 * Math.min(run.value / SHAKE_TIME, 1)) : run.angle * .75;
  run.element.style.setProperty('--shake-angle', reduced() ? '0deg' : `${run.angle.toFixed(2)}deg`);
  if (run.value >= SHAKE_TIME) {
    completeShake(run);
  } else if (moving || Math.abs(run.angle) > .16) {
    run.raf = requestAnimationFrame(time => shakeTick(run, time));
  }
}

async function completeShake(run) {
  if (ritual !== run || run.phase !== 'ready') return;
  phase(run, 'commit');
  run.holding = false;
  run.auto = false;
  const entry = makeRecord(randomLot(), dayKey(), { question: run.question, category: run.category });
  const result = await editRecords(() => {
    records[entry.id] = entry;
    return persistRecords();
  });
  if (ritual !== run) return;
  activeRecord = entry;
  showLot(run, entry);
  if (!result) notify('暂时无法保存，请先读完这支签。');
}

function showLot(run, entry, animate = true) {
  const lot = SIGN_INDEX.get(entry.signId);
  run.focusTicket = run.tools.contains(document.activeElement) || document.activeElement === run.target;
  run.title.textContent = lot.title;
  run.title.classList.add('sr-only');
  run.target.disabled = true;
  run.guide.hidden = true;
  run.tools.hidden = true;
  run.progress.hidden = true;
  run.element.querySelector('.nav-back').dataset.go = 'home';
  run.ticket.textContent = entry.opened ? '重读签文' : '展开签文';
  run.stick.querySelector('.stick-inscription').textContent = lot.title;
  run.stick.hidden = false;
  if (!animate || reduced() || document.hidden) {
    if (animate) landing(run);
    settle(run);
    return;
  }
  run.stick.style.setProperty('--stick-fall-time', `${STICK_FALL_TIME}ms`);
  phase(run, 'drop');
  const began = performance.now();
  const tick = now => {
    if (ritual !== run || run.phase !== 'drop') return;
    const elapsed = now - began;
    if (elapsed >= STICK_FALL_TIME * .72) landing(run);
    if (elapsed >= STICK_FALL_TIME) settle(run);
    else run.raf = requestAnimationFrame(tick);
  };
  run.raf = requestAnimationFrame(tick);
}

function landing(run) {
  if (run.touched) return;
  run.touched = true;
  woodTap(true);
  if (prefs.vibration && !document.hidden) navigator.vibrate?.(22);
}

function settle(run) {
  cancelAnimationFrame(run.raf);
  run.raf = 0;
  phase(run, 'settled');
  run.ticket.hidden = false;
  if (run.focusTicket) run.ticket.focus({ preventScroll: true });
}

async function expandLot() {
  if (!activeRecord) return;
  const from = currentPage;
  const saved = activeRecord.opened || await updateActive({ opened: true });
  if (currentPage !== from) return;
  if (activeRecord) go('sign');
  else enterContemplation();
  if (!saved) notify('暂时无法保存打开状态。');
}

function showConfirmation(text, action, label) {
  const area = app.querySelector('#inline-confirm');
  area.innerHTML = `<div class="delete-inline" role="group" aria-label="${escapeText(text)}"><p>${escapeText(text)}</p>
    ${button('取消', 'cancel-clear', 'text-link')}${button(label, action, 'danger')}</div>`;
  area.querySelector('button').focus();
}

async function clearRecords(all) {
  for (const request of aiReadings.values()) request.controller.abort();
  aiReadings.clear();
  const saved = await editRecords(() => {
    if (all) {
      records = Object.create(null);
    } else {
      for (const entry of Object.values(records)) {
        entry.note = '';
        entry.question = '';
        entry.category = '';
        delete entry.aiAnswer;
      }
    }
    return persistRecords();
  });
  activeRecord = null;
  if (currentPage === 'privacy') go('privacy');
  notify(saved ? (all ? '签册已清空' : '所求、解签与感想已清除') : '暂时无法保存此更改。');
}

function setPreference(control) {
  const key = control.dataset.pref;
  if (control.getAttribute('aria-disabled') === 'true') return;
  prefs[key] = !prefs[key];
  control.setAttribute('aria-checked', String(prefs[key]));
  app.classList.toggle('reduce-motion', reduced());
  if (key === 'sound' && prefs.sound) makeAudio();
  if (!writeStore(PREF, prefs)) notify('暂时无法保存偏好。');
}

app.addEventListener('click', event => {
  const control = event.target.closest('button');
  const run = ritual;
  if (!control || control.disabled) return;
  if (control.dataset.go) {
    const next = control.dataset.go;
    if (next === 'journal' && currentPage === 'home') month = dayKey().slice(0, 7);
    leaveRitualAudio(() => { if (control.isConnected) go(next); });
    return;
  }
  if (control.dataset.record) {
    const entry = records[control.dataset.record];
    if (!entry?.revealed) return;
    origin = 'journal';
    activeRecord = entry;
    expandLot();
    return;
  }
  if (control.dataset.month) {
    const [year, m] = month.split('-').map(Number);
    const d = new Date(year, m - 1 + Number(control.dataset.month), 1);
    month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    go('journal', false);
    const target = app.querySelector(`[data-month="${control.dataset.month}"]:not(:disabled)`) || app.querySelector('[data-month="-1"]');
    target.focus();
    return;
  }
  if (control.dataset.pref) {
    setPreference(control);
    return;
  }
  switch (control.dataset.action) {
    case 'menu': openMenu(); break;
    case 'close-menu': app.querySelector('dialog[open]')?.close(); break;
    case 'enter': beginRites(); break;
    case 'notice-ok': acknowledgeNotice(); break;
    case 'wash':
      if (rite?.kind === 'wash') startWash(rite);
      break;
    case 'skip-wash':
      leaveRitualAudio(() => { if (control.isConnected && !rite?.done) go('incense'); });
      break;
    case 'temple-incense':
      if (temple?.stage === 'incense') { makeAudio(); setTempleStage(temple, 'incense-playing'); }
      break;
    case 'temple-skip-incense':
      if (temple?.stage === 'incense' || temple?.stage === 'incense-playing') {
        leaveRitualAudio(() => { if (control.isConnected) setTempleStage(temple, 'breathing'); });
      }
      break;
    case 'clear-request-topic':
      if (temple?.stage === 'contemplation') {
        const form = control.form;
        const selected = form.querySelector('input[name="category"]:checked');
        if (selected) selected.checked = false;
        saveRequestDraft(form);
        form.querySelector('input[name="category"]').focus({ preventScroll: true });
      }
      break;
    case 'temple-breath-next':
      if (temple?.stage === 'breathing' || temple?.stage === 'breath-ready') {
        leaveRitualAudio(() => { if (control.isConnected) setTempleStage(temple, 'contemplation'); });
      }
      break;
    case 'temple-back-breath':
      if (temple?.stage === 'contemplation') setTempleStage(temple, 'breath-ready');
      break;
    case 'bow': bowIncense(rite); break;
    case 'skip-incense': case 'after-incense': enterContemplation(); break;
    case 'edit-intention': editIntention(); break;
    case 'cup':
      if (run?.phase === 'rest') liftCup(run);
      else if (run?.phase === 'ready' && event.detail === 0) tapMode(run, true);
      break;
    case 'tap-mode': tapMode(run, false); break;
    case 'toggle-shake': toggleShake(run); break;
    case 'enable-motion': enableMotion(run); break;
    case 'expand': expandLot(); break;
    case 'ask-ai': askAI(true); break;
    case 'cancel-clear': {
      const area = app.querySelector('#inline-confirm');
      area.replaceChildren();
      app.querySelector('[data-action=clear-notes-ask]')?.focus();
      break;
    }
    case 'clear-notes-ask': showConfirmation('清除所有所求、解签与感想？', 'clear-notes', '确认清除'); break;
    case 'clear-all-ask': showConfirmation('清空签册？', 'clear-all', '确认清除'); break;
    case 'clear-notes': clearRecords(false); break;
    case 'clear-all': clearRecords(true); break;
  }
});

app.addEventListener('input', event => {
  if (event.target.form?.id === 'ritual-intention') {
    saveRequestDraft(event.target.form);
    if (event.target.id === 'request-question') fitRequestForm();
  }
  if (event.target.id === 'ritual-question') event.target.setCustomValidity('');
});

app.addEventListener('submit', event => {
  if (event.target.id === 'ritual-intention') {
    event.preventDefault();
    submitTempleIntention(event.target);
  } else if (event.target.matches('.intention-form')) {
    event.preventDefault();
    submitIntention(event.target);
  }
});


window.addEventListener('resize', () => {
  const modal = app.querySelector('dialog[open]');
  if (modal) placeMenu(modal);
  fitRequestForm();
});
window.visualViewport?.addEventListener('resize', fitRequestForm);
window.visualViewport?.addEventListener('scroll', fitRequestForm);
window.addEventListener('storage', event => {
  if (event.key !== KEY) return;
  refreshRecords();
  if (currentPage !== 'sign' || !activeRecord) return;
  const latest = records[activeRecord.id];
  if (!sameReadingRecord(latest, activeRecord)) {
    const request = aiReadings.get(activeRecord.id);
    aiReadings.delete(activeRecord.id);
    request?.controller.abort();
    activeRecord = latest ?? null;
    go(activeRecord ? 'sign' : 'home', false);
  } else if (latest.aiAnswer && !activeRecord.aiAnswer) {
    activeRecord = latest;
    refreshReadingInterpretation(latest);
  }
});
document.addEventListener('visibilitychange', () => {
  if (rite) {
    const run = rite;
    if (document.hidden) {
      cancelAnimationFrame(run.raf);
      run.raf = 0;
      if (!run.done) run.video.pause();
    } else if (run.kind === 'wash' && run.started && !run.done) {
      playVideo(run.video);
    } else if (run.kind === 'incense') {
      playSmoke(run);
      if (run.bowing && run.video.paused && !reduced()) playVideo(run.video);

    }
  }
  if (temple) {
    const run = temple;
    if (document.hidden) {
      cancelAnimationFrame(run.raf);
      run.raf = 0;
      run.video.pause();
      run.breathVideo.pause();
    } else if (!run.saving && ['incense-playing', 'breathing', 'ritual-drawing'].includes(run.stage) && !reduced()) {
      startTemplePlayback(run);
    }
  }
  if (contemplation) {
    if (document.hidden) pauseContemplation(contemplation);
    else playContemplation(contemplation);
  }
  if (!document.hidden || !ritual) return;
  const run = ritual;
  run.holding = false;
  run.auto = false;
  run.motionUntil = 0;
  run.previousAcceleration = null;
  cancelAnimationFrame(run.raf);
  run.raf = 0;
  if (run.phase === 'drop') settle(run);
  if (run.phase === 'ready' && run.tapMode) renderShakeHelp(run);
});
reduceMotion.addEventListener('change', () => {
  app.classList.toggle('reduce-motion', reduced());
  if (reduced() && temple?.stage === 'ritual-drawing') finishTempleDraw(temple);
  if (reduced() && ['incense-playing', 'breathing'].includes(temple?.stage)) {
    setTempleStage(temple, 'breath-ready');
  }
  if (reduced() && ritual?.phase === 'drop') settle(ritual);
  if (!contemplation) return;
  if (reduced()) {
    pauseContemplation(contemplation);
    contemplation.elapsed = CONTEMPLATION_TIME;
    finishContemplation(contemplation);
  } else playContemplation(contemplation);
});

const unit = value => Math.max(0, Math.min(1, value));
function eased(from, to, value) {
  const t = unit((value - from) / (to - from));
  return t * t * (3 - 2 * t);
}

function lotusPhase(time) {
  const elapsed = time * CONTEMPLATION_TIME;
  const opening = unit(elapsed / LOTUS_OPEN_TIME);
  const waiting = elapsed >= CONTEMPLATION_TIME;
  const phase = waiting
    ? ((elapsed - CONTEMPLATION_TIME) % LOTUS_WAIT_BREATH_TIME) / LOTUS_WAIT_BREATH_TIME
    : unit((elapsed - LOTUS_OPEN_TIME) / LOTUS_BREATH_TIME);
  const crest = waiting ? .42 : .47;
  const restingBreath = eased(0, crest, phase) * (1 - eased(crest, 1, phase));
  return { opening, restingBreath };
}

function tracePetal(start, curves) {
  const path = new Path2D();
  path.moveTo(...start);
  let [originX, originY] = start;
  let distance = 0;
  const track = [{ x: originX, y: originY, distance }];
  for (const [a, b, c, d, endX, endY] of curves) {
    path.bezierCurveTo(a, b, c, d, endX, endY);
    for (let step = 1; step <= 24; step++) {
      const t = step / 24;
      const s = 1 - t;
      const x = s ** 3 * originX + 3 * s ** 2 * t * a + 3 * s * t ** 2 * c + t ** 3 * endX;
      const y = s ** 3 * originY + 3 * s ** 2 * t * b + 3 * s * t ** 2 * d + t ** 3 * endY;
      const previous = track[track.length - 1];
      distance += Math.hypot(x - previous.x, y - previous.y);
      track.push({ x, y, distance });
    }
    originX = endX;
    originY = endY;
  }
  path.closePath();
  return { path, track, distance };
}

function petalGeometry(width, height) {
  const x = width / 2;
  const y = height * .48;
  const length = Math.min(height * .86, width * .79, 460);
  const base = y + length * .5;
  // Use the common petal base as the origin and one petal height as the unit.
  const fromBase = (direction, curves) => tracePetal([x, base], curves.map(([a, b, c, d, e, f]) => [
    x + direction * a * length, base - b * length,
    x + direction * c * length, base - d * length,
    x + direction * e * length, base - f * length
  ]));
  const center = fromBase(1, [
    [-.123, .014, -.344, .122, -.354, .354],
    [-.365, .581, -.176, .786, -.009, .989],
    [-.005, .994, -.002, .998, 0, .998],
    [ .003, .998,  .007, .993, .011, .987],
    [ .169, .791,  .360, .593, .354, .362],
    [ .347, .124,  .123, .014, 0, 0]
  ]);
  const rear = [];
  const rearClip = new Path2D();
  rearClip.rect(0, 0, width, height);
  rearClip.addPath(center.path);
  for (const direction of [-1, 1]) {
    const right = direction > 0;
    const outer = fromBase(direction, [
      [.219, .018, .400, .124, .485, .317],
      [.534, .421, .540, .472, .559, .509],
      [.482, .494, .403, .440, .353, .381],
      [.258, .231, .130, .056, 0, 0]
    ]);
    const inner = fromBase(direction, [
      [.190, .026, .408, .206, .439, .453],
      [.454, .589, .399, .698, .366, .792],
      [.303, .757, .270, .722, .246, .670],
      [.147, .465, .078, .109, 0, 0]
    ]);
    rear.push(
      { ...outer, delay: right ? .59 : .48, edge: .38, duration: right ? .38 : .43, tempo: right ? .09 : -.07 },
      { ...inner, delay: right ? .33 : .22, edge: .54, duration: right ? .45 : .41, tempo: right ? -.08 : .045 }
    );
  }
  return { width, height, x, y, length, base, center, rear, rearClip };
}

function canvasFrame(run) {
  const { width, height } = run.visual.getBoundingClientRect();
  if (width < 1 || height < 1) return null;
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const canvas = run.canvas;
  const physicalWidth = Math.round(width * ratio);
  const physicalHeight = Math.round(height * ratio);
  if (canvas.width !== physicalWidth || canvas.height !== physicalHeight) {
    canvas.width = physicalWidth;
    canvas.height = physicalHeight;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return { ctx, width, height, ratio };
}

function trackPoint(petal, distance) {
  const { track } = petal;
  const after = track.findIndex(point => point.distance >= distance);
  const index = after < 0 ? track.length - 1 : Math.max(1, after);
  const start = track[index - 1];
  const end = track[index];
  const span = end.distance - start.distance;
  const part = unit((distance - start.distance) / span);
  return {
    x: start.x + part * (end.x - start.x),
    y: start.y + part * (end.y - start.y),
    nx: (start.y - end.y) / span,
    ny: (end.x - start.x) / span
  };
}

function paintCometTail(ctx, trail, width, strength, color) {
  const edge = (point, side) => {
    const spread = width * (.04 + .96 * point.fraction ** .83) * side;
    return [point.x + point.nx * spread, point.y + point.ny * spread];
  };
  const tint = point => `rgba(${color}, ${strength * point.fraction ** 1.48})`;
  for (let start = 0; start < trail.length - 1; start += 4) {
    const end = start + 4;
    const first = trail[start];
    const last = trail[end];
    const gradient = ctx.createLinearGradient(first.x, first.y, last.x, last.y);
    gradient.addColorStop(0, tint(first));
    gradient.addColorStop(1, tint(last));
    ctx.beginPath();
    ctx.moveTo(...edge(first, 1));
    for (let i = start + 1; i <= end; i++) ctx.lineTo(...edge(trail[i], 1));
    for (let i = end; i >= start; i--) ctx.lineTo(...edge(trail[i], -1));
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();
  }
}

function drawPetalCurrent(ctx, petal, progress, length, tempo, opacity) {
  if (progress <= 0 || progress >= 1) return;
  const pulse = .5 + .5 * Math.sin(progress * 10 + tempo * 23);
  const strength = .47 * opacity * eased(0, .31, progress) * (1 - eased(.61, 1, progress)) * (.86 + .14 * pulse);
  const glide = progress + tempo * Math.sin(progress * 2 * Math.PI);
  const distance = petal.distance * (.06 + .87 * glide);
  const fromTip = (glide - .49) / .18;
  const bloom = Math.exp(-(fromTip ** 2));
  const tailLength = Math.min(distance, length * (.26 + .11 * pulse + .08 * bloom));
  const trail = Array.from({ length: 25 }, (_, i) => {
    const fraction = i / 24;
    return { ...trackPoint(petal, distance - tailLength * (1 - fraction)), fraction };
  });
  paintCometTail(ctx, trail, 2.1 + .9 * bloom, .16 * strength, '230, 183, 110');
  paintCometTail(ctx, trail, .87 + .18 * pulse, .96 * strength, '245, 225, 183');

  const head = trail[trail.length - 1];
  const reach = 6 + 4 * bloom;
  const spark = ctx.createRadialGradient(head.x, head.y, 0, head.x, head.y, reach);
  spark.addColorStop(0, `rgba(250, 233, 194, ${.63 * strength})`);
  spark.addColorStop(.20, `rgba(245, 220, 172, ${.17 * strength})`);
  spark.addColorStop(.55, `rgba(231, 186, 119, ${.04 * strength})`);
  spark.addColorStop(1, 'rgba(231, 186, 119, 0)');
  ctx.fillStyle = spark;
  ctx.fillRect(head.x - reach, head.y - reach, reach * 2, reach * 2);
}

function petalExposure(t, restingBreath) {
  const reveal = eased(.045, .24, t);
  const inhale = eased(.105, .33, t) * (1 - eased(.34, .53, t));
  const crest = eased(.43, .70, t) * (1 - eased(.77, .98, t));
  return .22 * reveal + .40 * inhale + .56 * crest + .23 * restingBreath;
}

function paintPetalRim(ctx, shape, path, rim, exposure, strength, ratio) {
  const { width, length } = shape;
  const shift = width * 2;
  ctx.save();
  ctx.lineJoin = 'round';
  // Offset the stroke so only its feathered shadow falls on the lotus.
  ctx.shadowOffsetX = shift * ctx.getTransform().a;
  ctx.translate(-shift, 0);
  ctx.shadowColor = '#f8cc93';
  ctx.shadowBlur = length * (.026 + .071 * exposure) * ratio;
  ctx.lineWidth = length * (.014 + .015 * exposure);
  ctx.globalAlpha = strength * (.34 + .57 * exposure);
  ctx.strokeStyle = rim;
  ctx.stroke(path);
  ctx.restore();
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineWidth = .84 + .28 * exposure;
  ctx.strokeStyle = rim;
  ctx.stroke(path);
  ctx.restore();
}

function paintLowerLight(ctx, shape, path, intensity) {
  const { x, base, length } = shape;
  const light = ctx.createLinearGradient(x, base - length * .45, x, base);
  light.addColorStop(0, 'rgba(239, 177, 99, 0)');
  light.addColorStop(.48, `rgba(238, 177, 105, ${.07 * intensity})`);
  light.addColorStop(.78, `rgba(249, 198, 130, ${.24 * intensity})`);
  light.addColorStop(1, `rgba(255, 221, 158, ${.63 * intensity})`);
  ctx.fillStyle = light;
  ctx.fill(path);
}

function drawRearPetals(ctx, shape, t, exposure, ratio) {
  const { x, length, base, rear, rearClip } = shape;
  ctx.save();
  ctx.clip(rearClip, 'evenodd');
  for (const petal of rear) {
    const age = t - petal.delay;
    const strength = eased(0, .26, age);
    if (!strength) continue;
    const light = strength * petal.edge * (.24 + .94 * exposure);
    const pigment = ctx.createLinearGradient(x, base - length * .77, x, base);
    pigment.addColorStop(0, `rgba(246, 211, 161, ${.67 * light})`);
    pigment.addColorStop(.48, `rgba(221, 187, 132, ${.46 * light})`);
    pigment.addColorStop(1, `rgba(251, 208, 141, ${.66 * light})`);
    ctx.fillStyle = pigment;
    ctx.fill(petal.path);
    paintLowerLight(ctx, shape, petal.path, strength * (.35 + .34 * exposure));
    const rim = ctx.createLinearGradient(x, base - length * .78, x, base);
    rim.addColorStop(0, `rgba(244, 200, 139, ${strength * (.23 + .34 * exposure)})`);
    rim.addColorStop(.58, `rgba(226, 179, 115, ${strength * (.19 + .36 * exposure)})`);
    rim.addColorStop(.82, `rgba(246, 201, 137, ${strength * (.28 + .38 * exposure)})`);
    rim.addColorStop(1, `rgba(255, 222, 156, ${strength * (.50 + .42 * exposure)})`);
    paintPetalRim(ctx, shape, petal.path, rim, exposure, strength * (.34 + petal.edge), ratio);
    drawPetalCurrent(ctx, petal, (age - .022) / (petal.duration - .022), length, petal.tempo, .50);
  }
  ctx.restore();
}

function revealPetalsFromBase(ctx, shape, t) {
  const rise = eased(.045, .40, t);
  if (rise >= 1) return;
  const { width, height, x, base, length } = shape;
  const spread = 1.38;
  ctx.save();
  ctx.translate(x, base);
  ctx.scale(spread, 1);
  const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, length * (.08 + 1.22 * rise));
  fade.addColorStop(0, '#000');
  fade.addColorStop(.78, '#000');
  fade.addColorStop(.91, 'rgba(0, 0, 0, .36)');
  fade.addColorStop(1, 'transparent');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = fade;
  ctx.fillRect(-x / spread, -base, width / spread, height);
  ctx.restore();
}

function drawPetal(run, time) {
  const frame = canvasFrame(run);
  if (!frame) return;
  const { ctx, width, height, ratio } = frame;
  if (!run.petalShape || run.petalShape.width !== width || run.petalShape.height !== height) {
    run.petalShape = petalGeometry(width, height);
  }
  const shape = run.petalShape;
  const { x, y, length, base, center } = shape;
  const { opening: t, restingBreath } = lotusPhase(time);
  const mist = eased(.018, .19, t) * (1 - eased(.51, .90, t));
  if (mist > 0) {
    for (const [direction, yOffset] of [[1, -.19], [-1, .17]]) {
      const drift = x + direction * width * (.18 - .20 * t);
      const level = y + length * yOffset;
      const haze = ctx.createRadialGradient(drift, level, 0, drift, level, length * .69);
      haze.addColorStop(0, `rgba(205, 188, 162, ${.10 * mist})`);
      haze.addColorStop(.46, `rgba(167, 149, 125, ${.057 * mist})`);
      haze.addColorStop(1, 'rgba(167, 149, 125, 0)');
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, width, height);
    }
  }

  const line = eased(.028, .22, t);
  if (line === 0) return;
  const exposure = petalExposure(t, restingBreath);
  const halo = line * (.18 + .82 * exposure);
  const atmosphere = ctx.createRadialGradient(x, y + length * .10, 0, x, y + length * .10, length * (.52 + .15 * exposure));
  atmosphere.addColorStop(0, `rgba(246, 205, 147, ${.15 * halo})`);
  atmosphere.addColorStop(.58, `rgba(225, 176, 115, ${.08 * halo})`);
  atmosphere.addColorStop(1, 'rgba(225, 176, 115, 0)');
  ctx.fillStyle = atmosphere;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  const swell = 1 + .020 * exposure;
  ctx.translate(x, y);
  ctx.scale(swell, swell);
  ctx.translate(-x, -y);
  drawRearPetals(ctx, shape, t, exposure, ratio);

  const pigment = ctx.createLinearGradient(x, base - length, x, base);
  pigment.addColorStop(0, `rgba(250, 212, 153, ${.08 + .56 * exposure})`);
  pigment.addColorStop(.35, `rgba(248, 228, 193, ${.04 + .66 * exposure})`);
  pigment.addColorStop(.62, `rgba(237, 210, 170, ${.02 + .58 * exposure})`);
  pigment.addColorStop(.86, `rgba(225, 178, 121, ${.03 + .27 * exposure})`);
  pigment.addColorStop(1, `rgba(247, 193, 123, ${.04 + .20 * exposure})`);
  ctx.fillStyle = pigment;
  ctx.fill(center.path);
  const kindle = 1 - eased(.18, .43, t);
  paintLowerLight(ctx, shape, center.path, line * (.58 + .32 * exposure + .22 * kindle));

  const rim = ctx.createLinearGradient(x, base - length, x, base);
  rim.addColorStop(0, `rgba(255, 236, 195, ${line * (.36 + .63 * exposure)})`);
  rim.addColorStop(.53, `rgba(248, 213, 163, ${line * (.27 + .64 * exposure)})`);
  rim.addColorStop(.81, `rgba(248, 206, 144, ${line * (.43 + .46 * exposure)})`);
  rim.addColorStop(1, `rgba(255, 231, 181, ${line * (.72 + .25 * exposure)})`);
  paintPetalRim(ctx, shape, center.path, rim, exposure, line, ratio);
  drawPetalCurrent(ctx, center, (t - .045) / .90, length, .055, .57);
  ctx.restore();
  revealPetalsFromBase(ctx, shape, t);
}

go('home', false);
