import View from './View.js';

class AdminView extends View {
  _parentElement =  document.querySelector('#pending-operators');
  _reportParent = document.querySelector('#admin-report-panel');

  _generateMarkup() {
    if (!this._data.length) {
      return '<div class="empty-state"><strong>No pending registrations</strong></div>';
    }

    const rows = this._data.map(user => `
      <tr>
        <td><strong>${this._escape(user.username)}</strong></td>
        <td>${this._escape(user.role)}</td>
        <td>
          <button class="btn btn-primary btn-small" type="button" data-approve="${this._escape(user.id)}">Approve</button>
          <button class="btn btn-danger btn-small" type="button" data-reject="${this._escape(user.id)}">Reject</button>
        </td>
      </tr>`).join('');

    return `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Username</th><th>Account type</th><th>Action</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  _escape(value) {
    return String(value).replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
    })[character]);
  }

  _renderTransactions(records, accountLabel) {
    if (!records.length) {
      return `<div class="empty-state"><strong>No ${accountLabel} transactions</strong></div>`;
    }

    const rows = records.map(item => `
      <tr>
        <td>${this._escape(item.accountUsername)}</td>
        <td><strong>${this._escape(item.passengerName)}</strong><br><span class="muted">${this._escape(item.passengerType)}</span></td>
        <td>${item.passengerCount}</td>
        <td>₱${Number(item.farePerPassenger).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 3 })}</td>
        <td><strong>₱${Number(item.totalFare).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></td>
        <td>${item.origin && item.destination
          ? `${this._escape(item.origin)} → ${this._escape(item.destination)}`
          : '-'}</td>
        <td>${this._escape(item.date)}</td>
        <td>${this._escape(item.location)}</td>
      </tr>`).join('');

    return `
      <div class="table-wrap">
        <table class="admin-report-table">
          <thead>
            <tr>
              <th>${accountLabel}</th><th>Passenger</th><th>Count</th>
              <th>Fare each</th><th>Total</th><th>Route</th><th>Date</th><th>Location</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  renderReport(report) {
    this._reportParent.querySelector('.report-error')?.remove();
    const records = [
      ...report.puvOperatorTransactions,
      ...report.commuterTransactions
    ];
    const totalCollectionsCents = records.reduce(
      (total, item) => total + Math.round(Number(item.totalFare) * 100),
      0
    );
    const totalPassengers = records.reduce(
      (total, item) => total + Number(item.passengerCount),
      0
    );
    this._reportParent.querySelector('#admin-total-collections').textContent =
      `₱${(totalCollectionsCents / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    this._reportParent.querySelector('#admin-total-transactions').textContent =
      records.length.toLocaleString('en-PH');
    this._reportParent.querySelector('#admin-total-passengers').textContent =
      totalPassengers.toLocaleString('en-PH');

    const operatorSection = this._renderTransactions(
      report.puvOperatorTransactions,
      'Operator'
    );
    const commuterSection = this._renderTransactions(
      report.commuterTransactions,
      'Commuter'
    );
    this._reportParent.querySelector('#operator-transactions').innerHTML = operatorSection;
    this._reportParent.querySelector('#commuter-transactions').innerHTML = commuterSection;
  }

  addHandlerApprove(handler) {
    this._parentElement.addEventListener('click', event => {
      const button = event.target.closest('[data-approve]');
      if (button) handler(button.dataset.approve);
    });
  }

  addHandlerReject(handler) {
    this._parentElement.addEventListener('click', event => {
      const button = event.target.closest('[data-reject]');
      if (button) handler(button.dataset.reject);
    });
  }

  showError(message) {
    const error = document.createElement('p');
    error.className = 'message error';
    error.textContent = message;
    this._parentElement.replaceChildren(error);
  }

  showReportError(message) {
    let error = this._reportParent.querySelector('.report-error');
    if (!error) {
      error = document.createElement('p');
      error.className = 'message error report-error';
      this._reportParent.querySelector('.panel-content').prepend(error);
    }
    error.textContent = message;
  }
}

export default new AdminView();
