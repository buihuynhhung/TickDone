const root = document.documentElement;
const theme = document.querySelector<HTMLButtonElement>('#theme')!;
const menu = document.querySelector<HTMLButtonElement>('#menu')!;
const links = document.querySelector('nav')!;
const languages = document.querySelector<HTMLDetailsElement>('.language')!;

theme.onclick = () => {
  const light = root.toggleAttribute('data-light');
  try { localStorage.setItem('tickdone-theme', light ? 'light' : 'dark'); } catch {}
};
function showMenu(open: boolean) {
  menu.setAttribute('aria-expanded', String(open));
  links.classList.toggle('open', open);
}
menu.onclick = () => showMenu(!links.classList.contains('open'));
document.addEventListener('click', event => {
  const target = event.target as Element;
  if (!languages.contains(target)) languages.open = false;
  if (!menu.contains(target)) showMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    if (languages.open) languages.querySelector('summary')?.focus();
    if (links.classList.contains('open')) menu.focus();
    languages.open = false;
    showMenu(false);
  }
});
for (const link of languages.querySelectorAll('a')) {
  link.onclick = () => { link.hash = location.hash; };
}

const tabs = document.querySelectorAll<HTMLButtonElement>('.tab');
const figures = document.querySelectorAll<HTMLElement>('figure');
const dialog = document.querySelector('dialog')!;
const full = dialog.querySelector('img')!;
function enlarge() {
  const current = document.querySelector<HTMLImageElement>('figure:not([hidden]) img')!;
  full.src = current.src;
  full.alt = current.alt;
  dialog.showModal();
  full.parentElement!.scrollLeft = 0;
}
document.querySelector<HTMLButtonElement>('#expand')!.onclick = enlarge;
document.querySelector<HTMLButtonElement>('#close')!.onclick = () => dialog.close();
dialog.onclick = event => { if (event.target === dialog) dialog.close(); };

tabs.forEach((tab, i) => {
  figures[i].querySelector('button')!.onclick = enlarge;
  tab.onclick = () => {
    tabs.forEach((button, j) => {
      button.setAttribute('aria-pressed', String(i === j));
      figures[j].hidden = i !== j;
    });
    const strip = tab.parentElement!;
    if (strip.scrollWidth > strip.clientWidth) {
      strip.scrollLeft = tab.offsetLeft + (tab.offsetWidth - strip.clientWidth) / 2;
    }
  };
  tab.onkeydown = event => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = tabs[(i + step + tabs.length) % tabs.length];
    next.focus({preventScroll: true});
    next.click();
  };
});

const copy = document.querySelector<HTMLButtonElement>('#copy')!;
const label = copy.querySelector('span')!;
const original = label.textContent;
let reset: number;
copy.onclick = async () => {
  const code = document.querySelector('pre code')!;
  try {
    await navigator.clipboard.writeText(code.textContent!);
    label.textContent = copy.dataset.copied!;
  } catch {
    window.getSelection()?.selectAllChildren(code);
    label.textContent = copy.dataset.failed!;
  }
  clearTimeout(reset);
  reset = window.setTimeout(() => { label.textContent = original; }, 2500);
};
