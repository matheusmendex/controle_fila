const choosePanel = document.querySelector('#choose');
const receiptPanel = document.querySelector('#receipt');
const codeNode = document.querySelector('#ticket-code');
const typeNode = document.querySelector('#ticket-type');
const statusNode = document.querySelector('#ticket-status');
const positionNode = document.querySelector('#ticket-position');
const errorNodes = [...document.querySelectorAll('.error')];
let ticket = null;
let pendingRequestId = null;
let pendingType = null;
let refreshTimer = null;

function makeRequestId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map(value => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function showError(message) {
  for (const node of errorNodes) {
    node.textContent = message;
    node.hidden = false;
  }
}

function clearError() {
  for (const node of errorNodes) {
    node.textContent = '';
    node.hidden = true;
  }
}

function setBusy(busy) {
  for (const button of document.querySelectorAll('[data-type]')) {
    button.disabled = busy;
    button.setAttribute('aria-busy', String(busy));
  }
}

async function issueTicket(type) {
  clearError();
  setBusy(true);
  if (!pendingRequestId || pendingType !== type) {
    pendingRequestId = makeRequestId();
    pendingType = type;
  }

  try {
    const response = await fetch('/api/public/senhas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': pendingRequestId },
      body: JSON.stringify({ tipo: type }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || 'Não foi possível emitir a senha. Tente novamente.');
    ticket = body.ticket;
    pendingRequestId = null;
    pendingType = null;
    const url = new URL(location.href);
    url.searchParams.set('codigo', ticket.codigo);
    history.replaceState({}, '', url);
    renderTicket(ticket);
    choosePanel.hidden = true;
    receiptPanel.hidden = false;
    await refreshTicket();
    clearInterval(refreshTimer);
    refreshTimer = setInterval(refreshTicket, 15000);
  } catch (error) {
    showError(error instanceof Error ? error.message : 'Falha de conexão. Tente novamente.');
  } finally {
    setBusy(false);
  }
}

function renderTicket(current) {
  ticket = current;
  codeNode.textContent = current.codigo;
  typeNode.textContent = current.tipo === 'prioritaria' ? 'Senha prioritária' : 'Senha comum';
  statusNode.textContent = 'Aguardando atualização da fila…';
  positionNode.textContent = '';
}

function statusText(status) {
  return ({
    aguardando: 'Sua senha está aguardando.',
    chamada: 'Sua senha foi chamada. Dirija-se ao guichê.',
    em_atendimento: 'Seu atendimento está em andamento.',
    finalizada: 'Atendimento finalizado.',
    ausente: 'A chamada foi encerrada. Procure o atendente.',
  })[status] || 'Acompanhe o painel de chamadas.';
}

async function refreshTicket() {
  if (!ticket) return;
  try {
    const response = await fetch(`/api/tickets/${encodeURIComponent(ticket.codigo)}`, { cache: 'no-store' });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || 'Não foi possível consultar a fila.');
    ticket = body.senha;
    statusNode.textContent = statusText(ticket.status);
    positionNode.textContent = ticket.status === 'aguardando'
      ? `${body.pessoas_a_frente} ${body.pessoas_a_frente === 1 ? 'pessoa' : 'pessoas'} à sua frente`
      : (ticket.guiche ? `Guichê: ${ticket.guiche}` : '');
  } catch {
    statusNode.textContent = 'Não foi possível atualizar agora. Sua senha continua salva nesta página.';
  }
}

function drawTicketImage() {
  if (!ticket) return;
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 1120;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f1f5f2';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(46, 54, 808, 1012, 42);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#176d4c';
  ctx.font = '800 34px system-ui, sans-serif';
  ctx.fillText('E6-FILA', 450, 150);
  ctx.fillStyle = '#66756d';
  ctx.font = '700 30px system-ui, sans-serif';
  ctx.fillText('SUA SENHA', 450, 300);
  ctx.fillStyle = '#123b32';
  ctx.font = '900 112px system-ui, sans-serif';
  ctx.fillText(ticket.codigo, 450, 490, 720);
  ctx.fillStyle = '#66756d';
  ctx.font = '600 28px system-ui, sans-serif';
  ctx.fillText(ticket.tipo === 'prioritaria' ? 'ATENDIMENTO PRIORITÁRIO' : 'ATENDIMENTO COMUM', 450, 565);
  ctx.fillStyle = '#eaf4ed';
  ctx.beginPath();
  ctx.roundRect(110, 650, 680, 170, 28);
  ctx.fill();
  ctx.fillStyle = '#176d4c';
  ctx.font = '800 28px system-ui, sans-serif';
  ctx.fillText(statusNode.textContent || 'Aguardando chamada', 450, 720, 620);
  ctx.font = '600 24px system-ui, sans-serif';
  ctx.fillText(positionNode.textContent || 'Acompanhe o painel de chamadas', 450, 770, 620);
  ctx.fillStyle = '#78857d';
  ctx.font = '500 22px system-ui, sans-serif';
  ctx.fillText(new Date(ticket.emitida_em || Date.now()).toLocaleString('pt-BR'), 450, 930);
  ctx.fillText('Guarde esta imagem e acompanhe as chamadas.', 450, 980, 700);
  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}

document.querySelectorAll('[data-type]').forEach(button => {
  button.addEventListener('click', () => issueTicket(button.dataset.type));
});

document.querySelector('#save-ticket').addEventListener('click', async () => {
  const blob = await drawTicketImage();
  if (!blob) return showError('Não foi possível criar a imagem. Faça uma captura de tela desta página.');
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = `senha-${ticket.codigo}.png`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
});

document.querySelector('#share-ticket').addEventListener('click', async () => {
  if (!ticket) return;
  const shareUrl = new URL(location.href);
  shareUrl.searchParams.set('codigo', ticket.codigo);
  const message = `Minha senha E6-FILA é ${ticket.codigo}. Acompanhe aqui: ${shareUrl}`;
  try {
    if (navigator.share) await navigator.share({ title: `Senha ${ticket.codigo}`, text: message, url: shareUrl.toString() });
    else if (navigator.clipboard) {
      await navigator.clipboard.writeText(message);
      statusNode.textContent = 'Código e link copiados. Salve também uma captura desta tela.';
    } else showError('Seu navegador não oferece compartilhamento. Faça uma captura de tela.');
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'AbortError')) showError('Não foi possível compartilhar. Faça uma captura de tela.');
  }
});

document.querySelector('#new-ticket').addEventListener('click', () => {
  clearInterval(refreshTimer);
  ticket = null;
  const url = new URL(location.href);
  url.searchParams.delete('codigo');
  history.replaceState({}, '', url);
  receiptPanel.hidden = true;
  choosePanel.hidden = false;
  clearError();
});

const existingCode = new URL(location.href).searchParams.get('codigo');
if (existingCode) {
  fetch(`/api/tickets/${encodeURIComponent(existingCode)}`, { cache: 'no-store' })
    .then(async response => {
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || 'Senha não encontrada.');
      renderTicket(body.senha);
      choosePanel.hidden = true;
      receiptPanel.hidden = false;
      statusNode.textContent = statusText(body.senha.status);
      positionNode.textContent = body.senha.status === 'aguardando'
        ? `${body.pessoas_a_frente} ${body.pessoas_a_frente === 1 ? 'pessoa' : 'pessoas'} à sua frente`
        : (body.senha.guiche ? `Guichê: ${body.senha.guiche}` : '');
      refreshTimer = setInterval(refreshTicket, 15000);
    })
    .catch(error => showError(error instanceof Error ? error.message : 'Senha não encontrada.'));
}
