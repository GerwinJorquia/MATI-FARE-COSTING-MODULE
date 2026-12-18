import { calculateFare } from './fareCalculations.js';
import { MATI_LOCATIONS } from './matiLocations.js';

const STORAGE_KEY = 'matiFareBrowserDemoV1';
const LOCATION = 'Mati City, Davao Oriental';
const LOCATION_NAMES = new Set(MATI_LOCATIONS.map(location => location.name));
const ACCOUNT_ROLES = new Set(['Admin', 'Commuter', 'PUV Operator']);
const PASSENGER_TYPES = new Set(['Regular', 'Student', 'Senior Citizen']);
const PASSWORD_HASH_ITERATIONS = 120000;


const createEmptyStore = function () {
  return {
    version: 1,
    nextUserId: 1,
    users: [],
    transactions: [],
    tripRequests: [],
    sessionUserId: null
  };
};

const publicUser = function (user) {
  return user
    ? { id: user.id, username: user.username, role: user.role, status: user.status }
    : null;
};

const toLocalDateTime = function (date) {
  const pad = value => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

export const createBrowserApi = function ({
  storage,
  cryptoApi,
  clock = () => new Date()
} = {}) {
  const getStorage = () => storage || globalThis.localStorage;
  const getCrypto = () => cryptoApi || globalThis.crypto;

  const readStore = function () {
    const raw = getStorage().getItem(STORAGE_KEY);
    if (!raw) return createEmptyStore();

    const store = JSON.parse(raw);
    if (
      !store ||
      store.version !== 1 ||
      !Array.isArray(store.users) ||
      !Array.isArray(store.transactions) ||
      !Array.isArray(store.tripRequests)
    ) {
      throw new Error('Saved browser demo data is invalid. Clear this site’s browser data to start over.');
    }
    return store;
  };

  const writeStore = store => getStorage().setItem(STORAGE_KEY, JSON.stringify(store));

  const fail = function (status, message) {
    const error = new Error(message);
    error.status = status;
    throw error;
  };

  const validateCredentials = function (body) {
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!/^[a-z0-9_]{3,32}$/.test(username)) {
      fail(400, 'Username must be 3–32 characters using letters, numbers, or underscores.');
    }
    if (password.length < 8 || password.length > 128) {
      fail(400, 'Password must be between 8 and 128 characters.');
    }
    return { username, password };
  };

  const hashPassword = async function (password, salt) {
    const webCrypto = getCrypto();
    if (!webCrypto || !webCrypto.subtle || !webCrypto.getRandomValues) {
      throw new Error('This browser does not support secure password hashing. Please use a current browser.');
    }
    const key = await webCrypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const bits = await webCrypto.subtle.deriveBits({
      name: 'PBKDF2',
      salt,
      iterations: PASSWORD_HASH_ITERATIONS,
      hash: 'SHA-256'
    }, key, 256);
    return Array.from(new Uint8Array(bits), value => value.toString(16).padStart(2, '0')).join('');
  };

  const newPasswordSalt = function () {
    return getCrypto().getRandomValues(new Uint8Array(16));
  };

  const equalHash = function (left, right) {
    if (left.length !== right.length) return false;
    let difference = 0;
    for (let index = 0; index < left.length; index += 1) {
      difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
    }
    return difference === 0;
  };

  const newId = function () {
    const webCrypto = getCrypto();
    if (webCrypto.randomUUID) return webCrypto.randomUUID();
    return Array.from(webCrypto.getRandomValues(new Uint8Array(16)), value =>
      value.toString(16).padStart(2, '0')
    ).join('');
  };

  const currentUser = store => store.users.find(user => user.id === store.sessionUserId) || null;

  const requireUser = function (store) {
    const user = currentUser(store);
    if (!user || user.status !== 'Active') fail(401, 'Please sign in to continue.');
    return user;
  };

  const requireRole = function (store, ...roles) {
    const user = requireUser(store);
    if (!roles.includes(user.role)) {
      fail(403, 'Your account does not have permission to do that.');
    }
    return user;
  };

  const validateTransaction = function (body) {
    const passengerName = typeof body.passengerName === 'string' ? body.passengerName.trim() : '';
    const passengerCount = Number(body.passengerCount);
    const farePerPassenger = Number(body.farePerPassenger);
    const date = typeof body.date === 'string' ? body.date : '';
    if (passengerName.length < 1 || passengerName.length > 60) {
      fail(400, 'Passenger name must be between 1 and 60 characters.');
    }
    if (!PASSENGER_TYPES.has(body.passengerType)) fail(400, 'Choose a valid passenger type.');
    if (!Number.isSafeInteger(passengerCount) || passengerCount < 1 || passengerCount > 10000) {
      fail(400, 'Passenger count must be a whole number from 1 to 10,000.');
    }
    if (!Number.isFinite(farePerPassenger) || farePerPassenger <= 0 || farePerPassenger > 1000000) {
      fail(400, 'Fare per passenger must be greater than zero and at most ₱1,000,000.');
    }
    const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00.000Z`) : null;
    if (!parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
      fail(400, 'Enter a valid transaction date.');
    }
    return {
      passengerName,
      passengerType: body.passengerType,
      passengerCount,
      farePerPassenger,
      totalFare: Math.round(passengerCount * farePerPassenger * 100) / 100,
      date,
      location: LOCATION
    };
  };

  const transactionForAccount = function (store, userId, data, trip = null) {
    return {
      id: newId(),
      userId,
      passengerName: data.passengerName,
      passengerType: data.passengerType,
      passengerCount: data.passengerCount,
      farePerPassenger: data.farePerPassenger,
      totalFare: data.totalFare,
      date: data.date,
      location: data.location,
      tripRequestId: trip ? trip.id : null,
      origin: trip ? trip.origin : null,
      destination: trip ? trip.destination : null
    };
  };

  const toTripRequest = function (store, request) {
    const commuter = store.users.find(user => user.id === request.commuterId);
    const operator = store.users.find(user => user.id === request.operatorId);
    return {
      id: request.id,
      origin: request.origin,
      destination: request.destination,
      status: request.status,
      commuterUsername: commuter ? commuter.username : '',
      operatorUsername: operator ? operator.username : null,
      createdAt: request.createdAt,
      receipt: request.receipt
    };
  };

  const routeMatch = function (pathname, pattern) {
    const match = pattern.exec(pathname);
    return match ? match.slice(1).map(decodeURIComponent) : null;
  };

  const request = async function (url, options = {}) {
    const pathname = new URL(url, 'https://browser-mode.invalid').pathname.replace(/\/+$/, '') || '/';
    const method = (options.method || 'GET').toUpperCase();
    const body = options.body ? JSON.parse(options.body) : {};
    const store = readStore();

    if (pathname === '/api/auth/status' && method === 'GET') {
      const user = currentUser(store);
      return { setupRequired: store.users.length === 0, user: publicUser(user) };
    }

    if (pathname === '/api/auth/setup' && method === 'POST') {
      const credentials = validateCredentials(body);
      if (store.users.length) fail(409, 'The first account has already been created. Please sign in.');
      const salt = newPasswordSalt();
      const user = {
        id: store.nextUserId++,
        username: credentials.username,
        role: 'Admin',
        status: 'Active',
        passwordSalt: Array.from(salt, value => value.toString(16).padStart(2, '0')).join(''),
        passwordHash: await hashPassword(credentials.password, salt)
      };
      store.users.push(user);
      store.sessionUserId = user.id;
      writeStore(store);
      return { user: publicUser(user) };
    }

    if (pathname === '/api/auth/register' && method === 'POST') {
      const credentials = validateCredentials(body);
      if (!['Commuter', 'PUV Operator'].includes(body.role)) {
        fail(400, 'Choose Commuter or PUV Operator to register.');
      }
      if (store.users.some(user => user.username === credentials.username)) {
        fail(409, 'That username is already registered.');
      }
      const salt = newPasswordSalt();
      const status = body.role === 'Commuter' ? 'Active' : 'Pending';
      const user = {
        id: store.nextUserId++,
        username: credentials.username,
        role: body.role,
        status,
        passwordSalt: Array.from(salt, value => value.toString(16).padStart(2, '0')).join(''),
        passwordHash: await hashPassword(credentials.password, salt)
      };
      store.users.push(user);
      if (status === 'Active') store.sessionUserId = user.id;
      writeStore(store);
      return {
        user: publicUser(user),
        requiresApproval: status === 'Pending',
        ...(status === 'Pending'
          ? { message: 'Your PUV Operator registration is waiting for Admin approval.' }
          : {})
      };
    }

    if (pathname === '/api/auth/login' && method === 'POST') {
      const credentials = validateCredentials(body);
      if (body.role !== undefined && !ACCOUNT_ROLES.has(body.role)) {
        fail(400, 'Choose a valid account type.');
      }
      const user = store.users.find(item => item.username === credentials.username);
      if (!user) fail(401, 'Invalid username or password.');
      const salt = Uint8Array.from(user.passwordSalt.match(/.{2}/g), value => parseInt(value, 16));
      const candidate = await hashPassword(credentials.password, salt);
      if (!equalHash(candidate, user.passwordHash)) fail(401, 'Invalid username or password.');
      if (body.role && user.role !== body.role) {
        fail(403, `This account is registered as ${user.role}. Choose that role to sign in.`);
      }
      if (user.status === 'Pending') {
        fail(403, 'Your PUV Operator account is waiting for Admin approval.');
      }
      store.sessionUserId = user.id;
      writeStore(store);
      return { user: publicUser(user) };
    }

    if (pathname === '/api/auth/logout' && method === 'POST') {
      store.sessionUserId = null;
      writeStore(store);
      return { ok: true };
    }

    if (pathname === '/api/admin/pending-puv-operators' && method === 'GET') {
      requireRole(store, 'Admin');
      return {
        users: store.users
          .filter(user => user.role === 'PUV Operator' && user.status === 'Pending')
          .map(publicUser)
      };
    }

    const operatorAction = routeMatch(
      pathname,
      /^\/api\/admin\/pending-puv-operators\/([^/]+)(?:\/(approve))?$/
    );
    if (operatorAction && (method === 'POST' || method === 'DELETE')) {
      requireRole(store, 'Admin');
      const [id, action] = operatorAction;
      const user = store.users.find(item =>
        String(item.id) === id && item.role === 'PUV Operator' && item.status === 'Pending'
      );
      if (!user) fail(404, 'Pending PUV Operator account was not found.');
      if (method === 'POST' && action === 'approve') {
        user.status = 'Active';
      } else if (method === 'DELETE' && !action) {
        store.users = store.users.filter(item => item !== user);
      } else {
        fail(404, 'The requested action was not found.');
      }
      writeStore(store);
      return { ok: true };
    }

    if (pathname === '/api/admin/transaction-report' && method === 'GET') {
      requireRole(store, 'Admin');
      const getTransactionsByRole = role => store.transactions
        .filter(transaction => {
          const user = store.users.find(item => item.id === transaction.userId);
          return user && user.role === role;
        })
        .map(transaction => {
          const user = store.users.find(item => item.id === transaction.userId);
          const { userId, ...record } = transaction;
          return { ...record, accountUsername: user.username, accountRole: user.role };
        });
      return {
        puvOperatorTransactions: getTransactionsByRole('PUV Operator'),
        commuterTransactions: getTransactionsByRole('Commuter')
      };
    }

    if (pathname === '/api/trip-requests' && method === 'GET') {
      const user = requireRole(store, 'Commuter', 'PUV Operator');
      const requests = store.tripRequests.filter(request => user.role === 'Commuter'
        ? request.commuterId === user.id
        : request.status === 'Open' || (request.status === 'Claimed' && request.operatorId === user.id));
      requests.sort((left, right) => {
        if (user.role === 'Commuter') return right.createdAt.localeCompare(left.createdAt);
        if (left.status !== right.status) return left.status === 'Open' ? -1 : 1;
        return left.createdAt.localeCompare(right.createdAt);
      });
      return { requests: requests.map(request => toTripRequest(store, request)) };
    }

    if (pathname === '/api/trip-requests' && method === 'POST') {
      const user = requireRole(store, 'Commuter');
      if (!LOCATION_NAMES.has(body.from) || !LOCATION_NAMES.has(body.to)) {
        fail(400, 'Choose an origin and destination from Mati City.');
      }
      if (body.from === body.to) fail(400, 'Choose two different locations.');
      const tripRequest = {
        id: newId(),
        commuterId: user.id,
        operatorId: null,
        transactionId: null,
        origin: body.from,
        destination: body.to,
        status: 'Open',
        createdAt: toLocalDateTime(clock()),
        receipt: null
      };
      store.tripRequests.push(tripRequest);
      writeStore(store);
      return { request: toTripRequest(store, tripRequest) };
    }

    const claimAction = routeMatch(pathname, /^\/api\/trip-requests\/([^/]+)\/claim$/);
    if (claimAction && method === 'POST') {
      const user = requireRole(store, 'PUV Operator');
      const tripRequest = store.tripRequests.find(item => item.id === claimAction[0]);
      if (!tripRequest) fail(404, 'Trip request was not found.');
      if (tripRequest.status !== 'Open') {
        fail(409, 'Another PUV Operator has already claimed this trip request.');
      }
      tripRequest.status = 'Claimed';
      tripRequest.operatorId = user.id;
      writeStore(store);
      return { request: toTripRequest(store, tripRequest) };
    }

    const completeAction = routeMatch(pathname, /^\/api\/trip-requests\/([^/]+)\/complete$/);
    if (completeAction && method === 'POST') {
      const user = requireRole(store, 'PUV Operator');
      const tripRequest = store.tripRequests.find(item => item.id === completeAction[0]);
      if (!tripRequest) fail(404, 'Trip request was not found.');
      if (tripRequest.status !== 'Claimed' || tripRequest.operatorId !== user.id) {
        fail(409, 'Only the PUV Operator who claimed this request can complete it.');
      }
      const passengerCount = Number(body.passengerCount);
      if (!Number.isSafeInteger(passengerCount) || passengerCount < 1 || passengerCount > 10000) {
        fail(400, 'Passenger count must be a whole number from 1 to 10,000.');
      }
      const fare = calculateFare({
        from: tripRequest.origin,
        to: tripRequest.destination,
        passengerCount,
        fuelPrice: body.fuelPrice,
        roadFactor: body.roadFactor,
        locations: MATI_LOCATIONS
      });
      const date = clock();
      const transaction = transactionForAccount(store, user.id, {
        passengerName: store.users.find(item => item.id === tripRequest.commuterId).username,
        passengerType: 'Regular',
        passengerCount,
        farePerPassenger: Math.round(fare.farePerPassenger * 1000) / 1000,
        totalFare: fare.tripFare,
        date: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`,
        location: LOCATION
      }, tripRequest);
      tripRequest.status = 'Completed';
      tripRequest.transactionId = transaction.id;
      tripRequest.receipt = {
        date: transaction.date,
        passengerCount,
        farePerPassenger: transaction.farePerPassenger,
        totalFare: transaction.totalFare,
        distanceKm: fare.distanceKm,
        addedDistanceKm: fare.addedDistanceKm,
        fuelPrice: fare.fuelPrice,
        roadFactor: fare.roadFactor,
        tierName: fare.tier.name,
        baseFare: fare.tier.baseFare,
        ratePerKm: fare.tier.ratePerKm,
        addedDistanceCharge: Math.round(fare.addedDistanceCharge * 100) / 100
      };
      store.transactions.push(transaction);
      writeStore(store);
      return { request: toTripRequest(store, tripRequest), transaction };
    }

    if (pathname === '/api/transactions' && method === 'GET') {
      const user = requireRole(store, 'PUV Operator');
      const transactions = store.transactions
        .filter(transaction => transaction.userId === user.id)
        .sort((left, right) => right.date.localeCompare(left.date) || right.id.localeCompare(left.id))
        .map(({ userId, ...transaction }) => transaction);
      return { transactions };
    }

    if (pathname === '/api/transactions/import' && method === 'POST') {
      const user = requireRole(store, 'PUV Operator');
      if (!Array.isArray(body.transactions) || body.transactions.length > 500) {
        fail(400, 'Import must contain no more than 500 transactions.');
      }
      if (store.transactions.some(transaction => transaction.userId === user.id)) {
        fail(409, 'Import is only available for an empty account.');
      }
      const imported = body.transactions.map(record =>
        transactionForAccount(store, user.id, validateTransaction(record))
      );
      store.transactions.push(...imported);
      writeStore(store);
      return { transactions: imported.map(({ userId, ...transaction }) => transaction) };
    }

    if (pathname === '/api/transactions' && method === 'POST') {
      const user = requireRole(store, 'PUV Operator');
      const transaction = transactionForAccount(store, user.id, validateTransaction(body));
      store.transactions.push(transaction);
      writeStore(store);
      return { transaction: (({ userId, ...record }) => record)(transaction) };
    }

    const transactionAction = routeMatch(pathname, /^\/api\/transactions\/([^/]+)$/);
    if (transactionAction && (method === 'PUT' || method === 'DELETE')) {
      const user = requireRole(store, 'PUV Operator');
      const transaction = store.transactions.find(item =>
        item.id === transactionAction[0] && item.userId === user.id
      );
      if (!transaction) fail(404, 'Transaction could not be found.');
      if (transaction.tripRequestId) fail(409, 'A commuter fare receipt cannot be edited or deleted.');
      if (method === 'DELETE') {
        store.transactions = store.transactions.filter(item => item !== transaction);
        writeStore(store);
        return { ok: true };
      }
      Object.assign(transaction, validateTransaction(body));
      writeStore(store);
      const { userId, ...record } = transaction;
      return { transaction: record };
    }

    fail(404, 'The requested browser demo API route was not found.');
  };

  return { request };
};

export const browserApi = createBrowserApi();
