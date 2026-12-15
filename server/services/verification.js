// Verification Service  ·  provides IVerification  ·  requires INotify  ·  port IAccount
// FR-11 Manage Cook Verification (owner: Youssef Islam Elsayeh)
// Level 2 managers (PM2 2.5): Application manager, Review manager, Cook status manager.
const store = require('../db/store');
const notify = require('./notification');
const { fail } = require('../http');

// ---- Documents (PM2 Figure 12): Document is abstract, a new kind of document is a new subclass ----
class Document {
  constructor({ name, data }) { this.name = String(name || ''); this.data = data || ''; }
  fileType() { return (this.name.split('.').pop() || '').toLowerCase(); }
  isValid() { return this.name.length > 0 && ['pdf', 'jpg', 'jpeg', 'png'].includes(this.fileType()); }
}
class IdCard extends Document { get type() { return 'IdCard'; } }
class HealthCertificate extends Document { get type() { return 'HealthCertificate'; } }
const DOC_TYPES = { IdCard, HealthCertificate };

// ---- Application manager ----
class ApplicationManager {
  // FR-11.1 Submit Documents
  submit(cookId, docs) {
    const list = (docs || []).map(d => DOC_TYPES[d.type] ? new DOC_TYPES[d.type](d) : null);
    if (list.some(d => !d)) fail(400, 'Unknown document type.');
    for (const T of Object.keys(DOC_TYPES)) {
      const d = list.find(x => x.type === T);
      if (!d) fail(400, `Attach your ${T === 'IdCard' ? 'national ID card' : 'health certificate'}.`);
      if (!d.isValid()) fail(400, `${d.name || T}: only PDF, JPG or PNG files are accepted.`);
    }
    const open = store.findOne('applications', a => a.cookId === cookId && a.status === 'pending');
    if (open) fail(409, 'You already have an application waiting for review.');
    if (cookStatus.isApproved(cookId)) fail(409, 'You are already verified.');
    const docsData = list.map(d => ({ type: d.type, name: d.name }));
    return store.insert('applications', { cookId, docs: docsData, status: 'pending', reason: '' }, 'app').rec;
  }
  getApplication(appId) { return store.get('applications', appId); }
  // FR-11.2 View Applications
  getPending() { return store.find('applications', a => a.status === 'pending'); }
  setStatus(appId, status, reason) { return store.update('applications', appId, { status, reason: reason || '', decidedAt: store.now() }).rec; }
  getByCook(cookId) {
    return store.find('applications', a => a.cookId === cookId).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }
}

// ---- Cook status manager ----
class CookStatusManager {
  // FR-11.5 Block Unapproved Cooks: the Catalog Service asks this before showing or publishing a meal
  isApproved(cookId) { return store.find('applications', a => a.cookId === cookId && a.status === 'approved').length > 0; }
  // FR-11.6 Show Verified Badge
  hasBadge(cookId) { return this.isApproved(cookId); }
  getStatus(cookId) {
    if (this.isApproved(cookId)) return 'approved';
    const last = applications.getByCook(cookId)[0];
    return last ? last.status : 'none';
  }
}

// ---- Review manager (the admin's decision) ----
class ReviewManager {
  getPendingApplications() {
    return applications.getPending().map(a => ({ ...a, cook: (store.get('users', a.cookId) || {}).name }));
  }
  // FR-11.3 Approve Cook  ·  FR-11.4 Reject Cook (with a reason)
  review(appId, decision, reason, adminId) {
    const app = applications.getApplication(appId) || fail(404, 'Application not found');
    if (app.status !== 'pending') fail(409, 'This application was already reviewed.');
    if (decision === 'approve') {
      applications.setStatus(appId, 'approved');
      notify.notify(app.cookId, 'general', 'Your kitchen is verified! You can now publish meals and you carry the verified badge.');
    } else if (decision === 'reject') {
      if (!reason || String(reason).trim().length < 3) fail(400, 'Write the reason for the rejection.');
      applications.setStatus(appId, 'rejected', reason);
      notify.notify(app.cookId, 'general', `Your verification was rejected: ${reason}`);
    } else fail(400, 'Decision must be approve or reject.');
    store.insert('decisions', { kind: 'cook-application', refId: appId, decision, comment: reason || '', by: adminId, at: store.now() }, 'dec');
    return applications.getApplication(appId);
  }
}

const applications = new ApplicationManager();
const cookStatus = new CookStatusManager();
const reviews = new ReviewManager();

// IVerification
module.exports = { applications, cookStatus, reviews, isApproved: id => cookStatus.isApproved(id), hasBadge: id => cookStatus.hasBadge(id) };
