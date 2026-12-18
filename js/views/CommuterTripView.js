import View from './View.js';

class CommuterTripView extends View {
  _parentElement = document.querySelector('#commuter-trip-requests');
  _form = document.querySelector('#commuter-request-form');
  _message = this._form.querySelector('[data-request-message]');

  renderLocations(locations) {
    const options = locations.map(location =>
      `<option value="${this._escape(location.name)}">${this._escape(location.name)}</option>`
    ).join('');
    this._form.elements.from.innerHTML = `<option value="">Choose origin</option>${options}`;
    this._form.elements.to.innerHTML = `<option value="">Choose destination</option>${options}`;
  }

  _generateMarkup() {
    if (!this._data.length) {
      return '<div class="empty-state"><strong>No trip requests yet</strong></div>';
    }

    return this._data.map(request => {
      const stateLabel = request.status === 'Completed'
        ? 'Fare receipt ready'
        : request.status === 'Claimed'
          ? 'A PUV Operator is calculating your fare'
          : 'Waiting for a PUV Operator';
      const receipt = request.status === 'Completed' ? this._renderReceipt(request) : '';
      return `
        <article class="trip-request-card">
          <div class="trip-request-heading">
            <div>
              <span class="trip-status ${request.status.toLowerCase()}">${stateLabel}</span>
              <h3>${this._escape(request.origin)} <span aria-hidden="true">→</span> ${this._escape(request.destination)}</h3>
            </div>
            <span class="muted">Submitted ${this._escape(request.createdAt)}</span>
          </div>
          ${request.status === 'Claimed'
            ? `<p class="trip-request-note">Claimed by ${this._escape(request.operatorUsername)}. Refresh to check for your receipt.</p>`
            : ''}
          ${receipt}
        </article>`;
    }).join('');
  }

  _renderReceipt(request) {
    const receipt = request.receipt;
    return `
      <div class="fare-receipt">
        <h4>Fare receipt</h4>
        <p>Calculated by ${this._escape(request.operatorUsername)} on ${this._escape(receipt.date)}. Estimated fare for Mati City service.</p>
        <dl class="receipt-breakdown">
          <div><dt>Trip route</dt><dd>${this._escape(request.origin)} → ${this._escape(request.destination)}</dd></div>
          <div><dt>Estimated road distance</dt><dd>${Number(receipt.distanceKm).toFixed(2)} km</dd></div>
          <div><dt>Fare tier</dt><dd>${this._escape(receipt.tierName)} (₱${Number(receipt.fuelPrice).toFixed(2)}/L)</dd></div>
          <div><dt>Base fare (first 0–3 km)</dt><dd>₱${Number(receipt.baseFare).toFixed(2)}</dd></div>
          <div><dt>Added distance × rate</dt><dd>${Number(receipt.addedDistanceKm).toFixed(2)} km × ₱${Number(receipt.ratePerKm).toFixed(2)} = ₱${Number(receipt.addedDistanceCharge).toFixed(2)}</dd></div>
          <div><dt>Passengers</dt><dd>${receipt.passengerCount}</dd></div>
          <div><dt>Total fare</dt><dd><strong>₱${Number(receipt.totalFare).toFixed(2)}</strong></dd></div>
          <div><dt>Average share per passenger</dt><dd>₱${Number(receipt.farePerPassenger).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 3 })}</dd></div>
        </dl>
        <p class="receipt-formula">Calculation: base fare + (estimated distance over 3 km × tier rate). This is an estimate; confirm the route and fare with your operator.</p>
      </div>`;
  }

  _escape(value) {
    return String(value).replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
    })[character]);
  }

  addHandlerSubmit(handler) {
    this._form.addEventListener('submit', event => {
      event.preventDefault();
      handler(Object.fromEntries(new FormData(this._form).entries()));
    });
  }

  addHandlerRefresh(handler) {
    document.querySelector('[data-refresh-commuter-requests]').addEventListener('click', handler);
  }

  showMessage(message, type = 'error') {
    this._message.textContent = message;
    this._message.className = `message ${type}`;
  }

  showError(message) {
    const error = document.createElement('p');
    error.className = 'message error';
    error.textContent = message;
    this._parentElement.replaceChildren(error);
  }
}

export default new CommuterTripView();
