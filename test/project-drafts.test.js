const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

class Element {
  constructor() {
    this.hidden = false;
    this.disabled = false;
    this.required = false;
    this.value = '';
    this.textContent = '';
    this.dataset = {};
    this.children = [];
    this.listeners = {};
    this.attributes = {};
  }

  addEventListener(type, listener) {
    this.listeners[type] = listener;
  }

  click() {
    return this.listeners.click?.({ preventDefault() {} });
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  append(...children) {
    this.children.push(...children);
  }

  replaceChildren(...children) {
    this.children = children;
  }

  focus() {}

  querySelector(selector) {
    return selector === 'h3' ? new Element() : null;
  }
}

async function createDashboard(
  eligible = true,
  hackatimeProjects = [],
  hackatimeLinked = false,
  confirmDelete = () => true,
  locationSearch = ''
) {
  const html = fs.readFileSync('home.html', 'utf8');
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)?.[1];
  assert.ok(script, 'home dashboard script exists');

  const elements = new Map();
  for (const [, , attributes] of html.matchAll(/<([a-z][\w-]*)\b([^>]*)>/gi)) {
    const id = attributes.match(/\bid="([^"]+)"/)?.[1];
    if (!id) continue;
    const element = new Element();
    element.id = id;
    element.hidden = /\bhidden(?:\s|=|$)/.test(attributes);
    element.disabled = /\bdisabled(?:\s|=|$)/.test(attributes);
    element.required = /\brequired(?:\s|=|$)/.test(attributes);
    elements.set(id, element);
  }

  const viewButtons = ['projects', 'shop', 'gallery'].map((view) => {
    const button = new Element();
    button.dataset.view = view;
    return button;
  });
  const galleryButton = new Element();
  const stored = new Map();
  const locations = [];
  let id = 0;
  const document = {
    getElementById: (name) => elements.get(name),
    querySelectorAll: () => viewButtons,
    querySelector: () => galleryButton,
    createElement: () => new Element(),
  };
  const localStorage = {
    getItem: (key) => stored.get(key) || null,
    setItem: (key, value) => stored.set(key, value),
  };
  const window = {
    crypto: { randomUUID: () => `draft-${++id}` },
    location: { search: locationSearch, assign: (url) => locations.push(url) },
    confirm: confirmDelete,
  };

  const fetch = async (url) => {
    if (url === '/api/hackatime/status') {
      return {
        status: 200,
        ok: true,
        json: async () => ({ configured: true, linked: hackatimeLinked }),
      };
    }
    if (url === '/api/hackatime/projects') {
      return {
        status: 200,
        ok: true,
        json: async () => ({ projects: hackatimeProjects }),
      };
    }
    return eligible
      ? { status: 200, ok: true, json: async () => ({ eligible: true }) }
      : { status: 401, ok: false, json: async () => ({ eligible: false }) };
  };
  vm.runInNewContext(script, {
    document,
    localStorage,
    window,
    console,
    fetch,
    URLSearchParams,
  });
  await new Promise((resolve) => setImmediate(resolve));
  return { elements, galleryButton, locations, stored };
}

test('project drafts can be created, reopened, edited, and kept separately', async () => {
  const { elements, stored } = await createDashboard();
  const create = elements.get('create-project');
  const save = elements.get('save-draft');
  const form = elements.get('project-form');
  const draftList = elements.get('draft-list');

  create.click();
  elements.get('start-scratch').click();
  assert.equal(form.hidden, false);
  elements.get('project-name').value = 'First project';
  elements.get('project-description').value = 'First description';
  save.click();
  assert.equal(draftList.children.length, 1);

  create.click();
  elements.get('start-scratch').click();
  elements.get('project-name').value = 'Second project';
  elements.get('project-description').value = 'Second description';
  save.click();
  assert.equal(draftList.children.length, 2);

  const firstDraft = draftList.children.find(
    (card) => card.children[0].children[0].textContent === 'First project'
  );
  firstDraft.children[0].click();
  assert.equal(elements.get('project-description').value, 'First description');
  elements.get('project-description').value = 'Updated first description';
  save.click();

  const drafts = JSON.parse(stored.get('svg-ysws-project-drafts'));
  assert.equal(drafts.length, 2);
  assert.equal(
    drafts.find((draft) => draft.projectName === 'First project').description,
    'Updated first description'
  );
  assert.equal(
    drafts.find((draft) => draft.projectName === 'Second project').description,
    'Second description'
  );
});

