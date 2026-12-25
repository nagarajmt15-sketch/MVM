/* MVM Studio – UI Views & Controllers (Phase 3)
 * Connected CRM workflows: Clients, Enquiries, Quotations, Packages,
 * Bookings & Events with permanent IDs, package versioning, and quote history.
 */
(function () {
  'use strict';

  const { ui, services, validate, modal, nav: router, api, runtime } = window.MVM;
  const { $, esc, INR, ini, todayISO, fmtTime, toast, pill } = ui;
  const nav = router.items;

  function updateModeIndicator() {
    const btn = $('#modeBtn');
    if (!btn) return;
    if (runtime.isApiMode()) {
      const who = runtime.state.admin ? runtime.state.admin.fullName.split(' ')[0] : 'Sign in';
      btn.textContent = runtime.state.loading ? 'Syncing…' : `API · ${who}`;
      btn.title = runtime.state.admin ? `Signed in as ${runtime.state.admin.email} (${runtime.state.admin.roleName})` : 'Server mode (not signed in)';
    } else {
      btn.textContent = runtime.state.backendAvailable && !runtime.state.dbConnected ? 'Offline Demo (DB down)' : 'Offline Demo';
      btn.title = 'Local browser demo mode (localStorage)';
    }
  }

  async function runApiAction(fn, { showError } = {}) {
    try {
      await fn();
      await runtime.syncFromServer();
      renderView();
      return true;
    } catch (err) {
      if (showError) showError(err.message);
      else toast(err.message);
      return false;
    }
  }

  function submitModalApi(close, showError, fn, successMsg, afterFn) {
    const okBtn = $('#mok');
    const prevText = okBtn ? okBtn.textContent : '';
    if (okBtn) { okBtn.disabled = true; okBtn.textContent = 'Saving…'; }
    fn()
      .then(async res => {
        await runtime.syncFromServer();
        close();
        toast(successMsg);
        if (afterFn) afterFn(res);
        else renderView();
      })
      .catch(err => {
        if (okBtn) { okBtn.disabled = false; okBtn.textContent = prevText; }
        showError(err.message);
      });
    return false;
  }

  let cur = 0;
  let calM = new Date(2026, 11, 1);
  let calView = 'month';
  let selEv = (services.events.list()[0] || {}).id || '';
  let selDate = ((services.events.list()[0] || {}).dates || [{}])[0].date || '2026-12-10';
  let ckEv = selEv;
  let filt = '';
  let payFilter = '';
  let enqFilter = '';
  let qtFilter = '';
  let partnerFilter = '';
  let expFilter = '';
  let photoEv = selEv;
  let cat = 'All';

  const tbl = (headers, rows) =>
    `<div class="tbl-wrap"><table><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr>${
      rows.length
        ? rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')
        : `<tr><td colspan="${headers.length}">No matches. Clear the search to see all rows.</td></tr>`
    }</table></div>`;

  const matches = text => !filt || String(text ?? '').toLowerCase().includes(filt);
  const fld = (label, id, value = '', type = 'text') =>
    `<label for="${id}">${esc(label)}</label><input id="${id}" type="${type}" value="${esc(value)}">`;
  const val = id => {
    const el = $('#' + id);
    return el ? el.value : '';
  };

  function ensureSelections() {
    const evs = services.events.list();
    if (!evs.length) { selEv = ''; selDate = todayISO(); ckEv = ''; return; }
    if (!services.events.get(selEv)) {
      selEv = evs[0].id;
      selDate = evs[0].dates[0].date;
    } else if (!services.events.get(selEv).dates.some(d => d.date === selDate)) {
      selDate = services.events.get(selEv).dates[0].date;
    }
    if (!services.events.get(ckEv)) ckEv = evs[0].id;
  }

  // ---------- Page Renderers ----------
  const P = {
    Dashboard() {
      const evs = services.events.list();
      const custs = services.customers.list();
      const staff = services.staff.list();
      const tasks = services.tasks.list();
      const albums = services.albums.list();
      const videos = services.videos.list();
      const openEnq = services.enquiries.list().filter(e => e.status === 'New' || e.status === 'Contacted' || e.status === 'Quoted').length;

      const due = evs.reduce((sum, e) => sum + services.events.balance(e.id), 0);
      const upcomingWeddings = evs.filter(e => e.dates.some(d => d.type === 'Wedding')).length;
      const pendingDeliveries =
        albums.filter(a => a.status !== 'Approved').length +
        videos.filter(v => v.exportStatus !== 'Delivered').length;
      const completedProjects =
        albums.filter(a => a.status === 'Approved').length +
        videos.filter(v => v.exportStatus === 'Delivered').length +
        tasks.filter(t => t.status === 'Done').length;

      const st = [
        ['Total Events', evs.length],
        ['Upcoming Weddings', upcomingWeddings],
        ['Active Customers', custs.length],
        ['Open Enquiries', openEnq],
        ['Available Staff', staff.filter(s => s.status === 'Available').length],
        ['Pending Tasks', tasks.filter(t => t.status !== 'Done').length],
        ['Pending Deliveries', pendingDeliveries],
        ['Pending Payments', INR(due)]
      ];

      const moLabels = ['Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'];
      const moKeys = ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03'];
      const moCounts = moKeys.map(k => evs.filter(e => e.dates.some(d => d.date && d.date.startsWith(k))).length);
      const maxMo = Math.max(1, ...moCounts);
      const activities = services.activity.list(5);

      return `<div class="grid g4">${st.map(s => `<div class="card stat"><b>${s[1]}</b><span>${esc(s[0])}</span></div>`).join('')}</div>
      <div class="grid g2" style="margin-top:16px">
        <div class="card"><h3>Monthly bookings</h3><div class="bar">${moCounts.map((v, i) => `<i style="height:${v ? Math.max(18, Math.round((v / maxMo) * 105)) : 4}px" title="${moLabels[i]}: ${v}" data-l="${moLabels[i][0]}"></i>`).join('')}</div><br></div>
        <div class="card"><h3>Upcoming events</h3>${tbl(['Event', 'Date'], evs.slice(0, 4).map(e => [esc(e.name), esc((e.dates[0] || {}).date || '—')]))}</div>
        <div class="card"><h3>Task overview</h3>${['Todo', 'Progress', 'Review', 'Done'].map(s => `<p>${s}: <b>${tasks.filter(t => t.status === s).length}</b></p>`).join('')}</div>
        <div class="card"><h3>Recent activity</h3>${
          activities.length
            ? activities.map(a => `<p>${esc(a.message)}<span class="act-time">${esc(fmtTime(a.at))}</span></p>`).join('')
            : '<p>No activity recorded yet.</p>'
        }</div>
      </div>`;
    },

    Customers() {
      const rows = services.customers.list()
        .map(c => ({ c, pay: services.customers.paymentStatus(c.id) }))
        .filter(({ c, pay }) => (!payFilter || pay === payFilter) && matches(`${c.name} ${c.phone} ${c.email} ${c.type} ${pay}`))
        .map(({ c, pay }) => [
          `<span class="av">${esc(ini(c.name))}</span>${esc(c.name)}`,
          esc(c.phone),
          esc(c.email),
          esc(c.type),
          esc(c.date),
          pill(pay),
          `<button class="btn sm" onclick="viewCust('${c.id}')">View</button> <button class="btn sm" onclick="newQuoteForCust('${c.id}')">Quote</button> <button class="btn sm" onclick="editCust('${c.id}')">Edit</button> <button class="btn sm" onclick="delCust('${c.id}')">Delete</button>`
        ]);

      return `<div class="tools">
        <button class="btn gold" onclick="addCust()">Add customer</button>
        <select aria-label="Filter by payment status" onchange="setPayFilter(this.value)">
          <option value="" ${!payFilter ? 'selected' : ''}>All payments</option>
          <option value="Paid" ${payFilter === 'Paid' ? 'selected' : ''}>Paid</option>
          <option value="Advance" ${payFilter === 'Advance' ? 'selected' : ''}>Advance</option>
          <option value="Pending" ${payFilter === 'Pending' ? 'selected' : ''}>Pending</option>
        </select>
      </div>
      <div class="card">${tbl(['Customer', 'Phone', 'Email', 'Event', 'Booking', 'Payment', ''], rows)}</div>`;
    },

    Enquiries() {
      const rows = services.enquiries.list()
        .filter(e => (!enqFilter || e.status === enqFilter) && matches(`${e.name} ${e.phone} ${e.eventType} ${e.location} ${e.source} ${e.status}`))
        .map(e => [
          `<b>${esc(e.name)}</b><br><small style="color:var(--mut)">${esc(e.phone)}</small>`,
          esc(e.eventType),
          esc(e.eventDate),
          esc(e.location),
          e.budget ? INR(e.budget) : '—',
          esc(e.source),
          pill(e.status),
          `<button class="btn sm" onclick="viewEnq('${e.id}')">View</button> ${
            e.status !== 'Converted' ? `<button class="btn sm gold" onclick="quoteFromEnq('${e.id}')">Quote</button> ` : ''
          }<button class="btn sm" onclick="editEnq('${e.id}')">Edit</button> <button class="btn sm" onclick="delEnq('${e.id}')">Delete</button>`
        ]);

      return `<div class="tools">
        <button class="btn gold" onclick="addEnq()">Add enquiry</button>
        <select aria-label="Filter enquiries by status" onchange="setEnqFilter(this.value)">
          <option value="" ${!enqFilter ? 'selected' : ''}>All statuses</option>
          ${['New', 'Contacted', 'Quoted', 'Converted', 'Lost'].map(s => `<option value="${s}" ${enqFilter === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
      </div>
      <div class="card">${tbl(['Lead', 'Event', 'Date', 'Location', 'Budget', 'Source', 'Status', ''], rows)}</div>`;
    },

    Quotations() {
      const rows = services.quotations.list()
        .filter(q => {
          const c = services.customers.get(q.customerId);
          const enq = services.enquiries.get(q.enquiryId);
          const who = c ? c.name : (enq ? enq.name : '—');
          return (!qtFilter || q.status === qtFilter) && matches(`${q.quoteNumber} ${who} ${q.packageName} ${q.status}`);
        })
        .map(q => {
          const c = services.customers.get(q.customerId);
          const enq = services.enquiries.get(q.enquiryId);
          const who = c ? c.name : (enq ? enq.name : '—');
          return [
            `<b>${esc(q.quoteNumber)}</b><br><small style="color:var(--mut)">Rev ${q.revision}</small>`,
            esc(who),
            `${esc(q.packageName)} <small style="color:var(--mut)">v${q.packageVersion}</small>`,
            esc(q.eventDate),
            INR(q.total),
            pill(q.status),
            `<button class="btn sm" onclick="viewQuote('${q.id}')">View</button> ` +
            (q.status !== 'Converted' ? `<button class="btn sm" onclick="reviseQuote('${q.id}')">Revise</button> <button class="btn sm gold" onclick="bookFromQuote('${q.id}')">Book</button> ` : '') +
            `<button class="btn sm" onclick="exportQuotePdf('${q.id}')">PDF</button>`
          ];
        });

      return `<div class="tools">
        <button class="btn gold" onclick="addQuote()">Create quotation</button>
        <select aria-label="Filter quotations by status" onchange="setQtFilter(this.value)">
          <option value="" ${!qtFilter ? 'selected' : ''}>All statuses</option>
          ${['Draft', 'Sent', 'Accepted', 'Rejected', 'Converted'].map(s => `<option value="${s}" ${qtFilter === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
      </div>
      <div class="card">${tbl(['Quote #', 'Client', 'Package', 'Event Date', 'Total', 'Status', ''], rows)}</div>`;
    },

    Packages() {
      const pkgs = services.packages.list().filter(p => matches(`${p.name} ${p.category} ${p.description} ${p.deliverables.join(' ')}`));
      return `<div class="tools"><button class="btn gold" onclick="addPkg()">Add package</button></div>
      <div class="grid g2">${pkgs.length ? pkgs.map(p => `
        <div class="card">
          <h3>${esc(p.name)} <small style="color:var(--mut);font-weight:500">v${p.version}</small> ${pill(p.active ? 'Active' : 'Inactive')}</h3>
          <p><b>${INR(p.basePrice)}</b> · ${esc(p.category)}</p>
          <p>${esc(p.description || '—')}</p>
          <p style="font-size:12px;color:var(--mut)">${p.deliverables.map(d => `• ${esc(d)}`).join('<br>')}</p>
          <p style="margin-top:12px">
            <button class="btn sm" onclick="editPkg('${p.id}')">Edit (New Version)</button>
            <button class="btn sm" onclick="pkgHistory('${p.id}')">History (${p.history.length})</button>
            <button class="btn sm" onclick="togglePkg('${p.id}')">${p.active ? 'Deactivate' : 'Activate'}</button>
          </p>
        </div>`).join('') : '<div class="card">No matching packages.</div>'}</div>`;
    },

    'Events & Bookings'() {
      const evs = services.events.list().filter(e =>
        matches(`${e.name} ${services.events.customerName(e)} ${e.location} ${e.pkg}`)
      );
      return `<div class="tools"><button class="btn gold" onclick="addEv()">Add event</button></div>
      <div class="grid g2">${evs.length ? evs.map(e => {
        const cname = services.events.customerName(e);
        const bk = services.bookings.byEvent(e.id);
        const qt = e.quotationId ? services.quotations.get(e.quotationId) : null;
        const paid = services.events.totalPaid(e.id);
        const bal = services.events.balance(e.id);
        return `<div class="card">
          <h3>${esc(e.name)} ${bk ? pill(bk.status) : ''}</h3>
          <p>${bk ? `<b>${esc(bk.bookingCode)}</b> · ` : ''}${esc(cname)} · ${esc(e.location)}<br>
          Package: ${esc(e.pkg)} <small style="color:var(--mut)">v${e.packageVersion || 1}</small>${qt ? ` · Quote: ${esc(qt.quoteNumber)}` : ''}</p>
          ${e.dates.map(d => `<p><span class="pill warn">${esc(d.type)}</span> ${esc(d.date)} <button class="btn sm" onclick="jumpCrew('${e.id}','${d.date}')">Crew</button> <button class="btn sm" onclick="jumpChecklist('${e.id}')">Checklist</button></p>`).join('')}
          ${(() => {
            const pa = services.partners.assignmentsByEvent(e.id).filter(a => a.status !== 'Cancelled');
            return pa.length ? `<p style="font-size:12px;color:var(--mut)">External team: ${pa.length} assigned (${pa.map(a => `${esc((services.partners.get(a.partnerId) || {}).name || '?')} [${esc(a.status)}]`).join(', ')})</p>` : '';
          })()}
          <p>Total ${INR(e.total)} · Advance ${INR(paid)} · <b>Balance ${INR(bal)}</b></p>
          <p>
            <button class="btn sm" onclick="editEv('${e.id}')">Edit</button>
            <button class="btn sm" onclick="addEvDate('${e.id}')">Add date</button>
            <button class="btn sm" onclick="payModal('${e.id}')">Payment</button>
            <button class="btn sm" onclick="delEv('${e.id}')">Delete</button>
          </p>
        </div>`;
      }).join('') : '<div class="card">No matching events.</div>'}</div>`;
    },

    Calendar() {
      const evs = services.events.list();
      if (calView === 'agenda') {
        const agendaRows = evs
          .flatMap(e => e.dates.map(d => ({ date: d.date, type: d.type, ev: e })))
          .filter(x => matches(`${x.ev.name} ${x.type} ${services.events.customerName(x.ev)} ${x.ev.location}`))
          .sort((a, b) => a.date.localeCompare(b.date))
          .map(x => [
            esc(x.date),
            pill(x.type),
            `<b>${esc(x.ev.name)}</b>`,
            esc(services.events.customerName(x.ev)),
            esc(x.ev.location),
            `<button class="btn sm" onclick="showEv('${x.ev.id}')">View</button>`
          ]);
        return `<div class="tools">
          <button class="btn" onclick="toggleCalView()">Agenda ▾ (Switch to Month)</button>
          <button class="btn gold" onclick="addEv()">Add event</button>
        </div>
        <div class="card">${tbl(['Date', 'Type', 'Event', 'Customer', 'Location', ''], agendaRows)}</div>`;
      }

      const y = calM.getFullYear(), mo = calM.getMonth();
      const f = new Date(y, mo, 1).getDay(), n = new Date(y, mo + 1, 0).getDate();
      let cells = '';
      for (let i = 0; i < f; i++) cells += '<div></div>';
      for (let d = 1; d <= n; d++) {
        const k = `${y}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const dayEvs = evs.flatMap(e => {
          const cname = services.events.customerName(e).split(' ')[0];
          return e.dates.filter(x => x.date === k)
            .map(x => `<span class="ev ${esc(x.type)}" onclick="event.stopPropagation();showEv('${e.id}')">${esc(x.type)}: ${esc(cname)}</span>`);
        }).join('');
        cells += `<div onclick="addEv('${k}')"><b>${d}</b>${dayEvs}</div>`;
      }
      return `<div class="tools">
        <button class="btn" onclick="shiftMonth(-1)">‹</button>
        <b>${calM.toLocaleString('en', { month: 'long', year: 'numeric' })}</b>
        <button class="btn" onclick="shiftMonth(1)">›</button>
        <button class="btn" onclick="toggleCalView()">Month ▾ (Switch to Agenda)</button>
      </div>
      <div class="cal">${'SMTWTFS'.split('').map(d => `<div class="h">${d}</div>`).join('')}${cells}</div>`;
    },

    'Crew Management'() {
      ensureSelections();
      const evs = services.events.list();
      const e = services.events.get(selEv);
      if (!e) return '<div class="card">Create an event first to assign crew members.</div>';
      const assignedIds = services.assignments.get(selEv, selDate);
      const staff = services.staff.list();

      return `<div class="tools">
        <select onchange="setCrewSelection(this.value)">${evs.flatMap(ev =>
          ev.dates.map(d => `<option value="${ev.id}|${d.date}" ${ev.id === selEv && d.date === selDate ? 'selected' : ''}>${esc(ev.name)} – ${esc(d.type)} (${esc(d.date)})</option>`)
        ).join('')}</select>
        <button class="btn" onclick="addStaff()">Add staff</button>
      </div>
      <div class="split">
        <div class="card"><h3>Available staff</h3>${staff.filter(s => s.status === 'Available').map(s =>
          `<div class="chip" draggable="true" ondragstart="event.dataTransfer.setData('staffId','${s.id}')"><span class="av">${esc(ini(s.name))}</span><b>${esc(s.name)}</b><small>${esc(s.role)} · ${esc(s.specialization)}</small></div>`
        ).join('') || '<p>No available staff.</p>'}</div>
        <div class="card"><h3>${esc(e.name)} · ${esc(selDate)}</h3>
          <div class="dz" ondragover="event.preventDefault();this.classList.add('over')" ondragleave="this.classList.remove('over')" ondrop="dropStaff(event)">${
            assignedIds.map(sid => {
              const s = services.staff.get(sid);
              if (!s) return '';
              return `<div class="chip"><b>${esc(s.name)}</b><small>${esc(s.role)}</small><button class="btn sm" onclick="removeStaffAssign('${sid}')">Remove</button></div>`;
            }).join('') || '<span>Drag staff cards here to assign them.</span>'
          }</div>
        </div>
      </div>`;
    },

    'Equipment Inventory'() {
      const cs = services.equipment.categories();
      const rows = services.equipment.list()
        .filter(x => (cat === 'All' || x.category === cat) && matches(`${x.model} ${x.brand} ${x.category} ${x.condition}`))
        .map(x => [
          `📷 ${esc(x.model)}`, esc(x.category), esc(x.brand), x.qty, x.available, pill(x.condition),
          `<button class="btn sm" onclick="adjEq('${x.id}',1)">+1</button> <button class="btn sm" onclick="adjEq('${x.id}',-1)">−1</button>`
        ]);
      return `<div class="tools">
        <button class="btn gold" onclick="addEq()">Add equipment</button>
        <select onchange="setEqCat(this.value)">${cs.map(c => `<option value="${esc(c)}" ${c === cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      </div>
      <div class="card">${tbl(['Item', 'Category', 'Brand', 'Qty', 'Available', 'Condition', ''], rows)}</div>`;
    },

    'Equipment Checklist'() {
      ensureSelections();
      const evs = services.events.list();
      const e = services.events.get(ckEv);
      if (!e) return '<div class="card">Create an event first to build an equipment checklist.</div>';
      const list = services.checklists.get(ckEv);
      return `<div class="tools">
        <select onchange="setCkEvent(this.value)">${evs.map(x => `<option value="${x.id}" ${x.id === ckEv ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
        <button class="btn dark" onclick="exportChecklistPdf()">Generate PDF</button>
      </div>
      <div class="split">
        <div class="card" style="max-height:70vh;overflow:auto"><h3>Master inventory</h3>${
          services.equipment.list().filter(x => matches(`${x.model} ${x.category} ${x.brand}`))
            .map(x => `<div class="chip" draggable="true" ondragstart="event.dataTransfer.setData('eqId','${x.id}')">${esc(x.model)}<small>${esc(x.category)} · ${x.available} available</small></div>`).join('')
        }</div>
        <div class="card"><h3>${esc(e.name)} checklist</h3>
          <div class="dz" style="display:block" ondragover="event.preventDefault();this.classList.add('over')" ondragleave="this.classList.remove('over')" ondrop="dropEq(event)">${
            list.length ? tbl(['Item', 'Qty', 'Packed', 'Returned', 'Damaged', ''], list.map(r => {
              const eq = services.equipment.get(r.equipmentId);
              return [
                esc(eq ? eq.model : 'Removed item'),
                `<input type="number" min="1" value="${r.qty}" style="width:60px" onchange="updCk('${r.id}','qty',this.value)">`,
                `<input type="checkbox" ${r.packed ? 'checked' : ''} onchange="updCk('${r.id}','packed',this.checked)">`,
                `<input type="checkbox" ${r.returned ? 'checked' : ''} onchange="updCk('${r.id}','returned',this.checked)">`,
                `<input type="checkbox" ${r.damaged ? 'checked' : ''} onchange="updCk('${r.id}','damaged',this.checked)">`,
                `<button class="btn sm" onclick="remCk('${r.id}')">✕</button>`
              ];
            })) : 'Drag equipment here to build the checklist.'
          }</div>
        </div>
      </div>`;
    },

    'Album Management'() {
      const statuses = ['In Progress', 'Customer Review', 'Approved', 'Revision Required'];
      const rows = services.albums.list()
        .map(a => {
          const c = services.customers.get(a.customerId), d = services.staff.get(a.designerId);
          return { a, cust: c ? c.name : '—', designer: d ? d.name : '—' };
        })
        .filter(({ a, cust, designer }) => matches(`${a.name} ${cust} ${designer} ${a.status}`))
        .map(({ a, cust, designer }) => [
          esc(a.name), esc(cust), esc(designer), esc(a.deadline), a.pages,
          `<select aria-label="Album status" onchange="setAlbumStatus('${a.id}',this.value)" style="width:auto">${statuses.map(s => `<option ${a.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>`
        ]);
      return `<div class="card">${tbl(['Project', 'Customer', 'Designer', 'Deadline', 'Pages', 'Status'], rows)}</div>`;
    },

    'Video Editing'() {
      const editSt = ['Pending', 'In Progress', 'Review', 'Done'];
      const expSt = ['Pending', 'Exporting', 'Delivered'];
      const rows = services.videos.list()
        .map(v => ({ v, editor: (services.staff.get(v.editorId) || {}).name || '—' }))
        .filter(({ v, editor }) => matches(`${v.name} ${v.category} ${editor} ${v.rawFootage} ${v.editing} ${v.exportStatus}`))
        .map(({ v, editor }) => [
          esc(v.name), esc(v.category), esc(editor), esc(v.rawFootage),
          `<select aria-label="Editing status" onchange="setVideoStatus('${v.id}','editing',this.value)" style="width:auto">${editSt.map(s => `<option ${v.editing === s ? 'selected' : ''}>${s}</option>`).join('')}</select>`,
          `<select aria-label="Export status" onchange="setVideoStatus('${v.id}','exportStatus',this.value)" style="width:auto">${expSt.map(s => `<option ${v.exportStatus === s ? 'selected' : ''}>${s}</option>`).join('')}</select>`
        ]);
      return `<div class="card">${tbl(['Project', 'Category', 'Editor', 'Raw footage', 'Editing', 'Export'], rows)}</div>`;
    },

    'Graphic Design'() {
      const designs = services.designs.list();
      const designer = services.staff.get('stf_8') || services.staff.list().find(s => /Graphic/i.test(s.role));
      const rows = designs.filter(d => matches(`${d.project} ${d.type} ${d.progress}%`)).map(d => [esc(d.project), esc(d.type), `${d.progress}%`]);
      return `<div class="grid g2">
        <div class="card"><h3><span class="av">${esc(ini(designer ? designer.name : 'GD'))}</span>${esc(designer ? designer.name : 'Graphic Designer')}</h3><p>Invitations &amp; posters · ${designs.filter(d => d.progress < 100).length} active · ${designs.filter(d => d.progress >= 100).length} completed · ${pill(designer ? designer.status : 'Available')}</p></div>
        <div class="card">${tbl(['Project', 'Type', 'Progress'], rows)}<br><button class="btn gold" onclick="assignDesignTask()">Assign task</button></div>
      </div>`;
    },

    'Task Management'() {
      const cs = [['Todo', 'To Do'], ['Progress', 'In Progress'], ['Review', 'Review'], ['Done', 'Completed']];
      const tasks = services.tasks.list();
      return `<div class="tools"><button class="btn gold" onclick="addTask()">Create task</button></div>
      <div class="cols">${cs.map(([key, label]) => `<div class="col" ondragover="event.preventDefault()" ondrop="dropTask(event,'${key}')"><h4>${esc(label)}</h4>${
        tasks.filter(t => t.status === key && matches(`${t.title} ${t.priority}`)).map(t =>
          `<div class="chip" draggable="true" ondragstart="event.dataTransfer.setData('taskId','${t.id}')"><div style="display:flex;justify-content:space-between;gap:6px"><span>${esc(t.title)}</span><button class="btn sm" aria-label="Delete task" onclick="event.stopPropagation();delTask('${t.id}')">×</button></div><small>${esc(t.priority)} priority</small></div>`
        ).join('')
      }</div>`).join('')}</div>`;
    },

    'Payments & Invoices'() {
      const fin = services.finance.summary();
      const evRows = services.events.list()
        .filter(e => matches(`${services.events.customerName(e)} ${e.name} ${services.events.paymentStatus(e.id)}`))
        .map(e => {
          const inv = services.invoices.byEvent(e.id)[0];
          return [
            `<b>${esc(services.events.customerName(e))}</b><br><small style="color:var(--mut)">${esc(e.name)}</small>`,
            inv ? `${esc(inv.invoiceNumber)} ${pill(inv.status)}` : '—',
            INR(e.total),
            INR(services.events.totalPaid(e.id)),
            INR(services.events.balance(e.id)),
            pill(services.events.paymentStatus(e.id)),
            `<button class="btn sm gold" onclick="payModal('${e.id}')">Add payment</button> ` +
            (!inv ? `<button class="btn sm" onclick="issueInvoice('${e.id}')">Issue Invoice</button> ` : '') +
            `<button class="btn sm" onclick="exportInvoicePdf('${e.id}')">Invoice PDF</button>`
          ];
        });

      const ledgerRows = services.payments.list().slice().reverse()
        .filter(p => matches(`${p.date} ${p.method} ${p.reference} ${p.note} ${(services.customers.get(p.customerId) || {}).name || ''}`))
        .map(p => {
          const c = services.customers.get(p.customerId);
          const e = services.events.get(p.eventId);
          return [esc(p.date), esc(c ? c.name : '—'), esc(e ? e.name : '—'), esc(p.method), esc(p.reference || '—'), `<b>${INR(p.amount)}</b>`];
        });

      return `<div class="grid g4" style="margin-bottom:16px">
        <div class="card stat"><b>${INR(fin.totalReceived)}</b><span>Received</span></div>
        <div class="card stat"><b>${INR(fin.totalOutstanding)}</b><span>Outstanding</span></div>
        <div class="card stat"><b>${INR(fin.totalExpenses + fin.totalPartnerPayouts)}</b><span>Expenses &amp; Payouts</span></div>
        <div class="card stat"><b>${INR(fin.netCashflow)}</b><span>Net Cashflow</span></div>
      </div>
      <div class="card" style="margin-bottom:16px"><h3>Invoices &amp; Event Balances</h3>${tbl(['Customer / Event', 'Invoice', 'Total', 'Paid', 'Balance', 'Status', ''], evRows)}</div>
      <div class="card"><h3>Payment Ledger</h3>${tbl(['Date', 'Customer', 'Event', 'Method', 'Reference', 'Amount'], ledgerRows)}</div>`;
    },

    Expenses() {
      const list = services.expenses.list();
      const cats = ['All', ...new Set(['Equipment Rental', 'Travel', 'Printing', 'Freelancer Payout', 'Studio Rent', 'Misc', ...list.map(e => e.category)])];
      const total = list.reduce((s, e) => s + e.amount, 0);
      const linked = list.filter(e => e.eventId).reduce((s, e) => s + e.amount, 0);
      const rows = list
        .filter(e => (!expFilter || expFilter === 'All' || e.category === expFilter) && matches(`${e.description} ${e.category} ${e.reference} ${e.method}`))
        .map(e => {
          const ev = e.eventId ? services.events.get(e.eventId) : null;
          return [
            esc(e.date), esc(e.category), esc(e.description), esc(ev ? ev.name : 'Studio Overhead'),
            esc(e.method), esc(e.reference || '—'), `<b>${INR(e.amount)}</b>`,
            `<button class="btn sm" onclick="delExpense('${e.id}')">Delete</button>`
          ];
        });

      return `<div class="grid g4" style="margin-bottom:16px">
        <div class="card stat"><b>${INR(total)}</b><span>Total Expenses</span></div>
        <div class="card stat"><b>${INR(linked)}</b><span>Event-Linked</span></div>
        <div class="card stat"><b>${INR(services.finance.summary().totalPartnerPayouts)}</b><span>Partner Payouts</span></div>
        <div class="card stat"><b>${list.length}</b><span>Entries</span></div>
      </div>
      <div class="tools">
        <button class="btn gold" onclick="addExpenseModal()">Add expense</button>
        <select onchange="setExpFilter(this.value)">${cats.map(c => `<option value="${esc(c)}" ${expFilter === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      </div>
      <div class="card">${tbl(['Date', 'Category', 'Description', 'Event', 'Method', 'Ref', 'Amount', ''], rows)}</div>`;
    },

    'Photo Management'() {
      ensureSelections();
      const evs = services.events.list();
      if (!services.events.get(photoEv)) photoEv = evs[0] ? evs[0].id : '';
      const ev = services.events.get(photoEv);
      if (!ev) return '<div class="card">Create an event first to manage photo assets.</div>';

      const wf = services.photos.ensureWorkflow(photoEv);
      const assets = services.photos.assets(photoEv).filter(a => matches(`${a.originalFilename} ${a.format} ${a.camera} ${a.lens}`));
      const sels = services.photos.selections(photoEv);
      const edPartner = wf.editorId ? (services.partners.get(wf.editorId) || services.staff.get(wf.editorId)) : null;

      const assetRows = assets.map(a => [
        `🔒 <b>${esc(a.originalFilename)}</b><br><small style="color:var(--mut)">${esc(a.storagePath)}</small>`,
        pill(a.format),
        `${esc(a.camera)}<br><small style="color:var(--mut)">${esc(a.resolution)} · ${a.fileSizeMB} MB</small>`,
        `v${a.version} (${esc(a.versions[a.versions.length - 1].stage)})`,
        `<button class="btn sm" onclick="addPhotoVersionModal('${a.id}')">+ Version</button> <button class="btn sm" onclick="viewAssetHistory('${a.id}')">History (${a.versions.length})</button>`
      ]);

      return `<div class="tools">
        <select onchange="setPhotoEvent(this.value)">${evs.map(x => `<option value="${x.id}" ${x.id === photoEv ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
        <button class="btn gold" onclick="registerPhotoModal()">+ Register RAW/JPG</button>
        <button class="btn" onclick="newSelectionModal()">+ Selection Version</button>
        <button class="btn" onclick="assignPhotoEditorModal()">Assign Editor</button>
        <button class="btn" onclick="photoQcModal()">QC Review</button>
        <button class="btn dark" onclick="deliverPhotoModal()">Deliver Final</button>
      </div>
      <div class="grid g4" style="margin-bottom:16px">
        <div class="card stat"><b>${assets.length}</b><span>Protected Originals</span></div>
        <div class="card stat"><b>${sels.length}</b><span>Selection Versions</span></div>
        <div class="card stat"><b>${pill(wf.stage)}</b><span>Workflow Stage</span></div>
        <div class="card stat"><b>${pill(wf.qcStatus)}</b><span>QC Status</span></div>
      </div>
      <div class="card" style="margin-bottom:16px"><h3>RAW / JPG Assets (Originals Locked)</h3>${tbl(['Original File', 'Format', 'Metadata', 'Latest Version', ''], assetRows)}</div>
      <div class="grid g2">
        <div class="card"><h3>Client Selection Versions</h3>${
          sels.length ? sels.map(s => `<p><b>v${s.version}</b> – ${s.assetIds.length} photo(s) ${pill(s.status)}<span class="act-time">${esc(fmtTime(s.createdAt))}</span><br><small style="color:var(--mut)">${esc(s.note || '')}</small></p>`).join('') : '<p style="color:var(--mut)">No client selections yet.</p>'
        }</div>
        <div class="card"><h3>Editor, QC &amp; Final Delivery</h3>
          <p>Editor: <b>${esc(edPartner ? edPartner.name : 'Unassigned')}</b><br>
          QC Status: ${pill(wf.qcStatus)}${wf.qcNotes ? `<br><small>${esc(wf.qcNotes)}</small>` : ''}<br>
          ${wf.deliveryLink ? `Delivery: <b>${esc(wf.deliveryLink)}</b><br><small style="color:var(--mut)">Delivered ${esc(fmtTime(wf.deliveredAt))}</small>` : 'Delivery: <i>Pending QC Approval</i>'}</p>
        </div>
      </div>`;
    },

    'Reports & Analytics'() {
      const evs = services.events.list();
      const revenue = services.payments.list().reduce((s, p) => s + p.amount, 0);
      const albums = services.albums.list();
      const approvedPct = albums.length ? Math.round((albums.filter(a => a.status === 'Approved').length / albums.length) * 100) : 0;
      const counts = services.assignments.countByStaff();
      const maxCount = Math.max(1, ...Object.values(counts));
      return `<div class="grid g4">
        <div class="card stat"><b>${INR(revenue)}</b><span>Revenue received</span></div>
        <div class="card stat"><b>${evs.length}</b><span>Bookings</span></div>
        <div class="card stat"><b>${services.enquiries.list().length}</b><span>Enquiries</span></div>
        <div class="card stat"><b>${approvedPct}%</b><span>Albums approved</span></div>
      </div>
      <div class="card" style="margin-top:16px"><h3>Staff workload</h3>${
        services.staff.list().map(s => {
          const c = counts[s.id] || 0;
          const pct = c ? Math.max(12, Math.round((c / maxCount) * 100)) : 4;
          return `<p>${esc(s.name)} <small>(${c} assigned)</small><span style="display:block;height:8px;border-radius:4px;background:var(--gold);width:${pct}%"></span></p>`;
        }).join('')
      }</div>`;
    },

    'Staff Management'() {
      const rows = services.staff.list()
        .filter(s => matches(`${s.name} ${s.role} ${s.specialization} ${s.status}`))
        .map(s => [
          `<span class="av">${esc(ini(s.name))}</span>${esc(s.name)}`, esc(s.role), esc(s.specialization), pill(s.status),
          `<button class="btn sm" onclick="viewStaff('${s.id}')">View</button> <button class="btn sm" onclick="toggleStaff('${s.id}')">${s.status === 'Available' ? 'Deactivate' : 'Activate'}</button>`
        ]);
      return `<div class="tools"><button class="btn gold" onclick="addStaff()">Add staff</button></div>
      <div class="card">${tbl(['Name', 'Role', 'Specialization', 'Status', ''], rows)}</div>`;
    },

    Freelancers() { return renderPartnerModule('Freelancer'); },
    Editors() { return renderPartnerModule('Editor'); },
    Vendors() { return renderPartnerModule('Vendor'); },

    Settings() {
      const s = services.settings.get();
      return `<div class="grid g2">
        <div class="card">
          <h3>Studio profile</h3>
          ${fld('Studio name', 's1', s.studioName)}
          ${fld('Phone', 's2', s.phone)}
          ${fld('Address', 's3', s.address)}
          <div id="serr" class="form-err" role="alert" hidden></div><br>
          <button class="btn gold" onclick="saveSettings()">Save changes</button>
        </div>
        <div class="card">
          <h3>Backup, Restore &amp; Data</h3>
          <p style="font-size:12px;color:var(--mut)">Mode: <b>${runtime.isApiMode() ? 'Online API (PostgreSQL)' : 'Offline Demo (localStorage)'}</b> · Local Storage: ${pill(window.MVM.store.isPersistent() ? 'Active' : 'Unavailable')}</p>
          <p>
            <button class="btn gold" onclick="exportBackupJson()">Export Backup JSON</button>
            <button class="btn" onclick="importBackupModal()">Import Backup JSON</button>
          </p>
          <p>
            <button class="btn dark" onclick="migrateLocalToServerModal()">Migrate localStorage to Server</button>
            <button class="btn" onclick="resetDemoData()">Reset Demo Data</button>
          </p>
        </div>
      </div>`;
    }
  };

  function renderPartnerModule(kind) {
    const list = services.partners.list(kind);
    const filtered = list.filter(p =>
      (!partnerFilter || p.status === partnerFilter) &&
      matches(`${p.name} ${p.specialty} ${p.city} ${p.phone} ${p.status}`)
    );
    const allTotals = list.reduce((acc, p) => {
      const t = services.partners.totals(p.id);
      acc.agreed += t.agreed; acc.paid += t.paid; acc.balance += t.balance; acc.assigns += t.count;
      return acc;
    }, { agreed: 0, paid: 0, balance: 0, assigns: 0 });

    const rows = filtered.map(p => {
      const t = services.partners.totals(p.id);
      return [
        `<span class="av">${esc(ini(p.name))}</span><b>${esc(p.name)}</b><br><small style="color:var(--mut)">${esc(p.phone)} · ${esc(p.city)}</small>`,
        esc(p.specialty),
        `${INR(p.defaultRate)} <small style="color:var(--mut)">${esc(p.rateUnit)}</small>`,
        `${p.blackoutDates.length} blackout(s)`,
        `${t.count} active`,
        `${INR(t.paid)} / ${INR(t.agreed)}<br><small style="color:var(--mut)">Due: ${INR(t.balance)}</small>`,
        pill(p.status),
        `<button class="btn sm" onclick="viewPartner('${p.id}')">View</button> <button class="btn sm gold" onclick="assignPartnerModal('${p.id}')">Assign</button> <button class="btn sm" onclick="editPartner('${p.id}')">Edit</button> <button class="btn sm" onclick="togglePartner('${p.id}')">${p.status === 'Inactive' ? 'Activate' : 'Deactivate'}</button>`
      ];
    });

    return `<div class="grid g4" style="margin-bottom:16px">
      <div class="card stat"><b>${list.length}</b><span>Total ${esc(kind)}s</span></div>
      <div class="card stat"><b>${list.filter(p => p.status === 'Available').length}</b><span>Available</span></div>
      <div class="card stat"><b>${allTotals.assigns}</b><span>Event Assignments</span></div>
      <div class="card stat"><b>${INR(allTotals.balance)}</b><span>Pending Payouts</span></div>
    </div>
    <div class="tools">
      <button class="btn gold" onclick="addPartner('${kind}')">Add ${esc(kind.toLowerCase())}</button>
      <select aria-label="Filter by availability" onchange="setPartnerFilter(this.value)">
        <option value="" ${!partnerFilter ? 'selected' : ''}>All statuses</option>
        <option value="Available" ${partnerFilter === 'Available' ? 'selected' : ''}>Available</option>
        <option value="Busy" ${partnerFilter === 'Busy' ? 'selected' : ''}>Busy</option>
        <option value="Inactive" ${partnerFilter === 'Inactive' ? 'selected' : ''}>Inactive</option>
      </select>
    </div>
    <div class="card">${tbl(['Name', 'Specialty', 'Default Rate', 'Availability', 'Assignments', 'Paid / Agreed', 'Status', ''], rows)}</div>`;
  }

  // ---------- Rendering & Navigation ----------
  function renderView() {
    const name = nav[cur] || nav[0];
    $('#title').textContent = name;
    $('#view').innerHTML = (P[name] || P.Dashboard)();
  }

  function renderNav() {
    $('#nav').innerHTML = nav.map((label, i) =>
      `<a href="#${router.slugs[i]}" class="${i === cur ? 'on' : ''}" ${i === cur ? 'aria-current="page"' : ''} onclick="event.preventDefault();nv(${i})">${esc(label)}</a>`
    ).join('');
  }

  function go() {
    if (nav[cur] === 'Customer Portal') {
      openPortal();
      cur = 0;
      router.resetIndex(0);
    }
    renderView();
    renderNav();
  }

  function nv(i) {
    filt = ''; payFilter = ''; enqFilter = ''; qtFilter = ''; partnerFilter = ''; expFilter = '';
    if ($('#q')) $('#q').value = '';
    $('#side').classList.remove('open');
    router.go(i);
  }

  $('#q').oninput = e => { filt = e.target.value.toLowerCase(); renderView(); };
  $('#burger').onclick = () => $('#side').classList.toggle('open');
  $('#portalBtn').onclick = openPortal;
  if ($('#modeBtn')) $('#modeBtn').onclick = () => openAuthModeModal();

  // ---------- CRM Handlers ----------
  window.nv = nv;
  window.setPayFilter = v => { payFilter = v; renderView(); };
  window.setEnqFilter = v => { enqFilter = v; renderView(); };
  window.setQtFilter = v => { qtFilter = v; renderView(); };
  window.setPartnerFilter = v => { partnerFilter = v; renderView(); };
  window.setExpFilter = v => { expFilter = v; renderView(); };
  window.setPhotoEvent = v => { photoEv = v; renderView(); };
  window.setEqCat = v => { cat = v; renderView(); };
  window.shiftMonth = d => { calM.setMonth(calM.getMonth() + d); renderView(); };
  window.toggleCalView = () => { calView = calView === 'month' ? 'agenda' : 'month'; renderView(); };
  window.setAlbumStatus = (id, status) => { services.albums.updateStatus(id, status); toast('Album status updated'); renderView(); };
  window.setVideoStatus = (id, field, value) => { services.videos.update(id, { [field]: value }); toast('Video status updated'); renderView(); };
  window.delTask = id => { modal.confirm('Delete task', 'Remove this task?', 'Delete', () => { services.tasks.remove(id); toast('Task deleted'); renderView(); }); };
  window.jumpCrew = (eid, d) => { selEv = eid; selDate = d; ckEv = eid; nv(router.indexOf('Crew Management')); };
  window.jumpChecklist = eid => { ckEv = eid; nv(router.indexOf('Equipment Checklist')); };
  window.setCrewSelection = v => { [selEv, selDate] = v.split('|'); renderView(); };
  window.setCkEvent = v => { ckEv = v; renderView(); };

  // Customers
  window.viewCust = id => {
    const c = services.customers.get(id);
    if (!c) return;
    const tl = services.customers.timeline(id);
    const pay = services.customers.paymentStatus(id);
    modal.open(c.name, `
      <p>Phone: ${esc(c.phone)}<br>Email: ${esc(c.email || '—')}<br>Event type: ${esc(c.type)} · ${esc(c.date)}<br>Payment: ${pill(pay)}</p>
      <p style="font-size:12px;color:var(--mut)"><b>CRM History:</b><br>
      Enquiries: ${tl.enquiries.length} · Quotes: ${tl.quotations.length} · Bookings: ${tl.bookings.length} · Events: ${tl.events.length} · Payments: ${tl.payments.length}</p>
      ${tl.quotations.length ? `<p style="font-size:12px"><b>Quotes:</b> ${tl.quotations.map(q => `${esc(q.quoteNumber)} (${INR(q.total)}, ${esc(q.status)})`).join(', ')}</p>` : ''}
      ${tl.bookings.length ? `<p style="font-size:12px"><b>Bookings:</b> ${tl.bookings.map(b => `${esc(b.bookingCode)} (${esc(b.status)})`).join(', ')}</p>` : ''}
      <p><button class="btn sm" onclick="MVM.modal.close();addEnqForCust('${c.id}')">+ Enquiry</button>
      <button class="btn sm gold" onclick="MVM.modal.close();newQuoteForCust('${c.id}')">+ Quotation</button></p>
    `);
  };

  window.addCust = () => {
    modal.open('Add customer',
      fld('Name', 'a1') + fld('Phone', 'a2', '98430 ') + fld('Email', 'a3', '', 'email') + fld('Event type', 'a4', 'Wedding') + fld('Booking date', 'a5', todayISO(), 'date'),
      'Add customer',
      ({ close, showError }) => {
        const res = validate.run([validate.required(val('a1'), 'Name'), validate.phone(val('a2')), validate.email(val('a3')), validate.date(val('a5'), 'Booking date')]);
        if (!res.ok) { showError(res.errors); return false; }
        const payload = { name: val('a1'), phone: val('a2'), email: val('a3'), type: val('a4') || 'Wedding', date: val('a5') };
        if (runtime.isApiMode()) {
          return submitModalApi(close, showError, () => api.request('/api/clients', { method: 'POST', body: { name: payload.name, phone: payload.phone, email: payload.email, eventType: payload.type, bookingDate: payload.date } }), 'Customer saved to server');
        }
        services.customers.create(payload);
        toast('Customer added'); renderView();
      });
  };

  window.editCust = id => {
    const c = services.customers.get(id);
    if (!c) return;
    modal.open('Edit customer',
      fld('Name', 'a1', c.name) + fld('Phone', 'a2', c.phone) + fld('Email', 'a3', c.email, 'email') + fld('Event type', 'a4', c.type),
      'Save changes',
      ({ close, showError }) => {
        const res = validate.run([validate.required(val('a1'), 'Name'), validate.phone(val('a2')), validate.email(val('a3'))]);
        if (!res.ok) { showError(res.errors); return false; }
        const patch = { name: val('a1'), phone: val('a2'), email: val('a3'), type: val('a4') };
        if (runtime.isApiMode()) {
          return submitModalApi(close, showError, () => api.request(`/api/clients/${encodeURIComponent(id)}`, { method: 'PATCH', body: { name: patch.name, phone: patch.phone, email: patch.email, eventType: patch.type } }), 'Customer updated on server');
        }
        services.customers.update(id, patch);
        toast('Customer updated'); renderView();
      });
  };

  window.delCust = id => {
    const c = services.customers.get(id);
    if (!c) return;
    if (!runtime.isApiMode()) {
      const links = services.customers.linkedCount(id);
      if (links.events > 0 || links.bookings > 0 || links.payments > 0) {
        modal.open('Cannot delete customer', `<p>"${esc(c.name)}" has ${links.events} linked event(s) and ${links.payments} payment(s). Delete the linked events first to preserve financial integrity.</p>`);
        return;
      }
    }
    modal.confirm('Delete customer', `Delete "${c.name}"?`, 'Delete', () => {
      if (runtime.isApiMode()) {
        runApiAction(() => api.request(`/api/clients/${encodeURIComponent(id)}`, { method: 'DELETE' }))
          .then(ok => { if (ok) toast('Customer deleted from server'); });
        return;
      }
      const res = services.customers.remove(id);
      if (!res.ok) return toast(res.error);
      toast('Customer deleted'); renderView();
    });
  };

  // Enquiries
  window.addEnqForCust = custId => {
    const c = services.customers.get(custId);
    window.addEnq(c);
  };

  window.addEnq = (prefillCust = null) => {
    modal.open('Add enquiry',
      fld('Lead / Client name', 'en1', prefillCust ? prefillCust.name : '') +
      fld('Phone', 'en2', prefillCust ? prefillCust.phone : '98430 ') +
      fld('Email', 'en3', prefillCust ? prefillCust.email : '', 'email') +
      `<label for="en4">Event type</label><select id="en4">${['Wedding', 'Engagement', 'Reception', 'Pre-wedding', 'Corporate'].map(t => `<option>${t}</option>`).join('')}</select>` +
      fld('Event date', 'en5', todayISO(), 'date') +
      fld('Location', 'en6', 'Salem') +
      fld('Budget (INR)', 'en7', '150000', 'number') +
      `<label for="en8">Source</label><select id="en8"><option>Walk-in</option><option>Instagram</option><option>Referral</option><option>Website</option><option>Phone</option></select>` +
      fld('Notes', 'en9', ''),
      'Create enquiry',
      ({ close, showError }) => {
        const res = validate.run([validate.required(val('en1'), 'Name'), validate.phone(val('en2')), validate.email(val('en3')), validate.date(val('en5'), 'Event date'), validate.nonNegative(val('en7'), 'Budget')]);
        if (!res.ok) { showError(res.errors); return false; }
        const body = {
          clientId: prefillCust ? prefillCust.id : undefined,
          customerId: prefillCust ? prefillCust.id : '',
          name: val('en1'), phone: val('en2'), email: val('en3'),
          eventType: val('en4'), eventDate: val('en5'), location: val('en6'),
          budget: Number(val('en7')), source: val('en8'), notes: val('en9')
        };
        if (runtime.isApiMode()) {
          return submitModalApi(close, showError, () => api.request('/api/enquiries', { method: 'POST', body }), 'Enquiry saved to server');
        }
        services.enquiries.create(body);
        toast('Enquiry added'); renderView();
      });
  };

  window.viewEnq = id => {
    const e = services.enquiries.get(id);
    if (!e) return;
    modal.open(e.name, `
      <p>Phone: ${esc(e.phone)}<br>Email: ${esc(e.email || '—')}<br>Event: ${esc(e.eventType)} on ${esc(e.eventDate)}<br>Location: ${esc(e.location)}<br>Budget: ${e.budget ? INR(e.budget) : '—'}<br>Source: ${esc(e.source)}<br>Status: ${pill(e.status)}</p>
      <p><small>${esc(e.notes || 'No notes.')}</small></p>
      ${e.status !== 'Converted' ? `<p><button class="btn sm gold" onclick="MVM.modal.close();quoteFromEnq('${e.id}')">Create Quotation</button></p>` : ''}
    `);
  };

  window.editEnq = id => {
    const e = services.enquiries.get(id);
    if (!e) return;
    modal.open('Edit enquiry',
      fld('Name', 'en1', e.name) + fld('Phone', 'en2', e.phone) +
      `<label for="en3">Status</label><select id="en3">${['New', 'Contacted', 'Quoted', 'Converted', 'Lost'].map(s => `<option ${e.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>` +
      fld('Budget', 'en4', e.budget, 'number') + fld('Notes', 'en5', e.notes),
      'Save changes',
      ({ showError }) => {
        const res = validate.run([validate.required(val('en1'), 'Name'), validate.phone(val('en2'))]);
        if (!res.ok) { showError(res.errors); return false; }
        services.enquiries.update(id, { name: val('en1'), phone: val('en2'), status: val('en3'), budget: Number(val('en4')) || 0, notes: val('en5') });
        toast('Enquiry updated'); renderView();
      });
  };

  window.delEnq = id => {
    const e = services.enquiries.get(id);
    if (!e) return;
    modal.confirm('Delete enquiry', `Delete enquiry from "${e.name}"?`, 'Delete', () => {
      services.enquiries.remove(id); toast('Enquiry deleted'); renderView();
    });
  };

  // Packages (Versioned)
  window.addPkg = () => {
    modal.open('Add package',
      fld('Package name', 'p1') + fld('Category', 'p2', 'Wedding') + fld('Base price (INR)', 'p3', '100000', 'number') +
      fld('Description', 'p4') + fld('Deliverables (comma separated)', 'p5', 'Candid Photographer, Album, Highlight Video'),
      'Create package',
      ({ close, showError }) => {
        const res = validate.run([validate.required(val('p1'), 'Package name'), validate.positive(val('p3'), 'Base price')]);
        if (!res.ok) { showError(res.errors); return false; }
        const body = { name: val('p1'), category: val('p2'), basePrice: Number(val('p3')), description: val('p4'), deliverables: val('p5').split(',').map(x => x.trim()).filter(Boolean) };
        if (runtime.isApiMode()) {
          return submitModalApi(close, showError, () => api.request('/api/packages', { method: 'POST', body }), 'Package saved to server');
        }
        services.packages.create(body);
        toast('Package created'); renderView();
      });
  };

  window.editPkg = id => {
    const p = services.packages.get(id);
    if (!p) return;
    modal.open(`Edit ${p.name} (creates v${p.version + 1})`,
      fld('Package name', 'p1', p.name) + fld('Category', 'p2', p.category) + fld('Base price (INR)', 'p3', p.basePrice, 'number') +
      fld('Description', 'p4', p.description) + fld('Deliverables (comma separated)', 'p5', p.deliverables.join(', ')),
      `Save as v${p.version + 1}`,
      ({ close, showError }) => {
        const res = validate.run([validate.required(val('p1'), 'Package name'), validate.positive(val('p3'), 'Base price')]);
        if (!res.ok) { showError(res.errors); return false; }
        const body = { name: val('p1'), category: val('p2'), basePrice: Number(val('p3')), description: val('p4'), deliverables: val('p5').split(',').map(x => x.trim()).filter(Boolean) };
        if (runtime.isApiMode()) {
          return submitModalApi(close, showError, () => api.request(`/api/packages/${encodeURIComponent(id)}/versions`, { method: 'POST', body }), `Saved package v${p.version + 1} on server`);
        }
        services.packages.update(id, body);
        toast(`Saved package version v${p.version}`); renderView();
      });
  };

  window.pkgHistory = id => {
    const p = services.packages.get(id);
    if (!p) return;
    const rows = p.history.slice().reverse().map(h =>
      `<p><b>v${h.version}</b> – ${esc(h.name)} · ${INR(h.basePrice)}<span class="act-time">${esc(fmtTime(h.archivedAt))}</span><br><small style="color:var(--mut)">${esc((h.deliverables || []).join(', '))}</small></p>`
    ).join('') || '<p>No previous versions yet. Editing creates a new version snapshot.</p>';
    modal.open(`${p.name} – Version History`, `<p>Current: <b>v${p.version}</b> · ${INR(p.basePrice)}</p><hr style="border:0;border-top:1px solid var(--line)">${rows}`);
  };

  window.togglePkg = id => {
    const p = services.packages.toggleActive(id);
    if (!p) return;
    toast(`${p.name} marked ${p.active ? 'Active' : 'Inactive'}`); renderView();
  };

  // Quotations (with Revision History & Conversion to Booking)
  window.quoteFromEnq = enqId => {
    const enq = services.enquiries.get(enqId);
    if (!enq) return;
    const c = services.enquiries.ensureCustomer(enqId);
    window.addQuote({ customerId: c ? c.id : '', enquiryId: enq.id, eventType: enq.eventType, eventDate: enq.eventDate, location: enq.location, eventName: `${enq.name} ${enq.eventType}` });
  };

  window.newQuoteForCust = custId => {
    const c = services.customers.get(custId);
    if (!c) return;
    window.addQuote({ customerId: c.id, eventType: c.type, eventDate: c.date, eventName: `${c.name} ${c.type}` });
  };

  window.addQuote = (prefill = {}) => {
    const custs = services.customers.list();
    const pkgs = services.packages.active();
    if (!custs.length) return toast('Add a customer first');
    if (!pkgs.length) return toast('Add an active package first');
    modal.open('Create quotation',
      `<label for="q1">Customer</label><select id="q1">${custs.map(c => `<option value="${c.id}" ${prefill.customerId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>` +
      `<label for="q2">Package</label><select id="q2">${pkgs.map(p => `<option value="${p.id}">${esc(p.name)} v${p.version} (${INR(p.basePrice)})</option>`).join('')}</select>` +
      fld('Event name', 'q3', prefill.eventName || '') +
      fld('Event date', 'q4', prefill.eventDate || todayISO(), 'date') +
      fld('Location', 'q5', prefill.location || 'Salem') +
      fld('Add-on item (optional)', 'q6', '') +
      fld('Add-on price (INR)', 'q7', '0', 'number') +
      fld('Discount (INR)', 'q8', '0', 'number') +
      fld('GST / Tax %', 'q9', '0', 'number'),
      'Create quotation',
      ({ close, showError }) => {
        const res = validate.run([validate.date(val('q4'), 'Event date'), validate.nonNegative(val('q7'), 'Add-on price'), validate.nonNegative(val('q8'), 'Discount'), validate.nonNegative(val('q9'), 'Tax %')]);
        if (!res.ok) { showError(res.errors); return false; }
        const pkg = services.packages.get(val('q2'));
        const items = [{ label: `${pkg.name} Package (v${pkg.version})`, qty: 1, unitPrice: pkg.basePrice }];
        if (val('q6').trim() && Number(val('q7')) > 0) items.push({ label: val('q6').trim(), qty: 1, unitPrice: Number(val('q7')) });
        const cust = services.customers.get(val('q1'));
        const body = {
          clientId: val('q1'), customerId: val('q1'), enquiryId: prefill.enquiryId || undefined,
          packageId: pkg.id, eventName: val('q3') || `${cust ? cust.name : 'Client'} ${prefill.eventType || pkg.category}`,
          eventType: prefill.eventType || pkg.category, eventDate: val('q4'), location: val('q5') || 'Salem',
          items, discount: Number(val('q8')) || 0, taxPct: Number(val('q9')) || 0, status: 'Draft'
        };
        if (runtime.isApiMode()) {
          return submitModalApi(close, showError, () => api.request('/api/quotations', { method: 'POST', body }), 'Quotation saved to server', () => nv(router.indexOf('Quotations')));
        }
        services.quotations.create(body);
        toast('Quotation created'); nv(router.indexOf('Quotations'));
      });
  };

  window.viewQuote = id => {
    const q = services.quotations.get(id);
    if (!q) return;
    const c = services.customers.get(q.customerId);
    const itemsHtml = q.items.map(it => `<li>${esc(it.label)} × ${it.qty} = ${INR(it.qty * it.unitPrice)}</li>`).join('');
    const histHtml = q.history.slice().reverse().map(h =>
      `<p style="font-size:12px"><b>Rev ${h.revision}</b> (${esc(h.status)}) – ${INR(h.total)}<span class="act-time">${esc(fmtTime(h.at))}</span><br><small style="color:var(--mut)">${esc(h.note || '')}</small></p>`
    ).join('') || '<p style="font-size:12px;color:var(--mut)">No prior revisions.</p>';
    modal.open(`${q.quoteNumber} (Rev ${q.revision})`, `
      <p>Client: <b>${esc(c ? c.name : '—')}</b> · Status: ${pill(q.status)}<br>
      Package: ${esc(q.packageName)} v${q.packageVersion} · Event: ${esc(q.eventDate)} (${esc(q.location)})</p>
      <ul style="padding-left:18px;font-size:13px">${itemsHtml}</ul>
      <p>Subtotal ${INR(q.subtotal)} · Discount ${INR(q.discount)} · Tax ${INR(q.tax)}<br><b>Total ${INR(q.total)}</b></p>
      ${q.status !== 'Converted' ? `<p>
        <button class="btn sm" onclick="qtStatus('${q.id}','Sent')">Mark Sent</button>
        <button class="btn sm" onclick="qtStatus('${q.id}','Accepted')">Accept</button>
        <button class="btn sm" onclick="qtStatus('${q.id}','Rejected')">Reject</button>
        <button class="btn sm gold" onclick="MVM.modal.close();bookFromQuote('${q.id}')">Convert to Booking</button>
      </p>` : ''}
      <hr style="border:0;border-top:1px solid var(--line)"><h4 style="margin:6px 0">Quotation History</h4>${histHtml}
    `);
  };

  window.qtStatus = (id, status) => {
    services.quotations.setStatus(id, status);
    toast(`Quotation marked ${status}`);
    window.viewQuote(id);
    renderView();
  };

  window.reviseQuote = id => {
    const q = services.quotations.get(id);
    if (!q) return;
    modal.open(`Revise ${q.quoteNumber} (Rev ${q.revision + 1})`,
      fld('Discount (INR)', 'rq1', q.discount, 'number') +
      fld('GST / Tax %', 'rq2', q.taxPct, 'number') +
      fld('Revision note / updated notes', 'rq3', q.notes),
      `Save Rev ${q.revision + 1}`,
      ({ close, showError }) => {
        const res = validate.run([validate.nonNegative(val('rq1'), 'Discount'), validate.nonNegative(val('rq2'), 'Tax %')]);
        if (!res.ok) { showError(res.errors); return false; }
        const patch = { discount: Number(val('rq1')), taxPct: Number(val('rq2')), notes: val('rq3'), revisionNote: val('rq3') || 'Updated pricing' };
        if (runtime.isApiMode()) {
          return submitModalApi(close, showError, () => api.request(`/api/quotations/${encodeURIComponent(id)}/revise`, { method: 'POST', body: patch }), 'Quotation revised on server');
        }
        services.quotations.revise(id, patch, patch.revisionNote);
        toast(`Saved Rev ${q.revision}`); renderView();
      });
  };

  window.bookFromQuote = id => {
    const q = services.quotations.get(id);
    if (!q) return;
    modal.open(`Convert ${q.quoteNumber} to Booking`,
      `<p>Total: <b>${INR(q.total)}</b> · Package: ${esc(q.packageName)} v${q.packageVersion}</p>` +
      fld('Initial advance received (INR)', 'bk1', String(Math.round(q.total * 0.25)), 'number'),
      'Confirm Booking',
      ({ close, showError }) => {
        const adv = Number(val('bk1'));
        const res = validate.run([validate.nonNegative(adv, 'Advance'), adv > q.total ? 'Advance cannot exceed quote total.' : '']);
        if (!res.ok) { showError(res.errors); return false; }
        if (runtime.isApiMode()) {
          return submitModalApi(close, showError, () => api.request(`/api/quotations/${encodeURIComponent(id)}/convert`, { method: 'POST', body: { advance: adv } }), 'Quotation converted to booking', () => nv(router.indexOf('Events & Bookings')));
        }
        const out = services.quotations.convertToBooking(id, adv);
        if (!out.ok) { showError(out.error); return false; }
        selEv = out.event.id; selDate = out.event.dates[0].date; ckEv = out.event.id;
        toast(`Booking ${out.booking.bookingCode} created!`);
        nv(router.indexOf('Events & Bookings'));
      });
  };

  window.exportQuotePdf = id => {
    if (!window.jspdf || !window.jspdf.jsPDF) return toast('PDF library unavailable offline');
    const q = services.quotations.get(id);
    if (!q) return;
    const settings = services.settings.get();
    const c = services.customers.get(q.customerId);
    const { jsPDF } = window.jspdf;
    const d = new jsPDF();
    d.setFontSize(18); d.text(`${settings.studioName} – Quotation`, 14, 18);
    d.setFontSize(10);
    d.text(`Quote #: ${q.quoteNumber} (Rev ${q.revision})\nClient: ${c ? c.name : '—'}\nEvent: ${q.eventName} (${q.eventDate})\nPackage: ${q.packageName} v${q.packageVersion}`, 14, 28);
    d.autoTable({
      startY: 50,
      head: [['Item', 'Qty', 'Rate (INR)', 'Amount (INR)']],
      body: [
        ...q.items.map(it => [it.label, it.qty, it.unitPrice, it.qty * it.unitPrice]),
        ['Discount', '', '', -q.discount],
        [`Tax (${q.taxPct}%)`, '', '', q.tax],
        ['Total', '', '', q.total]
      ]
    });
    d.save(`${q.quoteNumber}.pdf`);
    toast('Quotation PDF generated');
  };

  // Events & Bookings
  window.syncAddEvPrice = pkgId => {
    const p = services.packages.get(pkgId);
    const el = $('#e5');
    if (p && el) el.value = String(p.basePrice);
  };

  window.addEv = (date = '') => {
    const custs = services.customers.list();
    const pkgs = services.packages.active();
    if (!custs.length) return toast('Add a customer first');
    modal.open('Add event / booking',
      `<label for="e1">Customer</label><select id="e1">${custs.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>` +
      `<label for="ep">Package</label><select id="ep" onchange="syncAddEvPrice(this.value)">${pkgs.map(p => `<option value="${p.id}">${esc(p.name)} v${p.version} (${INR(p.basePrice)})</option>`).join('')}</select>` +
      fld('Event name', 'e2') + fld('Location', 'e3', 'Salem') + fld('Date', 'e4', date || '2027-02-14', 'date') + fld('Total amount', 'e5', pkgs[0] ? String(pkgs[0].basePrice) : '150000', 'number') + fld('Advance', 'e6', '50000', 'number'),
      'Create booking',
      ({ close, showError }) => {
        const total = Number(val('e5')), adv = Number(val('e6'));
        const res = validate.run([validate.required(val('e1'), 'Customer'), validate.required(val('e2'), 'Event name'), validate.date(val('e4'), 'Event date'), validate.nonNegative(total, 'Total amount'), validate.nonNegative(adv, 'Advance'), adv > total ? 'Advance cannot exceed total amount.' : '']);
        if (!res.ok) { showError(res.errors); return false; }
        if (runtime.isApiMode()) {
          const pkg = services.packages.get(val('ep'));
          return submitModalApi(close, showError, async () => {
            const evRes = await api.request('/api/events', { method: 'POST', body: { clientId: val('e1'), packageId: val('ep'), packageVersion: pkg ? pkg.version : 1, packageName: pkg ? pkg.name : 'Standard', name: val('e2'), location: val('e3') || 'Salem', eventDate: val('e4'), total } });
            if (adv > 0 && evRes.data && evRes.data.event) {
              await api.request('/api/payments', { method: 'POST', body: { eventId: evRes.data.event.id, amount: adv, method: 'Advance', paymentDate: todayISO(), note: 'Initial booking advance' } });
            }
          }, 'Booking & event saved to server');
        }
        const ev = services.events.create({ customerId: val('e1'), packageId: val('ep'), name: val('e2'), location: val('e3') || 'Salem', total, dates: [{ date: val('e4'), type: 'Wedding' }] }, adv);
        selEv = ev.id; selDate = ev.dates[0].date; ckEv = ev.id;
        toast('Booking & event created'); renderView();
      });
  };

  window.editEv = id => {
    const e = services.events.get(id);
    if (!e) return;
    const bk = services.bookings.byEvent(id);
    modal.open('Edit event',
      fld('Event name', 'ev1', e.name) + fld('Location', 'ev2', e.location) + fld('Total amount', 'ev3', e.total, 'number') +
      (bk ? `<label for="ev4">Booking status</label><select id="ev4">${['Confirmed', 'Tentative', 'Completed', 'Cancelled'].map(s => `<option ${bk.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>` : ''),
      'Save changes',
      ({ showError }) => {
        const res = validate.run([validate.required(val('ev1'), 'Event name'), validate.nonNegative(val('ev3'), 'Total')]);
        if (!res.ok) { showError(res.errors); return false; }
        services.events.update(id, { name: val('ev1'), location: val('ev2'), total: Number(val('ev3')) });
        if (bk) services.bookings.setStatus(bk.id, val('ev4'));
        toast('Event updated'); renderView();
      });
  };

  window.addEvDate = id => {
    const e = services.events.get(id);
    if (!e) return;
    modal.open(`Add date to ${e.name}`,
      fld('Date', 'ed1', todayISO(), 'date') + `<label for="ed2">Type</label><select id="ed2"><option>Wedding</option><option>Reception</option><option>Engagement</option><option>Pre-wedding</option></select>`,
      'Add date',
      ({ showError }) => {
        const res = validate.run([validate.date(val('ed1'), 'Date')]);
        if (!res.ok) { showError(res.errors); return false; }
        services.events.addDate(id, val('ed1'), val('ed2'));
        toast('Event date added'); renderView();
      });
  };

  window.delEv = id => {
    const e = services.events.get(id);
    if (!e) return;
    modal.confirm('Delete booking & event', `Delete "${e.name}" and its linked booking?`, 'Delete', () => {
      services.events.remove(id); toast('Event deleted'); renderView();
    });
  };

  window.showEv = id => {
    const e = services.events.get(id);
    if (!e) return;
    const bk = services.bookings.byEvent(id);
    modal.open(e.name, `<p>${bk ? `<b>${esc(bk.bookingCode)}</b> · ` : ''}${esc(services.events.customerName(e))}<br>${esc(e.location)}<br>${e.dates.map(d => `${esc(d.type)} – ${esc(d.date)}`).join('<br>')}<br>Balance ${INR(services.events.balance(e.id))}</p>`);
  };

  // Staff / Crew / Equipment / Tasks / Payments / Settings
  window.addStaff = () => {
    modal.open('Add staff', fld('Name', 'a1') + fld('Role', 'a2', 'Candid Photographer') + fld('Specialization', 'a3', 'General'), 'Add staff',
      ({ showError }) => {
        const res = validate.run([validate.required(val('a1'), 'Name'), validate.required(val('a2'), 'Role')]);
        if (!res.ok) { showError(res.errors); return false; }
        services.staff.create({ name: val('a1'), role: val('a2'), specialization: val('a3') || 'General' });
        toast('Staff added'); renderView();
      });
  };

  window.viewStaff = id => {
    const s = services.staff.get(id);
    if (!s) return;
    modal.open(s.name, `<p>Role: ${esc(s.role)}<br>Specialization: ${esc(s.specialization)}<br>Status: ${pill(s.status)}<br>Active assignments: <b>${services.assignments.countByStaff()[s.id] || 0}</b></p>`);
  };

  window.toggleStaff = id => {
    const s = services.staff.toggleStatus(id);
    if (s) { toast(`${s.name} is now ${s.status}`); renderView(); }
  };

  window.dropStaff = e => {
    e.preventDefault();
    if (e.currentTarget && e.currentTarget.classList) e.currentTarget.classList.remove('over');
    const staffId = e.dataTransfer.getData('staffId');
    if (!staffId) return;
    const res = services.assignments.assign(selEv, selDate, staffId);
    if (!res.ok) return res.reason === 'duplicate' ? toast('Already assigned to this date') : null;
    if (res.conflicts && res.conflicts.length) toast(`Warning: ${services.staff.get(staffId).name} is also on "${res.conflicts[0].name}" that day`);
    toast('Staff assigned'); renderView();
  };

  window.removeStaffAssign = staffId => { services.assignments.remove(selEv, selDate, staffId); toast('Staff removed'); renderView(); };

  window.addEq = () => {
    modal.open('Add equipment', fld('Name / Model', 'a1') + fld('Category', 'a2', 'Accessories') + fld('Brand', 'a3', '—') + fld('Quantity', 'a4', '1', 'number'), 'Add equipment',
      ({ showError }) => {
        const res = validate.run([validate.required(val('a1'), 'Name / Model'), validate.required(val('a2'), 'Category'), validate.positive(val('a4'), 'Quantity')]);
        if (!res.ok) { showError(res.errors); return false; }
        const q = Math.floor(Number(val('a4')));
        services.equipment.create({ model: val('a1'), category: val('a2'), brand: val('a3') || '—', qty: q, available: q });
        toast('Equipment added'); renderView();
      });
  };

  window.adjEq = (id, delta) => { services.equipment.adjustQty(id, delta); toast('Quantity updated'); renderView(); };

  window.dropEq = e => {
    e.preventDefault();
    if (e.currentTarget && e.currentTarget.classList) e.currentTarget.classList.remove('over');
    const eqId = e.dataTransfer.getData('eqId');
    if (!eqId) return;
    const res = services.checklists.add(ckEv, eqId, 1);
    if (!res.ok && res.reason === 'duplicate') return toast('Already on checklist');
    toast('Equipment added'); renderView();
  };

  window.updCk = (itemId, field, value) => services.checklists.update(ckEv, itemId, { [field]: value });
  window.remCk = itemId => { services.checklists.remove(ckEv, itemId); toast('Equipment removed'); renderView(); };

  window.addTask = () => {
    modal.open('Create task', fld('Title', 'a1') + `<label for="a2">Priority</label><select id="a2"><option>High</option><option selected>Medium</option><option>Low</option></select>`, 'Create task',
      ({ showError }) => {
        const res = validate.run([validate.required(val('a1'), 'Title')]);
        if (!res.ok) { showError(res.errors); return false; }
        services.tasks.create({ title: val('a1'), priority: val('a2') });
        toast('Task created'); renderView();
      });
  };

  window.assignDesignTask = () => {
    modal.open('Assign design task', fld('Task title', 'a1', 'New design draft'), 'Assign',
      ({ showError }) => {
        const res = validate.run([validate.required(val('a1'), 'Task title')]);
        if (!res.ok) { showError(res.errors); return false; }
        services.tasks.create({ title: val('a1'), assigneeId: 'stf_8', priority: 'Medium' });
        toast('Task assigned to Janani B'); renderView();
      });
  };

  window.dropTask = (e, status) => {
    e.preventDefault();
    const id = e.dataTransfer.getData('taskId');
    if (!id) return;
    services.tasks.move(id, status); toast('Task updated'); renderView();
  };

  window.payModal = eventId => {
    const e = services.events.get(eventId);
    if (!e) return;
    const bal = services.events.balance(eventId);
    if (bal <= 0) return toast('This event is already paid in full');
    modal.open('Add payment',
      `<p>${esc(e.name)} · Balance: <b>${INR(bal)}</b></p>` + fld('Amount', 'a1', String(Math.min(25000, bal)), 'number') +
      `<label for="a2">Method</label><select id="a2"><option>UPI</option><option>Bank Transfer</option><option>Cash</option><option>Card</option></select>` +
      fld('Date', 'a3', todayISO(), 'date') + fld('Reference / UTR # (duplicate check)', 'a4', ''),
      'Add payment',
      ({ close, showError }) => {
        const amt = Number(val('a1'));
        const res = validate.run([validate.positive(amt, 'Amount'), validate.date(val('a3'), 'Date')]);
        if (!res.ok) { showError(res.errors); return false; }
        if (runtime.isApiMode()) {
          return submitModalApi(close, showError, () => api.request('/api/payments', { method: 'POST', body: { eventId, amount: amt, method: val('a2'), paymentDate: val('a3'), transactionRef: val('a4') } }), `Payment of ${INR(amt)} recorded on server`);
        }
        try {
          const rec = services.payments.create({ eventId, amount: amt, method: val('a2'), date: val('a3'), reference: val('a4') });
          if (!rec) { showError('Could not record payment. Check balance.'); return false; }
          toast(amt > bal ? `Payment recorded (capped at ${INR(rec.amount)})` : `Payment of ${INR(rec.amount)} recorded`);
          renderView();
        } catch (err) {
          showError(err.message);
          return false;
        }
      });
  };

  window.issueInvoice = eventId => {
    if (runtime.isApiMode()) {
      runApiAction(() => api.request('/api/invoices', { method: 'POST', body: { eventId } }))
        .then(ok => { if (ok) toast('Invoice issued on server'); });
      return;
    }
    const inv = services.invoices.createForEvent(eventId);
    if (inv) { toast(`Issued ${inv.invoiceNumber}`); renderView(); }
  };

  window.addExpenseModal = () => {
    const evs = services.events.list();
    modal.open('Add expense',
      `<label for="ex1">Category</label><select id="ex1"><option>Equipment Rental</option><option>Travel</option><option>Printing</option><option>Freelancer Payout</option><option>Studio Rent</option><option>Misc</option></select>` +
      `<label for="ex2">Linked Event (optional)</label><select id="ex2"><option value="">Studio Overhead</option>${evs.map(e => `<option value="${e.id}">${esc(e.name)}</option>`).join('')}</select>` +
      fld('Description', 'ex3') + fld('Amount (INR)', 'ex4', '1000', 'number') +
      `<label for="ex5">Method</label><select id="ex5"><option>UPI</option><option>Cash</option><option>Bank Transfer</option><option>Card</option></select>` +
      fld('Date', 'ex6', todayISO(), 'date') + fld('Reference #', 'ex7', ''),
      'Save expense',
      ({ close, showError }) => {
        const res = validate.run([validate.required(val('ex3'), 'Description'), validate.positive(val('ex4'), 'Amount'), validate.date(val('ex6'), 'Date')]);
        if (!res.ok) { showError(res.errors); return false; }
        const body = { category: val('ex1'), eventId: val('ex2') || null, description: val('ex3'), amount: Number(val('ex4')), method: val('ex5'), expenseDate: val('ex6'), date: val('ex6'), reference: val('ex7') };
        if (runtime.isApiMode()) {
          return submitModalApi(close, showError, () => api.request('/api/expenses', { method: 'POST', body }), 'Expense saved to server');
        }
        services.expenses.create(body);
        toast('Expense recorded'); renderView();
      });
  };

  window.delExpense = id => {
    modal.confirm('Delete expense', 'Remove this expense entry?', 'Delete', () => {
      if (runtime.isApiMode()) {
        runApiAction(() => api.request(`/api/expenses/${encodeURIComponent(id)}`, { method: 'DELETE' }))
          .then(ok => { if (ok) toast('Expense deleted from server'); });
        return;
      }
      services.expenses.remove(id); toast('Expense deleted'); renderView();
    });
  };

  // Photo Management Handlers
  window.registerPhotoModal = () => {
    const ev = services.events.get(photoEv);
    if (!ev) return;
    modal.open('Register RAW / JPG Original',
      fld('Original filename', 'ph1', 'DSC_0100.ARW') +
      `<label for="ph2">Format</label><select id="ph2"><option>RAW</option><option>JPG</option><option>DNG</option><option>TIFF</option></select>` +
      fld('File size (MB)', 'ph3', '42', 'number') + fld('Camera', 'ph4', 'Sony A7 IV') + fld('Lens', 'ph5', '24-70mm f/2.8 GM'),
      'Register original',
      ({ close, showError }) => {
        const res = validate.run([validate.required(val('ph1'), 'Filename'), validate.positive(val('ph3'), 'File size')]);
        if (!res.ok) { showError(res.errors); return false; }
        if (runtime.isApiMode()) {
          return submitModalApi(close, showError, () => api.request('/api/photos/assets', { method: 'POST', body: { eventId: photoEv, originalFilename: val('ph1'), format: val('ph2'), fileSizeMb: Number(val('ph3')), camera: val('ph4'), lens: val('ph5') } }), 'Original asset registered on server');
        }
        const out = services.photos.registerAsset({ eventId: photoEv, customerId: ev.customerId, originalFilename: val('ph1'), format: val('ph2'), fileSizeMB: Number(val('ph3')), camera: val('ph4'), lens: val('ph5') });
        if (out && out.ok === false) { showError(out.error); return false; }
        toast('Original asset registered (locked)'); renderView();
      });
  };

  window.addPhotoVersionModal = assetId => {
    const a = services.photos.getAsset(assetId);
    if (!a) return;
    const suggested = `${a.originalFilename.replace(/\.[^.]+$/, '')}_v${a.versions.length + 1}.JPG`;
    modal.open(`Add Version – ${a.originalFilename}`,
      `<p style="font-size:12px;color:var(--mut)">Original v1 is locked and will never be overwritten.</p>` +
      `<label for="pv1">Stage</label><select id="pv1"><option>Edited</option><option>Proof</option><option>Final</option></select>` +
      fld('New version filename', 'pv2', suggested) + fld('Notes', 'pv3', 'Color graded'),
      'Save version',
      ({ close, showError }) => {
        if (runtime.isApiMode()) {
          return submitModalApi(close, showError, () => api.request(`/api/photos/assets/${encodeURIComponent(assetId)}/versions`, { method: 'POST', body: { stage: val('pv1'), filename: val('pv2'), notes: val('pv3') } }), 'Asset version saved to server');
        }
        const out = services.photos.addAssetVersion(assetId, { stage: val('pv1'), filename: val('pv2'), notes: val('pv3') });
        if (!out.ok) { showError(out.error); return false; }
        toast(`Saved ${out.version.label}`); renderView();
      });
  };

  window.viewAssetHistory = assetId => {
    const a = services.photos.getAsset(assetId);
    if (!a) return;
    modal.open(`${a.originalFilename} – Version History`,
      `<p>Checksum: <code>${esc(a.checksum)}</code> · Original locked 🔒</p>` +
      a.versions.slice().reverse().map(v => `<p style="font-size:12px"><b>v${v.version} (${esc(v.stage)})</b> – ${esc(v.filename)}<br><small style="color:var(--mut)">${esc(v.storagePath)} · ${esc(v.notes || '')}</small></p>`).join('')
    );
  };

  window.newSelectionModal = () => {
    const assets = services.photos.assets(photoEv);
    if (!assets.length) return toast('Register photo assets first');
    modal.open('New Client Selection Version',
      `<p style="font-size:12px">Select assets to include in this new version:</p>` +
      assets.map(a => `<label style="display:flex;align-items:center;gap:6px;font-weight:400"><input type="checkbox" class="selcb" value="${a.id}" style="width:auto" checked> ${esc(a.originalFilename)} (${esc(a.format)})</label>`).join('') +
      fld('Selection note', 'sl1', 'Client picks'),
      'Save selection version',
      ({ close, showError }) => {
        const ids = [...document.querySelectorAll('.selcb:checked')].map(x => x.value);
        if (!ids.length) { showError('Select at least one asset.'); return false; }
        if (runtime.isApiMode()) {
          return submitModalApi(close, showError, () => api.request(`/api/photos/events/${encodeURIComponent(photoEv)}/selections`, { method: 'POST', body: { assetIds: ids, note: val('sl1') } }), 'Selection version saved to server');
        }
        const sel = services.photos.createSelection(photoEv, ids, val('sl1'));
        toast(`Saved selection v${sel.version}`); renderView();
      });
  };

  window.assignPhotoEditorModal = () => {
    const editors = [...services.partners.list('Editor'), ...services.staff.list()];
    modal.open('Assign Photo Editor',
      `<label for="pe1">Editor</label><select id="pe1">${editors.map(ed => `<option value="${ed.id}">${esc(ed.name)} (${esc(ed.kind || ed.role)})</option>`).join('')}</select>`,
      'Assign',
      ({ close, showError }) => {
        if (runtime.isApiMode()) {
          return submitModalApi(close, showError, () => api.request(`/api/photos/events/${encodeURIComponent(photoEv)}/workflow`, { method: 'POST', body: { editorId: val('pe1') } }), 'Editor assigned on server');
        }
        services.photos.assignEditor(photoEv, val('pe1')); toast('Editor assigned'); renderView();
      });
  };

  window.photoQcModal = () => {
    const wf = services.photos.ensureWorkflow(photoEv);
    modal.open('Quality Approval (QC)',
      `<label for="qc1">QC Status</label><select id="qc1"><option ${wf.qcStatus === 'Pending' ? 'selected' : ''}>Pending</option><option ${wf.qcStatus === 'Approved' ? 'selected' : ''}>Approved</option><option ${wf.qcStatus === 'Revision Required' ? 'selected' : ''}>Revision Required</option></select>` +
      fld('QC Notes', 'qc2', wf.qcNotes),
      'Save QC',
      ({ close, showError }) => {
        if (runtime.isApiMode()) {
          return submitModalApi(close, showError, () => api.request(`/api/photos/events/${encodeURIComponent(photoEv)}/workflow`, { method: 'POST', body: { qcStatus: val('qc1'), qcNotes: val('qc2') } }), `QC set to ${val('qc1')} on server`);
        }
        services.photos.setQC(photoEv, val('qc1'), val('qc2')); toast(`QC set to ${val('qc1')}`); renderView();
      });
  };

  window.deliverPhotoModal = () => {
    modal.open('Deliver Final Gallery',
      fld('Delivery URL', 'dl1', `https://gallery.mvmstudio.in/${photoEv}`),
      'Mark Delivered',
      ({ close, showError }) => {
        if (runtime.isApiMode()) {
          return submitModalApi(close, showError, () => api.request(`/api/photos/events/${encodeURIComponent(photoEv)}/workflow`, { method: 'POST', body: { deliver: true, deliveryUrl: val('dl1') } }), 'Final gallery delivered on server');
        }
        const out = services.photos.deliverFinal(photoEv, val('dl1'));
        if (!out.ok) { showError(out.error); return false; }
        toast('Final gallery delivered!'); renderView();
      });
  };

  window.saveSettings = () => {
    const res = validate.run([validate.required(val('s1'), 'Studio name'), validate.phone(val('s2'))]);
    const errBox = $('#serr');
    if (!res.ok) { if (errBox) { errBox.hidden = false; errBox.innerHTML = res.errors.map(esc).join('<br>'); } return; }
    if (errBox) { errBox.hidden = true; errBox.innerHTML = ''; }
    services.settings.update({ studioName: val('s1'), phone: val('s2'), address: val('s3') });
    toast('Settings saved');
  };

  window.exportBackupJson = () => {
    try {
      const json = window.MVM.store.exportJSON();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `MVM-Studio-backup-${todayISO()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast('Backup JSON exported');
    } catch {
      toast('Export failed');
    }
  };

  window.importBackupModal = () => {
    modal.open('Import Backup JSON',
      `<label for="impFile">Select backup JSON file</label><input id="impFile" type="file" accept=".json,application/json">` +
      `<label for="impTxt">Or paste backup JSON</label><textarea id="impTxt" rows="6" placeholder='{"customers":[...],"events":[...]}'></textarea>`,
      'Restore Backup',
      ({ showError }) => {
        const txt = val('impTxt').trim();
        if (!txt) { showError('Choose a JSON file or paste backup JSON.'); return false; }
        const out = window.MVM.store.importJSON(txt);
        if (!out.ok) { showError(out.error); return false; }
        ensureSelections();
        toast(`Restored ${out.customers} customers & ${out.events} events`);
        renderView();
      });
    const fileEl = $('#impFile');
    if (fileEl) {
      fileEl.onchange = () => {
        const f = fileEl.files && fileEl.files[0];
        if (!f) return;
        const r = new FileReader();
        r.onload = () => { const ta = $('#impTxt'); if (ta) ta.value = String(r.result || ''); };
        r.readAsText(f);
      };
    }
  };

  window.resetDemoData = () => {
    modal.confirm('Reset demo data', 'This replaces all current records with the default MVM Studio demo dataset. Continue?', 'Reset', () => {
      window.MVM.store.reset();
      ensureSelections();
      toast('Demo data restored');
      renderView();
    });
  };

  // ---------- Freelancer / Editor / Vendor Handlers ----------
  window.addPartner = kind => {
    const unitDef = kind === 'Editor' ? 'per project' : kind === 'Vendor' ? 'per event' : 'per day';
    modal.open(`Add ${kind}`,
      fld('Name', 'pt1') + fld('Specialty / Service', 'pt2', kind === 'Vendor' ? 'Album Printing' : kind === 'Editor' ? 'Video Editor' : 'Candid Photographer') +
      fld('Phone', 'pt3', '98430 ') + fld('Email', 'pt4', '', 'email') + fld('City', 'pt5', 'Salem') +
      fld(`Default rate (${unitDef})`, 'pt6', '8000', 'number'),
      `Add ${kind}`,
      ({ close, showError }) => {
        const res = validate.run([validate.required(val('pt1'), 'Name'), validate.phone(val('pt3')), validate.email(val('pt4')), validate.nonNegative(val('pt6'), 'Default rate')]);
        if (!res.ok) { showError(res.errors); return false; }
        const body = { kind, name: val('pt1'), specialty: val('pt2'), phone: val('pt3'), email: val('pt4'), city: val('pt5'), defaultRate: Number(val('pt6')), rateUnit: unitDef };
        if (runtime.isApiMode()) {
          const ep = kind === 'Editor' ? '/api/editors' : kind === 'Vendor' ? '/api/vendors' : '/api/freelancers';
          return submitModalApi(close, showError, () => api.request(ep, { method: 'POST', body }), `${kind} saved to server`);
        }
        services.partners.create(body);
        toast(`${kind} added`); renderView();
      });
  };

  window.editPartner = id => {
    const p = services.partners.get(id);
    if (!p) return;
    modal.open(`Edit ${p.kind}: ${p.name}`,
      fld('Name', 'pt1', p.name) + fld('Specialty', 'pt2', p.specialty) + fld('Phone', 'pt3', p.phone) +
      fld('Email', 'pt4', p.email, 'email') + fld('City', 'pt5', p.city) + fld('Default rate (INR)', 'pt6', p.defaultRate, 'number') +
      fld('Notes', 'pt7', p.notes),
      'Save changes',
      ({ showError }) => {
        const res = validate.run([validate.required(val('pt1'), 'Name'), validate.phone(val('pt3')), validate.email(val('pt4')), validate.nonNegative(val('pt6'), 'Default rate')]);
        if (!res.ok) { showError(res.errors); return false; }
        services.partners.update(id, { name: val('pt1'), specialty: val('pt2'), phone: val('pt3'), email: val('pt4'), city: val('pt5'), defaultRate: Number(val('pt6')), notes: val('pt7') });
        toast(`${p.kind} updated`); renderView();
      });
  };

  window.togglePartner = id => {
    const p = services.partners.toggleStatus(id);
    if (p) { toast(`${p.name} marked ${p.status}`); renderView(); }
  };

  window.viewPartner = id => {
    const p = services.partners.get(id);
    if (!p) return;
    const t = services.partners.totals(id);
    const assigns = services.partners.assignments(id);
    const pays = services.partners.payments(id);

    const blkHtml = p.blackoutDates.length
      ? p.blackoutDates.map(b => `<p style="font-size:12px">• ${esc(b.startDate)}${b.endDate !== b.startDate ? ' → ' + esc(b.endDate) : ''}: ${esc(b.reason)} <button class="btn sm" onclick="remBlackout('${p.id}','${b.id}')">Remove</button></p>`).join('')
      : '<p style="font-size:12px;color:var(--mut)">No unavailable / blackout dates.</p>';

    const assignHtml = assigns.length
      ? assigns.map(a => {
          const ev = services.events.get(a.eventId);
          const paid = services.partners.assignmentPaid(a.id);
          const bal = services.partners.assignmentBalance(a.id);
          return `<div style="padding:8px 0;border-bottom:1px solid var(--line);font-size:12px">
            <b>${esc(ev ? ev.name : 'Event')}</b> ${pill(a.status)}<br>
            ${esc(a.role)} · ${esc(a.date)}${a.endDate !== a.date ? ' → ' + esc(a.endDate) : ''}<br>
            Agreed: ${INR(a.agreedRate)} · Paid: ${INR(paid)} · <b>Due: ${INR(bal)}</b><br>
            ${a.status !== 'Completed' && a.status !== 'Cancelled' ? `<button class="btn sm" onclick="completePartnerWork('${a.id}','${p.id}')">Mark Completed</button> ` : ''}
            ${bal > 0 && a.status !== 'Cancelled' ? `<button class="btn sm gold" onclick="partnerPayModal('${a.id}','${p.id}')">Pay</button> ` : ''}
            ${a.status !== 'Cancelled' && a.status !== 'Completed' ? `<button class="btn sm" onclick="cancelPartnerWork('${a.id}','${p.id}')">Cancel</button>` : ''}
          </div>`;
        }).join('')
      : '<p style="font-size:12px;color:var(--mut)">No assignments yet.</p>';

    const payHtml = pays.length
      ? pays.map(py => `<p style="font-size:12px">${INR(py.amount)} via ${esc(py.method)} on ${esc(py.date)} ${py.note ? `(${esc(py.note)})` : ''}</p>`).join('')
      : '<p style="font-size:12px;color:var(--mut)">No payments recorded yet.</p>';

    modal.open(`${p.name} (${p.kind})`, `
      <p>${esc(p.specialty)} · ${esc(p.city)} · ${pill(p.status)}<br>
      ${esc(p.phone)} · ${esc(p.email || '—')}<br>
      Default rate: <b>${INR(p.defaultRate)}</b> ${esc(p.rateUnit)}<br>
      Totals: Agreed ${INR(t.agreed)} · Paid ${INR(t.paid)} · <b>Balance ${INR(t.balance)}</b></p>
      <p><button class="btn sm" onclick="addBlackoutModal('${p.id}')">+ Add blackout date</button> <button class="btn sm gold" onclick="assignPartnerModal('${p.id}')">+ Assign to Event</button></p>
      <hr style="border:0;border-top:1px solid var(--line)">
      <h4 style="margin:6px 0">Unavailable / Blackout Dates</h4>${blkHtml}
      <hr style="border:0;border-top:1px solid var(--line)">
      <h4 style="margin:6px 0">Event Assignments</h4>${assignHtml}
      <hr style="border:0;border-top:1px solid var(--line)">
      <h4 style="margin:6px 0">Payment History</h4>${payHtml}
    `);
  };

  window.addBlackoutModal = partnerId => {
    const p = services.partners.get(partnerId);
    if (!p) return;
    modal.open(`Add unavailability – ${p.name}`,
      fld('Start date', 'b1', todayISO(), 'date') + fld('End date', 'b2', todayISO(), 'date') + fld('Reason', 'b3', 'Booked elsewhere'),
      'Save blackout',
      ({ showError }) => {
        const res = validate.run([validate.date(val('b1'), 'Start date'), validate.date(val('b2'), 'End date'), val('b2') < val('b1') ? 'End date cannot be before start date.' : '']);
        if (!res.ok) { showError(res.errors); return false; }
        const out = services.partners.addBlackout(partnerId, val('b1'), val('b2'), val('b3'));
        if (out.overlappingAssignments && out.overlappingAssignments.length) {
          toast(`Warning: overlaps ${out.overlappingAssignments.length} existing assignment(s)`);
        } else {
          toast('Blackout date added');
        }
        renderView();
      });
  };

  window.remBlackout = (partnerId, blkId) => {
    services.partners.removeBlackout(partnerId, blkId);
    toast('Blackout removed');
    window.viewPartner(partnerId);
    renderView();
  };

  window.syncAssignDates = eventId => {
    const ev = services.events.get(eventId);
    if (!ev || !ev.dates.length) return;
    const s = $('#pa2'), e = $('#pa3');
    if (s) s.value = ev.dates[0].date;
    if (e) e.value = ev.dates[ev.dates.length - 1].date;
  };

  window.assignPartnerModal = partnerId => {
    const p = services.partners.get(partnerId);
    const evs = services.events.list();
    if (!p || !evs.length) return toast('Add an event first');
    const defStart = (evs[0].dates[0] || {}).date || todayISO();
    const defEnd = (evs[0].dates[evs[0].dates.length - 1] || {}).date || defStart;
    modal.open(`Assign ${p.name} to Event`,
      `<label for="pa1">Event</label><select id="pa1" onchange="syncAssignDates(this.value)">${evs.map(e => `<option value="${e.id}">${esc(e.name)} (${esc((e.dates[0] || {}).date || '')})</option>`).join('')}</select>` +
      fld('Start date', 'pa2', defStart, 'date') + fld('End date', 'pa3', defEnd, 'date') +
      fld('Role / Deliverable', 'pa4', p.specialty) + fld('Agreed rate (INR)', 'pa5', p.defaultRate, 'number') +
      `<label style="display:flex;align-items:center;gap:6px;margin-top:10px;font-weight:500"><input type="checkbox" id="pa6" style="width:auto"> Override availability conflict (if any)</label>`,
      'Assign',
      ({ showError }) => {
        const res = validate.run([
          validate.date(val('pa2'), 'Start date'),
          validate.date(val('pa3'), 'End date'),
          val('pa3') < val('pa2') ? 'End date cannot be before start date.' : '',
          validate.nonNegative(val('pa5'), 'Agreed rate')
        ]);
        if (!res.ok) { showError(res.errors); return false; }
        const allowOverride = !!($('#pa6') && $('#pa6').checked);
        const out = services.partners.assign({
          partnerId, eventId: val('pa1'), date: val('pa2'), endDate: val('pa3'),
          role: val('pa4'), agreedRate: Number(val('pa5'))
        }, { allowOverride });
        if (!out.ok) {
          showError(out.error + (out.conflict ? ' Check "Override availability conflict" to force assign.' : ''));
          return false;
        }
        toast(out.overriddenConflicts.length ? 'Assigned (conflict overridden)' : `${p.name} assigned`);
        renderView();
      });
  };

  window.completePartnerWork = (assignmentId, partnerId) => {
    services.partners.setAssignmentStatus(assignmentId, 'Completed');
    toast('Work marked Completed');
    window.viewPartner(partnerId);
    renderView();
  };

  window.cancelPartnerWork = (assignmentId, partnerId) => {
    services.partners.setAssignmentStatus(assignmentId, 'Cancelled');
    toast('Assignment cancelled');
    window.viewPartner(partnerId);
    renderView();
  };

  window.partnerPayModal = (assignmentId, partnerId) => {
    const a = services.partners.getAssignment(assignmentId);
    const p = services.partners.get(partnerId);
    if (!a || !p) return;
    const bal = services.partners.assignmentBalance(assignmentId);
    modal.open(`Pay ${p.name}`,
      `<p>Agreed: ${INR(a.agreedRate)} · Balance due: <b>${INR(bal)}</b></p>` +
      fld('Amount (INR)', 'pp1', String(bal), 'number') +
      `<label for="pp2">Method</label><select id="pp2"><option>UPI</option><option>Bank Transfer</option><option>Cash</option><option>Cheque</option></select>` +
      fld('Note', 'pp3', ''),
      'Record payment',
      ({ showError }) => {
        const out = services.partners.recordPayment({ assignmentId, amount: Number(val('pp1')), method: val('pp2'), note: val('pp3') });
        if (!out.ok) { showError(out.error); return false; }
        toast('Payment recorded');
        window.viewPartner(partnerId);
        renderView();
      });
  };

  // PDF Exports
  window.exportChecklistPdf = () => {
    if (!window.jspdf || !window.jspdf.jsPDF) return toast('PDF library unavailable offline');
    const e = services.events.get(ckEv); if (!e) return;
    const s = services.settings.get(), { jsPDF } = window.jspdf, d = new jsPDF();
    d.setFontSize(18); d.text(s.studioName, 14, 18); d.setFontSize(10);
    d.text(`Customer: ${services.events.customerName(e)}\nEvent: ${e.name}\nDate: ${(e.dates[0] || {}).date || '—'}\nLocation: ${e.location}`, 14, 28);
    d.autoTable({ startY: 50, head: [['Equipment', 'Qty', 'Packed', 'Returned', 'Damaged']], body: services.checklists.get(ckEv).map(r => [(services.equipment.get(r.equipmentId) || {}).model || 'Removed', r.qty, r.packed ? 'Yes' : 'No', r.returned ? 'Yes' : 'No', r.damaged ? 'Yes' : 'No']), headStyles: { fillColor: [28, 28, 30] } });
    d.save('MVM-checklist.pdf'); toast('PDF generated');
  };

  window.exportInvoicePdf = eventId => {
    if (!window.jspdf || !window.jspdf.jsPDF) return toast('PDF library unavailable offline');
    const e = services.events.get(eventId); if (!e) return;
    const s = services.settings.get(), inv = services.invoices.byEvent(e.id)[0];
    const paid = services.events.totalPaid(e.id), bal = services.events.balance(e.id);
    const { jsPDF } = window.jspdf, d = new jsPDF();
    d.setFontSize(18); d.text(`${s.studioName} – ${inv ? inv.invoiceNumber : 'Invoice'}`, 14, 18); d.setFontSize(11);
    d.text(`Customer: ${services.events.customerName(e)}\nEvent: ${e.name}\nStudio: ${s.address} (${s.phone})${inv ? `\nDue Date: ${inv.dueDate} · Status: ${inv.status}` : ''}`, 14, 30);
    const bodyRows = inv && inv.items.length
      ? [
          ...inv.items.map(it => [`${it.label} (x${it.qty})`, it.qty * it.unitPrice]),
          ...(inv.discount ? [['Discount', -inv.discount]] : []),
          ...(inv.tax ? [[`Tax (${inv.taxPct}%)`, inv.tax]] : []),
          ['Total', inv.total],
          ['Paid', paid],
          ['Balance due', Math.max(0, inv.total - paid)]
        ]
      : [['Total', e.total], ['Advance received', paid], ['Balance due', bal]];
    d.autoTable({ startY: 54, head: [['Description', 'Amount (INR)']], body: bodyRows });
    d.save(`${inv ? inv.invoiceNumber : 'MVM-invoice'}.pdf`); toast('Invoice PDF generated');
  };

  // Customer Portal
  function openPortal() {
    const p = $('#portal'); p.hidden = false;
    const ev = services.events.list()[0];
    if (!ev) {
      p.innerHTML = `<div class="pw"><p><button class="btn" onclick="$('#portal').hidden=1">← Back to admin</button></p>
        <div id="pbody"><div class="card"><h3>MVM Studio – Customer Portal</h3><p>No bookings available yet.</p></div></div></div>`;
      return;
    }
    const cname = services.events.customerName(ev);
    p.innerHTML = `<div class="pw"><p><button class="btn" onclick="$('#portal').hidden=1">← Back to admin</button></p>
      <div id="pbody"><div class="card"><h3>MVM Studio – Customer login</h3><p>Demo only. No real sign-in.</p>
      <button class="btn gold" onclick="portalIn()">Enter as ${esc(cname)}</button></div></div></div>`;
  }

  window.portalIn = () => {
    const e = services.events.list()[0], body = $('#pbody');
    if (!e || !body) return;
    const cname = services.events.customerName(e);
    const album = services.albums.byEvent(e.id)[0], video = services.videos.byEvent(e.id)[0];
    body.innerHTML = `<h1>Welcome, ${esc(cname.split(' ')[0])}</h1>
      <div class="card"><h3>${esc(e.name)}</h3>${e.dates.map(d => `<p>${esc(d.type)}: ${esc(d.date)}</p>`).join('')}<p>${esc(e.location)}</p></div><br>
      <div class="grid g2">
        <div class="card"><h3>Payment</h3><p>Total ${INR(e.total)}<br>Paid ${INR(services.events.totalPaid(e.id))}<br><b>Balance ${INR(services.events.balance(e.id))}</b></p></div>
        <div class="card"><h3>Progress</h3><p>Album: ${pill(album ? album.status : 'Pending')}<br>Video: ${pill(video ? video.editing : 'Pending')}</p>
        <button class="btn" onclick="portalAction('revision','${e.id}')">Request revision</button> <button class="btn gold" onclick="portalAction('approve','${e.id}')">Approve</button></div>
      </div>`;
  };

  window.portalAction = (kind, eventId) => {
    const album = services.albums.byEvent(eventId)[0];
    if (album) services.albums.updateStatus(album.id, kind === 'approve' ? 'Approved' : 'Revision Required');
    toast(kind === 'approve' ? 'Approval sent' : 'Revision request sent');
    window.portalIn(); renderView();
  };

  window.openAuthModeModal = (bannerMsg = '') => {
    const st = runtime.state;
    const modeInfo = `<p style="font-size:12px;color:var(--mut)">Active mode: <b>${runtime.isApiMode() ? 'Online API (PostgreSQL)' : 'Offline Demo (localStorage)'}</b><br>Backend: ${st.backendAvailable ? (st.dbConnected ? 'Connected' : 'Running (PostgreSQL unavailable)') : 'Not detected'}</p>`;
    if (bannerMsg) toast(bannerMsg);

    if (runtime.isApiMode() && st.admin) {
      modal.open('Administrator Session', `${modeInfo}
        <p>Signed in as <b>${esc(st.admin.fullName)}</b> (${esc(st.admin.email)})<br>Role: ${pill(st.admin.roleName)}</p>
        <p><button class="btn" onclick="openChangePasswordModal()">Change Password</button>
        <button class="btn" onclick="apiLogout()">Sign Out</button>
        <button class="btn" onclick="switchToDemoMode()">Use Offline Demo Mode</button></p>`);
      return;
    }

    if (runtime.isApiMode() && !st.initialized) {
      modal.open('First-Run Setup: Create 4 Administrators', `${modeInfo}
        <p style="font-size:12px">Enter the one-time setup token from the server console and configure 4 unique admin accounts (min 10-char passwords).</p>
        ${fld('Setup Token', 'su_tok', '')}
        ${[0, 1, 2, 3].map(i => `<p style="margin:6px 0 2px;font-weight:600;font-size:12px">Admin ${i + 1}</p>` +
          fld('Name', `su_n${i}`, '') + fld('Email', `su_e${i}`, '', 'email') + fld('Password (10+ chars)', `su_p${i}`, '', 'password') +
          `<label>Role</label><select id="su_r${i}"><option value="super_admin" ${i === 0 ? 'selected' : ''}>Super Admin</option><option value="studio_manager" ${i === 1 ? 'selected' : ''}>Studio Manager</option><option value="production_lead" ${i === 2 ? 'selected' : ''}>Production Lead</option><option value="finance_lead" ${i === 3 ? 'selected' : ''}>Finance Lead</option></select>`).join('')}`,
        'Initialize Admins',
        ({ showError }) => {
          const admins = [0, 1, 2, 3].map(i => ({
            fullName: val(`su_n${i}`), email: val(`su_e${i}`), password: val(`su_p${i}`), roleSlug: val(`su_r${i}`)
          }));
          api.request('/api/auth/setup-admins', { method: 'POST', body: { setupToken: val('su_tok'), admins } })
            .then(() => { runtime.state.initialized = true; toast('4 administrators created. Please sign in.'); openAuthModeModal(); })
            .catch(err => showError(err.message));
          return false;
        });
      return;
    }

    modal.open(runtime.isApiMode() ? 'Administrator Sign In' : 'Runtime Mode & Server Auth', `${modeInfo}
      ${st.backendAvailable && st.dbConnected ? `${fld('Email', 'lg_e', '', 'email')}${fld('Password', 'lg_p', '', 'password')}
      <p style="margin-top:10px"><button class="btn gold" onclick="apiLogin()">Sign In to Server</button>
      ${runtime.isApiMode() ? `<button class="btn" onclick="switchToDemoMode()">Switch to Offline Demo</button>` : ''}</p>` :
      '<p style="font-size:12px">Start the Node.js backend + PostgreSQL to sign in, or continue in explicit Offline Demo Mode.</p>'}`);
  };

  window.apiLogin = async () => {
    try {
      const res = await api.request('/api/auth/login', { method: 'POST', body: { email: val('lg_e'), password: val('lg_p') } });
      runtime.state.mode = 'api';
      runtime.state.admin = res.data.admin;
      modal.close();
      await runtime.syncFromServer();
      toast(`Signed in as ${runtime.state.admin.fullName}`);
      go();
    } catch (err) {
      const box = $('#merr');
      if (box) { box.hidden = false; box.textContent = err.message; }
    }
  };

  window.apiLogout = async () => {
    try { await api.request('/api/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
    runtime.state.admin = null;
    modal.close();
    updateModeIndicator();
    toast('Signed out');
    window.openAuthModeModal();
  };

  window.switchToDemoMode = () => {
    runtime.setMode('demo');
    modal.close();
    toast('Switched to Offline Demo Mode (localStorage)');
    go();
  };

  window.openChangePasswordModal = () => {
    modal.open('Change Password',
      fld('Current password', 'cp1', '', 'password') + fld('New password (min 10 chars)', 'cp2', '', 'password'),
      'Update Password',
      ({ showError }) => {
        api.request('/api/auth/change-password', { method: 'POST', body: { currentPassword: val('cp1'), newPassword: val('cp2') } })
          .then(() => { runtime.state.admin = null; modal.close(); toast('Password changed. Please sign in again.'); window.openAuthModeModal(); })
          .catch(err => showError(err.message));
        return false;
      });
  };

  window.migrateLocalToServerModal = () => {
    if (!runtime.isApiMode() || !runtime.state.admin) {
      return toast('Sign in to the backend server first to migrate localStorage data.');
    }
    const raw = window.localStorage.getItem(window.MVM.store.storageKey);
    if (!raw) return toast('No localStorage data found under mvm_studio_state_v1.');
    modal.confirm('Migrate localStorage to PostgreSQL',
      'A JSON backup will be downloaded first, and your localStorage data will remain untouched after server import. Proceed?',
      'Backup & Migrate',
      () => {
        window.exportBackupJson();
        api.request('/api/migrate/local-storage', { method: 'POST', body: JSON.parse(raw) })
          .then(async res => {
            const s = res.data.summary;
            await runtime.syncFromServer();
            renderView();
            modal.open('Migration Summary', `<p>Imported: ${s.imported.clients} clients, ${s.imported.packages} packages, ${s.imported.quotations} quotes, ${s.imported.events} events, ${s.imported.payments} payments.<br>Rejected: ${s.rejected.length}</p>`);
          })
          .catch(err => toast(`Migration failed: ${err.message}`));
      });
  };

  runtime.state.onChange = updateModeIndicator;
  runtime.state.onSessionExpired = () => {
    updateModeIndicator();
    window.openAuthModeModal('Session expired. Please sign in again.');
  };

  cur = router.init(idx => { cur = idx; go(); });
  go();
  updateModeIndicator();
  if (typeof window.fetch === 'function' && window.location && window.location.protocol !== 'file:') {
    runtime.detectBackend().then(st => {
      updateModeIndicator();
      if (st.mode === 'api' && st.admin) go();
      else if (st.mode === 'api' && !st.admin) window.openAuthModeModal();
    });
  }
})();
