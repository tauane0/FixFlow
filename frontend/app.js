const STATUS = ['Aberta', 'Em diagnóstico', 'Concluída'];

const state = {
  clients: [],
  equipment: [],
  technicians: [],
  orders: [],
  currentOrder: null,
  pendingOrderKey: null,
  pendingOrderPayload: null,
  user: null,
  users: []
};

const ui = {
  startupPanel: document.querySelector('#startup-panel'),
  loginPanel: document.querySelector('#login-panel'),
  appShell: document.querySelector('#app-shell'),
  userBar: document.querySelector('#user-bar'),
  userLabel: document.querySelector('#user-label'),
  userProfile: document.querySelector('#user-profile'),
  loginNotice: document.querySelector('#login-notice'),
  usersNav: document.querySelector('#users-nav'),
  logoutButton: document.querySelector('#logout-button'),
  notice: document.querySelector('#global-notice'),
  detailNotice: document.querySelector('#detail-notice'),
  dialog: document.querySelector('#order-dialog'),
  orderForm: document.querySelector('#order-form'),
  clientForm: document.querySelector('#client-form'),
  equipmentForm: document.querySelector('#equipment-form'),
  updateForm: document.querySelector('#order-update-form'),
  cancelForm: document.querySelector('#cancel-form'),
  orderList: document.querySelector('#orders-list'),
  clientList: document.querySelector('#clients-list'),
  equipmentList: document.querySelector('#equipment-list'),
  loginForm: document.querySelector('#login-form'),
  userForm: document.querySelector('#user-form'),
  userList: document.querySelector('#users-list')
};

const authClient = window.FixFlowAuth.createAuthClient({
  fetchImpl: window.fetch.bind(window),
  onUnauthorized: handleSessionExpired
});

function node(tag, className, text) {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (text !== undefined) item.textContent = text;
  return item;
}

function showNotice(target, message, kind = '') {
  target.textContent = message;
  target.className = `notice${kind ? ` is-${kind}` : ''}`;
  target.hidden = false;
}

function clearNotice(target) {
  target.textContent = '';
  target.hidden = true;
  target.className = 'notice';
}

async function api(url, options = {}) {
  return authClient.request(url, options);
}

function formButton(form) {
  return form.querySelector('button[type="submit"]');
}

function setFormBusy(form, busy, busyText = 'Salvando…') {
  const button = formButton(form);
  if (!button) return;
  if (busy) {
    button.dataset.originalText = button.textContent;
    button.textContent = busyText;
    button.disabled = true;
    form.setAttribute('aria-busy', 'true');
  } else {
    button.textContent = button.dataset.originalText || button.textContent;
    button.disabled = false;
    form.removeAttribute('aria-busy');
  }
}

function fillSelect(select, items, placeholder, labelForItem) {
  const oldValue = select.value;
  select.replaceChildren();
  if (placeholder !== null) {
    const empty = node('option', '', placeholder);
    empty.value = '';
    select.append(empty);
  }
  for (const item of items) {
    const option = node('option', '', labelForItem(item));
    option.value = String(item.id);
    select.append(option);
  }
  if (items.some(item => String(item.id) === oldValue)) select.value = oldValue;
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(date);
}

function formatMoney(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return '—';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(amount);
}

function statusClass(status) {
  if (status === 'Concluída') return 'status-completed';
  if (status === 'Em diagnóstico') return 'status-diagnosis';
  if (status === 'Cancelada') return 'status-cancelled';
  return 'status-open';
}

function emptyRow(target, columns, text) {
  const row = node('tr');
  const cell = node('td', 'empty-cell', text);
  cell.colSpan = columns;
  row.append(cell);
  target.replaceChildren(row);
}

function appendCell(row, primary, secondary = '') {
  const cell = node('td');
  if (secondary) {
    cell.append(node('span', 'table-primary', primary), node('span', 'table-secondary', secondary));
  } else {
    cell.textContent = primary || '—';
  }
  row.append(cell);
  return cell;
}

async function loadClients() {
  emptyRow(ui.clientList, 4, 'Carregando clientes…');
  try {
    state.clients = await api('/api/clientes');
    renderClients();
    refreshClientSelects();
    renderEquipment();
  } catch (error) {
    emptyRow(ui.clientList, 4, error.message);
    refreshClientSelects();
    showNotice(ui.notice, error.message, 'error');
  }
}

