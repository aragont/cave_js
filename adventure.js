// adventure.js — движок игры "Adventure" (порт SOURCE/ADVENT на JS)
// Чистый JavaScript, без библиотек. Данные — advdata.js (ADV_DATA).
'use strict';

// ---------- константы (ADVCOMMO.H) ----------
const OBJT = 127, LOCT = 254, FIXT = 200, PLCL = 12, RANM = 400;
const MOVEWR = 0, OBJCWR = 1, ACTNWR = 2, SPECWR = 3;
const INIPRO = 255, NULOBJ = 255, CARIED = 1000;

// ---------- данные ----------
const D = (typeof ADV_DATA !== 'undefined') ? ADV_DATA
        : (typeof require !== 'undefined' ? require('./advdata.js') : null);

// словарь: 4-символьное слово -> код (ktab)
const VOCAB = new Map();
for (let i = 1; i <= D.nvoc; i++) VOCAB.set(D.atab[i], D.ktab[i]);
function vocab(word) {
  const key = (word + '    ').slice(0, 4);
  const v = VOCAB.get(key);
  return v === undefined ? -1 : v;
}

// ---------- состояние игры ----------
let loc, tally, rndini, abb, moves, oldobj;
let drkfla, darkflag1, actfla;
let place, prop, abrev;

function resetState() {
  loc = 1;
  tally = D.tally;
  rndini = 0;
  abb = 0;
  moves = 0;
  oldobj = 0;
  drkfla = 0;
  darkflag1 = 0;
  actfla = 0;
  place = new Array(256).fill(0);
  prop = new Array(256).fill(0);
  abrev = new Array(LOCT + 1).fill(0);
  for (let i = 1; i <= OBJT; i++) { place[i] = D.place[i]; prop[i] = D.prop[i]; }
}

// сериализация состояния (для localStorage и ссылки)
function saveState() {
  return {
    v: 1, loc, tally, abb, moves, oldobj, rndini,
    abrev: abrev.slice(1, LOCT + 1),
    place: place.slice(1, OBJT + 1),
    prop: prop.slice(1, OBJT + 1),
  };
}
function loadState(st) {
  resetState();
  loc = st.loc | 0;
  tally = st.tally | 0;
  abb = st.abb | 0;
  moves = st.moves | 0;
  oldobj = st.oldobj | 0;
  rndini = st.rndini | 0;
  for (let i = 1; i <= LOCT; i++) abrev[i] = st.abrev[i - 1] | 0;
  for (let i = 1; i <= OBJT; i++) {
    place[i] = st.place[i - 1] | 0;
    prop[i] = st.prop[i - 1] | 0;
  }
}

