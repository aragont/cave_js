// build.js — порт INITADV: компиляция SOURCE/BASE -> advdata.js
// Запуск: node build.js
'use strict';
const fs = require('fs');
const path = require('path');

// ---------- CP866 -> Unicode ----------
const CP866_HIGH = (
  'АБВГДЕЖЗИЙКЛМНОП' + // 80-8F
  'РСТУФХЦЧШЩЪЫЬЭЮЯ' + // 90-9F
  'абвгдежзийклмноп' + // A0-AF
  '░▒▓│┤╡╢╖╕╣║╗╝╜╛┐' + // B0-BF
  '└┴┬├─┼╞╟╚╔╩╦╠═╬╧' + // C0-CF
  '╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀' + // D0-DF
  'рстуфхцчшщъыьэюя' + // E0-EF
  'ЁёЄєЇїЎў°∙·√№¤■ '    // F0-FF
).split('');
function decode866(buf) {
  let s = '';
  for (let i = 0; i < buf.length; i++) {
    const b = buf[i];
    s += b < 0x80 ? String.fromCharCode(b) : CP866_HIGH[b - 0x80];
  }
  return s;
}

// ---------- параметры (как в ADVCOMMO.H) ----------
const VOCW = 550, LOCT = 254, OBJT = 127, FIXT = 200, STTT = OBJT * 2,
      ACTW = 60, RANM = 400, PLCL = 12;
const MOVEWR = 0, OBJCWR = 1, ACTNWR = 2, SPECWR = 3;
const INIPRO = 255, NULOBJ = 255, CARIED = 1000;
const INPLEN = 81;

// ---------- состояние компилятора (common blocks) ----------
const rtext = new Array(RANM + 1).fill(0);
const ltext = new Array(LOCT + 1).fill(0);
const stext = new Array(LOCT + 1).fill(0);
const ctext = new Array(PLCL + 1).fill(0);
const cval  = new Array(PLCL + 1).fill(0);
const ptext = new Array(OBJT + 1).fill(0);
const pstat = new Array(STTT + 1).fill(0);
const trvkey = new Array(LOCT + 1).fill(0);
const actkey = new Array(ACTW + 1).fill(0);
const ktab = new Array(VOCW + 1).fill(0);
const atab = new Array(VOCW + 1).fill('    ');
let nvoc = 0;
let tally = 0, treasr = 0;
const place = new Array(LOCT + 1).fill(0);
const fixed = new Array(FIXT + 1).fill(0);
const prop  = new Array(OBJT + 1).fill(0);
let tevent = 0, eevent = 0, tiniti = 0;

const vocabMap = new Map(); // 4-char word -> ktab value
function vocab(word4) {
  const v = vocabMap.get(word4);
  return v === undefined ? -1 : v;
}
function vocabAdd(word4, kval) {
  if (vocabMap.has(word4)) {
    throw new Error('слово уже определено: "' + word4 + '"');
  }
  nvoc++;
  if (nvoc > VOCW) throw new Error('переполнение словаря');
  ktab[nvoc] = kval; atab[nvoc] = word4;
  vocabMap.set(word4, kval);
}

// ---------- выходные файлы (в памяти) ----------
const msgs = {};      // addr -> текст сообщения (text.adv)
let outt = 0;         // счётчик байт text.adv
const data = [];      // data.adv — байткод условий/действий
let mesimp = 0;       // счётчик спец-сообщений (с конца rtext)

function outd(bt) { data.push(bt & 0xFF); }