function renderClients() {
  if (!state.clients.length) {
    emptyRow(ui.clientList, 4, 'Ainda não há clientes cadastrados.');
    return;
  }
  const rows = state.clients.map(client => {
    const row = node('tr');
    appendCell(row, client.nome, `Cliente #${client.id_cliente}`);
    appendCell(row, client.telefone);
    appendCell(row, client.email || 'Não informado');
    appendCell(row, formatDate(client.criado_em));
    return row;
  });
  ui.clientList.replaceChildren(...rows);
}

function refreshClientSelects() {
  const clients = state.clients.map(client => ({ id: client.id_cliente, label: `${client.nome} · #${client.id_cliente}` }));
  fillSelect(document.querySelector('#equipment-client'), clients, 'Selecione um cliente', item => item.label);
  const button = formButton(ui.equipmentForm);
  const hasClients = clients.length > 0;
  button.disabled = !hasClients;
  document.querySelector('#client-prerequisite').hidden = hasClients;
}

async function loadEquipment() {
  emptyRow(ui.equipmentList, 4, 'Carregando equipamentos…');
  try {
    state.equipment = await api('/api/equipamentos');
    renderEquipment();
    refreshEquipmentSelects();
  } catch (error) {
    emptyRow(ui.equipmentList, 4, error.message);
    showNotice(ui.notice, error.message, 'error');
    refreshEquipmentSelects();
  }
}

function clientName(id) {
  return state.clients.find(client => Number(client.id_cliente) === Number(id))?.nome || `Cliente #${id}`;
}

function equipmentName(item) {
  return [item.tipo, item.marca, item.modelo].filter(Boolean).join(' ');
}

function renderEquipment() {
  if (!state.equipment.length) {
    emptyRow(ui.equipmentList, 4, 'Ainda não há equipamentos cadastrados.');
    return;
  }
  const rows = state.equipment.map(item => {
    const row = node('tr');
    appendCell(row, equipmentName(item), `Equipamento #${item.id_equipamento}`);
    appendCell(row, clientName(item.id_cliente));
    appendCell(row, item.numero_serie || 'Não informado');
    appendCell(row, formatDate(item.criado_em));
    return row;
  });
  ui.equipmentList.replaceChildren(...rows);
}

function refreshEquipmentSelects() {
  const options = state.equipment.map(item => ({
    id: item.id_equipamento,
    label: `${equipmentName(item)} · ${clientName(item.id_cliente)} · #${item.id_equipamento}`
  }));
  fillSelect(document.querySelector('#order-equipment'), options, 'Selecione um equipamento', item => item.label);
  fillSelect(document.querySelector('#detail-equipment'), options, 'Selecione um equipamento', item => item.label);
  const hasEquipment = options.length > 0;
  formButton(ui.orderForm).disabled = !hasEquipment;
  document.querySelector('#order-prerequisite').hidden = hasEquipment;
}

async function loadTechnicians() {
  try {
    state.technicians = await api('/api/tecnicos');
    refreshTechnicianSelects();
  } catch (error) {
    state.technicians = [];
    refreshTechnicianSelects();
    showNotice(ui.notice, error.message, 'error');
  }
}

function refreshTechnicianSelects() {
  const options = state.technicians.map(item => ({ id: item.id_tecnico, label: `${item.nome}${item.ativo ? '' : ' · inativo'}` }));
  fillSelect(document.querySelector('#order-technician'), options, 'Sem atribuição', item => item.label);
  fillSelect(document.querySelector('#detail-technician'), options, 'Sem atribuição', item => item.label);
}

async function loadUsers() {
  if (state.user?.perfil !== 'admin') return;
  emptyRow(ui.userList, 5, 'Carregando usuários…');
  try {
    state.users = await api('/api/usuarios');
    renderUsers();
  } catch (error) {
    emptyRow(ui.userList, 5, error.message);
    showNotice(ui.notice, error.message, 'error');
  }
}

function isUserActive(user) {
  return user.ativo === true || Number(user.ativo) === 1;
}

