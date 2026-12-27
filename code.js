// Substitua pela URL da implantação do Google Apps Script (Web App)
const API_URL = 'https://script.google.com/macros/s/AKfycbwFYlUYrMBLWiMvI8zNe1XK5iHH-chdpAx9tkkbJ0o5ENFjOdG1SqQ4KgQ7CeETWDgP/exec';
// Opcional: número do studio (com DDI 55) para o botão de comprovante no WhatsApp
const STUDIO_WHATSAPP = '5524988283982';

const state = {
  services: [],
  selectedService: null,
  selectedDate: '',
  selectedSlot: '',
  lastBooking: null
};

const els = {
  alertBox: document.getElementById('alertBox'),
  step1: document.getElementById('step1'),
  step2: document.getElementById('step2'),
  step3: document.getElementById('step3'),
  stepDone: document.getElementById('stepDone'),
  servicesList: document.getElementById('servicesList'),
  toStep2Btn: document.getElementById('toStep2Btn'),
  backToStep1Btn: document.getElementById('backToStep1Btn'),
  selectedSummaryStep2: document.getElementById('selectedSummaryStep2'),
  dateInput: document.getElementById('dateInput'),
  slotsGrid: document.getElementById('slotsGrid'),
  toStep3Btn: document.getElementById('toStep3Btn'),
  backToStep2Btn: document.getElementById('backToStep2Btn'),
  selectedSummaryStep3: document.getElementById('selectedSummaryStep3'),
  bookingForm: document.getElementById('bookingForm'),
  clientName: document.getElementById('clientName'),
  clientPhone: document.getElementById('clientPhone'),
  phoneHint: document.getElementById('phoneHint'),
  lgpdConsent: document.getElementById('lgpdConsent'),
  submitBookingBtn: document.getElementById('submitBookingBtn'),
  confirmationBox: document.getElementById('confirmationBox'),
  whatsappBtn: document.getElementById('whatsappBtn'),
  newBookingBtn: document.getElementById('newBookingBtn')
};

function formatBRL(value) {
  return Number(value || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  });
}

function onlyDigits(value) {
  return String(value || '').replace(/\D+/g, '');
}

function formatPhoneMask(value) {
  const d = onlyDigits(value).slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

function isFormValid() {
  const nameOk = els.clientName.value.trim().length >= 2;
  const phoneDigits = onlyDigits(els.clientPhone.value);
  const phoneOk = phoneDigits.length === 10 || phoneDigits.length === 11;
  const consentOk = els.lgpdConsent.checked;
  return nameOk && phoneOk && consentOk;
}

function syncSubmitButton() {
  const valid = isFormValid();
  els.submitBookingBtn.disabled = !valid;
  const phoneDigits = onlyDigits(els.clientPhone.value);
  if (!phoneDigits) {
    els.phoneHint.textContent = 'Obrigatório: informe DDD + número (10 ou 11 dígitos).';
  } else if (phoneDigits.length !== 10 && phoneDigits.length !== 11) {
    els.phoneHint.textContent = 'Telefone incompleto. Use DDD + número (ex.: 24999998888).';
  } else {
    els.phoneHint.textContent = 'Telefone válido.';
  }
}

function showAlert(msg) {
  els.alertBox.textContent = msg;
  els.alertBox.classList.remove('hidden');
}

function hideAlert() {
  els.alertBox.textContent = '';
  els.alertBox.classList.add('hidden');
}

function setStep(stepNumber) {
  hideAlert();
  [els.step1, els.step2, els.step3, els.stepDone].forEach(el => el.classList.add('hidden'));
  if (stepNumber === 1) els.step1.classList.remove('hidden');
  if (stepNumber === 2) els.step2.classList.remove('hidden');
  if (stepNumber === 3) els.step3.classList.remove('hidden');
  if (stepNumber === 4) els.stepDone.classList.remove('hidden');

  document.querySelectorAll('[data-step-indicator]').forEach(el => {
    const n = Number(el.getAttribute('data-step-indicator'));
    el.classList.toggle('is-active', n === stepNumber || (stepNumber === 4 && n === 3));
  });
}

function renderSummary(targetEl) {
  const s = state.selectedService;
  const parts = [
    `<strong>${s.nome}</strong> (${s.duracaoMin} min) — <strong>${formatBRL(s.precoAtual)}</strong>`
  ];
  if (state.selectedDate) parts.push(`Data: <strong>${state.selectedDate}</strong>`);
  if (state.selectedSlot) parts.push(`Horário: <strong>${state.selectedSlot}</strong>`);
  targetEl.innerHTML = parts.join(' • ');
}

async function loadServices() {
  try {
    const res = await fetch(`${API_URL}?acao=servicos_publico`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.message || 'Falha ao carregar serviços.');

    state.services = data.servicos || [];
    if (!state.services.length) {
      els.servicesList.innerHTML = '<p class="muted">Nenhum procedimento disponível no momento.</p>';
      return;
    }

    els.servicesList.innerHTML = '';
    state.services.forEach(srv => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'service-item';
      btn.innerHTML = `
        <div>
          <span class="service-name">${srv.nome}</span>
          <span class="service-meta">Duração estimada: ${srv.duracaoMin} min</span>
        </div>
        <span class="service-price">${formatBRL(srv.precoAtual)}</span>
      `;
      btn.addEventListener('click', () => {
        state.selectedService = srv;
        state.selectedSlot = '';
        els.toStep3Btn.disabled = true;
        document.querySelectorAll('.service-item').forEach(b => b.classList.remove('is-selected'));
        btn.classList.add('is-selected');
        els.toStep2Btn.disabled = false;
      });
      els.servicesList.appendChild(btn);
    });
  } catch (err) {
    showAlert('Não foi possível carregar os procedimentos agora.');
  }
}