// кодирование состояния в строку для URL (#...)
function encodeState(st) {
  const json = JSON.stringify(st);
  const b64 = btoa(unescape(encodeURIComponent(json)));
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function decodeState(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const st = JSON.parse(decodeURIComponent(escape(atob(s))));
  if (!st || st.v !== 1 || !Array.isArray(st.place)) throw new Error('bad save');
  return st;
}

// ---------- вывод ----------
let print = function (text) { if (typeof console !== 'undefined') console.log(text); };
function setPrint(fn) { print = fn; }

function mes(addr) {
  const t = D.msgs[addr];
  if (t === undefined) return;
  if (t[0] === '>') return;          // сообщения, начинающиеся с '>', не печатаются
  print(t);
}
function rspeak(n) {
  const adr = D.rtext[n];
  if ((adr === 0 || adr === undefined) && n !== RANM) throw new Error('FATAL ERROR: 3');
  mes(adr);
}

// ---------- случайность (PCT.C) ----------
function pct(n) {
  const r = Math.floor(Math.random() * 32768);
  return (r % 100) < n;
}

// ---------- dark/at/here (DARK.C) ----------
let LAMP = 0, LIGHT = 0;
function dark() {
  if (LAMP === 0) {
    LAMP = vocab('lamp') % 1000;
    LIGHT = vocab('!light') % 1000;
  }
  if (darkflag1) { darkflag1 = 0; return false; }
  return !at(LIGHT) && (!here(LAMP) || prop[LAMP] === 0);
}
function at(object) {
  let p = place[object];
  if (p === loc) return true;
  if (p < 0) {
    p = -p;
    while (D.fixed[p] !== 0) {
      if ((D.fixed[p] & 0xFF) === loc) return true;
      p++;
    }
  }
  return false;
}
function here(object) {
  return place[object] === CARIED || at(object);
}

// ---------- конец игры ----------
const GAME_OVER = { gameOver: true, saved: false };
const GAME_OVER_SAVED = { gameOver: true, saved: true };

// ---------- descr (DESCR.C) ----------
function descr() { ds(0); }
function descr2() { ds(1); }
function ds(n) {
  if (!n) {
    if (dark()) { rspeak(16); return; }
    let kk = abrev[loc] !== 0 ? D.stext[loc] : D.ltext[loc];
    if (kk === 0) kk = D.ltext[loc];
    mes(kk);
  } else {
    let kk = D.ltext[loc];
    if (kk === 0) kk = D.ltext[loc];
    mes(kk);
  }
  if (abb !== 0) abrev[loc] = 2;
  else abrev[loc] = (abrev[loc] + 1) % 4;
  indobj();
}

// ---------- indobj (INDOBJ.C) ----------
function indobj() {
  if (dark()) return;
  for (let obj = 1; obj <= OBJT; obj++) {
    if (D.ptext[obj] !== 0) {
      let kk = prop[obj] & 0xFF;
      if (kk === INIPRO) kk = 0;
      kk = D.pstat[D.ptext[obj] + kk + 1];
      const p = place[obj];
      if (p === loc) {
        if ((prop[obj] & 0xFF) === INIPRO) { prop[obj] = 0; tally = tally - 1; }
        mes(kk);
      } else if (p < 0) {
        let q = -p;
        while (D.fixed[q] !== 0) {
          if ((D.fixed[q] & 0xFF) === loc) mes(kk);
          q++;
        }
      }
    }
  }
}

// ---------- score (SCORE.C + MSCORE.C) ----------
function score() {
  let scor = 0, maxsco = 0;
  for (let obj = D.treasr; obj <= OBJT; obj++) {
    if (place[obj] > 0) {
      maxsco += 20;
      if (place[obj] === 3 && prop[obj] === 0) scor += 20;
      else if ((prop[obj] & 0xFF) !== INIPRO) scor += 5;
    }
  }
  rspeak(32);
  mscore(scor, maxsco);
  let obj = 1;
  for (let i = 1; i <= PLCL; i++) if (D.cval[i] && scor >= D.cval[i]) obj = i;
  mes(D.ctext[obj]);
}
function mscore(scor, maxsco) {
  print('     ' + String(scor).padStart(5) + '                   ' +
        String(maxsco).padStart(5) + '               ' +
        String(moves).padStart(5) + '\n');
}

// ---------- chnloc (CHNLOC.C) ----------
function chnloc(newloc) {
  const drkold = dark();
  loc = newloc;
  if (dark() && drkfla && drkold && pct(30)) {
    rspeak(23);                 // свалился в яму в темноте
    score();
    throw GAME_OVER;
  }
  drkfla = 1;
  descr();
}

// ---------- specia (SPECIA.C) ----------
let onFreeze = function () {};  // переопределяется UI: сохранение в localStorage
function specia(n) {
  switch (n) {
    case 1: throw GAME_OVER;                          // конец игры
    case 2: score(); break;                           // счет
    case 3: score(); throw GAME_OVER;                 // счет + конец
    case 4: abb = 1; break;                           // кратко
    case 5: {                                         // инвентарь
      let flag = 0;
      for (let obj = 1; obj <= OBJT; obj++) {
        if (place[obj] === CARIED) {
          if (!flag) { rspeak(99); flag = 1; }
          mes(D.pstat[D.ptext[obj]]);
        }
      }
      if (!flag) rspeak(98);
      break;
    }
    case 6:                                           // look
      drkfla = 0;
      if (abrev[loc] === 1) rspeak(15);
      descr2();
      abrev[loc] = 1;
      break;
    case 7: if (dark()) { darkflag1++; descr2(); } break;  // lamp on
    case 8: if (dark()) rspeak(16); break;                 // lamp off
    case 9: onFreeze(); throw GAME_OVER_SAVED;             // сохранить игру
    default: throw new Error('FATAL ERROR: 104');
  }
}

// ---------- ввод ----------
const REQ_INPUT = { reqInput: true };

// tolower из TOLOWER.C — только латиница A-Z
function inputToLower(s) { return s.replace(/[A-Z]/g, c => c.toLowerCase()); }

// inpans (INPANS.C): два слова из строки
function inpans(line) {
  const buf = inputToLower(line);
  let i = 0; const n = buf.length;
  while (i < n && (buf[i] === ' ' || buf[i] === '\t')) i++;
  let wrd1 = '';
  while (i < n && buf[i] !== ' ' && buf[i] !== '\t') { if (wrd1.length < 10) wrd1 += buf[i]; i++; }
  while (i < n && (buf[i] === ' ' || buf[i] === '\t')) i++;
  let wrd2 = '';
  while (i < n && buf[i] !== ' ' && buf[i] !== '\t') { if (wrd2.length < 10) wrd2 += buf[i]; i++; }
  return { wrd1, wrd2 };
}

// yes (YES.C): печать сообщения n и ответ да/нет
function* yes(x) {
  for (;;) {
    rspeak(x);
    const s = yield REQ_INPUT;
    const t = s.replace(/^[ \t]+/, '');
    if (t.length === 0) {                    // пустой ответ
      if (x !== 22 && (yield* yes(22))) throw GAME_OVER;
      continue;
    }
    const c = t[0];
    if (c === 'y' || c === 'Y' || c === 'д' || c === 'Д') return 1;
    if (c === 'n' || c === 'N' || c === 'н' || c === 'Н') return 0;
    rspeak(40);
  }
}

// ---------- act (ACT.C) — интерпретатор условий/действий ----------
function* act(indx, object) {
  const NOT = 128, ISOBJ = 64;
  let ip = 0;
  const get = () => D.data[ip++];
  let obimpl = object;

  let restartAll = true;
  while (restartAll) {                       // begin:
    restartAll = false;
    ip = indx;                               // iniget(indx)
    for (;;) {                               // L2000: перебор наборов условий
      let cmnd = get();
      if (cmnd === 0) return 0;              // ни одно условие не подошло
      obimpl = object;
      let failed = false;
      while (cmnd !== 0) {                   // проверка условий набора
        const kod = cmnd % ISOBJ;
        const ntflag = Math.floor(cmnd / NOT) !== 0;
        let obj = obimpl;
        if (Math.floor((cmnd % NOT) / ISOBJ) !== 0) obj = get();
        let condit;
        switch (kod) {
          case 1: obimpl = obj; condit = obj === object; break;
          case 2: condit = at(obj); break;
          case 3: condit = at(obj) || place[obj] === CARIED; break;
          case 4: condit = place[obj] === CARIED; break;
          case 5: condit = pct(obj); break;
          case 6: condit = (prop[obj] & 0xFF) === get() - 1; break;
          case 7: condit = place[obj] < 0; break;
          case 8: condit = true; break;
          case 9: condit = (yield* yes(obj)) !== 0; break;
          case 10: condit = loc === obj; break;
          case 11: {
            let ncarry = 0;
            for (let i = 1; i <= OBJT; i++) if (place[i] === CARIED) ncarry++;
            condit = ncarry > obj;
            break;
          }
          case 12: condit = (rndini % 100) < obj; break;
          default: {                          // kod 13+ : 'w' — одно из слов
            condit = false;
            for (let i = 1; i <= kod - 13; i++) if (get() === obj) condit = true;
          }
        }
        if ((!condit) === (!ntflag)) { failed = true; break; }
        cmnd = get();
      }
      if (!failed) {                         // L5000: выполнение действий
        for (;;) {
          const c2 = get();
          if (c2 === 0) break;
          const kod = c2 % ISOBJ;
          let obj = obimpl;
          if (Math.floor((c2 % NOT) / ISOBJ) !== 0) obj = get();
          switch (kod) {
            case 1: place[obj] = loc; break;             // бросить здесь
            case 2: place[obj] = 0; break;               // уничтожить
            case 3: place[obj] = CARIED; break;          // взять
            case 4: rspeak(obj); break;                  // сообщение 1..255
            case 5: rspeak(obj + 255); break;            // сообщение 256..
            case 6: prop[obj] = get() - 1; break;        // prop=n
            case 7: chnloc(obj); break;                  // сменить локацию
            case 8: specia(obj); break;                  // спец-случай
            case 9: place[obj] = get() - 1; break;       // бросить в локацию n
            case 10: prop[obj] = prop[obj] + 1; break;   // prop+1
            case 11: indobj(); break;                    // показать предметы
            case 12: object = obj; restartAll = true; break; // новый объект
            default: throw new Error('FATAL ERROR: 101');
          }
          if (restartAll) break;
        }
        if (restartAll) break;               // goto begin
        if (actfla === 1) continue;          // режим событий — следующий набор
        return 1;
      }
      // условия не выполнены — пропустить остаток условий и действий
      while (get() !== 0) {}
      while (get() !== 0) {}
    }
  }
  return 0;
}

// ---------- motion/action (MOTION.C) ----------
function* motion(verb) {
  const kk = D.trvkey[loc];
  if (kk === 0 && loc !== 1) throw new Error('FATAL ERROR: 103');
  if (!(yield* act(kk, verb))) {
    if (pct(50)) rspeak(9); else rspeak(12);
  }
}
function* action(verb, object) {
  const kk = D.actkey[verb];
  if (kk === 0 && verb !== 1) throw new Error('FATAL ERROR: 102');
  if (!(yield* act(kk, object))) rspeak(12);
}

// ---------- events (EVENTS.C) ----------
function* events() {
  actfla = 1;
  yield* act(D.tevent, 0);
  actfla = 0;
}

// ---------- ini ----------
function* ini() {
  resetState();
  rndini = Math.floor(Math.random() * 32768);
  actfla = 1;
  yield* act(D.tiniti, 0);
  actfla = 0;
  descr();
}

// ---------- getans (GETANS.C) ----------
function* getans() {
  for (;;) {
    const line = yield REQ_INPUT;
    const { wrd1, wrd2 } = inpans(line);
    let word1 = -1, word2 = -1, type1 = -1, type2 = -1;
    if (wrd1[0] === '!' || wrd2[0] === '!') { rspeak(randKK()); continue; }
    let work = vocab(wrd1);
    if (work >= 1) { word1 = work % 1000; type1 = Math.floor(work / 1000); }
    work = vocab(wrd2);
    if (work >= 1) { word2 = work % 1000; type2 = Math.floor(work / 1000); }
    if (type1 >= 0) return { word1, word2, type1, type2 };
    if (wrd1 === '') rspeak(61);
    else rspeak(randKK());
  }
}
function randKK() {
  let kk = 60;
  if (pct(50)) kk = 61;
  if (pct(33)) kk = 13;
  return kk;
}

// ---------- главный цикл (ADVENT.C main) ----------
function* run(restored) {
  try {
    if (!restored) yield* ini();
    else descr();
    for (;;) {
      yield* events();
      const ans = yield* getans();
      moves++;
      let oldob = 0;
      const type1 = ans.type1, type2 = ans.type2;
      if (type1 === SPECWR) {
        rspeak(ans.word1);
      } else if (type2 === SPECWR) {
        rspeak(ans.word2);
      } else if (type1 === MOVEWR) {
        yield* motion(ans.word1);
      } else if (type2 === MOVEWR) {
        yield* motion(ans.word2);
      } else {
        if (type1 === OBJCWR && !here(ans.word1)) { rspeak(203); oldobj = 0; continue; }
        if (type2 === OBJCWR && !here(ans.word2)) { rspeak(203); oldobj = 0; continue; }
        if (type1 === ACTNWR) {
          if (type2 === OBJCWR) yield* action(ans.word1, ans.word2);
          else if (oldobj !== 0) yield* action(ans.word1, oldobj);
          else yield* action(ans.word1, NULOBJ);
        } else if (type2 === ACTNWR) {
          yield* action(ans.word2, ans.word1);
        } else if (type1 === OBJCWR) {
          rspeak(90);
          oldob = ans.word1;
        }
      }
      oldobj = oldob;
    }
  } catch (e) {
    if (e !== GAME_OVER && e !== GAME_OVER_SAVED) throw e;
    return e;
  }
}

// ---------- драйвер ----------
let gen = null;
let onGameOver = function (saved) {};
let onWaiting = function () {};

function startGame(restored) {
  gen = run(!!restored);
  advance(undefined);
}
function advance(input) {
  let res;
  try {
    res = gen.next(input);
  } catch (e) {
    gen = null;
    print('\n' + (e && e.message ? e.message : String(e)) + '\n');
    onGameOver(false);
    return;
  }
  if (res.done) {
    gen = null;
    onGameOver(!!(res.value && res.value.saved));
    return;
  }
  onWaiting();
}
function isWaiting() { return gen !== null; }

// установка обработчиков UI (браузер)
function setHandlers(h) {
  if (h.print) setPrint(h.print);
  if (h.freeze) onFreeze = h.freeze;
  if (h.gameOver) onGameOver = h.gameOver;
  if (h.waiting) onWaiting = h.waiting;
}

// ввод строки от пользователя
function submitLine(line) {
  if (gen === null) return false;
  advance(line);
  return true;
}

// Node.js: экспорт для тестов
if (typeof module !== 'undefined' && typeof window === 'undefined') {
  module.exports = {
    D, vocab, resetState, saveState, loadState, encodeState, decodeState,
    setPrint, startGame, submitLine, isWaiting,
    onFreezeSet: fn => { onFreeze = fn; },
    onGameOverSet: fn => { onGameOver = fn; },
    onWaitingSet: fn => { onWaiting = fn; },
    getLoc: () => loc, getMoves: () => moves,
    placeRef: () => place, propRef: () => prop,
  };
}
