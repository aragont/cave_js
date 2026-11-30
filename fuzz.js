// fuzz.js — случайные ходы для проверки движка на исключения
'use strict';
const fs = require('fs');
eval(fs.readFileSync('advdata.js', 'utf8').replace('const ADV_DATA', 'globalThis.ADV_DATA'));
const E = require('./adventure.js');

const WORDS = [
  'с', 'ю', 'в', 'з', 'св', 'сз', 'юв', 'юз', 'вверх', 'вниз', 'войди', 'покинь',
  'дорога', 'лес', 'долина', 'овраг', 'ручей', 'скала', 'дом', 'яма', 'проход',
  'возьми', 'брось', 'открой', 'закрой', 'зажги', 'потуши', 'взмахни', 'полей',
  'пей', 'ешь', 'читай', 'разбей', 'смотри', 'где', 'список', 'счет', 'кратко',
  'лампу', 'ключи', 'клетку', 'жезл', 'птицу', 'бутылку', 'вазу', 'золото',
  'алмазы', 'серебро', 'драгоценности', 'монеты', 'яйца', 'трезубец', 'изумруд',
  'пирамиду', 'жемчуг', 'ковер', 'пряности', 'цепь', 'медведя', 'тролля', 'дракона',
  'змею', 'карлика', 'топор', 'динамит', 'батарейки', 'вода', 'масло', 'обои',
  'да', 'нет', 'плоф', 'абра', 'фек', 'фик', 'фок', 'фук', 'нажми', 'x1', 'x2', 'x3',
  'плыви', 'копай', 'помоги', 'информация', 'назад', 'продолжай', 'ползи', 'залезь',
  'прыгни', 'через', 'мост', 'дверь', 'решетку', 'цепь', 'люк', 'шар', 'качай',
  'отдери', 'смажь', 'нажать', 'тролль', 'стена', 'голубь', 'китайская', 'резервуар',
  'Y2', 'путаница', 'лабиринт', 'куда', 'фигура', 'журнал', 'терминал', 'шкаф',
];

let out = [];
E.setPrint(t => out.push(t));
let overCount = 0, errCount = 0, turns = 0;
E.onWaitingSet(() => {});
E.onGameOverSet(() => { overCount++; });
E.onFreezeSet(() => {});

const N_GAMES = 30, MAX_TURNS = 400;
for (let g = 0; g < N_GAMES; g++) {
  out = [];
  E.startGame(false);
  for (let t = 0; t < MAX_TURNS; t++) {
    if (!E.isWaiting()) break;   // игра окончена
    const w1 = WORDS[(Math.random() * WORDS.length) | 0];
    const w2 = Math.random() < 0.5 ? ' ' + WORDS[(Math.random() * WORDS.length) | 0] : '';
    out = [];
    try {
      E.submitLine(w1 + w2);
      turns++;
    } catch (e) {
      errCount++;
      console.log('ERROR game', g, 'turn', t, ':', e.message);
      console.log('last output:', out.join('').slice(-300));
      break;
    }
  }
}
console.log('games:', N_GAMES, 'turns:', turns, 'gameovers:', overCount, 'errors:', errCount);