// ---------- чтение строк (порт GETLIN.C) ----------
class LineReader {
  constructor(text, fname) {
    this.fname = fname;
    this.lines = text.split('\n').map(l => l.endsWith('\r') ? l.slice(0, -1) : l);
    this.pos = 0;        // индекс следующей строки (аналог ftell)
    this.f3pos = 0;      // сохранённая позиция для отката
    this.line = '';      // текущая строка, дополненная пробелами до INPLEN
    this.p = 1;          // текущая позиция в строке (1-based)
  }
  getlin() {
    for (;;) {
      if (this.pos >= this.lines.length) return false;
      let raw = this.lines[this.pos++];
      // раскрытие табуляций по 8-колоночным позициям (как в getlin)
      let out = '';
      for (const ch of raw) {
        if (ch === '\t') {
          const target = (Math.floor(out.length / 8) + 1) * 8;
          while (out.length < target) out += ' ';
        } else out += ch;
      }
      this.line = out.padEnd(INPLEN, ' ');
      // пропуск комментариев и пустых строк
      if (this.line[0] === '*' || (this.line[0] === ' ' && this.line[3] === ' ')) continue;
      this.p = 1;
      return true;
    }
  }
  // scan: пропуск пробелов; '\' — продолжение на следующей строке
  scan() {
    for (;;) {
      while (this.p <= INPLEN && this.line[this.p - 1] === ' ') this.p++;
      if (this.p <= INPLEN && this.line[this.p - 1] === '\\') {
        if (!this.getlin()) return false;
        continue;
      }
      return this.p <= INPLEN;
    }
  }
  // getwrd: следующее слово (до 4 символов, дополненное пробелами) или null
  getwrd() {
    if (!this.scan()) return null;
    let word = '    ';
    const p0 = this.p - 1;
    while (this.p <= INPLEN) {
      const ch = this.line[this.p - 1];
      if (ch === ' ' || ch === '=' || ch === ')') break;
      const idx = this.p - p0;
      if (idx <= 4) word = word.slice(0, idx - 1) + ch + word.slice(idx);
      this.p++;
    }
    return word;
  }
  // getobj: слово -> номер объекта/число (порт GETOBJ.C)
  getobj() {
    const w = this.getwrd();
    if (w === null) return -1;
    if (w[0] >= '0' && w[0] <= '9') return parseInt(w, 10);
    if (w[0] === '*') return 255;
    const v = vocab(w);
    if (v < 0) throw new Error(this.fname + ': unknown word=' + JSON.stringify(w));
    return v % 1000;
  }
  // putmes: запись сообщения в text.adv (порт PUTMES.C)
  putmes() {
    const addr = Math.floor(outt / 2); // в C outt/2 — целочисленное деление
    const mrk0 = this.line.slice(0, 3);
    let text = '';
    for (;;) {
      const mrk = this.line.slice(0, 3);
      if (mrk !== mrk0) break;
      let en = INPLEN;
      while (en >= 4 && this.line[en - 1] === ' ') en--;
      if (en < 4) en = 3;
      const content = this.line.slice(3, en); // позиции 4..en
      text += content + '\n';
      outt += content.length + 1; // байт в CP866 == числу символов
      this.f3pos = this.pos;
      if (!this.getlin()) break;
    }
    this.pos = this.f3pos; // откат на начало несовпавшей строки
    outt += 1;             // завершающий 0
    msgs[addr] = text;
    return addr;
  }
  // putcnd: запись условий/действий в data.adv (порт PUTCND.C)
  putcnd() {
    const addr = data.length;
    const mrk0 = this.line[0];
    for (;;) {
      const mrk = this.line[0];
      if (mrk !== mrk0) break;
      this.p = 2;
      this.condit();
      this.f3pos = this.pos;
      if (!this.getlin()) break;
    }
    this.pos = this.f3pos;
    outd(0);
    return addr;
  }
  condit() {
    const NOT = 128, ISOBJ = 64;
    const cndcod = ['o', 'a', 'h', 't', '%', 'p', 'f', '+', 'y', 'l', '>', '$', 'w'];
    const actcod = ['d', '*', 'c', 'm', 'm', 'p', 'l', '#', 't', 'a', 'i', 'n', '"'];
    const err = m => { throw new Error(this.fname + ' ошибка в условии: ' + m + ' | строка: ' + this.line.trim()); };

    // --- условия ---
    while (this.scan() && this.line[this.p - 1] !== '=') {
      const mark = this.line[this.p - 1]; this.p++;
      let kod = cndcod.indexOf(mark) + 1;
      if (kod === 0) err('маркер условия ' + mark);
      const lp = this.line[this.p - 1]; this.p++;
      if (lp === '-') kod += NOT;
      else if (lp !== '+') err('знак ' + lp);

      if (this.line[this.p - 1] === '(') {          // список слов
        this.p++;
        const words = [];
        for (;;) {
          if (!this.scan()) err('конец строки в списке слов');
          if (this.line[this.p - 1] === ')') break;
          words.push(this.getobj());
        }
        this.p++;
        outd(kod + words.length);
        for (const w of words) outd(w);
      } else {                                       // обычное условие
        let obj = 0;
        if (this.line[this.p - 1] !== ' ' && this.line[this.p - 1] !== '=') {
          obj = this.getobj(); kod += ISOBJ;
        }
        let number = 0;
        if (this.line[this.p - 1] === '=') {
          this.p++; number = this.getobj() + 1;
        }
        outd(kod);
        if (obj > 0) outd(obj);
        if (number > 0) outd(number);
      }
    }
    outd(0);

    // --- действия ---
    this.p++;
    while (this.scan()) {
      const mark = this.line[this.p - 1]; this.p += 2;
      let kod = actcod.indexOf(mark) + 1;
      if (kod === 0) err('маркер действия ' + mark);
      let obj = 0, number = 0, m = mark;
      if (mark === '"') {                            // сообщение в след. строках
        if (!this.getlin()) err('нет строки сообщения после "');
        obj = RANM - mesimp;
        kod = 4 + ISOBJ;
        m = 'm';
        rtext[obj] = this.putmes();
        mesimp++;
        this.p = INPLEN + 1;
      } else {
        if (this.line[this.p - 1] !== ' ' && this.line[this.p - 1] !== '=') {
          obj = this.getobj(); kod += ISOBJ;
        }
        if (this.line[this.p - 1] === '=') {
          this.p++; number = this.getobj() + 1;
        }
      }
      if (m === 'm' && obj >= 256) { kod++; obj -= 255; }
      outd(kod);
      if (obj > 0) outd(obj);
      if (number > 0) outd(number);
    }
    outd(0);
  }
}

