/* MVM Studio – Shared Application Foundation (Phase 3)
 * Central models, permanent IDs, package versioning, quotation history,
 * connected CRM services (Clients, Enquiries, Quotations, Packages,
 * Bookings, Events), validation, localStorage persistence, activity history,
 * hash navigation, and modal handling.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'mvm_studio_state_v1';
  const SCHEMA_VERSION = 4;

  const NAV_ITEMS = [
    'Dashboard',
    'Customers',
    'Enquiries',
    'Quotations',
    'Packages',
    'Events & Bookings',
    'Calendar',
    'Crew Management',
    'Equipment Inventory',
    'Equipment Checklist',
    'Photo Management',
    'Album Management',
    'Video Editing',
    'Graphic Design',
    'Task Management',
    'Payments & Invoices',
    'Expenses',
    'Reports & Analytics',
    'Customer Portal',
    'Staff Management',
    'Freelancers',
    'Editors',
    'Vendors',
    'Settings'
  ];

  const NAV_SLUGS = NAV_ITEMS.map(n =>
    n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  );

  const NAV_GROUPS = [
    {
      id: 'admin',
      label: 'Admin / CRM',
      items: [
        'Dashboard',
        'Customers',
        'Enquiries',
        'Quotations',
        'Packages',
        'Events & Bookings',
        'Calendar',
        'Payments & Invoices',
        'Expenses',
        'Reports & Analytics',
        'Staff Management',
        'Freelancers',
        'Vendors',
        'Settings'
      ]
    },
    {
      id: 'ops',
      label: 'Editor & Ops',
      items: [
        'Crew Management',
        'Equipment Inventory',
        'Equipment Checklist',
        'Photo Management',
        'Album Management',
        'Video Editing',
        'Graphic Design',
        'Task Management',
        'Editors'
      ]
    },
    {
      id: 'portal',
      label: 'Portal',
      items: ['Customer Portal']
    }
  ];

  // ---------- Helpers ----------
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
  const INR = n => '₹' + Math.round(+n || 0).toLocaleString('en-IN');
  const ini = n => String(n || '?').trim().split(/\s+/).map(x => x[0]).join('').slice(0, 2).toUpperCase();
  const todayISO = () => new Date().toISOString().slice(0, 10);
  const nowISO = () => new Date().toISOString();
  const deepClone = obj => JSON.parse(JSON.stringify(obj));
  const rangesOverlap = (aStart, aEnd, bStart, bEnd) => aStart <= bEnd && bStart <= aEnd;

  function toast(msg, kind = '') {
    const host = $('#toast');
    if (!host) return;
    const t = document.createElement('div');
    t.className = 't' + (kind ? ' ' + kind : '');
    t.textContent = msg;
    host.append(t);
    setTimeout(() => t.remove(), 2600);
  }

  function pill(label) {
    const s = String(label ?? '');
    const cls = /Paid|Done|Complete|Approved|Delivered|Available|Good|Packed|Accepted|Confirmed|Converted|Active|No Clash|Clear/.test(s)
      ? 'ok'
      : /Overdue|Revision|Damaged|Repair|Inactive|Rejected|Lost|Cancelled|Expired|Clash|Conflict/.test(s)
        ? 'bad'
        : /Scheduled|Sent|Contacted|Editing|QC Review|Client Selection|In Progress/.test(s)
          ? 'info'
          : /Pending|Review|Progress|Partial|Advance|Busy|Fair|Awaiting|New|Quoted|Draft|Tentative|Due Today|Alternate Date|Follow-up|Action Needed|Unpaid/.test(s)
            ? 'warn'
            : '';
    return `<span class="pill ${cls}">${esc(s)}</span>`;
  }

  function fmtTime(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      return d.toLocaleString('en-IN', {
        day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'
      });
    } catch {
      return '';
    }
  }

  // ---------- Permanent ID & Code Generation ----------
  let idCounters = {};
  function nextId(prefix = 'id') {
    const key = String(prefix).toLowerCase().replace(/[^a-z0-9]/g, '') || 'id';
    const next = (idCounters[key] || 0) + 1;
    idCounters[key] = next;
    const rand = Math.random().toString(36).slice(2, 6);
    return `${key}_${Date.now().toString(36)}_${next}_${rand}`;
  }

  function nextCode(prefix = 'REF') {
    const yr = new Date().getFullYear();
    const key = `code_${prefix}_${yr}`;
    const next = (idCounters[key] || 0) + 1;
    idCounters[key] = next;
    return `${prefix}-${yr}-${String(next).padStart(3, '0')}`;
  }

  function syncCounters(counters) {
    if (counters && typeof counters === 'object') {
      idCounters = { ...counters };
    }
  }

  // ---------- Validation ----------
  const validate = {
    required(v, label) {
      return String(v ?? '').trim() ? '' : `${label} is required.`;
    },
    email(v, label = 'Email') {
      const s = String(v ?? '').trim();
      if (!s) return '';
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? '' : `Enter a valid ${label.toLowerCase()}.`;
    },
    phone(v, label = 'Phone') {
      const digits = String(v ?? '').replace(/\D/g, '');
      return digits.length >= 7 && digits.length <= 15
        ? ''
        : `Enter a valid ${label.toLowerCase()} number.`;
    },
    nonNegative(v, label) {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? '' : `${label} must be 0 or greater.`;
    },
    positive(v, label) {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? '' : `${label} must be greater than 0.`;
    },
    date(v, label = 'Date') {
      return /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '').trim())
        ? ''
        : `${label} must be in YYYY-MM-DD format.`;
    },
    run(rules) {
      const errors = [];
      for (const err of rules) if (err) errors.push(err);
      return { ok: errors.length === 0, errors };
    }
  };

  // ---------- Quote Calculation ----------
  function calcQuoteTotals(items, discount = 0, taxPct = 0) {
    const subtotal = (Array.isArray(items) ? items : []).reduce(
      (sum, it) => sum + (Math.max(0, Number(it.qty) || 0) * Math.max(0, Number(it.unitPrice) || 0)),
      0
    );
    const disc = Math.min(subtotal, Math.max(0, Number(discount) || 0));
    const taxable = subtotal - disc;
    const tax = Math.round(taxable * Math.max(0, Number(taxPct) || 0) / 100);
    return { subtotal, discount: disc, tax, total: Math.round(taxable + tax) };
  }

  // ---------- Central Models ----------
  const models = {
    customer(data = {}) {
      const ts = nowISO();
      return {
        id: data.id || nextId('cust'),
        name: String(data.name || '').trim(),
        phone: String(data.phone || '').trim(),
        email: String(data.email || '').trim(),
        type: String(data.type || 'Wedding').trim(),
        date: data.date || todayISO(),
        followUpStatus: ['None', 'Scheduled', 'Due Today', 'Overdue', 'Done'].includes(data.followUpStatus) ? data.followUpStatus : 'None',
        followUpDate: data.followUpDate || '',
        followUpNote: String(data.followUpNote || '').trim(),
        notes: String(data.notes || '').trim(),
        createdAt: data.createdAt || ts,
        updatedAt: data.updatedAt || ts
      };
    },
    pkg(data = {}) {
      const ts = nowISO();
      const deliverables = Array.isArray(data.deliverables)
        ? data.deliverables.map(x => String(x).trim()).filter(Boolean)
        : String(data.deliverables || '').split(',').map(x => x.trim()).filter(Boolean);
      return {
        id: data.id || nextId('pkg'),
        name: String(data.name || '').trim(),
        category: String(data.category || 'Wedding').trim(),
        basePrice: Math.max(0, Number(data.basePrice) || 0),
        description: String(data.description || '').trim(),
        deliverables,
        version: Math.max(1, Math.floor(Number(data.version) || 1)),
        active: data.active === undefined ? true : !!data.active,
        history: Array.isArray(data.history) ? deepClone(data.history) : [],
        createdAt: data.createdAt || ts,
        updatedAt: data.updatedAt || ts
      };
    },
    enquiry(data = {}) {
      const ts = nowISO();
      return {
        id: data.id || nextId('enq'),
        customerId: data.customerId || '',
        name: String(data.name || '').trim(),
        phone: String(data.phone || '').trim(),
        email: String(data.email || '').trim(),
        eventType: String(data.eventType || 'Wedding').trim(),
        eventDate: data.eventDate || todayISO(),
        eventTime: String(data.eventTime || '09:00 – 18:00').trim(),
        location: String(data.location || 'Salem').trim(),
        source: String(data.source || 'Walk-in').trim(),
        budget: Math.max(0, Number(data.budget) || 0),
        status: ['New', 'Contacted', 'Quoted', 'Converted', 'Lost'].includes(data.status) ? data.status : 'New',
        followUpStatus: ['Pending', 'Scheduled', 'Due Today', 'Overdue', 'Done', 'Alternate Date Requested'].includes(data.followUpStatus) ? data.followUpStatus : 'Pending',
        followUpDate: data.followUpDate || '',
        followUpNote: String(data.followUpNote || '').trim(),
        notes: String(data.notes || '').trim(),
        createdAt: data.createdAt || ts,
        updatedAt: data.updatedAt || ts
      };
    },
    quotation(data = {}) {
      const ts = nowISO();
      const items = Array.isArray(data.items) && data.items.length
        ? data.items.map(it => ({
            id: it.id || nextId('qi'),
            label: String(it.label || 'Package item').trim(),
            qty: Math.max(1, Number(it.qty) || 1),
            unitPrice: Math.max(0, Number(it.unitPrice) || 0)
          }))
        : [];
      const discount = Math.max(0, Number(data.discount) || 0);
      const taxPct = Math.max(0, Number(data.taxPct) || 0);
      const totals = calcQuoteTotals(items, discount, taxPct);
      return {
        id: data.id || nextId('qt'),
        quoteNumber: data.quoteNumber || nextCode('QT'),
        enquiryId: data.enquiryId || '',
        customerId: data.customerId || '',
        packageId: data.packageId || '',
        packageVersion: Math.max(1, Math.floor(Number(data.packageVersion) || 1)),
        packageName: String(data.packageName || '').trim(),
        eventName: String(data.eventName || '').trim(),
        eventType: String(data.eventType || 'Wedding').trim(),
        eventDate: data.eventDate || todayISO(),
        eventTime: String(data.eventTime || '09:00 – 18:00').trim(),
        location: String(data.location || 'Salem').trim(),
        items,
        discount: totals.discount,
        taxPct,
        subtotal: totals.subtotal,
        tax: totals.tax,
        total: totals.total,
        status: ['Draft', 'Sent', 'Accepted', 'Rejected', 'Expired', 'Converted'].includes(data.status) ? data.status : 'Draft',
        validUntil: data.validUntil || todayISO(),
        notes: String(data.notes || '').trim(),
        revision: Math.max(1, Math.floor(Number(data.revision) || 1)),
        history: Array.isArray(data.history) ? deepClone(data.history) : [],
        whatsappShares: Array.isArray(data.whatsappShares) ? deepClone(data.whatsappShares) : [],
        createdAt: data.createdAt || ts,
        updatedAt: data.updatedAt || ts
      };
    },
    booking(data = {}) {
      const ts = nowISO();
      return {
        id: data.id || nextId('bk'),
        bookingCode: data.bookingCode || nextCode('BK'),
        customerId: data.customerId || '',
        enquiryId: data.enquiryId || '',
        quotationId: data.quotationId || '',
        packageId: data.packageId || '',
        packageVersion: Math.max(1, Math.floor(Number(data.packageVersion) || 1)),
        packageName: String(data.packageName || 'Standard').trim(),
        eventId: data.eventId || '',
        status: ['Confirmed', 'Tentative', 'Completed', 'Cancelled'].includes(data.status) ? data.status : 'Confirmed',
        followUpStatus: ['None', 'Scheduled', 'Due Today', 'Overdue', 'Done'].includes(data.followUpStatus) ? data.followUpStatus : 'None',
        followUpDate: data.followUpDate || '',
        followUpNote: String(data.followUpNote || '').trim(),
        total: Math.max(0, Number(data.total) || 0),
        notes: String(data.notes || '').trim(),
        createdAt: data.createdAt || ts,
        updatedAt: data.updatedAt || ts
      };
    },
    event(data = {}) {
      const ts = nowISO();
      const dates = Array.isArray(data.dates) && data.dates.length
        ? data.dates.map(d => ({
            id: d.id || nextId('dt'),
            date: d.date || d.d || todayISO(),
            type: d.type || d.t || 'Wedding',
            time: String(d.time || d.eventTime || '09:00 – 21:00').trim()
          }))
        : [{ id: nextId('dt'), date: todayISO(), type: 'Wedding', time: '09:00 – 21:00' }];
      return {
        id: data.id || nextId('ev'),
        customerId: data.customerId || '',
        enquiryId: data.enquiryId || '',
        quotationId: data.quotationId || '',
        bookingId: data.bookingId || '',
        packageId: data.packageId || '',
        packageVersion: Math.max(1, Math.floor(Number(data.packageVersion) || 1)),
        name: String(data.name || '').trim(),
        location: String(data.location || 'Salem').trim(),
        pkg: String(data.pkg || 'Standard').trim(),
        total: Math.max(0, Number(data.total) || 0),
        dates,
        notes: String(data.notes || '').trim(),
        createdAt: data.createdAt || ts,
        updatedAt: data.updatedAt || ts
      };
    },
    payment(data = {}) {
      return {
        id: data.id || nextId('pay'),
        eventId: data.eventId || '',
        bookingId: data.bookingId || '',
        invoiceId: data.invoiceId || '',
        customerId: data.customerId || '',
        amount: Math.max(0, Number(data.amount) || 0),
        method: String(data.method || 'UPI').trim(),
        date: data.date || todayISO(),
        reference: String(data.reference || '').trim(),
        note: String(data.note || '').trim(),
        createdAt: data.createdAt || nowISO()
      };
    },
    invoice(data = {}) {
      const ts = nowISO();
      const items = Array.isArray(data.items) && data.items.length
        ? data.items.map(it => ({
            id: it.id || nextId('ii'),
            label: String(it.label || 'Photography Services').trim(),
            qty: Math.max(1, Number(it.qty) || 1),
            unitPrice: Math.max(0, Number(it.unitPrice) || 0)
          }))
        : [];
      const discount = Math.max(0, Number(data.discount) || 0);
      const taxPct = Math.max(0, Number(data.taxPct) || 0);
      const totals = calcQuoteTotals(items, discount, taxPct);
      return {
        id: data.id || nextId('inv'),
        invoiceNumber: data.invoiceNumber || nextCode('INV'),
        eventId: data.eventId || '',
        bookingId: data.bookingId || '',
        customerId: data.customerId || '',
        items,
        discount: totals.discount,
        taxPct,
        subtotal: totals.subtotal,
        tax: totals.tax,
        total: data.total !== undefined && !items.length ? Math.max(0, Number(data.total) || 0) : totals.total,
        status: ['Issued', 'Partially Paid', 'Paid', 'Void'].includes(data.status) ? data.status : 'Issued',
        dueDate: data.dueDate || todayISO(),
        notes: String(data.notes || '').trim(),
        issuedAt: data.issuedAt || ts,
        updatedAt: data.updatedAt || ts
      };
    },
    expense(data = {}) {
      return {
        id: data.id || nextId('exp'),
        category: String(data.category || 'Misc').trim(),
        eventId: data.eventId || '',
        vendorId: data.vendorId || '',
        description: String(data.description || '').trim(),
        amount: Math.max(0, Number(data.amount) || 0),
        method: String(data.method || 'UPI').trim(),
        date: data.date || todayISO(),
        reference: String(data.reference || '').trim(),
        notes: String(data.notes || '').trim(),
        createdAt: data.createdAt || nowISO()
      };
    },
    photoAsset(data = {}) {
      const ts = nowISO();
      const format = ['RAW', 'JPG', 'DNG', 'TIFF'].includes(String(data.format || '').toUpperCase())
        ? String(data.format).toUpperCase()
        : 'RAW';
      const origName = String(data.originalFilename || 'DSC_0001.' + (format === 'RAW' ? 'ARW' : format)).trim();
      const origPath = String(data.storagePath || `/originals/${origName}`).trim();
      const versions = Array.isArray(data.versions) && data.versions.length
        ? deepClone(data.versions)
        : [{
            version: 1,
            label: 'Original (Immutable)',
            stage: 'Original',
            filename: origName,
            storagePath: origPath,
            editorId: '',
            notes: 'Camera original – protected from overwrite',
            createdAt: ts
          }];
      return {
        id: data.id || nextId('pho'),
        eventId: data.eventId || '',
        customerId: data.customerId || '',
        originalFilename: origName,
        format,
        fileSizeMB: Math.max(0, Number(data.fileSizeMB) || 0),
        resolution: String(data.resolution || '6000×4000').trim(),
        camera: String(data.camera || 'Sony A7 IV').trim(),
        lens: String(data.lens || '24-70mm f/2.8 GM').trim(),
        shotDate: data.shotDate || todayISO(),
        storagePath: origPath,
        checksum: String(data.checksum || `sha_${Math.random().toString(36).slice(2, 10)}`),
        lockedOriginal: true,
        version: versions.length,
        versions,
        updatedAt: data.updatedAt || ts
      };
    },
    photoSelection(data = {}) {
      return {
        id: data.id || nextId('sel'),
        eventId: data.eventId || '',
        customerId: data.customerId || '',
        version: Math.max(1, Math.floor(Number(data.version) || 1)),
        assetIds: Array.isArray(data.assetIds) ? [...new Set(data.assetIds)] : [],
        status: ['Draft', 'Submitted', 'Approved'].includes(data.status) ? data.status : 'Submitted',
        note: String(data.note || '').trim(),
        createdAt: data.createdAt || nowISO()
      };
    },
    photoWorkflow(data = {}) {
      return {
        id: data.id || nextId('pwf'),
        eventId: data.eventId || '',
        customerId: data.customerId || '',
        editorId: data.editorId || '',
        stage: ['Ingested', 'Client Selection', 'Editing', 'QC Review', 'Approved', 'Delivered'].includes(data.stage) ? data.stage : 'Ingested',
        qcStatus: ['Pending', 'Approved', 'Revision Required'].includes(data.qcStatus) ? data.qcStatus : 'Pending',
        qcNotes: String(data.qcNotes || '').trim(),
        deliveryLink: String(data.deliveryLink || '').trim(),
        deliveredAt: data.deliveredAt || '',
        updatedAt: data.updatedAt || nowISO()
      };
    },
    staff(data = {}) {
      const ts = nowISO();
      return {
        id: data.id || nextId('stf'),
        name: String(data.name || '').trim(),
        role: String(data.role || 'Staff').trim(),
        specialization: String(data.specialization || 'General').trim(),
        status: data.status === 'Inactive' ? 'Inactive' : 'Available',
        phone: String(data.phone || '').trim(),
        email: String(data.email || '').trim(),
        createdAt: data.createdAt || ts,
        updatedAt: data.updatedAt || ts
      };
    },
    equipment(data = {}) {
      const ts = nowISO();
      const qty = Math.max(0, Math.floor(Number(data.qty) || 0));
      const available = data.available === undefined
        ? qty
        : Math.min(qty, Math.max(0, Math.floor(Number(data.available) || 0)));
      return {
        id: data.id || nextId('eq'),
        category: String(data.category || 'Accessories').trim(),
        brand: String(data.brand || '—').trim(),
        model: String(data.model || '').trim(),
        qty,
        available,
        condition: String(data.condition || 'Good').trim(),
        notes: String(data.notes || '').trim(),
        createdAt: data.createdAt || ts,
        updatedAt: data.updatedAt || ts
      };
    },
    checklistItem(data = {}) {
      return {
        id: data.id || nextId('cki'),
        equipmentId: data.equipmentId || '',
        qty: Math.max(1, Math.floor(Number(data.qty) || 1)),
        packed: !!data.packed,
        returned: !!data.returned,
        damaged: !!data.damaged
      };
    },
    album(data = {}) {
      return {
        id: data.id || nextId('alb'),
        eventId: data.eventId || '',
        customerId: data.customerId || '',
        designerId: data.designerId || '',
        name: String(data.name || '').trim(),
        deadline: data.deadline || todayISO(),
        pages: Math.max(1, Math.floor(Number(data.pages) || 20)),
        status: String(data.status || 'In Progress').trim(),
        updatedAt: data.updatedAt || nowISO()
      };
    },
    video(data = {}) {
      return {
        id: data.id || nextId('vid'),
        eventId: data.eventId || '',
        customerId: data.customerId || '',
        editorId: data.editorId || '',
        name: String(data.name || '').trim(),
        category: String(data.category || 'Highlights').trim(),
        rawFootage: String(data.rawFootage || 'Awaiting').trim(),
        editing: String(data.editing || 'Pending').trim(),
        exportStatus: String(data.exportStatus || 'Pending').trim(),
        updatedAt: data.updatedAt || nowISO()
      };
    },
    design(data = {}) {
      return {
        id: data.id || nextId('dsn'),
        eventId: data.eventId || '',
        customerId: data.customerId || '',
        designerId: data.designerId || '',
        project: String(data.project || '').trim(),
        type: String(data.type || 'Wedding Invitation').trim(),
        progress: Math.min(100, Math.max(0, Math.floor(Number(data.progress) || 0))),
        updatedAt: data.updatedAt || nowISO()
      };
    },
    task(data = {}) {
      const ts = nowISO();
      return {
        id: data.id || nextId('tsk'),
        title: String(data.title || '').trim(),
        status: ['Todo', 'Progress', 'Review', 'Done'].includes(data.status) ? data.status : 'Todo',
        priority: ['Low', 'Medium', 'High'].includes(data.priority) ? data.priority : 'Medium',
        assigneeId: data.assigneeId || '',
        eventId: data.eventId || '',
        dueDate: data.dueDate || '',
        createdAt: data.createdAt || ts,
        updatedAt: data.updatedAt || ts
      };
    },
    activity(data = {}) {
      return {
        id: data.id || nextId('act'),
        type: String(data.type || 'info'),
        entity: String(data.entity || 'system'),
        entityId: String(data.entityId || ''),
        message: String(data.message || ''),
        at: data.at || nowISO()
      };
    },
    settings(data = {}) {
      return {
        studioName: String(data.studioName || 'MVM STUDIO').trim(),
        phone: String(data.phone || '98940 00000').trim(),
        email: String(data.email || 'hello@mvmstudio.in').trim(),
        address: String(data.address || 'Salem, Tamil Nadu').trim(),
        gst: String(data.gst || '').trim(),
        whatsappCounterEnabled: !!data.whatsappCounterEnabled,
        whatsappShareCount: Math.max(0, Math.floor(Number(data.whatsappShareCount) || 0)),
        updatedAt: data.updatedAt || nowISO()
      };
    },
    communicationLog(data = {}) {
      return {
        id: data.id || nextId('com'),
        channel: String(data.channel || 'WhatsApp').trim(),
        entity: String(data.entity || 'quotation').trim(),
        entityId: String(data.entityId || '').trim(),
        recipientName: String(data.recipientName || '').trim(),
        phone: String(data.phone || '').trim(),
        summary: String(data.summary || '').trim(),
        method: String(data.method || 'wa.me').trim(),
        sentAt: data.sentAt || nowISO()
      };
    },
    customReminder(data = {}) {
      return {
        id: data.id || nextId('rem'),
        module: ['Enquiries', 'Calendar', 'Invoices', 'Photo / Editor'].includes(data.module) ? data.module : 'Enquiries',
        title: String(data.title || '').trim(),
        detail: String(data.detail || '').trim(),
        dueDate: data.dueDate || todayISO(),
        targetId: String(data.targetId || '').trim(),
        done: !!data.done,
        createdAt: data.createdAt || nowISO()
      };
    },
    partner(data = {}) {
      const ts = nowISO();
      const kind = ['Freelancer', 'Editor', 'Vendor'].includes(data.kind) ? data.kind : 'Freelancer';
      return {
        id: data.id || nextId(kind.slice(0, 3).toLowerCase()),
        kind,
        name: String(data.name || '').trim(),
        specialty: String(data.specialty || 'General').trim(),
        phone: String(data.phone || '').trim(),
        email: String(data.email || '').trim(),
        city: String(data.city || 'Salem').trim(),
        defaultRate: Math.max(0, Number(data.defaultRate) || 0),
        rateUnit: String(data.rateUnit || (kind === 'Editor' ? 'per project' : kind === 'Vendor' ? 'per event' : 'per day')).trim(),
        status: ['Available', 'Busy', 'Inactive'].includes(data.status) ? data.status : 'Available',
        blackoutDates: Array.isArray(data.blackoutDates)
          ? data.blackoutDates.map(b => ({
              id: b.id || nextId('blk'),
              startDate: b.startDate || todayISO(),
              endDate: b.endDate || b.startDate || todayISO(),
              reason: String(b.reason || 'Unavailable').trim()
            }))
          : [],
        notes: String(data.notes || '').trim(),
        createdAt: data.createdAt || ts,
        updatedAt: data.updatedAt || ts
      };
    },
    partnerAssignment(data = {}) {
      const ts = nowISO();
      const start = data.date || todayISO();
      const end = data.endDate && data.endDate >= start ? data.endDate : start;
      return {
        id: data.id || nextId('pas'),
        partnerId: data.partnerId || '',
        partnerKind: String(data.partnerKind || 'Freelancer'),
        eventId: data.eventId || '',
        date: start,
        endDate: end,
        role: String(data.role || '').trim(),
        agreedRate: Math.max(0, Number(data.agreedRate) || 0),
        status: ['Assigned', 'In Progress', 'Completed', 'Cancelled'].includes(data.status) ? data.status : 'Assigned',
        deliverables: String(data.deliverables || '').trim(),
        notes: String(data.notes || '').trim(),
        completedAt: data.completedAt || '',
        createdAt: data.createdAt || ts,
        updatedAt: data.updatedAt || ts
      };
    },
    partnerPayment(data = {}) {
      return {
        id: data.id || nextId('ppy'),
        partnerId: data.partnerId || '',
        assignmentId: data.assignmentId || '',
        eventId: data.eventId || '',
        amount: Math.max(0, Number(data.amount) || 0),
        method: String(data.method || 'UPI').trim(),
        date: data.date || todayISO(),
        note: String(data.note || '').trim(),
        createdAt: data.createdAt || nowISO()
      };
    }
  };

  // ---------- Default CRM Seed Helpers ----------
  function seedPackages() {
    return [
      models.pkg({
        id: 'pkg_basic',
        name: 'Basic',
        category: 'Pre-wedding',
        basePrice: 45000,
        version: 1,
        description: 'Essential coverage for pre-wedding and intimate functions.',
        deliverables: ['1 Candid Photographer', '150 Edited Photos', '24-page Album', '1 Highlight Reel']
      }),
      models.pkg({
        id: 'pkg_standard',
        name: 'Standard',
        category: 'Engagement',
        basePrice: 95000,
        version: 1,
        description: 'Full ceremony photo & video coverage with teaser and album.',
        deliverables: ['1 Candid Photographer', '1 Traditional Photographer', '1 Videographer', '30-page Album', 'Teaser Video']
      }),
      models.pkg({
        id: 'pkg_premium',
        name: 'Premium',
        category: 'Wedding',
        basePrice: 285000,
        version: 1,
        description: 'Complete multi-day wedding production with drone and cinematic film.',
        deliverables: ['2 Candid Photographers', '1 Traditional Photographer', 'Cinematographer', 'Drone Coverage', '60-page Premium Album', 'Cinematic Film']
      })
    ];
  }

  function seedEnquiriesAndQuotes() {
    const enquiries = [
      models.enquiry({
        id: 'enq_1',
        customerId: 'cust_meena',
        name: 'Meena Sundar',
        phone: '94434 78120',
        email: 'meena.s@gmail.com',
        eventType: 'Engagement',
        eventDate: '2026-12-22',
        eventTime: '17:00 – 22:00',
        location: 'Hotel Cenneys Gateway, Salem',
        source: 'Instagram',
        budget: 100000,
        status: 'Quoted',
        followUpStatus: 'Due Today',
        followUpDate: '2026-12-25',
        followUpNote: 'Confirm quote revision & advance',
        notes: 'Interested in Standard package plus extra candid hour.'
      }),
      models.enquiry({
        id: 'enq_2',
        customerId: '',
        name: 'Santhosh & Deepa',
        phone: '98422 33110',
        email: 'santhosh.d@gmail.com',
        eventType: 'Wedding',
        eventDate: '2027-02-20',
        eventTime: '07:00 – 15:00',
        location: 'Kongu Mahal, Erode',
        source: 'Referral',
        budget: 300000,
        status: 'New',
        followUpStatus: 'Scheduled',
        followUpDate: '2026-12-27',
        followUpNote: 'Share Premium Wedding brochure',
        notes: 'Referred by Arjun Kumar. Needs drone coverage.'
      })
    ];

    const quotations = [
      models.quotation({
        id: 'qt_1',
        quoteNumber: 'QT-2026-001',
        enquiryId: 'enq_1',
        customerId: 'cust_meena',
        packageId: 'pkg_standard',
        packageVersion: 1,
        packageName: 'Standard',
        eventName: 'Meena Engagement',
        eventType: 'Engagement',
        eventDate: '2026-12-22',
        location: 'Hotel Cenneys Gateway, Salem',
        items: [
          { id: 'qi_1', label: 'Standard Package (v1)', qty: 1, unitPrice: 95000 },
          { id: 'qi_2', label: 'Instagram Reel Add-on', qty: 1, unitPrice: 10000 }
        ],
        discount: 5000,
        taxPct: 0,
        status: 'Sent',
        validUntil: '2026-12-15',
        revision: 1,
        notes: 'Includes complimentary digital invitation.'
      })
    ];

    return { enquiries, quotations };
  }

  function seedFinanceAndPhotos() {
    const invoices = [
      models.invoice({
        id: 'inv_1', invoiceNumber: 'INV-2026-001', eventId: 'ev_1', bookingId: 'bk_1', customerId: 'cust_arjun',
        items: [{ id: 'ii_1', label: 'Premium Wedding Package (v1)', qty: 1, unitPrice: 285000 }],
        discount: 0, taxPct: 0, status: 'Partially Paid', dueDate: '2026-12-20'
      }),
      models.invoice({
        id: 'inv_2', invoiceNumber: 'INV-2026-002', eventId: 'ev_2', bookingId: 'bk_2', customerId: 'cust_priya',
        items: [{ id: 'ii_2', label: 'Standard Engagement Package (v1)', qty: 1, unitPrice: 95000 }],
        discount: 0, taxPct: 0, status: 'Paid', dueDate: '2026-12-05'
      })
    ];

    const expenses = [
      models.expense({ id: 'exp_1', category: 'Travel', eventId: 'ev_1', description: 'Fuel & toll to Sri Vinayaga Mahal', amount: 3200, method: 'Cash', date: '2026-12-10' }),
      models.expense({ id: 'exp_2', category: 'Equipment Rental', eventId: 'ev_1', vendorId: 'vnd_2', description: 'Extra LED Panel rental', amount: 4500, method: 'UPI', date: '2026-12-09', reference: 'UPI-882101' }),
      models.expense({ id: 'exp_3', category: 'Studio Rent', description: 'Monthly studio rent – Salem', amount: 22000, method: 'Bank Transfer', date: '2026-12-01', reference: 'NEFT-DEC26' })
    ];

    const photoAssets = [
      models.photoAsset({
        id: 'pho_1', eventId: 'ev_1', customerId: 'cust_arjun', originalFilename: 'ARJ_0012.ARW', format: 'RAW',
        fileSizeMB: 42.5, resolution: '7008×4672', camera: 'Sony A7 IV', lens: '24-70mm f/2.8 GM',
        shotDate: '2026-12-10', storagePath: '/originals/ev_1/ARJ_0012.ARW', checksum: 'sha_arj0012'
      }),
      models.photoAsset({
        id: 'pho_2', eventId: 'ev_1', customerId: 'cust_arjun', originalFilename: 'ARJ_0048.JPG', format: 'JPG',
        fileSizeMB: 11.2, resolution: '7008×4672', camera: 'Sony A7 IV', lens: '70-200mm f/2.8 GM',
        shotDate: '2026-12-10', storagePath: '/originals/ev_1/ARJ_0048.JPG', checksum: 'sha_arj0048'
      }),
      models.photoAsset({
        id: 'pho_3', eventId: 'ev_2', customerId: 'cust_priya', originalFilename: 'PRI_0104.ARW', format: 'RAW',
        fileSizeMB: 40.8, resolution: '7008×4672', camera: 'Sony A7 IV', lens: '50mm f/1.4 Art',
        shotDate: '2026-12-05', storagePath: '/originals/ev_2/PRI_0104.ARW', checksum: 'sha_pri0104'
      })
    ];

    const photoSelections = [
      models.photoSelection({
        id: 'sel_1', eventId: 'ev_1', customerId: 'cust_arjun', version: 1,
        assetIds: ['pho_1', 'pho_2'], status: 'Submitted', note: 'Couple favorites for album cover'
      })
    ];

    const photoWorkflows = [
      models.photoWorkflow({
        id: 'pwf_1', eventId: 'ev_1', customerId: 'cust_arjun', editorId: 'edt_2',
        stage: 'Editing', qcStatus: 'Pending', qcNotes: ''
      }),
      models.photoWorkflow({
        id: 'pwf_2', eventId: 'ev_2', customerId: 'cust_priya', editorId: 'edt_2',
        stage: 'QC Review', qcStatus: 'Pending', qcNotes: 'Color grading complete, awaiting lead review'
      })
    ];

    return { invoices, expenses, photoAssets, photoSelections, photoWorkflows };
  }

  function seedPartnerData() {
    const partners = [
      models.partner({
        id: 'frl_1', kind: 'Freelancer', name: 'Karthikeyan P', specialty: 'Candid Photographer',
        phone: '98431 22019', email: 'karthik.photo@gmail.com', city: 'Salem', defaultRate: 8000, rateUnit: 'per day',
        blackoutDates: [{ id: 'blk_1', startDate: '2026-12-20', endDate: '2026-12-21', reason: 'Outstation shoot' }]
      }),
      models.partner({
        id: 'frl_2', kind: 'Freelancer', name: 'Manoj K', specialty: 'Drone Pilot',
        phone: '97891 55412', email: 'manoj.drone@gmail.com', city: 'Erode', defaultRate: 6500, rateUnit: 'per day'
      }),
      models.partner({
        id: 'edt_1', kind: 'Editor', name: 'Surya R', specialty: 'Cinematic Video Editor',
        phone: '99420 77812', email: 'surya.edits@gmail.com', city: 'Salem', defaultRate: 12000, rateUnit: 'per project'
      }),
      models.partner({
        id: 'edt_2', kind: 'Editor', name: 'Anitha S', specialty: 'Album Retoucher',
        phone: '96009 44123', email: 'anitha.retouch@gmail.com', city: 'Coimbatore', defaultRate: 4500, rateUnit: 'per project'
      }),
      models.partner({
        id: 'vnd_1', kind: 'Vendor', name: 'Salem Grand Prints', specialty: 'Album Printing Lab',
        phone: '94430 66109', email: 'orders@salemprints.in', city: 'Salem', defaultRate: 18000, rateUnit: 'per event'
      }),
      models.partner({
        id: 'vnd_2', kind: 'Vendor', name: 'Kovai LED Walls', specialty: 'LED Wall & Lighting Rental',
        phone: '98942 88901', email: 'bookings@kovailed.in', city: 'Coimbatore', defaultRate: 25000, rateUnit: 'per event'
      })
    ];

    const partnerAssignments = [
      models.partnerAssignment({
        id: 'pas_1', partnerId: 'frl_1', partnerKind: 'Freelancer', eventId: 'ev_1',
        date: '2026-12-10', endDate: '2026-12-11', role: 'Lead Candid Photographer', agreedRate: 16000,
        status: 'Assigned', deliverables: '2-day wedding & reception coverage'
      }),
      models.partnerAssignment({
        id: 'pas_2', partnerId: 'edt_1', partnerKind: 'Editor', eventId: 'ev_2',
        date: '2026-12-06', endDate: '2026-12-14', role: 'Teaser & Highlights Edit', agreedRate: 12000,
        status: 'In Progress', deliverables: '3-min teaser + 1 reel'
      }),
      models.partnerAssignment({
        id: 'pas_3', partnerId: 'vnd_1', partnerKind: 'Vendor', eventId: 'ev_4',
        date: '2026-12-12', endDate: '2026-12-15', role: 'Premium Album Printing', agreedRate: 18000,
        status: 'Completed', deliverables: '24-page layflat album + box', completedAt: '2026-12-15T12:00:00.000Z'
      })
    ];

    const partnerPayments = [
      models.partnerPayment({
        id: 'ppy_1', partnerId: 'frl_1', assignmentId: 'pas_1', eventId: 'ev_1',
        amount: 5000, method: 'UPI', date: '2026-11-28', note: 'Booking token'
      }),
      models.partnerPayment({
        id: 'ppy_2', partnerId: 'vnd_1', assignmentId: 'pas_3', eventId: 'ev_4',
        amount: 18000, method: 'Bank Transfer', date: '2026-12-15', note: 'Full settlement'
      })
    ];

    return { partners, partnerAssignments, partnerPayments };
  }

  function buildBookingsForEvents(events) {
    const pkgByName = { Basic: 'pkg_basic', Standard: 'pkg_standard', Premium: 'pkg_premium' };
    const defaultFollowUp = { ev_1: 'Scheduled', ev_3: 'Overdue' };
    return events.map((e, i) => {
      const bookingId = e.bookingId || `bk_${i + 1}`;
      e.bookingId = bookingId;
      e.packageId = e.packageId || pkgByName[e.pkg] || 'pkg_standard';
      e.packageVersion = e.packageVersion || 1;
      return models.booking({
        id: bookingId,
        bookingCode: `BK-2026-${String(i + 1).padStart(3, '0')}`,
        customerId: e.customerId,
        enquiryId: e.enquiryId || '',
        quotationId: e.quotationId || '',
        packageId: e.packageId,
        packageVersion: e.packageVersion,
        packageName: e.pkg,
        eventId: e.id,
        status: 'Confirmed',
        followUpStatus: defaultFollowUp[e.id] || 'None',
        total: e.total
      });
    });
  }

  // ---------- Seed State ----------
  function createSeedState() {
    idCounters = { code_QT_2026: 1, code_BK_2026: 5 };

    const customers = [
      ['cust_arjun', 'Arjun Kumar', '98430 12345', 'arjun.k@gmail.com', 'Wedding', '2026-12-10', 'Scheduled', '2026-12-26'],
      ['cust_priya', 'Priya Ramesh', '97890 44210', 'priya.r@gmail.com', 'Engagement', '2026-12-05', 'Done', ''],
      ['cust_suresh', 'Suresh Babu', '98940 55671', 'suresh.b@yahoo.in', 'Reception', '2026-12-18', 'Overdue', '2026-12-23'],
      ['cust_divya', 'Divya Lakshmi', '96001 23987', 'divya.l@gmail.com', 'Pre-wedding', '2026-11-29', 'Done', ''],
      ['cust_karthik', 'Karthik Raja', '99427 66012', 'karthik.r@gmail.com', 'Wedding', '2027-01-14', 'Scheduled', '2026-12-29'],
      ['cust_meena', 'Meena Sundar', '94434 78120', 'meena.s@gmail.com', 'Engagement', '2026-12-22', 'Due Today', '2026-12-25']
    ].map(([id, name, phone, email, type, date, followUpStatus, followUpDate]) =>
      models.customer({ id, name, phone, email, type, date, followUpStatus, followUpDate })
    );

    const packages = seedPackages();
    const { enquiries, quotations } = seedEnquiriesAndQuotes();

    const events = [
      models.event({ id: 'ev_1', customerId: 'cust_arjun', packageId: 'pkg_premium', packageVersion: 1, name: 'Arjun & Kavya Wedding', location: 'Sri Vinayaga Mahal, Salem', pkg: 'Premium', total: 285000, dates: [{ id: 'dt_1a', date: '2026-12-10', type: 'Wedding', time: '06:30 – 14:30' }, { id: 'dt_1b', date: '2026-12-11', type: 'Reception', time: '18:00 – 22:30' }] }),
      models.event({ id: 'ev_2', customerId: 'cust_priya', packageId: 'pkg_standard', packageVersion: 1, name: 'Priya Engagement', location: 'Hotel Grand Estancia, Salem', pkg: 'Standard', total: 95000, dates: [{ id: 'dt_2a', date: '2026-12-05', type: 'Engagement', time: '10:00 – 15:00' }] }),
      models.event({ id: 'ev_3', customerId: 'cust_suresh', packageId: 'pkg_standard', packageVersion: 1, name: 'Suresh Reception', location: 'Kandhan Mahal, Attur', pkg: 'Standard', total: 120000, dates: [{ id: 'dt_3a', date: '2026-12-18', type: 'Reception', time: '17:30 – 22:30' }] }),
      models.event({ id: 'ev_4', customerId: 'cust_divya', packageId: 'pkg_basic', packageVersion: 1, name: 'Divya Pre-wedding', location: 'Yercaud Lake', pkg: 'Basic', total: 45000, dates: [{ id: 'dt_4a', date: '2026-11-29', type: 'Pre-wedding', time: '06:00 – 11:30' }] }),
      models.event({ id: 'ev_5', customerId: 'cust_karthik', packageId: 'pkg_premium', packageVersion: 1, name: 'Karthik Wedding', location: 'Sri Murugan Mahal, Namakkal', pkg: 'Premium', total: 310000, dates: [{ id: 'dt_5a', date: '2027-01-14', type: 'Wedding', time: '07:00 – 15:00' }, { id: 'dt_5b', date: '2027-01-15', type: 'Reception', time: '18:00 – 22:00' }] })
    ];

    const bookings = buildBookingsForEvents(events);

    const payments = [
      models.payment({ id: 'pay_1', eventId: 'ev_1', bookingId: 'bk_1', customerId: 'cust_arjun', amount: 100000, method: 'Bank Transfer', date: '2026-11-01', note: 'Booking advance' }),
      models.payment({ id: 'pay_2', eventId: 'ev_2', bookingId: 'bk_2', customerId: 'cust_priya', amount: 95000, method: 'UPI', date: '2026-11-12', note: 'Full payment' }),
      models.payment({ id: 'pay_3', eventId: 'ev_3', bookingId: 'bk_3', customerId: 'cust_suresh', amount: 30000, method: 'Cash', date: '2026-11-18', note: 'Token advance' }),
      models.payment({ id: 'pay_4', eventId: 'ev_4', bookingId: 'bk_4', customerId: 'cust_divya', amount: 45000, method: 'UPI', date: '2026-11-20', note: 'Full payment' }),
      models.payment({ id: 'pay_5', eventId: 'ev_5', bookingId: 'bk_5', customerId: 'cust_karthik', amount: 80000, method: 'Bank Transfer', date: '2026-11-22', note: 'Booking advance' })
    ];

    const staff = [
      ['stf_0', 'Vignesh M', 'Candid Photographer', 'Candid portraits'],
      ['stf_1', 'Ramesh S', 'Traditional Photographer', 'Rituals'],
      ['stf_2', 'Sathish K', 'Traditional Videographer', 'Ceremonies'],
      ['stf_3', 'Naveen R', 'Cinematographer', 'Cinematic films'],
      ['stf_4', 'Ajay P', 'Drone Operator', 'Aerial'],
      ['stf_5', 'Dinesh T', '360 Camera Operator', '360 booth'],
      ['stf_6', 'Harini V', 'Album Designer', 'Layouts'],
      ['stf_7', 'Gokul N', 'Video Editor', 'Highlights'],
      ['stf_8', 'Janani B', 'Graphic Designer', 'Invitations']
    ].map(([id, name, role, specialization]) =>
      models.staff({ id, name, role, specialization, status: 'Available' })
    );

    const eqRaw = 'Camera|Sony|A7 IV|4,Camera|Sony|A7S III|2,Camera|Canon|R6|2,Camera|Canon|R5|1,Lens|Sony|24-70mm f/2.8 GM|3,Lens|Sony|70-200mm f/2.8 GM|2,Lens|Sigma|50mm f/1.4 Art|3,Lens|Sony|85mm f/1.8|2,Lens|Canon|16-35mm f/4|2,Lighting|Godox|LED Panel SL60|6,Lighting|Aputure|LC 300d|2,Lighting|Godox|V1 Flash|4,Lighting|Godox|Softbox 120cm|3,Lighting|Neewer|Reflector 5-in-1|4,Lighting|Manfrotto|Light Stand|8,Accessories|Manfrotto|Tripod 055|5,Accessories|Benro|Monopod|3,Accessories|DJI|RS3 Gimbal|3,Accessories|SmallRig|Camera Cage|4,Accessories|Atomos|Ninja V Monitor|2,Accessories|Rode|Wireless GO II|3,Accessories|Zoom|H5 Recorder|2,Drone|DJI|Mavic 3 Pro|2,Drone|DJI|Intelligent Flight Battery|6,Drone|DJI|RC Pro Controller|2,Storage|SanDisk|Extreme Pro SD 128GB|20,Storage|Sony|CFexpress A 160GB|10,Storage|WD|My Passport 4TB|8,Storage|Samsung|T7 SSD 1TB|6,Other|Sony|NP-FZ100 Charger|6,Other|Anker|Power Bank 20000mAh|5,Other|Lowepro|Camera Bag|6,Other|Ugreen|USB-C Cable 2m|12,Other|Neewer|Diffuser Dome|4,Other|Lexar|Card Reader|6,Camera|Insta360|X3 (360)|2,Lens|Tamron|28-75mm f/2.8|2,Lens|Sony|35mm f/1.4 GM|2,Lighting|Godox|AD200 Pro|3,Lighting|Nanlite|Pavotube 15C|4,Accessories|Hollyland|Mars 400S|2,Accessories|Peak Design|Slide Strap|6,Storage|SanDisk|SD 64GB|15,Other|Sony|NP-FZ100 Battery|18,Other|Godox|Battery Pack|6,Other|Neewer|Gaffer Tape Kit|5,Accessories|Manfrotto|Slider 80cm|2,Accessories|Zhiyun|Crane 3S|1';
    const equipment = eqRaw.split(',').map((s, i) => {
      const [category, brand, model, q] = s.split('|');
      const qty = Number(q);
      return models.equipment({
        id: `eq_${i}`, category, brand, model, qty,
        available: Math.max(0, qty - (i % 4 === 0 ? 1 : 0)),
        condition: i % 11 === 0 ? 'Fair' : 'Good'
      });
    });

    const assignments = { 'ev_1|2026-12-10': ['stf_0', 'stf_1'], 'ev_3|2026-12-18': ['stf_3'] };
    const checklists = {};

    const albums = [
      models.album({ id: 'alb_1', eventId: 'ev_1', customerId: 'cust_arjun', designerId: 'stf_6', name: 'Wedding Album – Premium', deadline: '2027-01-20', pages: 60, status: 'In Progress' }),
      models.album({ id: 'alb_2', eventId: 'ev_2', customerId: 'cust_priya', designerId: 'stf_6', name: 'Engagement Album', deadline: '2026-12-28', pages: 30, status: 'Customer Review' }),
      models.album({ id: 'alb_3', eventId: 'ev_4', customerId: 'cust_divya', designerId: 'stf_6', name: 'Pre-wedding Album', deadline: '2026-12-15', pages: 24, status: 'Approved' }),
      models.album({ id: 'alb_4', eventId: 'ev_3', customerId: 'cust_suresh', designerId: 'stf_6', name: 'Reception Album', deadline: '2027-01-10', pages: 40, status: 'Revision Required' })
    ];

    const videos = [
      models.video({ id: 'vid_1', eventId: 'ev_1', customerId: 'cust_arjun', editorId: 'stf_7', name: 'Arjun Wedding', category: 'Cinematic Film', rawFootage: 'Received', editing: 'In Progress', exportStatus: 'Pending' }),
      models.video({ id: 'vid_2', eventId: 'ev_2', customerId: 'cust_priya', editorId: 'stf_7', name: 'Priya Engagement', category: 'Teaser', rawFootage: 'Received', editing: 'Review', exportStatus: 'Pending' }),
      models.video({ id: 'vid_3', eventId: 'ev_4', customerId: 'cust_divya', editorId: 'stf_7', name: 'Divya Pre-wedding', category: 'Instagram Reels', rawFootage: 'Received', editing: 'Done', exportStatus: 'Delivered' }),
      models.video({ id: 'vid_4', eventId: 'ev_3', customerId: 'cust_suresh', editorId: 'stf_7', name: 'Suresh Reception', category: 'Wedding Highlights', rawFootage: 'Awaiting', editing: 'Pending', exportStatus: 'Pending' })
    ];

    const designs = [
      models.design({ id: 'dsn_1', eventId: 'ev_3', customerId: 'cust_suresh', designerId: 'stf_8', project: 'Suresh Invitation', type: 'Wedding Invitation', progress: 80 }),
      models.design({ id: 'dsn_2', eventId: 'ev_1', customerId: 'cust_arjun', designerId: 'stf_8', project: 'Arjun Digital Invite', type: 'Digital Invitation', progress: 100 }),
      models.design({ id: 'dsn_3', eventId: 'ev_5', customerId: 'cust_karthik', designerId: 'stf_8', project: 'Karthik Poster', type: 'Wedding Poster', progress: 40 })
    ];

    const tasks = [
      ['Cull Arjun wedding photos', 'Todo', 'High', 'stf_6', 'ev_1'],
      ['Edit Priya engagement teaser', 'Progress', 'Medium', 'stf_7', 'ev_2'],
      ['Design Suresh invitation', 'Review', 'Medium', 'stf_8', 'ev_3'],
      ['Pack drone kit for Dec 10', 'Todo', 'High', 'stf_4', 'ev_1'],
      ['Deliver Divya pre-wedding gallery', 'Done', 'Low', 'stf_0', 'ev_4'],
      ['Album cover – Karthik', 'Progress', 'High', 'stf_6', 'ev_5']
    ].map(([title, status, priority, assigneeId, eventId], i) =>
      models.task({ id: `tsk_${i}`, title, status, priority, assigneeId, eventId })
    );

    const activities = [
      models.activity({ id: 'act_1', type: 'payment', entity: 'payment', entityId: 'pay_2', message: 'Priya Ramesh paid ₹95,000 in full', at: '2026-12-20T10:15:00.000Z' }),
      models.activity({ id: 'act_2', type: 'assign', entity: 'assignment', entityId: 'ev_1', message: 'Vignesh M assigned to Arjun & Kavya Wedding', at: '2026-12-21T14:30:00.000Z' }),
      models.activity({ id: 'act_3', type: 'quote', entity: 'quotation', entityId: 'qt_1', message: 'Quotation QT-2026-001 sent to Meena Sundar', at: '2026-12-22T09:45:00.000Z' })
    ];

    const { partners, partnerAssignments, partnerPayments } = seedPartnerData();
    const { invoices, expenses, photoAssets, photoSelections, photoWorkflows } = seedFinanceAndPhotos();
    idCounters.code_INV_2026 = 2;

    return {
      version: SCHEMA_VERSION,
      counters: { ...idCounters },
      customers, packages, enquiries, quotations, bookings, events, payments,
      invoices, expenses, photoAssets, photoSelections, photoWorkflows,
      staff, equipment, assignments, checklists, albums, videos, designs, tasks,
      partners, partnerAssignments, partnerPayments,
      communicationLogs: [],
      reminderStates: {},
      customReminders: [],
      activities, settings: models.settings()
    };
  }

  // ---------- Persistence Store (with v1/v2/v3 -> v4 Migration & Safe Error Recovery) ----------
  let state = null;
  let storageAvailable = true;
  let lastCorruptionRecovered = false;
  const listeners = new Set();

  function safeReadStorage() {
    let raw = null;
    try {
      raw = global.localStorage.getItem(STORAGE_KEY);
    } catch {
      storageAvailable = false;
      return null;
    }
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      // Corrupted JSON must NOT disable localStorage permanently
      lastCorruptionRecovered = true;
      return null;
    }
  }

  function safeWriteStorage(data) {
    if (!storageAvailable) return false;
    try {
      data.counters = { ...idCounters };
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  }

  function validateImportPayload(parsed) {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'Backup must be a JSON object.' };
    }
    if (!Array.isArray(parsed.customers) || !Array.isArray(parsed.events)) {
      return { ok: false, error: 'Invalid backup: missing customers or events arrays.' };
    }
    return { ok: true };
  }

  function hydrateState(saved) {
    syncCounters(saved.counters);
    const events = saved.events.map(models.event);
    const packages = Array.isArray(saved.packages) && saved.packages.length ? saved.packages.map(models.pkg) : seedPackages();
    const seeded = seedEnquiriesAndQuotes();
    const enquiries = Array.isArray(saved.enquiries) ? saved.enquiries.map(models.enquiry) : seeded.enquiries;
    const quotations = Array.isArray(saved.quotations) ? saved.quotations.map(models.quotation) : seeded.quotations;
    const bookings = Array.isArray(saved.bookings) && saved.bookings.length ? saved.bookings.map(models.booking) : buildBookingsForEvents(events);
    const seededPartners = seedPartnerData();
    const partners = Array.isArray(saved.partners) ? saved.partners.map(models.partner) : seededPartners.partners;
    const partnerAssignments = Array.isArray(saved.partnerAssignments) ? saved.partnerAssignments.map(models.partnerAssignment) : seededPartners.partnerAssignments;
    const partnerPayments = Array.isArray(saved.partnerPayments) ? saved.partnerPayments.map(models.partnerPayment) : seededPartners.partnerPayments;
    const seededFP = seedFinanceAndPhotos();
    const invoices = Array.isArray(saved.invoices) ? saved.invoices.map(models.invoice) : seededFP.invoices;
    const expenses = Array.isArray(saved.expenses) ? saved.expenses.map(models.expense) : seededFP.expenses;
    const photoAssets = Array.isArray(saved.photoAssets) ? saved.photoAssets.map(models.photoAsset) : seededFP.photoAssets;
    const photoSelections = Array.isArray(saved.photoSelections) ? saved.photoSelections.map(models.photoSelection) : seededFP.photoSelections;
    const photoWorkflows = Array.isArray(saved.photoWorkflows) ? saved.photoWorkflows.map(models.photoWorkflow) : seededFP.photoWorkflows;

    return {
      version: SCHEMA_VERSION,
      counters: { ...idCounters },
      customers: saved.customers.map(models.customer),
      packages, enquiries, quotations, bookings, events,
      payments: Array.isArray(saved.payments) ? saved.payments.map(models.payment) : [],
      invoices, expenses, photoAssets, photoSelections, photoWorkflows,
      staff: Array.isArray(saved.staff) ? saved.staff.map(models.staff) : [],
      equipment: Array.isArray(saved.equipment) ? saved.equipment.map(models.equipment) : [],
      assignments: saved.assignments && typeof saved.assignments === 'object' ? saved.assignments : {},
      checklists: saved.checklists && typeof saved.checklists === 'object' ? saved.checklists : {},
      albums: Array.isArray(saved.albums) ? saved.albums.map(models.album) : [],
      videos: Array.isArray(saved.videos) ? saved.videos.map(models.video) : [],
      designs: Array.isArray(saved.designs) ? saved.designs.map(models.design) : [],
      tasks: Array.isArray(saved.tasks) ? saved.tasks.map(models.task) : [],
      partners, partnerAssignments, partnerPayments,
      communicationLogs: Array.isArray(saved.communicationLogs) ? saved.communicationLogs.map(models.communicationLog) : [],
      reminderStates: saved.reminderStates && typeof saved.reminderStates === 'object' ? saved.reminderStates : {},
      customReminders: Array.isArray(saved.customReminders) ? saved.customReminders.map(models.customReminder) : [],
      activities: Array.isArray(saved.activities) ? saved.activities.map(models.activity) : [],
      settings: models.settings(saved.settings || {})
    };
  }

  function loadState() {
    const saved = safeReadStorage();
    if (saved && [1, 2, 3, SCHEMA_VERSION].includes(saved.version) && Array.isArray(saved.customers) && Array.isArray(saved.events)) {
      state = hydrateState(saved);
      if (saved.version !== SCHEMA_VERSION) safeWriteStorage(state);
    } else {
      state = createSeedState();
      if (lastCorruptionRecovered) {
        state.activities.unshift(models.activity({
          type: 'warning', entity: 'system', entityId: 'storage',
          message: 'Recovered from corrupted local storage data using default seed.'
        }));
      }
      safeWriteStorage(state);
    }
    return state;
  }

  function persist(reason = '') {
    safeWriteStorage(state);
    listeners.forEach(fn => {
      try { fn(state, reason); } catch { /* ignore */ }
    });
  }

  const store = {
    getState: () => state || loadState(),
    save: persist,
    reset() {
      state = createSeedState();
      lastCorruptionRecovered = false;
      safeWriteStorage(state);
      listeners.forEach(fn => fn(state, 'reset'));
      return state;
    },
    exportJSON() {
      return JSON.stringify({
        exportedAt: nowISO(),
        app: 'MVM Studio',
        ...state,
        counters: { ...idCounters }
      }, null, 2);
    },
    importJSON(rawString) {
      let parsed;
      try {
        parsed = JSON.parse(String(rawString ?? ''));
      } catch {
        return { ok: false, error: 'Invalid JSON syntax. Please select a valid MVM Studio backup file.' };
      }
      const check = validateImportPayload(parsed);
      if (!check.ok) return check;
      if (parsed.version && ![1, 2, 3, SCHEMA_VERSION].includes(parsed.version)) {
        return { ok: false, error: `Unsupported backup schema version: ${parsed.version}.` };
      }
      state = hydrateState({ ...parsed, version: parsed.version || SCHEMA_VERSION });
      logActivity('import', 'system', 'backup', `Imported backup (${state.customers.length} customers, ${state.events.length} events)`);
      safeWriteStorage(state);
      listeners.forEach(fn => fn(state, 'import'));
      return { ok: true, customers: state.customers.length, events: state.events.length };
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    storageKey: STORAGE_KEY,
    isPersistent: () => storageAvailable,
    recoveredFromCorruption: () => lastCorruptionRecovered
  };

  loadState();

  function logActivity(type, entity, entityId, message) {
    const entry = models.activity({ type, entity, entityId, message });
    state.activities.unshift(entry);
    if (state.activities.length > 250) state.activities.length = 250;
    return entry;
  }

  // ---------- Connected CRM & Studio Services ----------
  const services = {
    customers: {
      list: () => state.customers,
      get: id => state.customers.find(c => c.id === id) || null,
      create(data) {
        const c = models.customer(data);
        state.customers.unshift(c);
        logActivity('create', 'customer', c.id, `Added customer ${c.name}`);
        persist('customers:create');
        return c;
      },
      update(id, patch) {
        const c = services.customers.get(id);
        if (!c) return null;
        Object.assign(c, {
          name: patch.name !== undefined ? String(patch.name).trim() : c.name,
          phone: patch.phone !== undefined ? String(patch.phone).trim() : c.phone,
          email: patch.email !== undefined ? String(patch.email).trim() : c.email,
          type: patch.type !== undefined ? String(patch.type).trim() : c.type,
          date: patch.date !== undefined ? patch.date : c.date,
          followUpStatus: patch.followUpStatus !== undefined ? patch.followUpStatus : c.followUpStatus,
          followUpDate: patch.followUpDate !== undefined ? patch.followUpDate : c.followUpDate,
          followUpNote: patch.followUpNote !== undefined ? String(patch.followUpNote).trim() : c.followUpNote,
          notes: patch.notes !== undefined ? String(patch.notes).trim() : c.notes,
          updatedAt: nowISO()
        });
        logActivity('update', 'customer', c.id, `Updated customer ${c.name}`);
        persist('customers:update');
        return c;
      },
      linkedCount(id) {
        return {
          events: state.events.filter(e => e.customerId === id).length,
          bookings: state.bookings.filter(b => b.customerId === id).length,
          quotations: state.quotations.filter(q => q.customerId === id).length,
          payments: state.payments.filter(p => p.customerId === id).length
        };
      },
      remove(id, { force = false } = {}) {
        const idx = state.customers.findIndex(c => c.id === id);
        if (idx === -1) return { ok: false, error: 'Customer not found.' };
        const links = services.customers.linkedCount(id);
        if (!force && (links.events > 0 || links.bookings > 0 || links.payments > 0)) {
          return {
            ok: false,
            blocked: true,
            links,
            error: `Cannot delete customer with ${links.events} event(s) / ${links.payments} payment(s). Delete linked events first.`
          };
        }
        const [removed] = state.customers.splice(idx, 1);
        logActivity('delete', 'customer', id, `Deleted customer ${removed.name}`);
        persist('customers:remove');
        return { ok: true, removed };
      },
      paymentStatus(customerId) {
        const evs = state.events.filter(e => e.customerId === customerId);
        if (!evs.length) return 'Pending';
        const total = evs.reduce((s, e) => s + e.total, 0);
        const paid = evs.reduce((s, e) => s + services.events.totalPaid(e.id), 0);
        if (total > 0 && paid >= total) return 'Paid';
        if (paid > 0) return 'Advance';
        return 'Pending';
      },
      timeline(customerId) {
        return {
          enquiries: state.enquiries.filter(x => x.customerId === customerId),
          quotations: state.quotations.filter(x => x.customerId === customerId),
          bookings: state.bookings.filter(x => x.customerId === customerId),
          events: state.events.filter(x => x.customerId === customerId),
          payments: state.payments.filter(x => x.customerId === customerId)
        };
      }
    },

    packages: {
      list: () => state.packages,
      active: () => state.packages.filter(p => p.active),
      get: id => state.packages.find(p => p.id === id) || null,
      create(data) {
        const p = models.pkg(data);
        state.packages.push(p);
        logActivity('create', 'package', p.id, `Created package ${p.name} (v${p.version})`);
        persist('packages:create');
        return p;
      },
      update(id, patch) {
        const p = services.packages.get(id);
        if (!p) return null;
        // Preserve previous version snapshot permanently
        p.history.push({
          version: p.version,
          name: p.name,
          category: p.category,
          basePrice: p.basePrice,
          description: p.description,
          deliverables: [...p.deliverables],
          archivedAt: nowISO()
        });
        p.version += 1;
        if (patch.name !== undefined) p.name = String(patch.name).trim();
        if (patch.category !== undefined) p.category = String(patch.category).trim();
        if (patch.basePrice !== undefined) p.basePrice = Math.max(0, Number(patch.basePrice) || 0);
        if (patch.description !== undefined) p.description = String(patch.description).trim();
        if (patch.deliverables !== undefined) {
          p.deliverables = Array.isArray(patch.deliverables)
            ? patch.deliverables.map(x => String(x).trim()).filter(Boolean)
            : String(patch.deliverables).split(',').map(x => x.trim()).filter(Boolean);
        }
        p.updatedAt = nowISO();
        logActivity('update', 'package', p.id, `Updated package ${p.name} to v${p.version}`);
        persist('packages:update');
        return p;
      },
      toggleActive(id) {
        const p = services.packages.get(id);
        if (!p) return null;
        p.active = !p.active;
        p.updatedAt = nowISO();
        logActivity('status', 'package', p.id, `Package ${p.name} marked ${p.active ? 'Active' : 'Inactive'}`);
        persist('packages:toggle');
        return p;
      }
    },

    enquiries: {
      list: () => state.enquiries,
      get: id => state.enquiries.find(e => e.id === id) || null,
      create(data) {
        const enq = models.enquiry(data);
        state.enquiries.unshift(enq);
        logActivity('create', 'enquiry', enq.id, `New enquiry from ${enq.name} (${enq.eventType})`);
        persist('enquiries:create');
        return enq;
      },
      update(id, patch) {
        const enq = services.enquiries.get(id);
        if (!enq) return null;
        Object.assign(enq, patch, { updatedAt: nowISO() });
        logActivity('update', 'enquiry', enq.id, `Updated enquiry ${enq.name}`);
        persist('enquiries:update');
        return enq;
      },
      setStatus(id, status) {
        const enq = services.enquiries.get(id);
        if (!enq) return null;
        enq.status = status;
        enq.updatedAt = nowISO();
        logActivity('status', 'enquiry', enq.id, `Enquiry ${enq.name} marked ${status}`);
        persist('enquiries:status');
        return enq;
      },
      ensureCustomer(enquiryId) {
        const enq = services.enquiries.get(enquiryId);
        if (!enq) return null;
        if (enq.customerId) {
          const existing = services.customers.get(enq.customerId);
          if (existing) return existing;
        }
        const c = services.customers.create({
          name: enq.name,
          phone: enq.phone,
          email: enq.email,
          type: enq.eventType,
          date: enq.eventDate,
          notes: enq.notes
        });
        enq.customerId = c.id;
        enq.updatedAt = nowISO();
        persist('enquiries:linkCustomer');
        return c;
      },
      remove(id) {
        const idx = state.enquiries.findIndex(e => e.id === id);
        if (idx === -1) return false;
        const [removed] = state.enquiries.splice(idx, 1);
        logActivity('delete', 'enquiry', id, `Deleted enquiry ${removed.name}`);
        persist('enquiries:remove');
        return true;
      }
    },

    quotations: {
      list: () => state.quotations,
      get: id => state.quotations.find(q => q.id === id) || null,
      calcTotals: calcQuoteTotals,
      create(data) {
        const pkg = data.packageId ? services.packages.get(data.packageId) : null;
        const q = models.quotation({
          ...data,
          packageId: pkg ? pkg.id : (data.packageId || ''),
          packageVersion: pkg ? pkg.version : (data.packageVersion || 1),
          packageName: pkg ? pkg.name : (data.packageName || 'Custom')
        });
        state.quotations.unshift(q);
        if (q.enquiryId) {
          const enq = services.enquiries.get(q.enquiryId);
          if (enq && (enq.status === 'New' || enq.status === 'Contacted')) {
            enq.status = 'Quoted';
            enq.updatedAt = nowISO();
          }
        }
        logActivity('quote', 'quotation', q.id, `Created quotation ${q.quoteNumber} (${INR(q.total)})`);
        persist('quotations:create');
        return q;
      },
      revise(id, patch, note = 'Revised quotation') {
        const q = services.quotations.get(id);
        if (!q) return null;
        // Preserve previous revision permanently
        q.history.push({
          revision: q.revision,
          status: q.status,
          items: deepClone(q.items),
          discount: q.discount,
          taxPct: q.taxPct,
          total: q.total,
          packageId: q.packageId,
          packageVersion: q.packageVersion,
          note: q.notes,
          at: nowISO()
        });
        q.revision += 1;
        if (patch.items) {
          q.items = patch.items.map(it => ({
            id: it.id || nextId('qi'),
            label: String(it.label || 'Item').trim(),
            qty: Math.max(1, Number(it.qty) || 1),
            unitPrice: Math.max(0, Number(it.unitPrice) || 0)
          }));
        }
        if (patch.discount !== undefined) q.discount = Math.max(0, Number(patch.discount) || 0);
        if (patch.taxPct !== undefined) q.taxPct = Math.max(0, Number(patch.taxPct) || 0);
        if (patch.notes !== undefined) q.notes = String(patch.notes).trim();
        if (patch.validUntil !== undefined) q.validUntil = patch.validUntil;
        const totals = calcQuoteTotals(q.items, q.discount, q.taxPct);
        q.subtotal = totals.subtotal;
        q.discount = totals.discount;
        q.tax = totals.tax;
        q.total = totals.total;
        q.updatedAt = nowISO();
        logActivity('quote', 'quotation', q.id, `Revised ${q.quoteNumber} to Rev ${q.revision} (${INR(q.total)}) – ${note}`);
        persist('quotations:revise');
        return q;
      },
      setStatus(id, status) {
        const q = services.quotations.get(id);
        if (!q) return null;
        q.history.push({
          revision: q.revision,
          status: q.status,
          items: deepClone(q.items),
          discount: q.discount,
          taxPct: q.taxPct,
          total: q.total,
          packageId: q.packageId,
          packageVersion: q.packageVersion,
          note: `Status changed from ${q.status} to ${status}`,
          at: nowISO()
        });
        q.status = status;
        q.updatedAt = nowISO();
        logActivity('quote', 'quotation', q.id, `${q.quoteNumber} marked ${status}`);
        persist('quotations:status');
        return q;
      },
      convertToBooking(id, initialAdvance = 0) {
        const q = services.quotations.get(id);
        if (!q) return { ok: false, error: 'Quotation not found.' };
        if (q.status === 'Converted') return { ok: false, error: 'Quotation is already converted to a booking.' };

        let customerId = q.customerId;
        if (!customerId && q.enquiryId) {
          const c = services.enquiries.ensureCustomer(q.enquiryId);
          if (c) customerId = c.id;
        }
        if (!customerId) return { ok: false, error: 'Link a customer to this quotation first.' };
        q.customerId = customerId;

        const cust = services.customers.get(customerId);
        const evName = q.eventName || `${cust ? cust.name : 'Client'} ${q.eventType}`;
        const created = services.events.create({
          customerId,
          enquiryId: q.enquiryId,
          quotationId: q.id,
          packageId: q.packageId,
          packageVersion: q.packageVersion,
          name: evName,
          location: q.location || 'Salem',
          pkg: q.packageName || 'Standard',
          total: q.total,
          dates: [{ date: q.eventDate || todayISO(), type: q.eventType || 'Wedding' }],
          notes: q.notes
        }, initialAdvance);

        if (q.enquiryId) {
          const enq = services.enquiries.get(q.enquiryId);
          if (enq) { enq.status = 'Converted'; enq.customerId = customerId; enq.updatedAt = nowISO(); }
        }
        services.quotations.setStatus(q.id, 'Converted');
        logActivity('booking', 'booking', created.bookingId, `Converted ${q.quoteNumber} to booking`);
        persist('quotations:convert');
        return { ok: true, event: created, booking: services.bookings.get(created.bookingId) };
      },
      buildWhatsAppMessage(id) {
        const q = services.quotations.get(id);
        if (!q) return '';
        const c = services.customers.get(q.customerId);
        const enq = q.enquiryId ? services.enquiries.get(q.enquiryId) : null;
        const studio = services.settings.get();
        const clientName = c ? c.name : (enq ? enq.name : 'Client');
        const lines = [
          `*${studio.studioName} – Quotation ${q.quoteNumber} (Rev ${q.revision})*`,
          `Hello ${clientName},`,
          `Event: ${q.eventName || q.eventType} (${q.eventDate}${q.eventTime ? ', ' + q.eventTime : ''})`,
          `Venue: ${q.location || 'Salem'}`,
          `Package: ${q.packageName} (v${q.packageVersion})`,
          '',
          '*Breakdown:*',
          ...q.items.map(it => `• ${it.label} × ${it.qty}: ${INR(it.qty * it.unitPrice)}`),
          ...(q.discount ? [`Discount: -${INR(q.discount)}`] : []),
          ...(q.tax ? [`Tax (${q.taxPct}%): ${INR(q.tax)}`] : []),
          `*Total: ${INR(q.total)}*`,
          ...(q.validUntil ? [`Valid until: ${q.validUntil}`] : []),
          ...(q.notes ? [`Note: ${q.notes}`] : []),
          '',
          `Contact: ${studio.phone}`
        ];
        return lines.join('\n');
      },
      shareWhatsApp(id, { phone = '', message = '', markSent = true, method = 'wa.me' } = {}) {
        const q = services.quotations.get(id);
        if (!q) return { ok: false, error: 'Quotation not found.' };
        const c = services.customers.get(q.customerId);
        const enq = q.enquiryId ? services.enquiries.get(q.enquiryId) : null;
        const recipientName = c ? c.name : (enq ? enq.name : 'Client');
        const targetPhone = String(phone || (c && c.phone) || (enq && enq.phone) || '').trim();
        const text = String(message || services.quotations.buildWhatsAppMessage(id)).trim();
        const digits = targetPhone.replace(/\D/g, '');
        const waDigits = digits.length === 10 ? `91${digits}` : digits;
        const waUrl = `https://wa.me/${waDigits}?text=${encodeURIComponent(text)}`;

        if (!Array.isArray(q.whatsappShares)) q.whatsappShares = [];
        const entry = models.communicationLog({
          channel: 'WhatsApp',
          entity: 'quotation',
          entityId: q.id,
          recipientName,
          phone: targetPhone,
          summary: `${q.quoteNumber} (Rev ${q.revision}) · ${INR(q.total)}`,
          method
        });
        q.whatsappShares.unshift({
          id: entry.id,
          phone: targetPhone,
          method,
          messagePreview: text.slice(0, 140),
          sentAt: entry.sentAt
        });
        if (!Array.isArray(state.communicationLogs)) state.communicationLogs = [];
        state.communicationLogs.unshift(entry);
        if (state.communicationLogs.length > 200) state.communicationLogs.length = 200;

        if (state.settings && state.settings.whatsappCounterEnabled) {
          state.settings.whatsappShareCount = (Number(state.settings.whatsappShareCount) || 0) + 1;
        }
        if (markSent && q.status === 'Draft') {
          services.quotations.setStatus(q.id, 'Sent');
        }
        logActivity('whatsapp', 'quotation', q.id, `Shared ${q.quoteNumber} via WhatsApp to ${recipientName}${targetPhone ? ' (' + targetPhone + ')' : ''}`);
        persist('quotations:whatsapp');
        return { ok: true, entry, waUrl };
      }
    },

    bookings: {
      list: () => state.bookings,
      get: id => state.bookings.find(b => b.id === id) || null,
      byEvent: eventId => state.bookings.find(b => b.eventId === eventId) || null,
      setStatus(id, status) {
        const b = services.bookings.get(id);
        if (!b) return null;
        b.status = status;
        b.updatedAt = nowISO();
        logActivity('booking', 'booking', b.id, `Booking ${b.bookingCode} marked ${status}`);
        persist('bookings:status');
        return b;
      },
      updateFollowUp(id, { followUpStatus, followUpDate, followUpNote } = {}) {
        const b = services.bookings.get(id);
        if (!b) return null;
        if (followUpStatus !== undefined) b.followUpStatus = followUpStatus;
        if (followUpDate !== undefined) b.followUpDate = followUpDate;
        if (followUpNote !== undefined) b.followUpNote = String(followUpNote || '').trim();
        b.updatedAt = nowISO();
        logActivity('followup', 'booking', b.id, `Booking ${b.bookingCode} follow-up set to ${b.followUpStatus}`);
        persist('bookings:followUp');
        return b;
      }
    },

    events: {
      list: () => state.events,
      get: id => state.events.find(e => e.id === id) || null,
      customerName(ev) {
        const c = ev && services.customers.get(ev.customerId);
        return c ? c.name : 'Unknown Customer';
      },
      totalPaid(eventId) {
        return state.payments.filter(p => p.eventId === eventId).reduce((sum, p) => sum + p.amount, 0);
      },
      balance(eventId) {
        const ev = services.events.get(eventId);
        if (!ev) return 0;
        return Math.max(0, ev.total - services.events.totalPaid(eventId));
      },
      paymentStatus(eventId) {
        const ev = services.events.get(eventId);
        if (!ev) return 'Pending';
        const paid = services.events.totalPaid(eventId);
        if (ev.total > 0 && paid >= ev.total) return 'Paid';
        if (paid > 0) return 'Advance';
        return 'Pending';
      },
      create(data, initialAdvance = 0) {
        if (!data.customerId || !services.customers.get(data.customerId)) {
          return null;
        }
        const pkg = data.packageId ? services.packages.get(data.packageId) : null;
        const bookingId = data.bookingId || nextId('bk');
        const ev = models.event({
          ...data,
          bookingId,
          packageId: pkg ? pkg.id : (data.packageId || ''),
          packageVersion: data.packageVersion ? data.packageVersion : (pkg ? pkg.version : 1),
          pkg: data.pkg || (pkg ? pkg.name : 'Standard')
        });
        state.events.push(ev);

        const bk = models.booking({
          id: bookingId,
          customerId: ev.customerId,
          enquiryId: ev.enquiryId,
          quotationId: ev.quotationId,
          packageId: ev.packageId,
          packageVersion: ev.packageVersion,
          packageName: ev.pkg,
          eventId: ev.id,
          status: 'Confirmed',
          total: ev.total,
          notes: ev.notes
        });
        state.bookings.push(bk);

        const adv = Math.min(ev.total, Math.max(0, Number(initialAdvance) || 0));
        if (adv > 0) {
          state.payments.push(models.payment({
            eventId: ev.id,
            bookingId: bk.id,
            customerId: ev.customerId,
            amount: adv,
            method: 'Advance',
            date: todayISO(),
            note: 'Initial booking advance'
          }));
        }
        logActivity('create', 'event', ev.id, `Created booking ${bk.bookingCode} – ${ev.name}`);
        persist('events:create');
        return ev;
      },
      update(id, patch) {
        const ev = services.events.get(id);
        if (!ev) return null;
        Object.assign(ev, patch, { updatedAt: nowISO() });
        const bk = services.bookings.byEvent(id);
        if (bk && patch.total !== undefined) {
          bk.total = ev.total;
          bk.updatedAt = nowISO();
        }
        if (patch.total !== undefined) {
          services.invoices.byEvent(id).forEach(inv => services.invoices.syncStatus(inv.id));
        }
        logActivity('update', 'event', ev.id, `Updated event ${ev.name}`);
        persist('events:update');
        return ev;
      },
      addDate(id, date, type = 'Wedding', time = '09:00 – 21:00') {
        const ev = services.events.get(id);
        if (!ev) return null;
        ev.dates.push({ id: nextId('dt'), date, type, time: String(time || '09:00 – 21:00').trim() });
        ev.updatedAt = nowISO();
        logActivity('update', 'event', ev.id, `Added ${type} (${date}) to ${ev.name}`);
        persist('events:addDate');
        return ev;
      },
      remove(id) {
        const idx = state.events.findIndex(e => e.id === id);
        if (idx === -1) return false;
        const [removed] = state.events.splice(idx, 1);
        state.bookings = state.bookings.filter(b => b.eventId !== id);
        state.payments = state.payments.filter(p => p.eventId !== id);
        state.invoices.forEach(inv => {
          if (inv.eventId === id) { inv.status = 'Void'; inv.updatedAt = nowISO(); }
        });
        state.partnerAssignments.forEach(pa => {
          if (pa.eventId === id && pa.status !== 'Completed') { pa.status = 'Cancelled'; pa.updatedAt = nowISO(); }
        });
        state.expenses.forEach(ex => { if (ex.eventId === id) ex.eventId = ''; });
        state.tasks.forEach(t => { if (t.eventId === id) t.eventId = ''; });
        state.photoWorkflows = state.photoWorkflows.filter(w => w.eventId !== id);
        state.photoSelections = state.photoSelections.filter(s => s.eventId !== id);
        Object.keys(state.assignments).forEach(k => { if (k.startsWith(id + '|')) delete state.assignments[k]; });
        delete state.checklists[id];
        logActivity('delete', 'event', id, `Deleted event ${removed.name} (linked invoices voided, active partner assignments cancelled)`);
        persist('events:remove');
        return true;
      }
    },

    payments: {
      list: () => state.payments,
      byEvent: eventId => state.payments.filter(p => p.eventId === eventId),
      findDuplicate({ eventId, amount, method = 'UPI', date = todayISO(), reference = '' }) {
        const ref = String(reference || '').trim().toLowerCase();
        return state.payments.find(p => {
          if (ref && p.reference && p.reference.toLowerCase() === ref) return true;
          return p.eventId === eventId && Number(p.amount) === Number(amount) && p.method === method && p.date === date;
        }) || null;
      },
      create({ eventId, amount, method = 'UPI', date = todayISO(), reference = '', note = '', invoiceId = '' }, { allowDuplicate = false } = {}) {
        const ev = services.events.get(eventId);
        if (!ev) return null;
        const balance = services.events.balance(eventId);
        const applied = Math.min(balance, Math.max(0, Number(amount) || 0));
        if (applied <= 0) return null;

        if (!allowDuplicate) {
          const dup = services.payments.findDuplicate({ eventId, amount: applied, method, date, reference });
          if (dup) {
            const err = new Error(`Duplicate payment detected (matches ${dup.date} ${INR(dup.amount)} via ${dup.method}${dup.reference ? ' ref ' + dup.reference : ''}).`);
            err.code = 'DUPLICATE_PAYMENT';
            throw err;
          }
        }

        const linkedInv = invoiceId ? services.invoices.get(invoiceId) : services.invoices.byEvent(eventId)[0];
        const p = models.payment({
          eventId, bookingId: ev.bookingId, invoiceId: linkedInv ? linkedInv.id : '',
          customerId: ev.customerId, amount: applied, method, date, reference, note
        });
        state.payments.push(p);
        if (linkedInv) services.invoices.syncStatus(linkedInv.id);
        logActivity('payment', 'payment', p.id, `${services.events.customerName(ev)} paid ${INR(applied)} for ${ev.name}${reference ? ' (Ref: ' + reference + ')' : ''}`);
        persist('payments:create');
        return p;
      }
    },

    invoices: {
      list: () => state.invoices,
      get: id => state.invoices.find(i => i.id === id) || null,
      byEvent: eventId => state.invoices.filter(i => i.eventId === eventId),
      syncStatus(invoiceId) {
        const inv = services.invoices.get(invoiceId);
        if (!inv || inv.status === 'Void') return inv;
        const paid = services.events.totalPaid(inv.eventId);
        inv.status = paid >= inv.total && inv.total > 0 ? 'Paid' : paid > 0 ? 'Partially Paid' : 'Issued';
        inv.updatedAt = nowISO();
        return inv;
      },
      createForEvent(eventId, { dueDate = todayISO(), taxPct, discount, notes = '' } = {}) {
        const ev = services.events.get(eventId);
        if (!ev) return null;
        const qt = ev.quotationId ? services.quotations.get(ev.quotationId) : null;
        const inv = models.invoice({
          eventId: ev.id,
          bookingId: ev.bookingId,
          customerId: ev.customerId,
          items: qt && qt.items.length
            ? deepClone(qt.items).map(it => ({ ...it, id: nextId('ii') }))
            : [{ label: `${ev.pkg} Package – ${ev.name}`, qty: 1, unitPrice: ev.total }],
          discount: discount !== undefined ? discount : (qt ? qt.discount : 0),
          taxPct: taxPct !== undefined ? taxPct : (qt ? qt.taxPct : 0),
          dueDate,
          notes: notes || ev.notes
        });
        state.invoices.unshift(inv);
        services.invoices.syncStatus(inv.id);
        logActivity('invoice', 'invoice', inv.id, `Issued invoice ${inv.invoiceNumber} (${INR(inv.total)}) for ${ev.name}`);
        persist('invoices:create');
        return inv;
      }
    },

    expenses: {
      list: () => state.expenses,
      get: id => state.expenses.find(e => e.id === id) || null,
      byEvent: eventId => state.expenses.filter(e => e.eventId === eventId),
      create(data) {
        const exp = models.expense(data);
        state.expenses.unshift(exp);
        logActivity('expense', 'expense', exp.id, `Recorded expense ${exp.description} (${INR(exp.amount)})`);
        persist('expenses:create');
        return exp;
      },
      remove(id) {
        const idx = state.expenses.findIndex(e => e.id === id);
        if (idx === -1) return false;
        const [removed] = state.expenses.splice(idx, 1);
        logActivity('delete', 'expense', id, `Deleted expense ${removed.description}`);
        persist('expenses:remove');
        return true;
      }
    },

    finance: {
      summary() {
        const totalInvoiced = state.invoices.filter(i => i.status !== 'Void').reduce((s, i) => s + i.total, 0);
        const totalBooked = state.events.reduce((s, e) => s + e.total, 0);
        const totalReceived = state.payments.reduce((s, p) => s + p.amount, 0);
        const totalExpenses = state.expenses.reduce((s, e) => s + e.amount, 0);
        const totalPartnerPayouts = state.partnerPayments.reduce((s, p) => s + p.amount, 0);
        return {
          totalInvoiced,
          totalBooked,
          totalReceived,
          totalOutstanding: Math.max(0, totalBooked - totalReceived),
          totalExpenses,
          totalPartnerPayouts,
          netCashflow: totalReceived - totalExpenses - totalPartnerPayouts
        };
      }
    },

    photos: {
      assets: eventId => eventId ? state.photoAssets.filter(a => a.eventId === eventId) : state.photoAssets,
      getAsset: id => state.photoAssets.find(a => a.id === id) || null,
      registerAsset(data) {
        const evId = data.eventId || '';
        const candidateName = String(data.originalFilename || '').trim();
        const candidatePath = String(data.storagePath || (candidateName ? `/originals/${evId}/${candidateName}` : '')).trim();
        const dup = state.photoAssets.find(a =>
          a.eventId === evId &&
          ((candidateName && a.originalFilename.toLowerCase() === candidateName.toLowerCase()) ||
           (candidatePath && a.storagePath.toLowerCase() === candidatePath.toLowerCase()))
        );
        if (dup) {
          return { ok: false, duplicate: true, error: `Original "${dup.originalFilename}" already exists for this event. Originals cannot be overwritten.` };
        }
        const asset = models.photoAsset({ ...data, storagePath: candidatePath || undefined });
        state.photoAssets.unshift(asset);
        const wf = services.photos.ensureWorkflow(asset.eventId);
        if (wf && wf.stage === 'Ingested') wf.updatedAt = nowISO();
        logActivity('photo', 'photoAsset', asset.id, `Registered original ${asset.originalFilename} (${asset.format})`);
        persist('photos:register');
        return asset;
      },
      addAssetVersion(assetId, { stage = 'Edited', filename = '', storagePath = '', editorId = '', notes = '' }) {
        const a = services.photos.getAsset(assetId);
        if (!a) return { ok: false, error: 'Asset not found.' };
        // Never overwrite original v1 — enforce unique storage path & append-only versioning
        const nextVer = a.versions.length + 1;
        const safeName = String(filename || `${a.originalFilename.replace(/\.[^.]+$/, '')}_v${nextVer}.JPG`).trim();
        const safePath = String(storagePath || `/edits/${a.eventId}/${safeName}`).trim();
        if (safePath === a.storagePath || safeName === a.originalFilename) {
          return { ok: false, error: 'Cannot overwrite original file. Use a distinct version filename and path.' };
        }
        const ver = {
          version: nextVer,
          label: `${stage} v${nextVer}`,
          stage,
          filename: safeName,
          storagePath: safePath,
          editorId,
          notes: String(notes || '').trim(),
          createdAt: nowISO()
        };
        a.versions.push(ver);
        a.version = nextVer;
        a.updatedAt = nowISO();
        logActivity('photo', 'photoAsset', a.id, `Added ${stage} v${nextVer} (${safeName}) – original preserved`);
        persist('photos:version');
        return { ok: true, version: ver, asset: a };
      },
      selections: eventId => state.photoSelections.filter(s => s.eventId === eventId).sort((a, b) => b.version - a.version),
      createSelection(eventId, assetIds, note = '') {
        const ev = services.events.get(eventId);
        if (!ev) return null;
        const validIds = [...new Set(assetIds)].filter(aid => {
          const a = services.photos.getAsset(aid);
          return a && a.eventId === eventId;
        });
        if (!validIds.length) return null;
        const existing = services.photos.selections(eventId);
        const nextVer = existing.length ? existing[0].version + 1 : 1;
        const sel = models.photoSelection({
          eventId, customerId: ev.customerId, version: nextVer, assetIds: validIds, status: 'Submitted', note
        });
        state.photoSelections.unshift(sel);
        const wf = services.photos.ensureWorkflow(eventId);
        if (wf && wf.stage === 'Ingested') { wf.stage = 'Client Selection'; wf.updatedAt = nowISO(); }
        logActivity('photo', 'photoSelection', sel.id, `Saved client selection v${nextVer} (${sel.assetIds.length} photos)`);
        persist('photos:selection');
        return sel;
      },
      ensureWorkflow(eventId) {
        if (!eventId) return null;
        let wf = state.photoWorkflows.find(w => w.eventId === eventId);
        if (!wf) {
          const ev = services.events.get(eventId);
          wf = models.photoWorkflow({ eventId, customerId: ev ? ev.customerId : '' });
          state.photoWorkflows.push(wf);
        }
        return wf;
      },
      assignEditor(eventId, editorId) {
        const wf = services.photos.ensureWorkflow(eventId);
        if (!wf) return null;
        wf.editorId = editorId;
        if (wf.stage === 'Ingested' || wf.stage === 'Client Selection') wf.stage = 'Editing';
        wf.updatedAt = nowISO();
        logActivity('photo', 'photoWorkflow', wf.id, `Assigned editor to photo workflow`);
        persist('photos:editor');
        return wf;
      },
      setQC(eventId, qcStatus, qcNotes = '') {
        const wf = services.photos.ensureWorkflow(eventId);
        if (!wf) return null;
        wf.qcStatus = qcStatus;
        wf.qcNotes = String(qcNotes || '').trim();
        wf.stage = qcStatus === 'Approved' ? 'Approved' : 'QC Review';
        wf.updatedAt = nowISO();
        logActivity('photo', 'photoWorkflow', wf.id, `Photo QC marked ${qcStatus}`);
        persist('photos:qc');
        return wf;
      },
      deliverFinal(eventId, deliveryLink = '') {
        const wf = services.photos.ensureWorkflow(eventId);
        if (!wf) return { ok: false, error: 'Workflow not found.' };
        if (wf.qcStatus !== 'Approved') {
          return { ok: false, error: 'Quality approval is required before final delivery.' };
        }
        wf.deliveryLink = String(deliveryLink || '').trim() || `https://gallery.mvmstudio.in/${eventId}`;
        wf.stage = 'Delivered';
        wf.deliveredAt = nowISO();
        wf.updatedAt = nowISO();
        logActivity('photo', 'photoWorkflow', wf.id, `Final photo gallery delivered`);
        persist('photos:deliver');
        return { ok: true, workflow: wf };
      }
    },

    staff: {
      list: () => state.staff,
      get: id => state.staff.find(s => s.id === id) || null,
      available: () => state.staff.filter(s => s.status === 'Available'),
      create(data) {
        const s = models.staff(data);
        state.staff.push(s);
        logActivity('create', 'staff', s.id, `Added staff member ${s.name}`);
        persist('staff:create');
        return s;
      },
      toggleStatus(id) {
        const s = services.staff.get(id);
        if (!s) return null;
        s.status = s.status === 'Available' ? 'Inactive' : 'Available';
        s.updatedAt = nowISO();
        logActivity('status', 'staff', s.id, `${s.name} marked ${s.status}`);
        persist('staff:toggle');
        return s;
      }
    },

    assignments: {
      key: (eventId, date) => `${eventId}|${date}`,
      get: (eventId, date) => state.assignments[`${eventId}|${date}`] || [],
      conflicts(eventId, date, staffId) {
        const curKey = `${eventId}|${date}`;
        const hits = [];
        for (const [k, ids] of Object.entries(state.assignments)) {
          const [eid, d] = k.split('|');
          if (k !== curKey && d === date && Array.isArray(ids) && ids.includes(staffId)) {
            hits.push(services.events.get(eid));
          }
        }
        return hits.filter(Boolean);
      },
      assign(eventId, date, staffId) {
        const k = `${eventId}|${date}`;
        const list = state.assignments[k] || (state.assignments[k] = []);
        if (list.includes(staffId)) return { ok: false, reason: 'duplicate' };
        const stf = services.staff.get(staffId);
        const ev = services.events.get(eventId);
        if (!stf || !ev) return { ok: false, reason: 'missing' };
        const conflictEvs = services.assignments.conflicts(eventId, date, staffId);
        list.push(staffId);
        logActivity('assign', 'assignment', ev.id, `${stf.name} assigned to ${ev.name} (${date})`);
        persist('assignments:assign');
        return { ok: true, conflicts: conflictEvs };
      },
      remove(eventId, date, staffId) {
        const k = `${eventId}|${date}`;
        const list = state.assignments[k];
        if (!list) return false;
        const idx = list.indexOf(staffId);
        if (idx === -1) return false;
        list.splice(idx, 1);
        const stf = services.staff.get(staffId);
        const ev = services.events.get(eventId);
        if (stf && ev) logActivity('unassign', 'assignment', ev.id, `${stf.name} removed from ${ev.name} (${date})`);
        persist('assignments:remove');
        return true;
      },
      countByStaff() {
        const counts = {};
        for (const ids of Object.values(state.assignments)) {
          for (const sid of ids) counts[sid] = (counts[sid] || 0) + 1;
        }
        return counts;
      }
    },

    equipment: {
      list: () => state.equipment,
      get: id => state.equipment.find(e => e.id === id) || null,
      categories: () => ['All', ...new Set(state.equipment.map(x => x.category))],
      create(data) {
        const item = models.equipment(data);
        state.equipment.push(item);
        logActivity('create', 'equipment', item.id, `Added equipment ${item.model}`);
        persist('equipment:create');
        return item;
      },
      adjustQty(id, delta) {
        const item = services.equipment.get(id);
        if (!item) return null;
        item.qty = Math.max(0, item.qty + delta);
        item.available = delta > 0
          ? Math.min(item.qty, item.available + delta)
          : Math.min(item.qty, Math.max(0, item.available + delta));
        item.updatedAt = nowISO();
        logActivity('update', 'equipment', item.id, `${item.model} quantity updated to ${item.qty}`);
        persist('equipment:adjust');
        return item;
      }
    },

    checklists: {
      get: eventId => state.checklists[eventId] || (state.checklists[eventId] = []),
      add(eventId, equipmentId, qty = 1) {
        const list = services.checklists.get(eventId);
        if (list.some(r => r.equipmentId === equipmentId)) return { ok: false, reason: 'duplicate' };
        const eq = services.equipment.get(equipmentId);
        if (!eq) return { ok: false, reason: 'missing' };
        const item = models.checklistItem({ equipmentId, qty });
        list.push(item);
        const ev = services.events.get(eventId);
        logActivity('checklist', 'checklist', eventId, `Added ${eq.model} to ${ev ? ev.name : 'event'} checklist`);
        persist('checklists:add');
        return { ok: true, item };
      },
      update(eventId, itemId, patch) {
        const row = services.checklists.get(eventId).find(r => r.id === itemId);
        if (!row) return null;
        if (patch.qty !== undefined) row.qty = Math.max(1, Math.floor(Number(patch.qty) || 1));
        ['packed', 'returned', 'damaged'].forEach(f => { if (patch[f] !== undefined) row[f] = !!patch[f]; });
        persist('checklists:update');
        return row;
      },
      remove(eventId, itemId) {
        const list = services.checklists.get(eventId);
        const idx = list.findIndex(r => r.id === itemId);
        if (idx === -1) return false;
        list.splice(idx, 1);
        persist('checklists:remove');
        return true;
      }
    },

    albums: {
      list: () => state.albums,
      get: id => state.albums.find(a => a.id === id) || null,
      byEvent: eventId => state.albums.filter(a => a.eventId === eventId),
      updateStatus(id, status) {
        const a = services.albums.get(id);
        if (!a) return null;
        a.status = status;
        a.updatedAt = nowISO();
        logActivity('album', 'album', a.id, `${a.name} status set to ${status}`);
        persist('albums:status');
        return a;
      }
    },

    videos: {
      list: () => state.videos,
      get: id => state.videos.find(v => v.id === id) || null,
      byEvent: eventId => state.videos.filter(v => v.eventId === eventId),
      update(id, patch) {
        const v = services.videos.get(id);
        if (!v) return null;
        ['rawFootage', 'editing', 'exportStatus'].forEach(f => {
          if (patch[f] !== undefined) v[f] = String(patch[f]);
        });
        v.updatedAt = nowISO();
        logActivity('video', 'video', v.id, `${v.name} updated (${v.editing} / ${v.exportStatus})`);
        persist('videos:update');
        return v;
      }
    },

    designs: {
      list: () => state.designs,
      get: id => state.designs.find(d => d.id === id) || null
    },

    tasks: {
      list: () => state.tasks,
      get: id => state.tasks.find(t => t.id === id) || null,
      create(data) {
        const t = models.task(data);
        state.tasks.push(t);
        logActivity('create', 'task', t.id, `Created task "${t.title}"`);
        persist('tasks:create');
        return t;
      },
      move(id, status) {
        const t = services.tasks.get(id);
        if (!t || !['Todo', 'Progress', 'Review', 'Done'].includes(status)) return null;
        if (t.status === status) return t;
        t.status = status;
        t.updatedAt = nowISO();
        logActivity('move', 'task', t.id, `Task "${t.title}" moved to ${status}`);
        persist('tasks:move');
        return t;
      },
      remove(id) {
        const idx = state.tasks.findIndex(t => t.id === id);
        if (idx === -1) return false;
        const [removed] = state.tasks.splice(idx, 1);
        logActivity('delete', 'task', id, `Deleted task "${removed.title}"`);
        persist('tasks:remove');
        return true;
      }
    },

    activity: {
      list: (limit = 20) => state.activities.slice(0, limit),
      log: (type, entity, entityId, message) => {
        const entry = logActivity(type, entity, entityId, message);
        persist('activity:log');
        return entry;
      }
    },

    settings: {
      get: () => state.settings,
      update(patch) {
        Object.assign(state.settings, {
          studioName: patch.studioName !== undefined ? String(patch.studioName).trim() : state.settings.studioName,
          phone: patch.phone !== undefined ? String(patch.phone).trim() : state.settings.phone,
          email: patch.email !== undefined ? String(patch.email).trim() : state.settings.email,
          address: patch.address !== undefined ? String(patch.address).trim() : state.settings.address,
          gst: patch.gst !== undefined ? String(patch.gst).trim() : state.settings.gst,
          whatsappCounterEnabled: patch.whatsappCounterEnabled !== undefined ? !!patch.whatsappCounterEnabled : !!state.settings.whatsappCounterEnabled,
          whatsappShareCount: patch.whatsappShareCount !== undefined ? Math.max(0, Math.floor(Number(patch.whatsappShareCount) || 0)) : (Number(state.settings.whatsappShareCount) || 0),
          updatedAt: nowISO()
        });
        logActivity('settings', 'settings', 'studio', 'Updated studio settings');
        persist('settings:update');
        return state.settings;
      }
    },

    calendar: {
      checkClash(date, excludeEventId = '') {
        const target = String(date || '').trim();
        if (!target) return { hasClash: false, clashes: [], softLeads: [] };
        const clashes = [];
        for (const ev of state.events) {
          if (excludeEventId && ev.id === excludeEventId) continue;
          const bk = services.bookings.byEvent(ev.id);
          if (bk && bk.status === 'Cancelled') continue;
          const matchedDates = (ev.dates || []).filter(d => d.date === target);
          for (const md of matchedDates) {
            clashes.push({
              eventId: ev.id,
              bookingId: bk ? bk.id : '',
              bookingCode: bk ? bk.bookingCode : '',
              status: bk ? bk.status : 'Confirmed',
              eventName: ev.name,
              customerName: services.events.customerName(ev),
              location: ev.location || 'Salem',
              type: md.type || 'Wedding',
              date: md.date,
              time: md.time || '09:00 – 21:00'
            });
          }
        }
        const softLeads = [
          ...state.enquiries
            .filter(e => e.eventDate === target && e.status !== 'Converted' && e.status !== 'Lost')
            .map(e => ({ kind: 'Enquiry', id: e.id, label: `${e.name} (${e.eventType})`, time: e.eventTime || '09:00 – 18:00', status: e.status })),
          ...state.quotations
            .filter(q => q.eventDate === target && q.status !== 'Converted' && q.status !== 'Rejected' && q.status !== 'Expired')
            .map(q => ({ kind: 'Quotation', id: q.id, label: `${q.quoteNumber} · ${q.eventName || q.packageName}`, time: q.eventTime || '09:00 – 18:00', status: q.status }))
        ];
        return { hasClash: clashes.length > 0, clashes, softLeads };
      },
      suggestAlternateDates(date, count = 4, excludeEventId = '') {
        const base = /^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) ? new Date(date + 'T00:00:00') : new Date();
        const picks = [];
        const offsets = [1, 2, 3, -1, 4, 5, 6, 7, -2, 8, 9, 10, 14];
        for (const off of offsets) {
          if (picks.length >= count) break;
          const d = new Date(base);
          d.setDate(d.getDate() + off);
          const iso = d.toISOString().slice(0, 10);
          if (!services.calendar.checkClash(iso, excludeEventId).hasClash) {
            picks.push(iso);
          }
        }
        return picks;
      }
    },

    communication: {
      list: (limit = 50) => (state.communicationLogs || []).slice(0, limit),
      byEntity: entityId => (state.communicationLogs || []).filter(l => l.entityId === entityId)
    },

    reminders: {
      isDone: key => !!(state.reminderStates && state.reminderStates[key]),
      toggleDone(key) {
        if (!state.reminderStates) state.reminderStates = {};
        if (state.reminderStates[key]) delete state.reminderStates[key];
        else state.reminderStates[key] = nowISO();
        persist('reminders:toggle');
        return !!state.reminderStates[key];
      },
      addCustom(data) {
        if (!Array.isArray(state.customReminders)) state.customReminders = [];
        const r = models.customReminder(data);
        state.customReminders.unshift(r);
        logActivity('reminder', 'reminder', r.id, `Added reminder: ${r.title} (${r.module})`);
        persist('reminders:add');
        return r;
      },
      removeCustom(id) {
        if (!Array.isArray(state.customReminders)) return false;
        const idx = state.customReminders.findIndex(r => r.id === id);
        if (idx === -1) return false;
        state.customReminders.splice(idx, 1);
        persist('reminders:remove');
        return true;
      },
      list(moduleFilter = 'All') {
        const today = todayISO();
        const items = [];

        // 1. Enquiries
        for (const e of state.enquiries) {
          if (e.status === 'Converted' || e.status === 'Lost') continue;
          const fu = e.followUpStatus || 'Pending';
          if (fu === 'Done') continue;
          const isOverdue = fu === 'Overdue' || (e.followUpDate && e.followUpDate < today);
          const urgency = isOverdue ? 'Overdue' : (fu === 'Due Today' || e.followUpDate === today || fu === 'Alternate Date Requested') ? 'Due Today' : 'Action Needed';
          items.push({
            key: `enq:${e.id}`,
            module: 'Enquiries',
            targetId: e.id,
            title: `Follow up: ${e.name} (${e.eventType})`,
            detail: `${e.status} · Follow-up: ${fu}${e.followUpDate ? ' (' + e.followUpDate + ')' : ''} · Event ${e.eventDate}${e.followUpNote ? ' · ' + e.followUpNote : ''}`,
            dueDate: e.followUpDate || e.eventDate,
            urgency,
            actionLabel: 'Open Enquiry'
          });
        }

        // 2. Calendar (upcoming events & date clashes)
        const seenClashDates = new Set();
        for (const ev of state.events) {
          const bk = services.bookings.byEvent(ev.id);
          if (bk && bk.status === 'Cancelled') continue;
          for (const d of (ev.dates || [])) {
            const clash = services.calendar.checkClash(d.date, ev.id);
            if (clash.hasClash && !seenClashDates.has(d.date)) {
              seenClashDates.add(d.date);
              items.push({
                key: `cal-clash:${d.date}`,
                module: 'Calendar',
                targetId: ev.id,
                title: `Date clash on ${d.date}`,
                detail: `${ev.name} (${d.time || '09:00 – 21:00'}) overlaps ${clash.clashes.map(c => c.eventName).join(', ')}`,
                dueDate: d.date,
                urgency: 'Overdue',
                actionLabel: 'Open Calendar'
              });
            }
          }
          const primaryDate = (ev.dates[0] || {}).date || '';
          const diffDays = primaryDate ? Math.round((new Date(primaryDate + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86400000) : 999;
          if ((bk && bk.status === 'Tentative') || (diffDays >= 0 && diffDays <= 21) || (bk && (bk.followUpStatus === 'Due Today' || bk.followUpStatus === 'Overdue'))) {
            items.push({
              key: `cal:${ev.id}`,
              module: 'Calendar',
              targetId: ev.id,
              title: `${ev.name} (${(ev.dates[0] || {}).type || 'Event'})`,
              detail: `${primaryDate} (${(ev.dates[0] || {}).time || '09:00 – 21:00'}) · ${ev.location}${bk ? ' · ' + bk.status : ''}`,
              dueDate: primaryDate,
              urgency: (bk && bk.followUpStatus === 'Overdue') ? 'Overdue' : diffDays <= 3 ? 'Due Today' : 'Scheduled',
              actionLabel: 'Open Calendar'
            });
          }
        }

        // 3. Invoices
        for (const inv of state.invoices) {
          if (inv.status === 'Void' || inv.status === 'Paid') continue;
          const ev = services.events.get(inv.eventId);
          const bal = ev ? services.events.balance(ev.id) : inv.total;
          if (bal <= 0) continue;
          const c = services.customers.get(inv.customerId);
          const isOverdue = inv.dueDate && inv.dueDate < today;
          items.push({
            key: `inv:${inv.id}`,
            module: 'Invoices',
            targetId: inv.eventId,
            invoiceId: inv.id,
            title: `${inv.invoiceNumber} · ${c ? c.name : 'Client'} (${INR(bal)} due)`,
            detail: `${inv.status} · Due ${inv.dueDate || '—'}${ev ? ' · ' + ev.name : ''}`,
            dueDate: inv.dueDate || today,
            urgency: isOverdue ? 'Overdue' : 'Action Needed',
            actionLabel: 'Open Invoices'
          });
        }

        // 4. Photo / Editor stages
        for (const wf of state.photoWorkflows) {
          if (wf.stage === 'Delivered') continue;
          const ev = services.events.get(wf.eventId);
          const ed = wf.editorId ? (services.partners.get(wf.editorId) || services.staff.get(wf.editorId)) : null;
          items.push({
            key: `pho:${wf.eventId}`,
            module: 'Photo / Editor',
            targetId: wf.eventId,
            subTarget: 'photo',
            title: `Photo stage: ${ev ? ev.name : wf.eventId} (${wf.stage})`,
            detail: `QC: ${wf.qcStatus} · Editor: ${ed ? ed.name : 'Unassigned'}${wf.qcNotes ? ' · ' + wf.qcNotes : ''}`,
            dueDate: (ev && ev.dates[0] && ev.dates[0].date) || today,
            urgency: wf.qcStatus === 'Revision Required' ? 'Revision Required' : wf.stage === 'QC Review' ? 'Action Needed' : 'Scheduled',
            actionLabel: 'Open Photo Stage'
          });
        }
        for (const alb of state.albums) {
          if (alb.status === 'Revision Required' || alb.status === 'Customer Review') {
            items.push({
              key: `alb:${alb.id}`,
              module: 'Photo / Editor',
              targetId: alb.eventId,
              subTarget: 'album',
              title: `Album: ${alb.name} (${alb.status})`,
              detail: `Deadline: ${alb.deadline} · ${alb.pages} pages`,
              dueDate: alb.deadline,
              urgency: alb.status === 'Revision Required' ? 'Revision Required' : 'Action Needed',
              actionLabel: 'Open Albums'
            });
          }
        }
        for (const vid of state.videos) {
          if (vid.exportStatus !== 'Delivered') {
            items.push({
              key: `vid:${vid.id}`,
              module: 'Photo / Editor',
              targetId: vid.eventId,
              subTarget: 'video',
              title: `Video: ${vid.name} (${vid.editing} / ${vid.exportStatus})`,
              detail: `${vid.category} · Raw footage: ${vid.rawFootage}`,
              dueDate: today,
              urgency: vid.editing === 'Review' ? 'Action Needed' : 'Scheduled',
              actionLabel: 'Open Videos'
            });
          }
        }

        // Custom reminders
        for (const cr of (state.customReminders || [])) {
          items.push({
            key: `custrem:${cr.id}`,
            customId: cr.id,
            module: cr.module,
            targetId: cr.targetId || '',
            title: cr.title,
            detail: `${cr.detail ? cr.detail + ' · ' : ''}Due ${cr.dueDate}`,
            dueDate: cr.dueDate,
            urgency: cr.dueDate < today ? 'Overdue' : cr.dueDate === today ? 'Due Today' : 'Scheduled',
            actionLabel: `Open ${cr.module}`
          });
        }

        const rank = { Overdue: 0, 'Revision Required': 0, 'Due Today': 1, 'Action Needed': 2, Scheduled: 3 };
        const enriched = items.map(it => ({
          ...it,
          done: services.reminders.isDone(it.key)
        })).sort((a, b) => {
          if (a.done !== b.done) return a.done ? 1 : -1;
          const ra = rank[a.urgency] ?? 4;
          const rb = rank[b.urgency] ?? 4;
          if (ra !== rb) return ra - rb;
          return String(a.dueDate || '').localeCompare(String(b.dueDate || ''));
        });

        return moduleFilter && moduleFilter !== 'All'
          ? enriched.filter(x => x.module === moduleFilter)
          : enriched;
      },
      counts() {
        const all = services.reminders.list('All');
        const active = all.filter(x => !x.done);
        const byModule = { Enquiries: 0, Calendar: 0, Invoices: 0, 'Photo / Editor': 0 };
        for (const x of active) {
          if (byModule[x.module] !== undefined) byModule[x.module] += 1;
        }
        return { totalActive: active.length, totalAll: all.length, byModule };
      }
    },

    partners: {
      list: kind => kind ? state.partners.filter(p => p.kind === kind) : state.partners,
      get: id => state.partners.find(p => p.id === id) || null,
      create(data) {
        const p = models.partner(data);
        state.partners.push(p);
        logActivity('create', 'partner', p.id, `Added ${p.kind.toLowerCase()} ${p.name}`);
        persist('partners:create');
        return p;
      },
      update(id, patch) {
        const p = services.partners.get(id);
        if (!p) return null;
        Object.assign(p, {
          name: patch.name !== undefined ? String(patch.name).trim() : p.name,
          specialty: patch.specialty !== undefined ? String(patch.specialty).trim() : p.specialty,
          phone: patch.phone !== undefined ? String(patch.phone).trim() : p.phone,
          email: patch.email !== undefined ? String(patch.email).trim() : p.email,
          city: patch.city !== undefined ? String(patch.city).trim() : p.city,
          defaultRate: patch.defaultRate !== undefined ? Math.max(0, Number(patch.defaultRate) || 0) : p.defaultRate,
          rateUnit: patch.rateUnit !== undefined ? String(patch.rateUnit).trim() : p.rateUnit,
          status: patch.status !== undefined ? patch.status : p.status,
          notes: patch.notes !== undefined ? String(patch.notes).trim() : p.notes,
          updatedAt: nowISO()
        });
        logActivity('update', 'partner', p.id, `Updated ${p.kind.toLowerCase()} ${p.name}`);
        persist('partners:update');
        return p;
      },
      toggleStatus(id) {
        const p = services.partners.get(id);
        if (!p) return null;
        p.status = p.status === 'Inactive' ? 'Available' : 'Inactive';
        p.updatedAt = nowISO();
        logActivity('status', 'partner', p.id, `${p.name} marked ${p.status}`);
        persist('partners:toggle');
        return p;
      },
      addBlackout(partnerId, startDate, endDate, reason = 'Unavailable') {
        const p = services.partners.get(partnerId);
        if (!p) return { ok: false, error: 'Partner not found.' };
        const end = endDate && endDate >= startDate ? endDate : startDate;
        const blk = { id: nextId('blk'), startDate, endDate: end, reason: String(reason || 'Unavailable').trim() };
        p.blackoutDates.push(blk);
        p.updatedAt = nowISO();
        const overlapAssignments = state.partnerAssignments.filter(a =>
          a.partnerId === partnerId && a.status !== 'Cancelled' && rangesOverlap(startDate, end, a.date, a.endDate)
        );
        logActivity('availability', 'partner', p.id, `Added blackout (${startDate}${end !== startDate ? ' to ' + end : ''}) for ${p.name}`);
        persist('partners:blackout');
        return { ok: true, blackout: blk, overlappingAssignments: overlapAssignments };
      },
      removeBlackout(partnerId, blackoutId) {
        const p = services.partners.get(partnerId);
        if (!p) return false;
        const idx = p.blackoutDates.findIndex(b => b.id === blackoutId);
        if (idx === -1) return false;
        p.blackoutDates.splice(idx, 1);
        p.updatedAt = nowISO();
        persist('partners:blackoutRemove');
        return true;
      },
      checkAvailability(partnerId, startDate, endDate = startDate, excludeAssignmentId = '') {
        const p = services.partners.get(partnerId);
        if (!p) return { available: false, reasons: [{ type: 'missing', message: 'Partner not found.' }] };
        const end = endDate && endDate >= startDate ? endDate : startDate;
        const reasons = [];
        if (p.status === 'Inactive') {
          reasons.push({ type: 'inactive', message: `${p.name} is currently Inactive.` });
        }
        for (const b of p.blackoutDates) {
          if (rangesOverlap(startDate, end, b.startDate, b.endDate)) {
            reasons.push({
              type: 'blackout',
              refId: b.id,
              message: `Unavailable (${b.reason}) from ${b.startDate}${b.endDate !== b.startDate ? ' to ' + b.endDate : ''}.`
            });
          }
        }
        for (const a of state.partnerAssignments) {
          if (a.partnerId === partnerId && a.id !== excludeAssignmentId && a.status !== 'Cancelled') {
            if (rangesOverlap(startDate, end, a.date, a.endDate)) {
              const ev = services.events.get(a.eventId);
              reasons.push({
                type: 'assignment',
                refId: a.id,
                message: `Already assigned to "${ev ? ev.name : 'an event'}" (${a.date}${a.endDate !== a.date ? ' to ' + a.endDate : ''}).`
              });
            }
          }
        }
        return { available: reasons.length === 0, reasons };
      },
      assignments: partnerId => state.partnerAssignments.filter(a => a.partnerId === partnerId),
      assignmentsByEvent: eventId => state.partnerAssignments.filter(a => a.eventId === eventId),
      getAssignment: id => state.partnerAssignments.find(a => a.id === id) || null,
      assign(data, { allowOverride = false } = {}) {
        const p = services.partners.get(data.partnerId);
        const ev = services.events.get(data.eventId);
        if (!p || !ev) return { ok: false, error: 'Partner or event not found.', reasons: [] };
        const start = data.date || ev.dates[0].date || todayISO();
        const end = data.endDate && data.endDate >= start ? data.endDate : start;
        const check = services.partners.checkAvailability(p.id, start, end);
        if (!check.available && !allowOverride) {
          return { ok: false, conflict: true, reasons: check.reasons, error: check.reasons.map(r => r.message).join(' ') };
        }
        const a = models.partnerAssignment({
          partnerId: p.id,
          partnerKind: p.kind,
          eventId: ev.id,
          date: start,
          endDate: end,
          role: data.role || p.specialty,
          agreedRate: data.agreedRate !== undefined ? Number(data.agreedRate) : p.defaultRate,
          deliverables: data.deliverables || '',
          notes: data.notes || ''
        });
        state.partnerAssignments.unshift(a);
        logActivity('assign', 'partner', p.id, `Assigned ${p.name} (${p.kind}) to ${ev.name} at ${INR(a.agreedRate)}${!check.available ? ' [override]' : ''}`);
        persist('partners:assign');
        return { ok: true, assignment: a, overriddenConflicts: check.available ? [] : check.reasons };
      },
      setAssignmentStatus(assignmentId, status) {
        const a = services.partners.getAssignment(assignmentId);
        if (!a) return null;
        a.status = status;
        if (status === 'Completed') a.completedAt = nowISO();
        a.updatedAt = nowISO();
        const p = services.partners.get(a.partnerId);
        const ev = services.events.get(a.eventId);
        logActivity('status', 'partner', a.partnerId, `${p ? p.name : 'Partner'} work on ${ev ? ev.name : 'event'} marked ${status}`);
        persist('partners:assignmentStatus');
        return a;
      },
      assignmentPaid(assignmentId) {
        return state.partnerPayments
          .filter(py => py.assignmentId === assignmentId)
          .reduce((sum, py) => sum + py.amount, 0);
      },
      assignmentBalance(assignmentId) {
        const a = services.partners.getAssignment(assignmentId);
        if (!a) return 0;
        return Math.max(0, a.agreedRate - services.partners.assignmentPaid(assignmentId));
      },
      payments: partnerId => state.partnerPayments.filter(py => py.partnerId === partnerId),
      recordPayment({ assignmentId, amount, method = 'UPI', date = todayISO(), note = '' }, { allowDuplicate = false } = {}) {
        const a = services.partners.getAssignment(assignmentId);
        if (!a) return { ok: false, error: 'Assignment not found.' };
        const bal = services.partners.assignmentBalance(assignmentId);
        const reqAmt = Math.max(0, Number(amount) || 0);
        if (reqAmt <= 0) return { ok: false, error: 'Payment amount must be greater than 0.' };
        if (bal <= 0) return { ok: false, error: 'This assignment is already settled.' };
        const applied = Math.min(bal, reqAmt);
        if (!allowDuplicate) {
          const dup = state.partnerPayments.find(py =>
            py.assignmentId === assignmentId && Number(py.amount) === Number(applied) && py.method === method && py.date === date
          );
          if (dup) {
            return { ok: false, duplicate: true, error: `Duplicate payout detected (${date} ${INR(applied)} via ${method}).` };
          }
        }
        const pay = models.partnerPayment({
          partnerId: a.partnerId,
          assignmentId: a.id,
          eventId: a.eventId,
          amount: applied,
          method,
          date,
          note
        });
        state.partnerPayments.unshift(pay);
        const p = services.partners.get(a.partnerId);
        logActivity('payment', 'partner', a.partnerId, `Paid ${INR(applied)} to ${p ? p.name : 'partner'} (${method})`);
        persist('partners:payment');
        return { ok: true, payment: pay };
      },
      totals(partnerId) {
        const assigns = state.partnerAssignments.filter(a => a.partnerId === partnerId && a.status !== 'Cancelled');
        const agreed = assigns.reduce((s, a) => s + a.agreedRate, 0);
        const paid = assigns.reduce((s, a) => s + services.partners.assignmentPaid(a.id), 0);
        return { agreed, paid, balance: Math.max(0, agreed - paid), count: assigns.length };
      }
    }
  };

  // ---------- Modal Handling ----------
  let lastFocused = null;
  let activeEscape = null;

  function closeModal() {
    const el = $('#modal');
    if (!el || el.hidden) return;
    el.hidden = true;
    el.innerHTML = '';
    if (activeEscape) {
      document.removeEventListener('keydown', activeEscape);
      activeEscape = null;
    }
    if (lastFocused && typeof lastFocused.focus === 'function') {
      try { lastFocused.focus(); } catch { /* ignore */ }
      lastFocused = null;
    }
  }

  function openModal(title, bodyHtml, okLabel, onConfirm) {
    const el = $('#modal');
    if (!el) return;
    lastFocused = document.activeElement;
    el.hidden = false;
    el.innerHTML = `
      <div class="mb" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
        <h3 id="modalTitle">${esc(title)}</h3>
        ${bodyHtml}
        <div id="merr" class="form-err" role="alert" hidden></div>
        <p style="text-align:right;margin-top:16px">
          <button type="button" class="btn" id="mcancel">Cancel</button>
          ${okLabel ? ` <button type="button" class="btn gold" id="mok">${esc(okLabel)}</button>` : ''}
        </p>
      </div>`;

    const showErr = errs => {
      const box = $('#merr');
      if (!box) return;
      const list = Array.isArray(errs) ? errs.filter(Boolean) : [errs].filter(Boolean);
      box.hidden = !list.length;
      box.innerHTML = list.map(esc).join('<br>');
    };

    $('#mcancel').onclick = closeModal;
    el.onclick = ev => { if (ev.target === el) closeModal(); };
    if (activeEscape) document.removeEventListener('keydown', activeEscape);
    activeEscape = ev => { if (ev.key === 'Escape') closeModal(); };
    document.addEventListener('keydown', activeEscape);

    if (okLabel && onConfirm) {
      $('#mok').onclick = () => {
        showErr([]);
        if (onConfirm({ close: closeModal, showError: showErr }) === false) return;
        closeModal();
      };
    }
    const firstInput = el.querySelector('input,select,textarea,button');
    if (firstInput) firstInput.focus();
  }

  function confirmModal(title, message, okLabel, onConfirm) {
    openModal(title, `<p>${esc(message)}</p>`, okLabel || 'Confirm', () => onConfirm());
  }

  // ---------- Hash Navigation ----------
  let navIndex = 0;
  let onNavigate = null;

  function indexFromHash() {
    const slug = (global.location.hash || '').replace(/^#\/?/, '').trim().toLowerCase();
    if (!slug) return 0;
    const idx = NAV_SLUGS.indexOf(slug);
    return idx >= 0 ? idx : 0;
  }

  function setHash(idx) {
    const slug = NAV_SLUGS[idx] || NAV_SLUGS[0];
    if (global.location.hash !== '#' + slug) global.history.replaceState(null, '', '#' + slug);
  }

  const nav = {
    items: NAV_ITEMS,
    slugs: NAV_SLUGS,
    groups: NAV_GROUPS,
    current: () => navIndex,
    indexOf: name => NAV_ITEMS.indexOf(name),
    init(cb) {
      onNavigate = cb;
      navIndex = indexFromHash();
      global.addEventListener('hashchange', () => {
        const next = indexFromHash();
        if (next !== navIndex) {
          navIndex = next;
          if (onNavigate) onNavigate(navIndex);
        }
      });
      return navIndex;
    },
    go(idx, { push = true } = {}) {
      const clamped = Math.max(0, Math.min(NAV_ITEMS.length - 1, Number(idx) || 0));
      navIndex = clamped;
      const slug = NAV_SLUGS[clamped];
      if (push && global.location.hash !== '#' + slug) global.location.hash = slug;
      else setHash(clamped);
      if (onNavigate) onNavigate(clamped);
    },
    resetIndex(idx = 0) { navIndex = idx; setHash(idx); }
  };

  // ---------- Backend API Client & Explicit Runtime Mode (Phase 7) ----------
  const runtimeState = {
    mode: (global.location && global.location.protocol === 'file:') ? 'demo' : 'demo',
    backendAvailable: false,
    dbConnected: false,
    initialized: true,
    admin: null,
    loading: false,
    lastError: '',
    onSessionExpired: null,
    onChange: null
  };

  async function apiRequest(path, { method = 'GET', body = undefined } = {}) {
    if (typeof global.fetch !== 'function') {
      const e = new Error('Fetch API is not available in this environment.');
      e.code = 'NETWORK_UNAVAILABLE';
      throw e;
    }
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let res;
    try {
      res = await global.fetch(path, {
        method,
        credentials: 'include',
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
    } catch (netErr) {
      const e = new Error(`Network failure: ${netErr.message}`);
      e.code = 'NETWORK_ERROR';
      throw e;
    }
    let json = null;
    try { json = await res.json(); } catch { json = null; }
    if (res.status === 401) {
      runtimeState.admin = null;
      if (runtimeState.onSessionExpired) runtimeState.onSessionExpired();
      const e = new Error((json && json.error && json.error.message) || 'Session expired. Please sign in again.');
      e.code = 'UNAUTHORIZED';
      e.status = 401;
      throw e;
    }
    if (!res.ok || (json && json.ok === false)) {
      const e = new Error((json && json.error && json.error.message) || `Server error (${res.status})`);
      e.code = (json && json.error && json.error.code) || 'SERVER_ERROR';
      e.status = res.status;
      throw e;
    }
    return json;
  }

  const fromPaise = p => Math.round(Number(p) || 0) / 100;

  async function syncFromServer() {
    runtimeState.loading = true;
    if (runtimeState.onChange) runtimeState.onChange();
    try {
      const [clients, enquiries, packages, quotations, bookings, events, freelancers, editors, vendors, invoices, payments, expenses, photos, reports] = await Promise.all([
        apiRequest('/api/clients?limit=100'),
        apiRequest('/api/enquiries?limit=100'),
        apiRequest('/api/packages?limit=100'),
        apiRequest('/api/quotations?limit=100'),
        apiRequest('/api/bookings?limit=100'),
        apiRequest('/api/events?limit=100'),
        apiRequest('/api/freelancers?limit=100'),
        apiRequest('/api/editors?limit=100'),
        apiRequest('/api/vendors?limit=100'),
        apiRequest('/api/invoices?limit=100'),
        apiRequest('/api/payments?limit=100'),
        apiRequest('/api/expenses?limit=100'),
        apiRequest('/api/photos?limit=100'),
        apiRequest('/api/reports/summary')
      ]);

      // Populate in-memory projection ONLY (never overwrite localStorage mvm_studio_state_v1)
      state.customers = (clients.data || []).map(c => ({
        id: c.id, name: c.name, phone: c.phone, email: c.email || '',
        type: c.event_type || 'Wedding', date: c.booking_date ? String(c.booking_date).slice(0, 10) : todayISO(),
        notes: c.notes || '', createdAt: c.created_at, updatedAt: c.updated_at
      }));
      state.enquiries = (enquiries.data || []).map(e => ({
        id: e.id, customerId: e.client_id || '', name: e.name, phone: e.phone, email: e.email || '',
        eventType: e.event_type, eventDate: String(e.event_date).slice(0, 10), location: e.location,
        source: e.source, budget: fromPaise(e.budget_paise), status: e.status, notes: e.notes || ''
      }));
      state.packages = (packages.data || []).map(p => {
        const vers = Array.isArray(p.versions) ? p.versions : [];
        const latest = vers[0] || {};
        return {
          id: p.id, name: p.name, category: p.category,
          basePrice: fromPaise(latest.base_price_paise || 0),
          description: latest.description || '',
          deliverables: Array.isArray(latest.items) ? latest.items.map(i => i.label) : [],
          version: p.current_version || 1, active: p.is_active !== false,
          history: vers.slice(1).map(v => ({
            version: v.version_number, name: v.name, basePrice: fromPaise(v.base_price_paise),
            deliverables: Array.isArray(v.items) ? v.items.map(i => i.label) : [], archivedAt: v.created_at
          }))
        };
      });
      state.quotations = (quotations.data || []).map(q => ({
        id: q.id, quoteNumber: q.quote_number, enquiryId: q.enquiry_id || '', customerId: q.client_id || '',
        packageId: q.package_id || '', packageVersion: q.package_version_number || 1, packageName: q.package_name || '',
        eventName: q.event_name, eventType: q.event_type, eventDate: String(q.event_date).slice(0, 10),
        location: q.location,
        items: (q.items || []).map(i => ({ id: i.id, label: i.label, qty: i.qty, unitPrice: fromPaise(i.unit_price_paise) })),
        discount: fromPaise(q.discount_paise), taxPct: Number(q.tax_pct || 0),
        subtotal: fromPaise(q.subtotal_paise), tax: fromPaise(q.tax_paise), total: fromPaise(q.total_paise),
        status: q.status, validUntil: q.valid_until ? String(q.valid_until).slice(0, 10) : '',
        notes: q.notes || '', revision: q.current_revision || 1,
        history: (q.history || []).map(h => ({
          revision: h.revision_number, status: h.status, total: fromPaise(h.total_paise), note: h.note, at: h.created_at
        }))
      }));
      state.bookings = (bookings.data || []).map(b => ({
        id: b.id, bookingCode: b.booking_code, customerId: b.client_id, enquiryId: b.enquiry_id || '',
        quotationId: b.quotation_id || '', packageId: b.package_id || '', packageVersion: b.package_version_number || 1,
        packageName: b.package_name, eventId: '', status: b.status, total: fromPaise(b.total_paise)
      }));
      state.events = (events.data || []).map(ev => {
        const bk = state.bookings.find(b => b.id === ev.booking_id);
        if (bk) bk.eventId = ev.id;
        return {
          id: ev.id, customerId: ev.client_id, bookingId: ev.booking_id || '', quotationId: ev.quotation_id || '',
          packageId: ev.package_id || '', packageVersion: ev.package_version_number || 1,
          name: ev.name, location: ev.location, pkg: ev.package_name, total: fromPaise(ev.total_paise),
          dates: Array.isArray(ev.dates) && ev.dates.length ? ev.dates : [{ date: String(ev.event_date).slice(0, 10), type: 'Wedding' }],
          notes: ev.notes || ''
        };
      });
      state.invoices = (invoices.data || []).map(inv => ({
        id: inv.id, invoiceNumber: inv.invoice_number, eventId: inv.event_id, bookingId: inv.booking_id || '',
        customerId: inv.client_id,
        items: (inv.items || []).map(i => ({ id: i.id, label: i.label, qty: i.qty, unitPrice: fromPaise(i.unit_price_paise) })),
        discount: fromPaise(inv.discount_paise), taxPct: Number(inv.tax_pct || 0),
        subtotal: fromPaise(inv.subtotal_paise), tax: fromPaise(inv.tax_paise), total: fromPaise(inv.total_paise),
        status: inv.status, dueDate: String(inv.due_date).slice(0, 10), notes: inv.notes || ''
      }));
      state.payments = (payments.data || []).map(p => ({
        id: p.id, eventId: p.event_id, bookingId: p.booking_id || '', invoiceId: p.invoice_id || '',
        customerId: p.client_id, amount: fromPaise(p.amount_paise), method: p.method,
        date: String(p.payment_date).slice(0, 10), reference: p.transaction_ref || '', note: p.note || ''
      }));
      state.expenses = (expenses.data || []).map(ex => ({
        id: ex.id, category: ex.category, eventId: ex.event_id || '', vendorId: ex.vendor_id || '',
        description: ex.description, amount: fromPaise(ex.amount_paise), method: ex.method,
        date: String(ex.expense_date).slice(0, 10), reference: ex.reference || '', notes: ex.notes || ''
      }));
      state.partners = [
        ...(freelancers.data || []).map(x => ({
          ...x, kind: 'Freelancer', defaultRate: fromPaise(x.default_rate_paise), rateUnit: x.rate_unit,
          blackoutDates: (x.availability || []).map(b => ({
            id: b.id, startDate: String(b.start_date).slice(0, 10), endDate: String(b.end_date).slice(0, 10), reason: b.reason || 'Unavailable'
          }))
        })),
        ...(editors.data || []).map(x => ({ ...x, kind: 'Editor', defaultRate: fromPaise(x.default_rate_paise), rateUnit: x.rate_unit, blackoutDates: [] })),
        ...(vendors.data || []).map(x => ({ ...x, kind: 'Vendor', defaultRate: fromPaise(x.default_rate_paise), rateUnit: x.rate_unit, blackoutDates: [] }))
      ];
      state.partnerAssignments = (freelancers.data || []).flatMap(x =>
        (x.assignments || []).map(a => ({
          id: a.id, partnerId: a.freelancer_id || x.id, partnerKind: 'Freelancer', eventId: a.event_id,
          date: String(a.start_date).slice(0, 10), endDate: String(a.end_date).slice(0, 10),
          role: a.role || '', agreedRate: fromPaise(a.agreed_rate_paise), status: a.status,
          deliverables: a.deliverables || '', completedAt: a.completed_at || ''
        }))
      );
      state.photoAssets = (photos.data || []).map(a => ({
        id: a.id, eventId: a.event_id, customerId: a.client_id, originalFilename: a.original_filename,
        format: a.format, fileSizeMB: Number(a.file_size_mb || 0), resolution: a.resolution,
        camera: a.camera, lens: a.lens, storagePath: a.storage_path, checksum: a.checksum,
        lockedOriginal: true, version: a.current_version || 1, versions: a.versions || []
      }));
      if (reports && reports.data && Array.isArray(reports.data.recentActivity)) {
        state.activities = reports.data.recentActivity.map(a => ({
          id: a.id, type: a.action_type, entity: a.entity_type, entityId: a.entity_id, message: a.message, at: a.created_at
        }));
      }
      if (!Array.isArray(state.communicationLogs)) state.communicationLogs = [];
      if (!state.reminderStates || typeof state.reminderStates !== 'object') state.reminderStates = {};
      if (!Array.isArray(state.customReminders)) state.customReminders = [];
      runtimeState.lastError = '';
    } finally {
      runtimeState.loading = false;
      if (runtimeState.onChange) runtimeState.onChange();
    }
  }

  async function detectBackend() {
    if (typeof global.fetch !== 'function' || (global.location && global.location.protocol === 'file:')) {
      runtimeState.mode = 'demo';
      return runtimeState;
    }
    try {
      const hRes = await global.fetch('/api/health', { credentials: 'include' });
      const hJson = await hRes.json().catch(() => null);
      runtimeState.backendAvailable = true;
      runtimeState.dbConnected = !!(hRes.ok && hJson && hJson.ok);
      if (runtimeState.dbConnected) {
        runtimeState.mode = 'api';
        const sRes = await apiRequest('/api/auth/setup-status');
        runtimeState.initialized = !!(sRes.data && sRes.data.initialized);
        if (runtimeState.initialized) {
          try {
            const me = await apiRequest('/api/auth/me');
            runtimeState.admin = me.data && me.data.admin;
            await syncFromServer();
          } catch {
            runtimeState.admin = null;
          }
        }
      }
    } catch {
      runtimeState.backendAvailable = false;
      runtimeState.dbConnected = false;
    }
    if (runtimeState.onChange) runtimeState.onChange();
    return runtimeState;
  }

  const runtime = {
    state: runtimeState,
    isApiMode: () => runtimeState.mode === 'api',
    setMode(m) {
      runtimeState.mode = m === 'api' ? 'api' : 'demo';
      if (m === 'demo') loadState();
      if (runtimeState.onChange) runtimeState.onChange();
    },
    detectBackend,
    syncFromServer
  };

  global.MVM = {
    version: SCHEMA_VERSION,
    id: nextId,
    code: nextCode,
    validate,
    models,
    store,
    services,
    api: { request: apiRequest },
    runtime,
    nav,
    modal: { open: openModal, close: closeModal, confirm: confirmModal },
    ui: { $, esc, INR, ini, todayISO, fmtTime, toast, pill }
  };
})(window);
