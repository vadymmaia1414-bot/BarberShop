// Адреса бекенду. Під час розробки це ваш локальний сервер.
const API = 'http://localhost:5000';

const $ = (id) => document.getElementById(id);
const els = {
    form: $('booking-form'), name: $('name'), phone: $('phone'),
    service: $('service'), barber: $('barber'), date: $('date'), time: $('time'),
    duration: $('duration'), price: $('price'), message: $('message'), submit: $('submit')
};

let services = [];
let barbers = [];
let slotsRequestId = 0;   // щоб стара відповідь не перезаписала нову

function pad(n) { return String(n).padStart(2, '0'); }
function isoDate(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }

function setMessage(text) { els.message.textContent = text || ''; }

function fillSelect(select, items, placeholder) {
    select.replaceChildren();
    if (placeholder) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = placeholder;
        select.appendChild(opt);
    }
    items.forEach((item) => {
        const opt = document.createElement('option');
        opt.value = item.value;
        opt.textContent = item.label;
        select.appendChild(opt);
    });
}

async function api(path, options) {
    const res = await fetch(API + path, options);
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
}

function currentService() { return services.find((s) => String(s.id) === els.service.value); }
function currentBarber() { return barbers.find((b) => String(b.id) === els.barber.value); }

function priceFor(barber, serviceId) {
    const row = barber && barber.services.find((s) => s.serviceId === serviceId);
    return row ? row.price : null;
}

function updateSummary() {
    const service = currentService();
    const barber = currentBarber();
    els.duration.textContent = service ? service.duration + ' хв' : '—';
    const price = service && barber ? priceFor(barber, service.id) : null;
    els.price.textContent = price !== null ? price + ' грн' : '—';
}

function updateSubmit() {
    const ready = els.name.value.trim().length >= 2 && els.phone.value.trim() &&
        els.service.value && els.barber.value && els.date.value && els.time.value;
    els.submit.disabled = !ready;
}

// Майстри, які виконують обрану послугу
function refreshBarbers() {
    const service = currentService();
    const available = barbers.filter((b) => service && priceFor(b, service.id) !== null);
    const previous = els.barber.value;
    fillSelect(
        els.barber,
        available.map((b) => ({ value: b.id, label: b.name + ' (' + b.category.name + ')' })),
        'Оберіть майстра'
    );
    if (available.some((b) => String(b.id) === previous)) els.barber.value = previous;
}

async function refreshSlots() {
    const service = currentService();
    const barber = currentBarber();
    fillSelect(els.time, [], 'Оберіть годину');
    updateSubmit();
    if (!service || !barber || !els.date.value) return;

    const requestId = ++slotsRequestId;
    setMessage('');
    const url = '/api/barbers/' + barber.id + '/slots?date=' + els.date.value + '&serviceId=' + service.id;
    let result;
    try {
        result = await api(url);
    } catch (e) {
        if (requestId === slotsRequestId) setMessage('Немає зв’язку із сервером. Спробуйте пізніше.');
        return;
    }
    if (requestId !== slotsRequestId) return;

    if (!result.ok) { setMessage(result.data.error || 'Не вдалося завантажити години.'); return; }
    const slots = result.data.slots;
    if (slots.length === 0) {
        setMessage('На цю дату вільних годин немає. Оберіть інший день або майстра.');
        return;
    }
    fillSelect(els.time, slots.map((t) => ({ value: t, label: t })), 'Оберіть годину');
}

async function onSubmit(event) {
    event.preventDefault();
    setMessage('');
    els.submit.disabled = true;

    let result;
    try {
        result = await api('/api/bookings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                clientName: els.name.value.trim(),
                phone: els.phone.value.trim(),
                serviceId: Number(els.service.value),
                barberId: Number(els.barber.value),
                date: els.date.value,
                time: els.time.value
            })
        });
    } catch (e) {
        setMessage('Немає зв’язку із сервером. Спробуйте пізніше.');
        updateSubmit();
        return;
    }

    if (!result.ok) {
        setMessage(result.data.error || 'Не вдалося створити запис.');
        if (result.status === 409) refreshSlots();   // хтось встиг раніше: оновлюємо години
        updateSubmit();
        return;
    }

    const b = result.data.booking;
    $('done-details').textContent =
        b.serviceTitle + ', майстер ' + b.barberName + '. ' +
        b.date + ', ' + b.time + '–' + b.endTime + '. Ціна: ' + b.price + ' грн.';
    $('done-code').textContent = b.code;
    els.form.hidden = true;
    $('done').hidden = false;
}

async function init() {
    const today = new Date();
    const last = new Date();
    last.setDate(today.getDate() + 60);
    els.date.min = isoDate(today);
    els.date.max = isoDate(last);

    try {
        const [s, b] = await Promise.all([api('/api/services'), api('/api/barbers')]);
        if (!s.ok || !b.ok) throw new Error('bad response');
        services = s.data;
        barbers = b.data;
    } catch (e) {
        setMessage('Не вдалося завантажити послуги та майстрів. Перевірте, що сервер запущено.');
        return;
    }

    fillSelect(els.service, services.map((x) => ({ value: x.id, label: x.title + ' (від ' + x.priceFrom + ' грн)' })));

    // Якщо прийшли з кнопки на картці послуги, можна передати ?service=2
    const wanted = new URLSearchParams(location.search).get('service');
    if (wanted && services.some((x) => String(x.id) === wanted)) els.service.value = wanted;

    refreshBarbers();
    fillSelect(els.time, [], 'Оберіть годину');
    updateSummary();
}

els.service.addEventListener('change', () => { refreshBarbers(); updateSummary(); refreshSlots(); });
els.barber.addEventListener('change', () => { updateSummary(); refreshSlots(); });
els.date.addEventListener('change', refreshSlots);
els.time.addEventListener('change', updateSubmit);
els.name.addEventListener('input', updateSubmit);
els.phone.addEventListener('input', updateSubmit);
els.form.addEventListener('submit', onSubmit);

init();