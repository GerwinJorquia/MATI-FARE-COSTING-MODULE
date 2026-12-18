import View from './View.js';
import { FARE_TIERS } from '../farePricing.js';

class FareScheduleView extends View {
  _parentElement = document.querySelector('#commuter-fare-schedule');

  _generateMarkup() {
    const rows = FARE_TIERS.map(tier => `
      <tr>
        <td>${tier.name}</td>
        <td>₱${tier.minFuelPrice.toFixed(2)}–₱${tier.maxFuelPrice.toFixed(2)}</td>
        <td>₱${tier.baseFare.toFixed(2)}</td>
        <td>₱${tier.ratePerKm.toFixed(2)}</td>
      </tr>`).join('');

    return `
      <p class="fare-schedule-description">Base fare covers the first 0–3.0 km. Beyond 3.0 km, the tier rate is prorated by the estimated added distance. The PUV Operator selects the fuel-price tier when calculating your fare.</p>
      <div class="table-wrap">
        <table class="fare-tier-table">
          <thead><tr><th>Price tier</th><th>Fuel price per liter</th><th>Base fare (0–3 km)</th><th>Rate per added km</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <p class="fare-disclaimer">Route distance is an estimate based on location coordinates, not live road routing. Confirm the final fare with the PUV Operator.</p>`;
  }
}

export default new FareScheduleView();
