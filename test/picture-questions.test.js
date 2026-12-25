// One picture question taking the place of another on the phone (public/user/picture-questions.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

// The browser script in a small world: just enough page to press the buttons it makes.
function open() {
  let now = 1000;
  const element = () => ({
    style: {},
    kids: [],
    setAttribute() {},
    append(...kids) {
      this.kids.push(...kids);
    },
  });
  const world = vm.createContext({
    document: { createElement: element },
    Date: { now: () => now },
    icon: () => '',
    drawPicture: () => '',
    navigator: {},
  });
  const code = readFileSync(new URL('../public/user/picture-questions.js', import.meta.url), 'utf8');
  vm.runInContext(code, world);
  const overlay = element();
  const show = (slot, answered) => {
    overlay.kids = [];
    world.showQuestion(overlay, slot, ['yes', 'no'], { onAnswer: answered, onSkip() {} });
    return overlay.kids[0].kids[0]; // the first answer
  };
  return { show, wait: (ms) => (now += ms) };
}

test('a tap meant for the screen before does not answer the question that has just appeared', () => {
  const { show, wait } = open();
  const heard = [];
  const first = show('breathing', () => heard.push('breathing'));
  first.onclick(); // also the first question: it covers the button just pressed
  assert.deepEqual(heard, []);
  wait(500);
  first.onclick();
  const second = show('conscious', () => heard.push('conscious'));
  second.onclick(); // the finger was already on its way down
  assert.deepEqual(heard, ['breathing']);
  wait(500);
  second.onclick();
  assert.deepEqual(heard, ['breathing', 'conscious']);
});