function openSrc(name) {
  const buf = fs.readFileSync(path.join(__dirname, 'SOURCE', 'BASE', name));
  return new LineReader(decode866(buf), name);
}

// ---------- ivocab: словарь (порт IVOCAB.C) ----------
function ivocab() {
  const lr = openSrc('ADVVOCAB');
  let direct = 0, mm = 0;
  while (lr.getlin()) {
    const mark = lr.line[0];
    if (mark === 'm') {                 // сообщение к спец-слову
      rtext[mm] = lr.putmes();
    } else {
      let kword;
      if (mark === 'd') { direct++; kword = direct; }            // направления
      else if (mark === 's') {                                    // спец-слова
        mm = RANM - mesimp;
        kword = mm + SPECWR * 1000;
        mesimp++;
      } else throw new Error('ADVVOCAB: ошибка маркер: ' + lr.line.trim());
      lr.p = 4;
      let w;
      while ((w = lr.getwrd())) vocabAdd(w, kword);
    }
  }
}

// ---------- iobjec: объекты (порт IOBJEC.C) ----------
function iobjec() {
  const lr = openSrc('ADVOBJEC');
  let object = 0, indstt = 0, indfix = 0;
  while (lr.getlin()) {
    const mark = lr.line[0];
    lr.p = 4;
    if (mark === '+') {                       // имена объекта
      object++;
      let w;
      while ((w = lr.getwrd())) vocabAdd(w, object + OBJCWR * 1000);
      if (treasr >= 1) { prop[object] = INIPRO; tally++; }
    } else if (mark === '=') {                // начало сокровищ
      treasr = object + 1;
    } else if (mark === 'i') {                // сообщение о предмете
      indstt++;
      ptext[object] = indstt;
      pstat[indstt] = lr.putmes();
    } else if (mark >= '0' && mark <= '9') {  // состояния объекта
      indstt++;
      pstat[indstt] = lr.putmes();
    } else if (mark === 's') {                // начальное состояние
      prop[object] = lr.getobj();
    } else if (mark === 'l') {                // начальная локация (переносимый)
      place[object] = lr.getobj();
    } else if (mark === 'f') {                // локации фиксированного объекта
      place[object] = -(indfix + 1);
      for (;;) {
        const posit = lr.getobj();
        if (!(posit >= 1)) break;
        indfix++;
        fixed[indfix] = posit;
      }
      indfix++;
      fixed[indfix] = 0;
    } else throw new Error('ADVOBJEC: ошибка: ' + lr.line.trim());
  }
  console.log('objects:', object, ' fixed pos:', indfix, ' states:', indstt);
}

