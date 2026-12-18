import View from './View.js';

class OperatorTripRequestView extends View {
  _parentElement = document.querySelector('#operator-trip-requests');

  _generateMarkup() {
    if (!this._data.length) {
      return '<div class="empty-state"><strong>No open trip requests</strong></div>';
    }

    return this._data.map(request => `
      <article class="trip-request-card">
        <div class="trip-request-heading">
          <div>
            <span class="trip-status ${request.status.toLowerCase()}">${request.status === 'Open' ? 'Open request' : 'Claimed by you'}</span>
            <h3>${this._escape(request.origin)} <span aria-hidden="true">→</span> ${this._escape(request.destination)}</h3>
          </div>
          <span class="muted">Commuter ${this._escape(request.commuterUsername)} · ${this._escape(request.createdAt)}</span>
        </div>
        ${request.status === 'Open'
          ? `<button class="btn btn-primary btn-small" type="button" data-claim="${this._escape(request.id)}">Claim request</button>`
          : `<button class="btn btn-secondary btn-small" type="button" data-continue="${this._escape(request.id)}">Calculate this fare</button>`}
      </article>`).join('');
  }

  _escape(value) {
    return String(value).replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
    })[character]);
  }

  addHandlerClaim(handler) {
    this._parentElement.addEventListener('click', event => {
      const button = event.target.closest('[data-claim]');
      if (button) handler(button.dataset.claim);
    });
  }

  addHandlerContinue(handler) {
    this._parentElement.addEventListener('click', event => {
      const button = event.target.closest('[data-continue]');
      if (button) handler(button.dataset.continue);
    });
  }

  addHandlerRefresh(handler) {
    document.querySelector('[data-refresh-operator-requests]').addEventListener('click', handler);
  }

  showError(message) {
    const error = document.createElement('p');
    error.className = 'message error';
    error.textContent = message;
    this._parentElement.replaceChildren(error);
  }
}

export default new OperatorTripRequestView();
