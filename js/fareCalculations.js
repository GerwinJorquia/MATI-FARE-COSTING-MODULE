import { getFareTier } from './farePricing.js';
import { MATI_LOCATIONS } from './matiLocations.js';

export const calculateFare = function (input) {
  const count = Number(input.passengerCount);
  const fuelPrice = Number(input.fuelPrice);
  const roadFactor = Number(input.roadFactor);

  if (!Number.isInteger(count) || count < 1) {
    throw new Error('Passenger count must be a whole number greater than zero.');
  }
  if (!Number.isFinite(fuelPrice) || fuelPrice < 50 || fuelPrice > 200) {
    throw new Error('Gasoline price must be between ₱50.00 and ₱200.00 per liter.');
  }
  if (Math.abs(fuelPrice * 100 - Math.round(fuelPrice * 100)) > 1e-8) {
    throw new Error('Gasoline price must be entered to two decimal places.');
  }
  const configuredTier = getFareTier(fuelPrice);
  if (!configuredTier) throw new Error('No fare tier is configured for this gasoline price.');
  const tier = { ...configuredTier };
  if (!Number.isFinite(roadFactor) || roadFactor < 1 || roadFactor > 2) {
    throw new Error('Road-distance adjustment must be between 1.00 and 2.00.');
  }
  if (input.from === input.to) {
    throw new Error('Please choose two different Mati City locations.');
  }

  const locations = input.locations || MATI_LOCATIONS;
  const from = locations.find(location => location.name === input.from);
  const to = locations.find(location => location.name === input.to);
  if (!from || !to) throw new Error('Choose locations from Mati City only.');

  const toRadians = degrees => degrees * Math.PI / 180;
  const earthRadiusKm = 6371;
  const dLat = toRadians(to.lat - from.lat);
  const dLon = toRadians(to.lon - from.lon);
  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  const straightLineKm = 2 * earthRadiusKm * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distanceKm = Math.max(0.5, straightLineKm * roadFactor);
  const addedDistanceKm = Math.max(0, distanceKm - 3);
  const addedDistanceCharge = addedDistanceKm * tier.ratePerKm;
  const tripFare = Math.round((tier.baseFare + addedDistanceCharge) * 100) / 100;
  const farePerPassenger = tripFare / count;

  return {
    from: input.from, to: input.to, distanceKm, addedDistanceKm,
    addedDistanceCharge, tier, tripFare, farePerPassenger,
    passengerCount: count, fuelPrice, roadFactor
  };
};
