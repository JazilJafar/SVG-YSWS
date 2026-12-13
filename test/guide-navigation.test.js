const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

class Element {
  constructor() {
    this.hidden = true;
    this.disabled = false;
    this.textContent = '';
    this.listeners = {};
    this.attributes = {};
    this.heading = null;
  }

  addEventListener(type, listener) {
    this.listeners[type] = listener;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  querySelector() {
    return this.heading;
  }

  focus() {
    this.focused = true;
  }
}

function loadGuideNavigation() {
  const html = fs.readFileSync('guide.html', 'utf8');
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)?.[1];
  assert.ok(script, 'guide navigation script exists');

  const steps = Array.from({ length: 8 }, () => {
    const step = new Element();
    step.heading = new Element();
    return step;
  });
  const elements = new Map([
    ['step-navigation', new Element()],
    ['previous-step', new Element()],
    ['next-step', new Element()],
    ['step-position', new Element()],
  ]);
  const listeners = {};
  const document = {
    querySelectorAll: () => steps,
    getElementById: (id) => elements.get(id),
    addEventListener(type, listener) {
      listeners[type] = listener;
    },
  };
  vm.runInNewContext(script, { document });
  return { elements, listeners, steps };
}

test('guide steps navigate with buttons and left/right arrow keys', () => {
  const { elements, listeners, steps } = loadGuideNavigation();
  const previous = elements.get('previous-step');
  const next = elements.get('next-step');

  assert.equal(elements.get('step-navigation').hidden, false);
  assert.equal(steps[0].hidden, false);
  assert.equal(steps.slice(1).every((step) => step.hidden), true);
  assert.equal(previous.disabled, true);
  assert.equal(elements.get('step-position').textContent, 'Step 1 of 8');

  next.listeners.click();
  assert.equal(steps[1].hidden, false);
  assert.equal(steps[0].hidden, true);
  assert.equal(steps[1].heading.focused, true);
  assert.equal(elements.get('step-position').textContent, 'Step 2 of 8');

  let defaultPrevented = false;
  listeners.keydown({
    key: 'ArrowRight',
    target: { closest: () => null },
    preventDefault() {
      defaultPrevented = true;
    },
  });
  assert.equal(defaultPrevented, true);
  assert.equal(steps[2].hidden, false);
  assert.equal(elements.get('step-position').textContent, 'Step 3 of 8');

  listeners.keydown({
    key: 'ArrowLeft',
    target: { closest: () => null },
    preventDefault() {},
  });
  assert.equal(steps[1].hidden, false);
  previous.listeners.click();
  assert.equal(steps[0].hidden, false);
  assert.equal(previous.disabled, true);
});

test('guide call to action routes sign-in to the project section', () => {
  const html = fs.readFileSync('guide.html', 'utf8');
  const match = html.match(/class="ship-button" href="([^"]+)"/);

  assert.ok(match, 'Ship your project link exists');
  assert.equal(
    match[1],
    'https://svg-ysws.vercel.app/api/auth/login?next=projects'
  );
  assert.match(html, /Would you like to make something like this\?/);
  assert.match(html, /Track the time you spend building with <a href="https:\/\/hackatime\.hackclub\.com"/);
});
