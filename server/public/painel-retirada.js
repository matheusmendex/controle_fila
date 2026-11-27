const headline = document.querySelector('#headline');
const subtitle = document.querySelector('#subtitle');
const ticketCard = document.querySelector('#latest');
const codeNode = document.querySelector('#code');
const typeNode = document.querySelector('#type');
const timeNode = document.querySelector('#time');
const remainingNode = document.querySelector('#remaining');
const recentSection = document.querySelector('#recent-section');
const recentNode = document.querySelector('#recent');
const connectionNode = document.querySelector('#connection');
const errorNode = document.querySelector('#error');
const lifetimeMs = 60_000;
const ackStorageKey = 'e6fila-painel-retirada-confirmadas';
let acknowledged = new Set();
let currentTickets = [];

try {
  const saved = JSON.parse(localStorage.getItem(ackStorageKey) || '[]');
  if (Array.isArray(saved)) acknowledged = new Set(saved.map(String).slice(-100));
} catch {
  acknowledged = new Set();
}

function confirmTicket(id) {
  acknowledged.add(String(id));
  const saved = [...acknowledged].slice(-100);
  acknowledged = new Set(saved);
  try { localStorage.setItem(ackStorageKey, JSON.stringify(saved)); } catch { /* A confirmação ainda funciona na tela atual. */ }
  render(currentTickets);
}

function pendingTickets(tickets) {
  return tickets
    .filter(ticket => !acknowledged.has(String(ticket.id))
      && Date.now() - new Date(ticket.emitida_em).getTime() < lifetimeMs)
    .sort((a, b) => new Date(a.emitida_em).getTime() - new Date(b.emitida_em).getTime());
}

function render(tickets) {
  const now = Date.now();
  currentTickets = tickets;
  const recent = tickets.filter(ticket => now - new Date(ticket.emitida_em).getTime() < lifetimeMs);
  // Keep the first unconfirmed ticket in the large slot; later presses wait in order.
  const pending = pendingTickets(tickets);
  const newest = pending[0];

  if (!newest) {
    ticketCard.hidden = true;
    recentSection.hidden = true;
    if (recent.length) {
      headline.textContent = 'Pronto para a próxima senha';
      subtitle.textContent = 'Aperte o botão físico para emitir a próxima senha.';
    } else {
      headline.innerHTML = 'Retire sua senha<br>no botão ao lado';
      subtitle.textContent = 'O número aparecerá nesta tela assim que o botão físico for pressionado.';
    }
    return;
  }

  headline.textContent = 'Senha emitida';
  subtitle.textContent = 'Tire uma foto do número para guardar sua senha.';
  ticketCard.hidden = false;
  codeNode.textContent = newest.codigo;
  typeNode.textContent = newest.tipo === 'prioritaria' ? 'SENHA PRIORITÁRIA' : 'SENHA COMUM';
  timeNode.textContent = new Date(newest.emitida_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const newestRemaining = Math.max(0, Math.ceil((lifetimeMs - (now - new Date(newest.emitida_em).getTime())) / 1000));
  remainingNode.textContent = `${newestRemaining}s`;

  const others = pending.slice(1);
  recentSection.hidden = others.length === 0;
  recentNode.replaceChildren(...others.map(ticket => {
    const item = document.createElement('span');
    item.className = 'recent-item';
    item.textContent = `${ticket.codigo} · ${ticket.tipo === 'prioritaria' ? 'Prioritária' : 'Comum'}`;
    return item;
  }));
}

document.querySelector('#ack-ticket').addEventListener('click', () => {
  const current = pendingTickets(currentTickets)[0];
  if (current) confirmTicket(current.id);
});

async function refresh() {
  try {
    const response = await fetch('/api/public/senhas-recentes', { cache: 'no-store' });
    if (!response.ok) throw new Error('Falha na consulta');
    const body = await response.json();
    render(body.senhas || []);
    connectionNode.textContent = 'SISTEMA ONLINE';
    errorNode.hidden = true;
  } catch {
    connectionNode.textContent = 'SEM CONEXÃO';
    errorNode.hidden = false;
  }
}

void refresh();
setInterval(refresh, 1000);