function renderUsers() {
  if (!state.users.length) {
    emptyRow(ui.userList, 5, 'Ainda não há usuários cadastrados.');
    return;
  }

  const rows = state.users.map(user => {
    const row = node('tr');
    const ativo = isUserActive(user);
    appendCell(row, user.nome, `Usuário #${user.id_usuario}`);
    appendCell(row, user.email);
    appendCell(row, user.perfil === 'admin' ? 'Administrador' : 'Funcionário');
    appendCell(row, ativo ? 'Ativo' : 'Inativo');

    const actions = node('td');
    const editar = node('button', 'link-button', 'Editar');
    editar.type = 'button';
    editar.addEventListener('click', () => editarUsuario(user));
    actions.append(editar);

    const alternar = node('button', 'link-button', ativo ? 'Desativar' : 'Ativar');
    alternar.type = 'button';
    alternar.disabled = ativo && Number(user.id_usuario) === Number(state.user.id_usuario);
    if (alternar.disabled) alternar.title = 'Não é possível desativar a própria conta.';
    alternar.addEventListener('click', () => alternarEstadoUsuario(user));
    actions.append(alternar);
    row.append(actions);
    return row;
  });
  ui.userList.replaceChildren(...rows);
}

let userEditingId = null;

function resetUserForm() {
  ui.userForm.reset();
  userEditingId = null;
  delete formButton(ui.userForm).dataset.originalText;
  document.querySelector('#user-password').required = true;
  document.querySelector('#user-password-label').textContent = 'Senha *';
  document.querySelector('#user-form-cancel').hidden = true;
  formButton(ui.userForm).textContent = 'Criar usuário';
}

function editarUsuario(user) {
  if (state.user?.perfil !== 'admin') return;
  userEditingId = Number(user.id_usuario);
  ui.userForm.elements.nome.value = user.nome;
  ui.userForm.elements.email.value = user.email;
  ui.userForm.elements.perfil.value = user.perfil;
  ui.userForm.elements.senha.value = '';
  document.querySelector('#user-password').required = false;
  document.querySelector('#user-password-label').textContent = 'Nova senha (opcional)';
  document.querySelector('#user-form-cancel').hidden = false;
  formButton(ui.userForm).textContent = 'Salvar usuário';
  ui.userForm.elements.nome.focus();
}

async function alternarEstadoUsuario(user) {
  if (state.user?.perfil !== 'admin') return;
  const ativo = isUserActive(user);
  if (ativo && Number(user.id_usuario) === Number(state.user.id_usuario)) {
    showNotice(ui.notice, 'Não é possível desativar a própria conta.', 'error');
    return;
  }
  if (ativo && !window.confirm(`Desativar a conta de ${user.nome}?`)) return;

  try {
    await api(`/api/usuarios/${user.id_usuario}`, {
      method: 'PUT',
      body: JSON.stringify({
        nome: user.nome,
        email: user.email,
        perfil: user.perfil,
        ativo: !ativo
      })
    });
    showNotice(ui.notice, ativo ? 'Usuário desativado.' : 'Usuário ativado.', 'success');
    await loadUsers();
  } catch (error) {
    showNotice(ui.notice, error.message, 'error');
  }
}

async function loadOrders() {
  emptyRow(ui.orderList, 6, 'Carregando ordens…');
  try {
    state.orders = await api('/api/ordens-servico');
    renderOrders();
  } catch (error) {
    emptyRow(ui.orderList, 6, error.message);
    showNotice(ui.notice, error.message, 'error');
  }
}

function renderOrders() {
  if (!state.orders.length) {
    emptyRow(ui.orderList, 6, 'Ainda não há ordens de serviço cadastradas.');
    return;
  }
  const rows = state.orders.map(order => {
    const row = node('tr');
    appendCell(row, `OS #${order.id_os}`);
    const equipment = state.equipment.find(item => Number(item.id_equipamento) === Number(order.id_equipamento));
    appendCell(row, equipment ? equipmentName(equipment) : `Equipamento #${order.id_equipamento}`,
      equipment ? clientName(equipment.id_cliente) : '');
    appendCell(row, order.descricao_problema);
    const statusCell = node('td');
    statusCell.append(node('span', `status-badge ${statusClass(order.status)}`, order.status));
    row.append(statusCell);
    appendCell(row, formatDate(order.data_abertura));
    const actionCell = node('td');
    const open = node('button', 'link-button', 'Detalhes →');
    open.type = 'button';
    open.addEventListener('click', () => openOrder(order.id_os));
    actionCell.append(open);
    row.append(actionCell);
    return row;
  });
  ui.orderList.replaceChildren(...rows);
}

