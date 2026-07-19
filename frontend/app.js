// Configuração do endpoint da API (trata desenvolvimento local na porta 8787, protocolo file:// e produção)
const API_BASE = window.location.hostname === '' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
  ? 'http://localhost:8787'
  : 'https://nuvem-voyage-worker.laurythaissa.workers.dev';

// --- DOM ELEMENTS ---
const todoForm = document.getElementById('todo-form');
const todoInput = document.getElementById('todo-input');
const todoList = document.getElementById('todo-list');

const shortenForm = document.getElementById('shorten-form');
const longUrlInput = document.getElementById('long-url-input');
const customCodeInput = document.getElementById('custom-code-input');
const linksList = document.getElementById('links-list');

const aiForm = document.getElementById('ai-form');
const aiInput = document.getElementById('ai-input');
const aiResponseBox = document.getElementById('ai-response-box');
const aiResponseContent = document.getElementById('ai-response-content');
const aiResponsePlaceholder = aiResponseBox.querySelector('.ai-response-placeholder');
const aiLoading = document.getElementById('ai-loading');

// --- ATIVIDADES (D1 DATABASE) ---

// Carregar todas as tarefas
async function loadTodos() {
  try {
    const res = await fetch(`${API_BASE}/api/todos`);
    if (!res.ok) throw new Error('Falha ao carregar roteiro');
    const todos = await res.json();
    
    if (todos.length === 0) {
      todoList.innerHTML = '<li class="empty-state">Nenhuma atividade no roteiro ainda.</li>';
      return;
    }

    todoList.innerHTML = todos.map(todo => `
      <li class="todo-item" data-id="${todo.id}">
        <label class="todo-checkbox-label">
          <input type="checkbox" ${todo.completed ? 'checked' : ''} onchange="toggleTodo(${todo.id}, this.checked)">
          <span class="checkbox-custom"></span>
          <span class="todo-text">${escapeHtml(todo.title)}</span>
        </label>
        <button class="btn btn-danger" onclick="deleteTodo(${todo.id})">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>
        </button>
      </li>
    `).join('');
  } catch (err) {
    todoList.innerHTML = `<li class="empty-state" style="color: var(--red);">Erro: ${err.message}</li>`;
  }
}

// Adicionar nova tarefa
todoForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = todoInput.value.trim();
  if (!title) return;

  try {
    const res = await fetch(`${API_BASE}/api/todos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title })
    });
    if (!res.ok) throw new Error('Não foi possível adicionar');
    
    todoInput.value = '';
    await loadTodos();
  } catch (err) {
    alert(err.message);
  }
});

// Alterar status de concluído
window.toggleTodo = async (id, completed) => {
  try {
    const res = await fetch(`${API_BASE}/api/todos/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ completed: completed ? 1 : 0 })
    });
    if (!res.ok) throw new Error('Não foi possível atualizar');
    await loadTodos();
  } catch (err) {
    alert(err.message);
  }
};

// Excluir tarefa
window.deleteTodo = async (id) => {
  if (!confirm('Deseja apagar esta atividade do roteiro?')) return;
  try {
    const res = await fetch(`${API_BASE}/api/todos/${id}`, {
      method: 'DELETE'
    });
    if (!res.ok) throw new Error('Não foi possível excluir');
    await loadTodos();
  } catch (err) {
    alert(err.message);
  }
};

// --- ENCURTADOR DE LINKS (KV STORAGE) ---

// Encurtar link
shortenForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const longUrl = longUrlInput.value.trim();
  const customCode = customCodeInput.value.trim();

  try {
    const res = await fetch(`${API_BASE}/api/shorten`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ longUrl, customCode })
    });
    if (!res.ok) {
      const errData = await res.json();
      throw new Error(errData.error || 'Falha ao encurtar');
    }
    const data = await res.json();
    
    longUrlInput.value = '';
    customCodeInput.value = '';
    
    addLinkToList(data.shortUrl, data.longUrl, data.code);
  } catch (err) {
    alert(err.message);
  }
});

// Renderizar link encurtado na interface local (armazenado no localStorage para conveniência do usuário)
function addLinkToList(shortUrl, longUrl, code) {
  let savedLinks = JSON.parse(localStorage.getItem('voyage_links') || '[]');
  // Evitar duplicados no histórico local
  savedLinks = savedLinks.filter(l => l.code !== code);
  savedLinks.unshift({ shortUrl, longUrl, code });
  localStorage.setItem('voyage_links', JSON.stringify(savedLinks));
  renderSavedLinks();
}

function renderSavedLinks() {
  const savedLinks = JSON.parse(localStorage.getItem('voyage_links') || '[]');
  if (savedLinks.length === 0) {
    linksList.innerHTML = '<li class="empty-state">Nenhum link encurtado ainda.</li>';
    return;
  }

  linksList.innerHTML = savedLinks.map(link => `
    <li class="link-item">
      <div class="link-info">
        <a href="${link.shortUrl}" target="_blank" class="link-code">${window.location.host === 'localhost:8787' ? link.shortUrl : '/' + link.code}</a>
        <span class="link-orig" title="${escapeHtml(link.longUrl)}">${escapeHtml(link.longUrl)}</span>
      </div>
      <button class="btn-copy" onclick="copyToClipboard('${link.shortUrl}', this)">Copiar</button>
    </li>
  `).join('');
}

window.copyToClipboard = (text, btn) => {
  navigator.clipboard.writeText(text).then(() => {
    const oldText = btn.textContent;
    btn.textContent = 'Copiado!';
    btn.style.backgroundColor = 'var(--green-soft)';
    btn.style.color = 'var(--green)';
    btn.style.borderColor = 'var(--green)';
    setTimeout(() => {
      btn.textContent = oldText;
      btn.style = '';
    }, 2000);
  });
};

// --- GUIA TURÍSTICO (WORKERS AI) ---

aiForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const prompt = aiInput.value.trim();
  if (!prompt) return;

  // Toggle UI States
  aiResponsePlaceholder.classList.add('hidden');
  aiResponseContent.classList.add('hidden');
  aiLoading.classList.remove('hidden');
  aiResponseContent.innerHTML = '';

  try {
    const res = await fetch(`${API_BASE}/api/explain`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ term: prompt })
    });
    if (!res.ok) throw new Error('A IA encontrou um erro. Tente novamente mais tarde.');
    const data = await res.json();

    aiLoading.classList.add('hidden');
    aiResponseContent.classList.remove('hidden');
    
    // Efeito de digitação suave
    typeWriter(data.response, aiResponseContent);
    aiInput.value = '';
  } catch (err) {
    aiLoading.classList.add('hidden');
    aiResponsePlaceholder.classList.remove('hidden');
    alert(err.message);
  }
});

// Efeito de máquina de escrever
function typeWriter(text, element) {
  element.innerHTML = '';
  let i = 0;
  const speed = 12; // Velocidade em ms por caractere
  
  function type() {
    if (i < text.length) {
      // Trata quebras de linha para manter legibilidade
      const char = text.charAt(i);
      element.innerHTML += char;
      i++;
      setTimeout(type, speed);
    }
  }
  type();
}

// --- AUXILIAR UTILS ---
function escapeHtml(str) {
  return str.replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
}

// Inicialização
document.addEventListener('DOMContentLoaded', () => {
  loadTodos();
  renderSavedLinks();
});
