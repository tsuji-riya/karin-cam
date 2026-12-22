import { AUTO, BACKGROUNDS, HEIGHT, WIDTH, backgroundAt } from './backgrounds.js';

const { background = AUTO } = await chrome.storage.local.get('background');
const now = BACKGROUNDS[backgroundAt(AUTO, new Date().getHours())];
const choices = { [AUTO]: { label: `自動（いまは${now.label}）`, draw: now.draw }, ...BACKGROUNDS };
for (const [id, { label, draw }] of Object.entries(choices)) {
  const input = Object.assign(document.createElement('input'), { type: 'radio', name: 'background', checked: id === background });
  input.addEventListener('change', () => chrome.storage.local.set({ background: id }));
  const preview = Object.assign(document.createElement('canvas'), { width: WIDTH, height: HEIGHT });
  draw(preview.getContext('2d'));
  const item = document.createElement('label');
  item.append(input, preview, label);
  document.querySelector('fieldset').append(item);
}