function newIdempotencyKey() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `fixflow-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function collectOrderPayload(form) {
  const data = new FormData(form);
  return {
    id_equipamento: Number(data.get('id_equipamento')),
    id_tecnico: data.get('id_tecnico') ? Number(data.get('id_tecnico')) : null,
    descricao_problema: String(data.get('descricao_problema') || '').trim(),
    diagnostico: String(data.get('diagnostico') || '').trim() || null,
    solucao: String(data.get('solucao') || '').trim() || null,
    status: String(form.elements.status?.value || data.get('status') || 'Aberta'),
    valor_estimado: Number(data.get('valor_estimado') || 0),
    observacao: String(data.get('observacao') || '').trim() || null
  };
}

ui.orderForm.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  if (form.dataset.busy) return;
  form.dataset.busy = 'true';
  setFormBusy(form, true, 'Cadastrando…');
  clearNotice(ui.notice);
  try {
    const payload = collectOrderPayload(form);
    const serializedPayload = JSON.stringify(payload);
    if (state.pendingOrderPayload !== serializedPayload) {
      state.pendingOrderPayload = serializedPayload;
      state.pendingOrderKey = newIdempotencyKey();
    }
    await api('/api/ordens-servico', {
      method: 'POST',
      headers: { 'Idempotency-Key': state.pendingOrderKey },
      body: serializedPayload
    });
    state.pendingOrderKey = null;
    state.pendingOrderPayload = null;
    form.reset();
    showNotice(ui.notice, 'Ordem de serviço cadastrada.', 'success');
    await loadOrders();
  } catch (error) {
    showNotice(ui.notice, error.message, 'error');
  } finally {
    delete form.dataset.busy;
    setFormBusy(form, false);
    refreshEquipmentSelects();
  }
});

ui.clientForm.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  if (form.dataset.busy) return;
  form.dataset.busy = 'true';
  setFormBusy(form, true, 'Cadastrando…');
  clearNotice(ui.notice);
  try {
    const data = new FormData(form);
    await api('/api/clientes', {
      method: 'POST',
      body: JSON.stringify({
        nome: String(data.get('nome')).trim(),
        telefone: String(data.get('telefone')).trim(),
        email: String(data.get('email') || '').trim() || null
      })
    });
    form.reset();
    showNotice(ui.notice, 'Cliente cadastrado.', 'success');
    await loadClients();
  } catch (error) {
    showNotice(ui.notice, error.message, 'error');
  } finally {
    delete form.dataset.busy;
    setFormBusy(form, false);
  }
});

ui.equipmentForm.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  if (form.dataset.busy) return;
  form.dataset.busy = 'true';
  setFormBusy(form, true, 'Cadastrando…');
  clearNotice(ui.notice);
  try {
    const data = new FormData(form);
    await api('/api/equipamentos', {
      method: 'POST',
      body: JSON.stringify({
        id_cliente: Number(data.get('id_cliente')),
        tipo: String(data.get('tipo')).trim(),
        marca: String(data.get('marca')).trim(),
        modelo: String(data.get('modelo')).trim(),
        numero_serie: String(data.get('numero_serie') || '').trim() || null,
        observacoes: String(data.get('observacoes') || '').trim() || null
      })
    });
    form.reset();
    showNotice(ui.notice, 'Equipamento cadastrado.', 'success');
    await loadEquipment();
    refreshClientSelects();
  } catch (error) {
    showNotice(ui.notice, error.message, 'error');
  } finally {
    delete form.dataset.busy;
    setFormBusy(form, false);
    refreshClientSelects();
  }
});

function setUpdateAvailability(order) {
  const locked = order.status === 'Cancelada';
  const completed = order.status === 'Concluída';
  for (const field of ui.updateForm.querySelectorAll('input, textarea, select')) field.disabled = locked || (completed && field.name === 'status');
  formButton(ui.updateForm).hidden = locked;
  document.querySelector('#status-help').textContent = completed
    ? 'Uma ordem concluída não pode voltar a outro status.'
    : locked ? 'Ordens canceladas não podem ser alteradas.' : 'O cancelamento é feito pela ação específica abaixo.';
  document.querySelector('#cancel-section').hidden = !(order.status === 'Aberta' || order.status === 'Em diagnóstico');
}

function fillOrderDetail(order) {
  state.currentOrder = order;
  document.querySelector('#detail-title').textContent = `Ordem de serviço #${order.id_os}`;
  document.querySelector('#detail-meta').textContent = `Aberta em ${formatDate(order.data_abertura)} · Valor estimado ${formatMoney(order.valor_estimado)}`;

  const form = ui.updateForm;
  form.elements.id_equipamento.value = String(order.id_equipamento);
  form.elements.id_tecnico.value = order.id_tecnico ? String(order.id_tecnico) : '';
  form.elements.descricao_problema.value = order.descricao_problema || '';
  form.elements.diagnostico.value = order.diagnostico || '';
  form.elements.solucao.value = order.solucao || '';
  form.elements.valor_estimado.value = order.valor_estimado ?? 0;

  const statusSelect = form.elements.status;
  const allowed = order.status === 'Concluída' || order.status === 'Cancelada' ? [order.status] : STATUS;
  statusSelect.replaceChildren(...allowed.map(status => {
    const option = node('option', '', status);
    option.value = status;
    return option;
  }));
  statusSelect.value = order.status;
  setUpdateAvailability(order);
}

