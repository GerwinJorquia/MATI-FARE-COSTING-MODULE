// MODEL: owns application state and communicates with the API or browser-only store.
import { calculateFare as calculateRouteFare } from './fareCalculations.js';
import { browserApi } from './browserStore.js';

export const browserOnlyMode = typeof window !== 'undefined' &&
  (window.location.hostname === 'github.io' || window.location.hostname.endsWith('.github.io'));

export const state = {
  transactions: [],
  user: null
};

const STORAGE_KEY = 'matiFareManagementData';
const MIGRATION_KEY = 'matiFareDatabaseMigrationV1';

const request = async function (url, options = {}) {
  if (browserOnlyMode) return browserApi.request(url, options);

  const response = await fetch(url, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers
    }
  });
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    throw new Error(
      `The app API is not available here (HTTP ${response.status}). VS Code Live Server only serves static files. Double-click START-MATI-FARE.bat and open http://localhost:3000 instead.`
    );
  }
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || 'The server request failed.');
  return payload;
};

export const getAuthStatus = async function () {
  const status = await request('/api/auth/status');
  state.user = status.user || null;
  return status;
};

export const login = async function (credentials) {
  const result = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(credentials)
  });
  state.user = result.user;
  return state.user;
};

export const register = async function (credentials) {
  const result = await request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(credentials)
  });
  if (result.user.status === 'Active') state.user = result.user;
  return result;
};

export const createFirstAccount = async function (credentials) {
  const result = await request('/api/auth/setup', {
    method: 'POST',
    body: JSON.stringify(credentials)
  });
  state.user = result.user;
  return state.user;
};

export const logout = async function () {
  await request('/api/auth/logout', { method: 'POST' });
  state.user = null;
  state.transactions = [];
};

export const loadData = async function () {
  if (!state.user || state.user.role !== 'PUV Operator') {
    state.transactions = [];
    return '';
  }

  const result = await request('/api/transactions');
  state.transactions = result.transactions;

  try {
    if (localStorage.getItem(MIGRATION_KEY)) return '';

    const legacyData = localStorage.getItem(STORAGE_KEY);
    if (!legacyData) {
      localStorage.setItem(MIGRATION_KEY, 'complete');
      return '';
    }

    const parsed = JSON.parse(legacyData);
    if (!parsed || !Array.isArray(parsed.transactions) || parsed.transactions.length === 0) {
      localStorage.setItem(MIGRATION_KEY, 'complete');
      return '';
    }
    if (state.transactions.length > 0) {
      localStorage.setItem(MIGRATION_KEY, 'complete');
      return '';
    }

    const imported = await request('/api/transactions/import', {
      method: 'POST',
      body: JSON.stringify({ transactions: parsed.transactions })
    });
    state.transactions = imported.transactions;
    localStorage.setItem(MIGRATION_KEY, 'complete');
    return '';
  } catch (error) {
    console.error('Unable to migrate older browser records:', error);
    return `Could not migrate older browser records: ${error.message} The original browser copy remains.`;
  }
};

export const getPendingOperators = async function () {
  const result = await request('/api/admin/pending-puv-operators');
  return result.users;
};

export const getAdminTransactionReport = async function () {
  return request('/api/admin/transaction-report');
};

export const getCommuterTripRequests = async function () {
  const result = await request('/api/trip-requests');
  return result.requests;
};

export const createCommuterTripRequest = async function (route) {
  const result = await request('/api/trip-requests', {
    method: 'POST',
    body: JSON.stringify(route)
  });
  return result.request;
};

export const getOperatorTripRequests = async function () {
  const result = await request('/api/trip-requests');
  return result.requests;
};

export const claimTripRequest = async function (id) {
  const result = await request(`/api/trip-requests/${encodeURIComponent(id)}/claim`, {
    method: 'POST'
  });
  return result.request;
};

export const completeTripRequest = async function (id, fareInputs) {
  const result = await request(`/api/trip-requests/${encodeURIComponent(id)}/complete`, {
    method: 'POST',
    body: JSON.stringify(fareInputs)
  });
  state.transactions.push(result.transaction);
  return result.request;
};

export const approveOperator = async function (id) {
  await request(`/api/admin/pending-puv-operators/${encodeURIComponent(id)}/approve`, {
    method: 'POST'
  });
};

export const rejectOperator = async function (id) {
  await request(`/api/admin/pending-puv-operators/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
};

export const calculateFare = function (input) {
  return calculateRouteFare(input);
};

export const addTransaction = async function (transactionData) {
  const result = await request('/api/transactions', {
    method: 'POST',
    body: JSON.stringify(transactionData)
  });
  const transaction = result.transaction;
  state.transactions.push(transaction);
  return transaction;
};

export const updateTransaction = async function (id, transactionData) {
  const result = await request(`/api/transactions/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(transactionData)
  });
  const index = state.transactions.findIndex(item => item.id === id);
  if (index === -1) throw new Error('Transaction could not be found.');
  state.transactions[index] = result.transaction;
};

export const deleteTransaction = async function (id) {
  await request(`/api/transactions/${encodeURIComponent(id)}`, { method: 'DELETE' });
  state.transactions = state.transactions.filter(item => item.id !== id);
};

export const getSummary = function () {
  const now = new Date();
  const localNow = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  const today = localNow.toISOString().slice(0, 10);
  const todaysTransactions = state.transactions.filter(item => item.date === today);

  return {
    totalTransactions: todaysTransactions.length,
    totalPassengers: todaysTransactions.reduce((sum, item) => sum + item.passengerCount, 0),
    totalCollections: todaysTransactions.reduce((sum, item) => sum + item.totalFare, 0),
    allTransactions: state.transactions.length
  };
};