test('draft deletion requires confirmation and updates saved drafts', async () => {
  let shouldDelete = false;
  const confirmations = [];
  const { elements, stored } = await createDashboard(
    true,
    [],
    false,
    (message) => {
      confirmations.push(message);
      return shouldDelete;
    }
  );
  elements.get('create-project').click();
  elements.get('start-scratch').click();
  elements.get('project-name').value = 'Temporary draft';
  elements.get('project-description').value = 'Draft to delete.';
  elements.get('save-draft').click();

  const draftList = elements.get('draft-list');
  draftList.children[0].children[1].click();
  assert.equal(draftList.children.length, 1);
  assert.equal(JSON.parse(stored.get('svg-ysws-project-drafts')).length, 1);
  assert.equal(confirmations[0], 'Delete "Temporary draft"? This cannot be undone.');

  shouldDelete = true;
  draftList.children[0].children[1].click();
  assert.equal(draftList.children.length, 0);
  assert.equal(elements.get('draft-empty').hidden, false);
  assert.deepEqual(JSON.parse(stored.get('svg-ysws-project-drafts')), []);
  assert.equal(elements.get('draft-status').textContent, 'Temporary draft was deleted.');
});

test('image picker shows the selected filename and clears it for a new draft', async () => {
  const { elements } = await createDashboard();
  const screenshot = elements.get('project-screenshot');
  const screenshotName = elements.get('project-screenshot-name');

  screenshot.files = [{ name: 'svg-preview.png' }];
  screenshot.listeners.change();
  assert.equal(screenshotName.textContent, 'svg-preview.png');

  screenshot.files = [];
  elements.get('create-project').click();
  elements.get('start-scratch').click();
  assert.equal(screenshot.value, '');
  assert.equal(screenshotName.textContent, 'No image selected');
});

test('linked Hackatime projects show details and save with a draft', async () => {
  const { elements, stored } = await createDashboard(true, [
    {
      name: 'svg-game',
      total_seconds: 7200,
      languages: ['SVG', 'JavaScript'],
      archived: false,
      most_recent_heartbeat: '2026-12-01T10:00:00Z',
      repo_url: 'https://github.com/example/svg-game',
    },
  ], true);
  elements.get('create-project').click();
  elements.get('start-scratch').click();
  elements.get('project-description').value = 'A game made with SVG.';

  const projectSelect = elements.get('hackatime-project');
  assert.equal(projectSelect.disabled, false);
  projectSelect.value = 'svg-game';
  projectSelect.listeners.change();
  assert.match(elements.get('hackatime-status').textContent, /2\.0 hours tracked/);
  assert.match(elements.get('hackatime-status').textContent, /SVG, JavaScript/);
  assert.equal(elements.get('project-name').value, 'svg-game');
  assert.equal(elements.get('project-code').value, 'https://github.com/example/svg-game');

  elements.get('project-description').value = 'A game made with SVG.';
  elements.get('save-draft').click();
  const draft = JSON.parse(stored.get('svg-ysws-project-drafts'))[0];
  assert.equal(draft.hackatimeProject, 'svg-game');
  assert.equal(draft.hackatimeSeconds, 7200);
  assert.deepEqual(draft.hackatimeLanguages, ['SVG', 'JavaScript']);
  assert.equal(draft.hackatimeRepoUrl, 'https://github.com/example/svg-game');
  assert.match(
    elements.get('draft-list').children[0].children[0].children[2].textContent,
    /2\.0 hours tracked/
  );

  elements.get('draft-list').children[0].children[0].click();
  assert.match(elements.get('hackatime-status').textContent, /Saved: 2\.0 hours tracked/);
});

