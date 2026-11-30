// test.js — headless-прогон движка
'use strict';
const fs = require('fs');
eval(fs.readFileSync('advdata.js', 'utf8').replace('const ADV_DATA', 'globalThis.ADV_DATA'));
const E = require('./adventure.js');

let out = [];
E.setPrint(t => out.push(t));
let waiting = false, over = false, saved = false;
E.onWaitingSet(() => { waiting = true; });
E.onGameOverSet(s => { over = true; saved = s; });
E.onFreezeSet(() => { /* UI save */ });

function cmd(line) {
  out = [];
  waiting = false;
  E.submitLine(line);
  const text = out.join('');
  console.log('> ' + line);
  console.log(text);
  return text;
}

// старт
out = [];
E.startGame(false);
console.log(out.join(''));

cmd('да');                 // инструкции + стартовая локация
cmd('войди');              // дом (лок. 3)
cmd('возьми лампу');
cmd('возьми ключи');
cmd('возьми еду');
cmd('возьми бутылку');
cmd('зажги лампу');
cmd('список');
cmd('з');                  // обратно к дому (лок. 1)
cmd('овраг');              // лок. 4
cmd('ю');                  // лок. 7
cmd('скала');              // лок. 8 — у решетки
cmd('войди');              // решетка заперта
cmd('открой решетку');     // нет ключей? ключи должны быть
cmd('вниз');               // лок. 9
cmd('з');                  // лок. 10 — лаз с булыжниками
cmd('з');                  // лок. 11 — грот обломков
cmd('счет');

// проверка сохранения/загрузки
const st = E.saveState();
const enc = E.encodeState(st);
const st2 = E.decodeState(enc);
E.loadState(st2);
console.log('SAVE/LOAD OK, loc =', E.getLoc(), 'moves =', E.getMoves(), 'enc len =', enc.length);

console.log('over =', over);
