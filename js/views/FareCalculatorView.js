import View from './View.js';
import { MATI_LOCATIONS } from '../matiLocations.js';
export { MATI_LOCATIONS } from '../matiLocations.js';

const escapeHTML = value => String(value).replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
})[c]);

class FareCalculatorView extends View {
  _parentElement = document.querySelector('#fare-calculator');
  _activeRequest = null;

  _generateMarkup() {
    const options = MATI_LOCATIONS.map(location =>
      `<option value="${escapeHTML(location.name)}">${escapeHTML(location.name)}</option>`
    ).join('');

    return `
      <form class="calculator-form" novalidate>
        <div class="request-context" data-request-context hidden></div>
        <div class="route-grid">
          <div class="field">
            <label for="route-from">Point A — Origin</label>
            <select id="route-from" name="from" required>${options}</select>
          </div>
          <div class="field">
            <label for="route-to">Point B — Destination</label>
            <select id="route-to" name="to" required>${options}</select>
          </div>
        </div>
        <div class="form-grid" style="margin-top:13px">
          <div class="field">
            <label for="route-passengers">Number of passengers</label>
            <input id="route-passengers" name="passengerCount" type="number" min="1" step="1" value="1" required>
          </div>
          <div class="field">
            <label for="fuel-price">Gasoline price (₱/liter)</label>
            <input id="fuel-price" name="fuelPrice" type="number" min="50" max="200" step="0.01" value="85.20" required>
          </div>
          <div class="field">
            <label for="road-factor">Estimated road-distance adjustment</label>
            <input id="road-factor" name="roadFactor" type="number" min="1" max="2" step="0.05" value="1.30" required>
          </div>
        </div>
        <div class="form-actions"><button class="btn btn-primary" type="submit" data-calculate disabled>Calculate fare for request</button></div>
        <p class="message" data-message aria-live="polite"></p>
        <div class="result-box"><span>Total route fare for all passengers</span><strong data-result>₱0.00</strong></div>
        <div class="route-breakdown" data-breakdown>
          <span>Claim a commuter trip request to calculate its fare.</span>
        </div>
      </form>
      <p class="fuel-note">The gasoline price selects a fare tier; the fare is not calculated from fuel consumption. Route distance is an estimate based on location coordinates and the adjustment above.</p>
    `;
  }

  setRequest(request) {
    this._activeRequest = request;
    const form = this._parentElement.querySelector('.calculator-form');
    const context = form.querySelector('[data-request-context]');
    const calculateButton = form.querySelector('[data-calculate]');
    calculateButton.disabled = !request;
    context.hidden = !request;
    form.querySelector('[data-result]').textContent = '₱0.00';
    form.querySelector('[data-breakdown]').innerHTML = request
      ? '<span>Review the request route and calculate the fare.</span>'
      : '<span>Claim a commuter trip request to calculate its fare.</span>';
    this._showMessage('', '');

    if (request) {
      form.elements.from.value = request.origin;
      form.elements.to.value = request.destination;
      context.textContent = `Calculating ${request.origin} to ${request.destination} for commuter ${request.commuterUsername}.`;
    }
  }

  addHandlerCalculate(handler) {
    this._parentElement.addEventListener('submit', event => {
      if (!event.target.matches('.calculator-form')) return;
      event.preventDefault();
      handler(Object.fromEntries(new FormData(event.target).entries()));
    });
    this._parentElement.addEventListener('input', event => {
      if (!event.target.closest('.calculator-form')) return;
      const completionButton = this._parentElement.querySelector('[data-complete-request]');
      if (completionButton) {
        completionButton.remove();
        this._showMessage('Fare inputs changed. Calculate again before sending the receipt.', 'error');
      }
    });
  }

  addHandlerCompleteRequest(handler) {
    this._parentElement.addEventListener('click', event => {
      if (event.target.closest('[data-complete-request]')) handler();
    });
  }

  showResult(result) {
    this._parentElement.querySelector('[data-result]').textContent =
      `₱${result.tripFare.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    this._parentElement.querySelector('[data-breakdown]').innerHTML = `
      <div><span>Route</span><strong>${escapeHTML(result.from)} → ${escapeHTML(result.to)}</strong></div>
      <div><span>Estimated road distance</span><strong>${result.distanceKm.toFixed(2)} km</strong></div>
      <div><span>Fuel price tier</span><strong>${result.tier.name} (₱${result.fuelPrice.toFixed(2)}/L)</strong></div>
      <div><span>Base fare (first 0–3 km)</span><strong>₱${result.tier.baseFare.toFixed(2)}</strong></div>
      <div><span>Added distance × rate</span><strong>${result.addedDistanceKm.toFixed(2)} km × ₱${result.tier.ratePerKm.toFixed(2)} = ₱${result.addedDistanceCharge.toFixed(2)}</strong></div>
      <div><span>Total fare for ${result.passengerCount} passenger${result.passengerCount === 1 ? '' : 's'}</span><strong>₱${result.tripFare.toFixed(2)}</strong></div>
      <div><span>Average shared fare per passenger</span><strong>₱${result.farePerPassenger.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 3 })}</strong></div>
      <button class="btn btn-primary" type="button" data-complete-request ${this._activeRequest ? '' : 'hidden'}>Send fare receipt to commuter</button>`;
    this._showMessage('Fare is based on the displayed tier and estimated route distance. Confirm the route distance and fare with passengers.', 'success');
  }

  showError(message) {
    this._showMessage(message, 'error');
  }

  showMessage(message, type = 'success') {
    this._showMessage(message, type);
  }
}

export default new FareCalculatorView();