function renderHistory(history) {
  const list = document.querySelector('#order-history');
  if (!history.length) {
    list.replaceChildren(node('li', 'empty-history', 'Esta OS ainda não possui registros de histórico.'));
    return;
  }
  const items = history.map(entry => {
    const item = node('li', 'history-item');
    item.append(node('span', 'history-marker'));
    const content = node('div', 'history-content');
    const transition = entry.status_anterior
      ? `${entry.status_anterior} → ${entry.status_novo}`
      : `Ordem criada · ${entry.status_novo}`;
    content.append(node('span', 'history-status', transition));
    content.append(node('time', 'history-date', formatDate(entry.alterado_em)));
    item.append(content);
    if (entry.observacao) item.append(node('p', 'history-observation', entry.observacao));
    if (entry.nome_tecnico) item.append(node('p', 'history-observation', `Técnico: ${entry.nome_tecnico}`));
    return item;
  });
  list.replaceChildren(...items);
}

function clearOrderDetail() {
  state.currentOrder = null;
  ui.updateForm.reset();
  ui.cancelForm.reset();
  for (const field of ui.updateForm.querySelectorAll('input, textarea, select')) field.disabled = true;
  formButton(ui.updateForm).disabled = true;
  formButton(ui.updateForm).hidden = true;
  document.querySelector('#cancel-section').hidden = true;
  document.querySelector('#detail-meta').textContent = '';
}

async function refreshOrderDetail(id) {
  clearNotice(ui.detailNotice);
  clearOrderDetail();
  document.querySelector('#order-history').replaceChildren(node('li', 'empty-history', 'Carregando histórico…'));
  try {
    const [order, history] = await Promise.all([
      api(`/api/ordens-servico/${id}`),
      api(`/api/historico-ordem/${id}`)
    ]);
    fillOrderDetail(order);
    renderHistory(history);
  } catch (error) {
    showNotice(ui.detailNotice, error.message, 'error');
    document.querySelector('#order-history').replaceChildren(node('li', 'empty-history', 'Não foi possível carregar o histórico.'));
  }
}

async function openOrder(id) {
  if (!ui.dialog.open) ui.dialog.showModal();
  document.querySelector('#detail-title').textContent = `Ordem de serviço #${id}`;
  clearNotice(ui.detailNotice);
  await refreshOrderDetail(id);
}