async function loadSlotsForDate(dateStr) {
  state.selectedSlot = '';
  els.toStep3Btn.disabled = true;
  els.slotsGrid.innerHTML = '<p class="muted">Buscando horários livres...</p>';

  try {
    const url = `${API_URL}?acao=horarios_disponiveis&data=${encodeURIComponent(dateStr)}&duracaoMin=${encodeURIComponent(state.selectedService.duracaoMin)}`;
    const res = await fetch(url);
    const data = await res.json();
    if (!data.ok) throw new Error(data.message || 'Falha ao buscar horários.');

    const slots = data.slotsLivres || [];
    if (!slots.length) {
      els.slotsGrid.innerHTML = '<p class="muted">Sem horários livres nesta data.</p>';
      return;
    }

    els.slotsGrid.innerHTML = '';
    slots.forEach(slot => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'slot-btn';
      btn.textContent = slot;
      btn.addEventListener('click', () => {
        state.selectedSlot = slot;
        document.querySelectorAll('.slot-btn').forEach(b => b.classList.remove('is-selected'));
        btn.classList.add('is-selected');
        els.toStep3Btn.disabled = false;
      });
      els.slotsGrid.appendChild(btn);
    });
  } catch (err) {
    els.slotsGrid.innerHTML = '<p class="muted">Erro ao consultar horários.</p>';
  }
}

els.toStep2Btn.addEventListener('click', () => {
  if (!state.selectedService) return;
  renderSummary(els.selectedSummaryStep2);
  const today = new Date().toISOString().slice(0, 10);
  els.dateInput.min = today;
  if (!state.selectedDate || state.selectedDate < today) {
    state.selectedDate = today;
    els.dateInput.value = today;
  }
  setStep(2);
  loadSlotsForDate(state.selectedDate);
});

els.backToStep1Btn.addEventListener('click', () => setStep(1));

els.dateInput.addEventListener('change', () => {
  state.selectedDate = els.dateInput.value;
  if (state.selectedDate) loadSlotsForDate(state.selectedDate);
});

els.toStep3Btn.addEventListener('click', () => {
  if (!state.selectedService || !state.selectedDate || !state.selectedSlot) return;
  renderSummary(els.selectedSummaryStep3);
  syncSubmitButton();
  setStep(3);
});

els.backToStep2Btn.addEventListener('click', () => setStep(2));

els.clientName.addEventListener('input', syncSubmitButton);
els.clientPhone.addEventListener('input', () => {
  els.clientPhone.value = formatPhoneMask(els.clientPhone.value);
  syncSubmitButton();
});
els.lgpdConsent.addEventListener('change', syncSubmitButton);

els.bookingForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideAlert();
  syncSubmitButton();

  if (!isFormValid()) {
    showAlert('Preencha nome completo, telefone válido (DDD + número) e aceite o consentimento.');
    return;
  }

  els.submitBookingBtn.disabled = true;
  els.submitBookingBtn.textContent = 'Confirmando...';

  try {
    const payload = {
      acao: 'criar_agendamento',
      servicoId: state.selectedService.id,
      data: state.selectedDate,
      horario: state.selectedSlot,
      nome: els.clientName.value.trim(),
      telefone: onlyDigits(els.clientPhone.value),
      consentimentoLgpd: true
    };

    // text/plain evita preflight CORS desnecessário no Apps Script mantendo JSON no postData.contents
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });

    const data = await res.json();
    if (!data.ok) {
      if (data.code === 'SLOT_UNAVAILABLE') {
        showAlert(data.message);
        setStep(2);
        loadSlotsForDate(state.selectedDate);
        return;
      }
      throw new Error(data.message || 'Não foi possível concluir o agendamento.');
    }

    state.lastBooking = {
      protocolo: data.protocolo,
      resumo: data.resumo,
      nome: payload.nome
    };

    els.confirmationBox.innerHTML = `
      <div><strong>Protocolo:</strong> ${data.protocolo}</div>
      <div><strong>Cliente:</strong> ${payload.nome}</div>
      <div><strong>Procedimento:</strong> ${data.resumo.procedimento}</div>
      <div><strong>Data e horário:</strong> ${data.resumo.data} às ${data.resumo.horario}</div>
      <div><strong>Valor:</strong> ${formatBRL(data.resumo.valor)}</div>
    `;

    if (STUDIO_WHATSAPP) {
      const msg = encodeURIComponent(
        `Olá! Confirmei meu agendamento (${data.protocolo}): ${data.resumo.procedimento} em ${data.resumo.data} às ${data.resumo.horario}. Nome: ${payload.nome}.`
      );
      els.whatsappBtn.href = `https://wa.me/${STUDIO_WHATSAPP}?text=${msg}`;
      els.whatsappBtn.classList.remove('hidden');
    } else {
      els.whatsappBtn.classList.add('hidden');
    }

    setStep(4);
  } catch (err) {
    showAlert(err.message || 'Erro ao enviar agendamento.');
  } finally {
    els.submitBookingBtn.textContent = 'Confirmar agendamento';
    syncSubmitButton();
  }
});

els.newBookingBtn.addEventListener('click', () => {
  state.selectedSlot = '';
  els.bookingForm.reset();
  syncSubmitButton();
  setStep(1);
  loadServices();
});

syncSubmitButton();
loadServices();
