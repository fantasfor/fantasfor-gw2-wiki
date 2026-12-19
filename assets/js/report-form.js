// Reportar / Sugestão: formulário próprio (substitui o Google Form). O MESMO arquivo nos 4 sites
// (Soulmask, 7 Days, GW2, StreamFantas): só muda o "site" passado em mountReportForm.
// Grava direto no Firestore pela API REST (sem a biblioteca do Firebase), na coleção "reports".
// Qualquer pessoa envia; só o dono do site lê (página #caixa-relatos da wiki Soulmask).
// Regras do banco: GDMbot/servidor/firestore.rules (match /reports/{id}).

const PROJECT = 'gdmbot-141e7';
const API_KEY = 'AIzaSyDaUlPpU9DZxLqxIINrvsUeWNdv8J-FmkU'; // chave web pública do projeto (a mesma do login)
const COMMIT_URL = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents:commit?key=${API_KEY}`;
const COOLDOWN_MS = 60 * 1000;
const COOLDOWN_KEY = 'fantasfor-report-last';

const TEXT = {
  pt: {
    bug: 'Reportar problema',
    idea: 'Enviar sugestão',
    page: 'Em qual página ou assunto? (opcional)',
    pageHint: 'Ex.: Mapa, item Espada de Ferro, Builder Maker',
    textBug: 'O que aconteceu?',
    textIdea: 'Qual é a sua ideia?',
    textHintBug: 'Conte o que estava fazendo, o que esperava e o que apareceu. Se a informação está errada, diga qual é a certa.',
    textHintIdea: 'Conte a ideia com o máximo de detalhes que puder.',
    contact: 'Contato para resposta (opcional)',
    contactHint: 'Nick do Discord ou e-mail. Só o dono do site vê.',
    send: 'Enviar',
    sending: 'Enviando...',
    ok: 'Recebido! Obrigado por ajudar a melhorar o site.',
    again: 'Enviar outro',
    short: 'Escreva pelo menos 10 letras.',
    wait: 'Aguarde um minuto antes de enviar de novo.',
    fail: 'Não foi possível enviar agora. Tente de novo em alguns minutos.',
    privacy: 'Não coloque senhas nem dados pessoais no texto.'
  },
  en: {
    bug: 'Report a problem',
    idea: 'Send a suggestion',
    page: 'Which page or subject? (optional)',
    pageHint: 'E.g.: Map, Iron Sword item, Builder Maker',
    textBug: 'What happened?',
    textIdea: 'What is your idea?',
    textHintBug: 'Tell what you were doing, what you expected and what showed up. If some information is wrong, tell the right one.',
    textHintIdea: 'Describe the idea with as much detail as you can.',
    contact: 'Contact for a reply (optional)',
    contactHint: 'Discord nick or e-mail. Only the site owner sees it.',
    send: 'Send',
    sending: 'Sending...',
    ok: 'Received! Thanks for helping improve the site.',
    again: 'Send another',
    short: 'Write at least 10 letters.',
    wait: 'Wait a minute before sending again.',
    fail: 'Could not send right now. Try again in a few minutes.',
    privacy: 'Do not put passwords or personal data in the text.'
  }
};

function lang() {
  return (document.documentElement.lang || 'pt').toLowerCase().startsWith('en') ? 'en' : 'pt';
}

function randomId() {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return Array.from(bytes, (b) => abc[b % abc.length]).join('');
}

function el(tag, attrs = {}, text = '') {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text) e.textContent = text;
  return e;
}

async function sendReport(data) {
  const id = randomId();
  const str = (v) => ({ stringValue: v });
  const body = {
    writes: [{
      update: {
        name: `projects/${PROJECT}/databases/(default)/documents/reports/${id}`,
        fields: {
          site: str(data.site), kind: str(data.kind), page: str(data.page), text: str(data.text),
          contact: str(data.contact), lang: str(data.lang), status: str('new')
        }
      },
      currentDocument: { exists: false },
      updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }]
    }]
  };
  const r = await fetch(COMMIT_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
}

/**
 * Monta o formulário dentro de "container".
 * opts.site: 'soulmask' | '7dtd' | 'gw2' | 'streamfantas'
 * opts.kind: 'bug' | 'idea' (aba aberta no começo)
 * opts.page: texto para já vir no campo "página" (opcional)
 */
export function mountReportForm(container, opts) {
  const L = TEXT[lang()];
  let kind = opts.kind === 'idea' ? 'idea' : 'bug';
  container.textContent = '';
  const wrap = el('div', { class: 'rf' });

  const tabs = el('div', { class: 'rf-tabs report-tabs', role: 'tablist' });
  const tabBug = el('button', { type: 'button', class: 'rf-tab report-tab', role: 'tab' }, L.bug);
  const tabIdea = el('button', { type: 'button', class: 'rf-tab report-tab', role: 'tab' }, L.idea);
  tabs.append(tabBug, tabIdea);

  const form = el('form', { class: 'rf-form', novalidate: '' });
  const fPage = el('label', { class: 'rf-field' });
  const pageInput = el('input', { type: 'text', maxlength: '120', placeholder: L.pageHint, autocomplete: 'off' });
  pageInput.value = (opts.page || '').slice(0, 120);
  fPage.append(el('span', {}, L.page), pageInput);

  const fText = el('label', { class: 'rf-field' });
  const textLabel = el('span');
  const textArea = el('textarea', { rows: '7', maxlength: '2000', required: '' });
  fText.append(textLabel, textArea);

  const fContact = el('label', { class: 'rf-field' });
  const contactInput = el('input', { type: 'text', maxlength: '100', autocomplete: 'off' });
  fContact.append(el('span', {}, L.contact), contactInput, el('small', {}, L.contactHint));

  // armadilha para robôs: campo escondido que pessoas não preenchem
  const trap = el('input', { type: 'text', name: 'website', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true', class: 'rf-trap' });

  const msg = el('p', { class: 'rf-msg', role: 'status' });
  const row = el('div', { class: 'rf-row' });
  const sendBtn = el('button', { type: 'submit', class: 'rf-send gb-btn' }, L.send);
  row.append(el('small', { class: 'rf-privacy' }, L.privacy), sendBtn);
  form.append(fPage, fText, fContact, trap, msg, row);

  const done = el('div', { class: 'rf-done', hidden: '' });
  const doneText = el('p', {}, L.ok);
  const againBtn = el('button', { type: 'button', class: 'rf-send gb-btn' }, L.again);
  done.append(doneText, againBtn);

  function setKind(k) {
    kind = k;
    tabBug.setAttribute('aria-selected', String(k === 'bug'));
    tabIdea.setAttribute('aria-selected', String(k === 'idea'));
    textLabel.textContent = k === 'bug' ? L.textBug : L.textIdea;
    textArea.placeholder = k === 'bug' ? L.textHintBug : L.textHintIdea;
  }
  tabBug.addEventListener('click', () => setKind('bug'));
  tabIdea.addEventListener('click', () => setKind('idea'));
  setKind(kind);

  function showMsg(text, isError) {
    msg.textContent = text;
    msg.classList.toggle('rf-error', !!isError);
  }

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const text = textArea.value.trim();
    if (trap.value) { form.hidden = true; done.hidden = false; return; }
    if (text.length < 10) { showMsg(L.short, true); textArea.focus(); return; }
    const last = Number(localStorage.getItem(COOLDOWN_KEY) || 0);
    if (Date.now() - last < COOLDOWN_MS) { showMsg(L.wait, true); return; }
    sendBtn.disabled = true;
    sendBtn.textContent = L.sending;
    showMsg('');
    try {
      await sendReport({
        site: opts.site, kind, text: text.slice(0, 2000),
        page: pageInput.value.trim().slice(0, 120), contact: contactInput.value.trim().slice(0, 100), lang: lang()
      });
      localStorage.setItem(COOLDOWN_KEY, String(Date.now()));
      textArea.value = '';
      form.hidden = true;
      done.hidden = false;
    } catch (e) {
      console.warn('report', e);
      showMsg(L.fail, true);
    } finally {
      sendBtn.disabled = false;
      sendBtn.textContent = L.send;
    }
  });
  againBtn.addEventListener('click', () => { done.hidden = true; form.hidden = false; showMsg(''); textArea.focus(); });

  wrap.append(tabs, form, done);
  container.append(wrap);
}