ui.updateForm.addEventListener('submit', async event => {
  event.preventDefault();
  const id = state.currentOrder?.id_os;
  if (!id || ui.updateForm.dataset.busy) return;
  ui.updateForm.dataset.busy = 'true';
  setFormBusy(ui.updateForm, true, 'Salvando…');
  clearNotice(ui.detailNotice);
  try {
    await api(`/api/ordens-servico/${id}`, {
      method: 'PUT',
      body: JSON.stringify(collectOrderPayload(ui.updateForm))
    });
    await Promise.all([loadOrders(), refreshOrderDetail(id)]);
    showNotice(ui.detailNotice, 'Ordem atualizada.', 'success');
  } catch (error) {
    showNotice(ui.detailNotice, error.message, 'error');
  } finally {
    delete ui.updateForm.dataset.busy;
    setFormBusy(ui.updateForm, false);
    if (state.currentOrder) setUpdateAvailability(state.currentOrder);
  }
});

ui.cancelForm.addEventListener('submit', async event => {
  event.preventDefault();
  const id = state.currentOrder?.id_os;
  if (!id || ui.cancelForm.dataset.busy) return;
  const reason = String(new FormData(ui.cancelForm).get('motivo') || '').trim();
  if (!reason) {
    showNotice(ui.detailNotice, 'Informe o motivo do cancelamento.', 'error');
    return;
  }
  ui.cancelForm.dataset.busy = 'true';
  setFormBusy(ui.cancelForm, true, 'Cancelando…');
  clearNotice(ui.detailNotice);
  try {
    await api(`/api/ordens-servico/${id}/cancelar`, {
      method: 'PATCH',
      body: JSON.stringify({ motivo: reason })
    });
    ui.cancelForm.reset();
    await Promise.all([loadOrders(), refreshOrderDetail(id)]);
    showNotice(ui.detailNotice, 'Ordem cancelada; o motivo foi registrado no histórico.', 'success');
  } catch (error) {
    showNotice(ui.detailNotice, error.message, 'error');
  } finally {
    delete ui.cancelForm.dataset.busy;
    setFormBusy(ui.cancelForm, false);
  }
});

ui.loginForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (!ui.loginForm.reportValidity() || ui.loginForm.dataset.busy) return;
  ui.loginForm.dataset.busy = 'true';
  setFormBusy(ui.loginForm, true, 'Entrando…');
  clearNotice(ui.loginNotice);
  const dados = new FormData(ui.loginForm);
  try {
    const resultado = await authClient.login({
      email: String(dados.get('email') || '').trim().toLowerCase(),
      senha: String(dados.get('senha') || '')
    });
    state.user = resultado.usuario;
    ui.loginForm.reset();
    mostrarAplicacao();
    await carregarDadosAplicacao();
  } catch (error) {
    showNotice(ui.loginNotice, error.message, 'error');
  } finally {
    delete ui.loginForm.dataset.busy;
    setFormBusy(ui.loginForm, false);
  }
});

ui.logoutButton.addEventListener('click', async () => {
  if (!state.user || ui.logoutButton.disabled) return;
  ui.logoutButton.disabled = true;
  try {
    await authClient.logout();
    mostrarLogin();
  } catch (error) {
    if (state.user) showNotice(ui.notice, error.message, 'error');
  } finally {
    ui.logoutButton.disabled = false;
  }
});

ui.userForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (state.user?.perfil !== 'admin' || !ui.userForm.reportValidity() || ui.userForm.dataset.busy) return;
  ui.userForm.dataset.busy = 'true';
  setFormBusy(ui.userForm, true, userEditingId ? 'Salvando…' : 'Criando…');
  clearNotice(ui.notice);

  const dados = new FormData(ui.userForm);
  const payload = {
    nome: String(dados.get('nome') || '').trim(),
    email: String(dados.get('email') || '').trim().toLowerCase(),
    perfil: String(dados.get('perfil') || '')
  };
  const senha = String(dados.get('senha') || '');
  const editando = userEditingId !== null;
  const usuarioEditado = state.users.find(user => Number(user.id_usuario) === userEditingId);
  if (editando && !usuarioEditado) {
    showNotice(ui.notice, 'Atualize a lista de usuários antes de editar esta conta.', 'error');
    delete ui.userForm.dataset.busy;
    setFormBusy(ui.userForm, false);
    return;
  }
  if (editando) payload.ativo = isUserActive(usuarioEditado);
  if (senha) payload.senha = senha;

  try {
    await api(editando ? `/api/usuarios/${userEditingId}` : '/api/usuarios', {
      method: editando ? 'PUT' : 'POST',
      body: JSON.stringify(payload)
    });
    resetUserForm();
    showNotice(ui.notice, editando ? 'Usuário atualizado.' : 'Usuário cadastrado.', 'success');
    await loadUsers();
  } catch (error) {
    showNotice(ui.notice, error.message, 'error');
  } finally {
    delete ui.userForm.dataset.busy;
    setFormBusy(ui.userForm, false);
  }
});