// ---------- iactio: глаголы действий (порт IACTIO.C) ----------
function iactio() {
  const lr = openSrc('ADVACTIO');
  let aw = 0;
  while (lr.getlin()) {
    const mark = lr.line[0];
    if (mark === '+') {
      aw++;
      lr.p = 4;
      let w;
      while ((w = lr.getwrd())) vocabAdd(w, aw + ACTNWR * 1000);
    } else if (mark === 'a') {
      actkey[aw] = lr.putcnd();
    } else throw new Error('ADVACTIO: ошибка: ' + lr.line.trim());
  }
  console.log('action words:', aw);
}

// ---------- iclass: классы игрока (порт ICLASS.C) ----------
function iclass() {
  const lr = openSrc('ADVCLASS');
  let nmes = 0;
  while (lr.getlin()) {
    nmes++;
    cval[nmes] = parseInt(lr.line.slice(0, 3), 10);
    ctext[nmes] = lr.putmes();
  }
  console.log('classes:', nmes);
}

// ---------- icave: локации (порт ICAVE.C) ----------
function icave() {
  const lr = openSrc('ADVCAVE');
  let lc = 0;
  while (lr.getlin()) {
    const mark = lr.line[0];
    if (mark === '+') {
      lr.p = 3;
      lc = lr.getobj();
      if (lc < 0) throw new Error('ADVVOCAB icave: ошибка: ' + lr.line.trim());
    } else if (mark === 's') {
      stext[lc] = lr.putmes();
    } else if (mark === 'l') {
      ltext[lc] = lr.putmes();
    } else if (mark === 't') {
      trvkey[lc] = lr.putcnd();
    } else throw new Error('ADVCAVE: ошибка: ' + lr.line.trim());
  }
  console.log('locations:', lc);
}

// ---------- imessa: сообщения (порт IMESSA.C) ----------
function imessa() {
  const lr = openSrc('ADVMESSA');
  let nmes = 0;
  while (lr.getlin()) {
    nmes = parseInt(lr.line.slice(0, 3), 10);
    if (rtext[nmes] !== 0) console.log('сообщение', nmes, 'уже определено');
    rtext[nmes] = lr.putmes();
  }
  console.log('last message #:', nmes);
}

// ---------- ievent: инициализация и события (порт IEVENT.C) ----------
function ievent() {
  const lr = openSrc('ADVEVENT');
  while (lr.getlin()) {
    const mark = lr.line[0];
    if (mark === 'i') {
      tiniti = lr.putcnd();
    } else if (mark === 'e') {
      tevent = lr.putcnd();
      eevent = data.length;
    } else throw new Error('ADVEVENT: ошибка: ' + lr.line.trim());
  }
  console.log('tiniti:', tiniti, 'tevent:', tevent, 'eevent:', eevent);
}

// ---------- main (порядок как в INITADV.C) ----------
ivocab();
iobjec();
iactio();
iclass();
icave();
imessa();
ievent();

console.log('vocab words:', nvoc, ' messages bytes:', outt, ' data bytes:', data.length);

// ---------- генерация advdata.js ----------
const out = {
  msgs, rtext, ltext, stext, ctext, cval, ptext, pstat,
  trvkey, actkey, ktab, atab, nvoc,
  tally, treasr, place, fixed, prop,
  tevent, eevent, tiniti,
  data,
};
const js = '// Автоматически сгенерировано build.js из SOURCE/BASE — не редактировать!\n' +
  'const ADV_DATA = ' + JSON.stringify(out) + ';\n';
fs.writeFileSync(path.join(__dirname, 'advdata.js'), js, 'utf8');
console.log('advdata.js written:', js.length, 'chars');