test('project submission cannot skip Hackatime linking', async () => {
  const { elements, locations } = await createDashboard();
  const projectForm = elements.get('project-form');
  const hackatimeProject = elements.get('hackatime-project');

  assert.equal(hackatimeProject.required, true);
  elements.get('create-project').click();
  elements.get('start-scratch').click();
  projectForm.listeners.submit({ preventDefault() {} });

  assert.deepEqual(locations, []);
  assert.match(
    elements.get('hackatime-status').textContent,
    /Link Hackatime and choose a project before submitting/
  );
});

test('project submission explains when no active Hackatime projects are available', async () => {
  const { elements, locations } = await createDashboard(true, [], true);
  const projectForm = elements.get('project-form');

  elements.get('create-project').click();
  elements.get('start-scratch').click();
  elements.get('project-name').value = 'SVG game';
  elements.get('project-description').value = 'A game made with SVG.';
  projectForm.listeners.submit({ preventDefault() {} });

  assert.deepEqual(locations, []);
  assert.match(
    elements.get('hackatime-status').textContent,
    /No active Hackatime projects found\. Start tracking one, then refresh projects/
  );
});

test('project submission requires an active Hackatime project', async () => {
  const { elements, locations, stored } = await createDashboard(true, [
    {
      name: 'svg-game',
      total_seconds: 7200,
      languages: ['SVG'],
      archived: false,
      most_recent_heartbeat: '2026-12-01T10:00:00Z',
      repo_url: 'https://github.com/example/svg-game',
    },
  ], true);
  const projectForm = elements.get('project-form');
  const hackatimeProject = elements.get('hackatime-project');

  elements.get('create-project').click();
  elements.get('start-scratch').click();
  elements.get('project-name').value = 'SVG game';
  elements.get('project-description').value = 'A game made with SVG.';
  projectForm.listeners.submit({ preventDefault() {} });

  assert.deepEqual(locations, []);
  assert.match(
    elements.get('hackatime-status').textContent,
    /Choose a Hackatime project before submitting/
  );

  hackatimeProject.value = 'svg-game';
  hackatimeProject.listeners.change();
  projectForm.listeners.submit({ preventDefault() {} });

  assert.deepEqual(locations, ['https://forms.hackclub.com/']);
  const draft = JSON.parse(stored.get('svg-ysws-project-drafts'))[0];
  assert.equal(draft.hackatimeProject, 'svg-game');
  assert.equal(draft.hackatimeSeconds, 7200);
});

test('individual dashboard can link Hackatime from a draft', async () => {
  const { elements, locations, stored } = await createDashboard(true);
  assert.equal(elements.get('link-hackatime').hidden, false);
  elements.get('create-project').click();
  elements.get('start-scratch').click();
  elements.get('project-name').value = 'My draft';
  elements.get('project-description').value = 'Draft before linking.';
  elements.get('link-hackatime-form').click();

  assert.equal(locations[0], '/api/hackatime/connect?draft=draft-1');
  const draft = JSON.parse(stored.get('svg-ysws-project-drafts'))[0];
  assert.equal(draft.projectName, 'My draft');
  assert.equal(draft.description, 'Draft before linking.');
});

test('project draft controls stay unavailable until Hack Club eligibility is confirmed', async () => {
  const { elements } = await createDashboard(false);

  assert.equal(elements.get('dashboard-app').hidden, true);
  assert.equal(elements.get('auth-gate').hidden, false);
  assert.match(
    elements.get('auth-gate-message').textContent,
    /Sign in with Hack Club Auth/
  );
});

test('projects link opens the project section after eligibility is confirmed', async () => {
  const { elements } = await createDashboard(true, [], false, undefined, '?view=projects');

  assert.equal(elements.get('dashboard-welcome').hidden, true);
  assert.equal(elements.get('projects-view').hidden, false);
  assert.equal(elements.get('shop-view').hidden, true);
});