document.querySelector('#user-form-cancel').addEventListener('click', resetUserForm);

document.querySelectorAll('[data-view]').forEach(button => {
  button.addEventListener('click', () => {
    if (button.dataset.view === 'users' && state.user?.perfil !== 'admin') return;
    document.querySelectorAll('[data-view]').forEach(item => {
      const active = item === button;
      item.classList.toggle('is-active', active);
      if (active) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    });
    document.querySelectorAll('.view').forEach(view => {
      view.hidden = view.id !== `view-${button.dataset.view}`;
    });
    if (button.dataset.view === 'users') loadUsers();
    clearNotice(ui.notice);
  });
});

document.querySelectorAll('[data-refresh]').forEach(button => {
  button.addEventListener('click', () => {
    const actions = { clients: loadClients, equipment: loadEquipment, orders: loadOrders, users: loadUsers };
    actions[button.dataset.refresh]?.();
  });
});

document.querySelectorAll('[data-focus-form]').forEach(button => {
  button.addEventListener('click', () => {
    document.querySelector('[data-view="orders"]').click();
    ui.orderForm.elements.id_equipamento.focus();
  });
});

document.querySelector('[data-close-dialog]').addEventListener('click', () => ui.dialog.close());
ui.dialog.addEventListener('click', event => {
  if (event.target === ui.dialog) ui.dialog.close();
});

function limparDadosProtegidos() {
  state.clients = [];
  state.equipment = [];
  state.technicians = [];
  state.orders = [];
  state.users = [];
  state.currentOrder = null;
  state.pendingOrderKey = null;
  state.pendingOrderPayload = null;
  emptyRow(ui.clientList, 4, 'Entre para consultar clientes.');
  emptyRow(ui.equipmentList, 4, 'Entre para consultar equipamentos.');
  emptyRow(ui.orderList, 6, 'Entre para consultar ordens.');
  emptyRow(ui.userList, 5, 'Entre como administrador para consultar usuários.');
  if (ui.dialog.open) ui.dialog.close();
}

function mostrarLogin(mensagem = '') {
  state.user = null;
  authClient.clear();
  limparDadosProtegidos();
  resetUserForm();
  ui.startupPanel.hidden = true;
  ui.loginPanel.hidden = false;
  ui.appShell.hidden = true;
  ui.userBar.hidden = true;
  ui.usersNav.hidden = true;
  ui.userLabel.textContent = '';
  ui.userProfile.textContent = '';
  if (mensagem) showNotice(ui.loginNotice, mensagem, 'error');
  else clearNotice(ui.loginNotice);
}

function mostrarAplicacao() {
  if (!state.user) return;
  const admin = state.user.perfil === 'admin';
  ui.startupPanel.hidden = true;
  ui.loginPanel.hidden = true;
  ui.appShell.hidden = false;
  ui.userBar.hidden = false;
  ui.userLabel.textContent = state.user.nome;
  ui.userProfile.textContent = admin ? 'Administrador' : 'Funcionário';
  ui.usersNav.hidden = !admin;
  document.querySelector('#view-users').hidden = !admin;
  document.querySelector('[data-view="orders"]').click();
}

function handleSessionExpired() {
  if (state.user) mostrarLogin('Sua sessão expirou. Entre novamente para continuar.');
}

async function carregarDadosAplicacao() {
  await Promise.all([loadClients(), loadTechnicians(), loadEquipment()]);
  refreshClientSelects();
  refreshEquipmentSelects();
  refreshTechnicianSelects();
  await loadOrders();
}

async function start() {
  try {
    const usuario = await authClient.restoreSession();
    if (!usuario) {
      mostrarLogin();
      return;
    }
    state.user = usuario;
    mostrarAplicacao();
    await carregarDadosAplicacao();
  } catch (error) {
    mostrarLogin(error.message);
  }
}

start();
