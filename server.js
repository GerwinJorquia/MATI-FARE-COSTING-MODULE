import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import express from 'express';
import { createDatabasePool, initializeDatabase } from './server/db.js';
import { calculateFare as calculateRouteFare } from './js/fareCalculations.js';
import { MATI_LOCATIONS } from './js/matiLocations.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SESSION_COOKIE = 'mati_session';
const SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
const PASSENGER_TYPES = new Set(['Regular', 'Student', 'Senior Citizen']);
const ACCOUNT_ROLES = new Set(['Admin', 'Commuter', 'PUV Operator']);
const LOCATION = 'Mati City, Davao Oriental';
const MATI_LOCATION_NAMES = new Set(MATI_LOCATIONS.map(location => location.name));
const TRANSACTION_COLUMNS = `
  id, user_id, passenger_name, passenger_type, passenger_count,
  fare_per_passenger, total_fare, date, location
`;

function createApp(options = {}) {
  return (async () => {
    const pool = options.pool || createDatabasePool(options.env || process.env);
    try {
      if (options.initialize !== false) await initializeDatabase(pool);
    } catch (error) {
      if (!options.pool) await pool.end();
      throw error;
    }

    const app = express();
    app.locals.database = pool;
    app.use(express.json({ limit: '64kb' }));
    app.use('/css', express.static(path.join(ROOT, 'css')));
    app.use('/js', express.static(path.join(ROOT, 'js')));
    app.get('/', (req, res) => res.sendFile(path.join(ROOT, 'index.html')));

    const findSession = async req => {
      const cookie = (req.headers.cookie || '')
        .split(';')
        .map(value => value.trim())
        .find(value => value.startsWith(`${SESSION_COOKIE}=`));
      if (!cookie) return null;

      const token = cookie.slice(SESSION_COOKIE.length + 1);
      if (!/^[a-f0-9]{64}$/.test(token)) return null;
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      const [rows] = await pool.execute(`
        SELECT users.id, users.username, users.role, users.status,
               sessions.token_hash, sessions.expires_at
        FROM sessions JOIN users ON users.id = sessions.user_id
        WHERE sessions.token_hash = ?
      `, [tokenHash]);
      const session = rows[0];
      if (!session) return null;
      if (Number(session.expires_at) <= Date.now()) {
        await pool.execute('DELETE FROM sessions WHERE token_hash = ?', [tokenHash]);
        return null;
      }
      return session;
    };

    const requireAuth = async (req, res, next) => {
      const session = await findSession(req);
      if (!session) return res.status(401).json({ error: 'Please sign in to continue.' });
      req.user = {
        id: session.id,
        username: session.username,
        role: session.role,
        status: session.status
      };
      next();
    };

    const requireRole = (...roles) => (req, res, next) => {
      if (!roles.includes(req.user.role)) {
        return res.status(403).json({ error: 'Your account does not have permission to do that.' });
      }
      next();
    };

    const setSessionCookie = (res, token) => {
      const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
      res.setHeader(
        'Set-Cookie',
        `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_LIFETIME_MS / 1000}${secure}`
      );
    };

    const createSession = async (userId, res, connection = pool) => {
      const token = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      await connection.execute(
        'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
        [tokenHash, userId, Date.now() + SESSION_LIFETIME_MS]
      );
      setSessionCookie(res, token);
    };

    const validateCredentials = body => {
      const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      if (!/^[a-z0-9_]{3,32}$/.test(username)) {
        return { error: 'Username must be 3–32 characters using letters, numbers, or underscores.' };
      }
      if (password.length < 8 || password.length > 128) {
        return { error: 'Password must be between 8 and 128 characters.' };
      }
      return { username, password };
    };

    const validateTransaction = body => {
      const passengerName = typeof body.passengerName === 'string' ? body.passengerName.trim() : '';
      const passengerType = body.passengerType;
      const passengerCount = Number(body.passengerCount);
      const farePerPassenger = Number(body.farePerPassenger);
      const date = typeof body.date === 'string' ? body.date : '';
      if (passengerName.length < 1 || passengerName.length > 60) {
        return { error: 'Passenger name must be between 1 and 60 characters.' };
      }
      if (!PASSENGER_TYPES.has(passengerType)) return { error: 'Choose a valid passenger type.' };
      if (!Number.isSafeInteger(passengerCount) || passengerCount < 1 || passengerCount > 10000) {
        return { error: 'Passenger count must be a whole number from 1 to 10,000.' };
      }
      if (!Number.isFinite(farePerPassenger) || farePerPassenger <= 0 || farePerPassenger > 1000000) {
        return { error: 'Fare per passenger must be greater than zero and at most ₱1,000,000.' };
      }
      const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
      if (!dateParts) return { error: 'Enter a valid transaction date.' };
      const parsedDate = new Date(`${date}T00:00:00.000Z`);
      if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
        return { error: 'Enter a valid transaction date.' };
      }
      return {
        passengerName,
        passengerType,
        passengerCount,
        farePerPassenger,
        totalFare: Math.round(passengerCount * farePerPassenger * 100) / 100,
        date,
        location: LOCATION
      };
    };

    const toTransaction = row => ({
      id: row.id,
      passengerName: row.passenger_name,
      passengerType: row.passenger_type,
      passengerCount: Number(row.passenger_count),
      farePerPassenger: Number(row.fare_per_passenger),
      totalFare: Number(row.total_fare),
      date: typeof row.date === 'string' ? row.date : row.date.toISOString().slice(0, 10),
      location: row.location,
      tripRequestId: row.trip_request_id || null,
      origin: row.origin || null,
      destination: row.destination || null
    });

    const storeTransaction = async (userId, data, connection = pool) => {
      const transaction = { id: crypto.randomUUID(), ...data };
      await connection.execute(`
        INSERT INTO transactions (${TRANSACTION_COLUMNS})
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        transaction.id, userId, transaction.passengerName, transaction.passengerType,
        transaction.passengerCount, transaction.farePerPassenger, transaction.totalFare,
        transaction.date, transaction.location
      ]);
      return transaction;
    };

    const getTransactionsByRole = async role => {
      const [rows] = await pool.execute(`
        SELECT transactions.*, users.username AS account_username, users.role AS account_role,
               trip_requests.id AS trip_request_id,
               trip_requests.origin, trip_requests.destination
        FROM transactions
        JOIN users ON users.id = transactions.user_id
        LEFT JOIN trip_requests ON trip_requests.transaction_id = transactions.id
        WHERE users.role = ?
        ORDER BY users.username, transactions.date DESC, transactions.id DESC
      `, [role]);
      return rows.map(row => ({
        ...toTransaction(row),
        accountUsername: row.account_username,
        accountRole: row.account_role
      }));
    };

    const toTripRequest = row => ({
      id: row.id,
      origin: row.origin,
      destination: row.destination,
      status: row.status,
      commuterUsername: row.commuter_username,
      operatorUsername: row.operator_username || null,
      createdAt: row.created_at,
      receipt: row.status === 'Completed' ? {
        date: row.transaction_date,
        passengerCount: Number(row.passenger_count),
        farePerPassenger: Number(row.fare_per_passenger),
        totalFare: Number(row.total_fare),
        distanceKm: Number(row.distance_km),
        addedDistanceKm: Number(row.added_distance_km),
        fuelPrice: Number(row.fuel_price),
        roadFactor: Number(row.road_factor),
        tierName: row.tier_name,
        baseFare: Number(row.base_fare),
        ratePerKm: Number(row.rate_per_km),
        addedDistanceCharge: Number(row.added_distance_charge)
      } : null
    });

    const getTripRequest = async (id, connection = pool) => {
      const [rows] = await connection.execute(`
        SELECT trip_requests.*,
               commuters.username AS commuter_username,
               operators.username AS operator_username,
               DATE_FORMAT(trip_requests.created_at, '%Y-%m-%d %H:%i') AS created_at,
               DATE_FORMAT(transactions.date, '%Y-%m-%d') AS transaction_date
        FROM trip_requests
        JOIN users AS commuters ON commuters.id = trip_requests.commuter_id
        LEFT JOIN users AS operators ON operators.id = trip_requests.operator_id
        LEFT JOIN transactions ON transactions.id = trip_requests.transaction_id
        WHERE trip_requests.id = ?
      `, [id]);
      return rows[0] ? toTripRequest(rows[0]) : null;
    };

    app.get('/api/auth/status', async (req, res) => {
      const session = await findSession(req);
      const [accounts] = await pool.query('SELECT id FROM users LIMIT 1');
      res.json({
        setupRequired: accounts.length === 0,
        user: session
          ? {
            id: session.id,
            username: session.username,
            role: session.role,
            status: session.status
          }
          : null
      });
    });

    app.post('/api/auth/setup', async (req, res) => {
      const credentials = validateCredentials(req.body || {});
      if (credentials.error) return res.status(400).json({ error: credentials.error });

      const connection = await pool.getConnection();
      let lockAcquired = false;
      try {
        const [lockRows] = await connection.execute(
          'SELECT GET_LOCK(?, 5) AS acquired',
          ['mati_fare_costing_first_account']
        );
        lockAcquired = Number(lockRows[0].acquired) === 1;
        if (!lockAcquired) return res.status(503).json({ error: 'Account setup is busy. Please try again.' });

        const [accounts] = await connection.query('SELECT id FROM users LIMIT 1');
        if (accounts.length) {
          return res.status(409).json({ error: 'The first account has already been created. Please sign in.' });
        }

        const salt = crypto.randomBytes(16);
        const passwordHash = crypto.scryptSync(credentials.password, salt, 64);
        const [result] = await connection.execute(`
          INSERT INTO users (username, role, status, password_salt, password_hash)
          VALUES (?, 'Admin', 'Active', ?, ?)
        `, [credentials.username, salt.toString('hex'), passwordHash.toString('hex')]);
        await createSession(result.insertId, res, connection);
        res.status(201).json({
          user: { id: result.insertId, username: credentials.username, role: 'Admin', status: 'Active' }
        });
      } finally {
        if (lockAcquired) {
          await connection.execute('SELECT RELEASE_LOCK(?)', ['mati_fare_costing_first_account']);
        }
        connection.release();
      }
    });

    app.post('/api/auth/register', async (req, res) => {
      const credentials = validateCredentials(req.body || {});
      if (credentials.error) return res.status(400).json({ error: credentials.error });
      const role = req.body.role;
      if (!['Commuter', 'PUV Operator'].includes(role)) {
        return res.status(400).json({ error: 'Choose Commuter or PUV Operator to register.' });
      }

      const [existing] = await pool.execute('SELECT id FROM users WHERE username = ?', [credentials.username]);
      if (existing.length) return res.status(409).json({ error: 'That username is already registered.' });

      const salt = crypto.randomBytes(16);
      const passwordHash = crypto.scryptSync(credentials.password, salt, 64);
      const status = role === 'Commuter' ? 'Active' : 'Pending';
      let result;
      try {
        [result] = await pool.execute(`
          INSERT INTO users (username, role, status, password_salt, password_hash)
          VALUES (?, ?, ?, ?, ?)
        `, [credentials.username, role, status, salt.toString('hex'), passwordHash.toString('hex')]);
      } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
          return res.status(409).json({ error: 'That username is already registered.' });
        }
        throw error;
      }

      const user = { id: result.insertId, username: credentials.username, role, status };
      if (role === 'Commuter') {
        await createSession(user.id, res);
        return res.status(201).json({ user, requiresApproval: false });
      }
      res.status(202).json({
        user,
        requiresApproval: true,
        message: 'Your PUV Operator registration is waiting for Admin approval.'
      });
    });

    app.post('/api/auth/login', async (req, res) => {
      const credentials = validateCredentials(req.body || {});
      if (credentials.error) return res.status(400).json({ error: credentials.error });
      const requestedRole = req.body.role;
      if (requestedRole !== undefined && !ACCOUNT_ROLES.has(requestedRole)) {
        return res.status(400).json({ error: 'Choose a valid account type.' });
      }
      const [users] = await pool.execute('SELECT * FROM users WHERE username = ?', [credentials.username]);
      const user = users[0];
      if (!user) return res.status(401).json({ error: 'Invalid username or password.' });

      const candidate = crypto.scryptSync(credentials.password, Buffer.from(user.password_salt, 'hex'), 64);
      const expected = Buffer.from(user.password_hash, 'hex');
      if (candidate.length !== expected.length || !crypto.timingSafeEqual(candidate, expected)) {
        return res.status(401).json({ error: 'Invalid username or password.' });
      }
      if (requestedRole && user.role !== requestedRole) {
        return res.status(403).json({ error: `This account is registered as ${user.role}. Choose that role to sign in.` });
      }
      if (user.status === 'Pending') {
        return res.status(403).json({ error: 'Your PUV Operator account is waiting for Admin approval.' });
      }

      await createSession(user.id, res);
      res.json({
        user: { id: user.id, username: user.username, role: user.role, status: user.status }
      });
    });

    app.post('/api/auth/logout', async (req, res) => {
      const session = await findSession(req);
      if (session) await pool.execute('DELETE FROM sessions WHERE token_hash = ?', [session.token_hash]);
      res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
      res.json({ ok: true });
    });

    app.get('/api/admin/pending-puv-operators', requireAuth, requireRole('Admin'), async (req, res) => {
      const [users] = await pool.query(`
        SELECT id, username, role, status
        FROM users
        WHERE role = 'PUV Operator' AND status = 'Pending'
        ORDER BY id
      `);
      res.json({ users });
    });

    app.post('/api/admin/pending-puv-operators/:id/approve', requireAuth, requireRole('Admin'), async (req, res) => {
      const [result] = await pool.execute(`
        UPDATE users SET status = 'Active'
        WHERE id = ? AND role = 'PUV Operator' AND status = 'Pending'
      `, [req.params.id]);
      if (!result.affectedRows) return res.status(404).json({ error: 'Pending PUV Operator account was not found.' });
      res.json({ ok: true });
    });

    app.delete('/api/admin/pending-puv-operators/:id', requireAuth, requireRole('Admin'), async (req, res) => {
      const [result] = await pool.execute(`
        DELETE FROM users
        WHERE id = ? AND role = 'PUV Operator' AND status = 'Pending'
      `, [req.params.id]);
      if (!result.affectedRows) return res.status(404).json({ error: 'Pending PUV Operator account was not found.' });
      res.json({ ok: true });
    });

    app.get('/api/admin/transaction-report', requireAuth, requireRole('Admin'), async (req, res) => {
      const [puvOperatorTransactions, commuterTransactions] = await Promise.all([
        getTransactionsByRole('PUV Operator'),
        getTransactionsByRole('Commuter')
      ]);
      res.json({ puvOperatorTransactions, commuterTransactions });
    });

    app.get('/api/trip-requests', requireAuth, async (req, res) => {
      let rows;
      if (req.user.role === 'Commuter') {
        [rows] = await pool.execute(`
          SELECT trip_requests.*,
                 commuters.username AS commuter_username,
                 operators.username AS operator_username,
                 DATE_FORMAT(trip_requests.created_at, '%Y-%m-%d %H:%i') AS created_at,
                 DATE_FORMAT(transactions.date, '%Y-%m-%d') AS transaction_date
          FROM trip_requests
          JOIN users AS commuters ON commuters.id = trip_requests.commuter_id
          LEFT JOIN users AS operators ON operators.id = trip_requests.operator_id
          LEFT JOIN transactions ON transactions.id = trip_requests.transaction_id
          WHERE trip_requests.commuter_id = ?
          ORDER BY trip_requests.created_at DESC
        `, [req.user.id]);
      } else if (req.user.role === 'PUV Operator') {
        [rows] = await pool.execute(`
          SELECT trip_requests.*,
                 commuters.username AS commuter_username,
                 operators.username AS operator_username,
                 DATE_FORMAT(trip_requests.created_at, '%Y-%m-%d %H:%i') AS created_at,
                 DATE_FORMAT(transactions.date, '%Y-%m-%d') AS transaction_date
          FROM trip_requests
          JOIN users AS commuters ON commuters.id = trip_requests.commuter_id
          LEFT JOIN users AS operators ON operators.id = trip_requests.operator_id
          LEFT JOIN transactions ON transactions.id = trip_requests.transaction_id
          WHERE trip_requests.status = 'Open'
             OR (trip_requests.status = 'Claimed' AND trip_requests.operator_id = ?)
          ORDER BY CASE trip_requests.status WHEN 'Open' THEN 0 ELSE 1 END,
                   trip_requests.created_at ASC
        `, [req.user.id]);
      } else {
        return res.status(403).json({ error: 'Your account does not have permission to view trip requests.' });
      }

      res.json({ requests: rows.map(toTripRequest) });
    });

    app.post('/api/trip-requests', requireAuth, requireRole('Commuter'), async (req, res) => {
      const origin = typeof req.body?.from === 'string' ? req.body.from : '';
      const destination = typeof req.body?.to === 'string' ? req.body.to : '';
      if (!MATI_LOCATION_NAMES.has(origin) || !MATI_LOCATION_NAMES.has(destination)) {
        return res.status(400).json({ error: 'Choose an origin and destination from Mati City.' });
      }
      if (origin === destination) {
        return res.status(400).json({ error: 'Choose two different locations.' });
      }

      const id = crypto.randomUUID();
      await pool.execute(`
        INSERT INTO trip_requests (id, commuter_id, origin, destination)
        VALUES (?, ?, ?, ?)
      `, [id, req.user.id, origin, destination]);
      res.status(201).json({ request: await getTripRequest(id) });
    });

    app.post('/api/trip-requests/:id/claim', requireAuth, requireRole('PUV Operator'), async (req, res) => {
      const [result] = await pool.execute(`
        UPDATE trip_requests
        SET status = 'Claimed', operator_id = ?, claimed_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'Open'
      `, [req.user.id, req.params.id]);
      if (!result.affectedRows) {
        const [requests] = await pool.execute(
          'SELECT status FROM trip_requests WHERE id = ?',
          [req.params.id]
        );
        if (!requests.length) return res.status(404).json({ error: 'Trip request was not found.' });
        return res.status(409).json({ error: 'Another PUV Operator has already claimed this trip request.' });
      }
      res.json({ request: await getTripRequest(req.params.id) });
    });

    app.post('/api/trip-requests/:id/complete', requireAuth, requireRole('PUV Operator'), async (req, res) => {
      const fareInputs = req.body && typeof req.body === 'object' ? req.body : {};
      const passengerCount = Number(fareInputs.passengerCount);
      if (!Number.isSafeInteger(passengerCount) || passengerCount < 1 || passengerCount > 10000) {
        return res.status(400).json({ error: 'Passenger count must be a whole number from 1 to 10,000.' });
      }

      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        const [rows] = await connection.execute(`
          SELECT trip_requests.*, commuters.username AS commuter_username
          FROM trip_requests
          JOIN users AS commuters ON commuters.id = trip_requests.commuter_id
          WHERE trip_requests.id = ?
          FOR UPDATE
        `, [req.params.id]);
        const tripRequest = rows[0];
        if (!tripRequest) {
          await connection.rollback();
          return res.status(404).json({ error: 'Trip request was not found.' });
        }
        if (tripRequest.status !== 'Claimed' || Number(tripRequest.operator_id) !== Number(req.user.id)) {
          await connection.rollback();
          return res.status(409).json({ error: 'Only the PUV Operator who claimed this request can complete it.' });
        }

        let calculation;
        try {
          calculation = calculateRouteFare({
            from: tripRequest.origin,
            to: tripRequest.destination,
            passengerCount,
            fuelPrice: fareInputs.fuelPrice,
            roadFactor: fareInputs.roadFactor
          });
        } catch (error) {
          await connection.rollback();
          return res.status(400).json({ error: error.message });
        }

        const [dateRows] = await connection.query(
          "SELECT DATE_FORMAT(CURRENT_DATE, '%Y-%m-%d') AS transaction_date"
        );
        const transaction = await storeTransaction(req.user.id, {
          passengerName: tripRequest.commuter_username,
          passengerType: 'Regular',
          passengerCount,
          farePerPassenger: Math.round(calculation.farePerPassenger * 1000) / 1000,
          totalFare: calculation.tripFare,
          date: dateRows[0].transaction_date,
          location: LOCATION,
          tripRequestId: tripRequest.id,
          origin: tripRequest.origin,
          destination: tripRequest.destination
        }, connection);

        await connection.execute(`
          UPDATE trip_requests
          SET status = 'Completed', transaction_id = ?, completed_at = CURRENT_TIMESTAMP,
              passenger_count = ?, fare_per_passenger = ?, total_fare = ?, distance_km = ?,
              added_distance_km = ?, fuel_price = ?, road_factor = ?, tier_name = ?,
              base_fare = ?, rate_per_km = ?, added_distance_charge = ?
          WHERE id = ? AND operator_id = ? AND status = 'Claimed'
        `, [
          transaction.id, passengerCount,
          Math.round(calculation.farePerPassenger * 1000) / 1000,
          calculation.tripFare, calculation.distanceKm, calculation.addedDistanceKm,
          calculation.fuelPrice, calculation.roadFactor, calculation.tier.name,
          calculation.tier.baseFare, calculation.tier.ratePerKm,
          Math.round(calculation.addedDistanceCharge * 100) / 100,
          tripRequest.id, req.user.id
        ]);
        const request = await getTripRequest(tripRequest.id, connection);
        await connection.commit();
        res.status(201).json({ request, transaction });
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    });

    app.get('/api/transactions', requireAuth, requireRole('PUV Operator'), async (req, res) => {
      const [rows] = await pool.execute(
        `SELECT transactions.*, trip_requests.id AS trip_request_id,
                trip_requests.origin, trip_requests.destination
         FROM transactions
         LEFT JOIN trip_requests ON trip_requests.transaction_id = transactions.id
         WHERE transactions.user_id = ?
         ORDER BY transactions.date DESC, transactions.id DESC`,
        [req.user.id]
      );
      res.json({ transactions: rows.map(toTransaction) });
    });

    app.post('/api/transactions', requireAuth, requireRole('PUV Operator'), async (req, res) => {
      const data = validateTransaction(req.body || {});
      if (data.error) return res.status(400).json({ error: data.error });
      res.status(201).json({ transaction: await storeTransaction(req.user.id, data) });
    });

    app.post('/api/transactions/import', requireAuth, requireRole('PUV Operator'), async (req, res) => {
      const records = req.body && req.body.transactions;
      if (!Array.isArray(records) || records.length > 500) {
        return res.status(400).json({ error: 'Import must contain no more than 500 transactions.' });
      }

      const validated = records.map(validateTransaction);
      const invalidRecord = validated.findIndex(record => record.error);
      if (invalidRecord !== -1) {
        return res.status(400).json({
          error: `Saved record ${invalidRecord + 1} could not be imported: ${validated[invalidRecord].error}`
        });
      }

      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        const [existing] = await connection.execute(
          'SELECT id FROM transactions WHERE user_id = ? LIMIT 1',
          [req.user.id]
        );
        if (existing.length) {
          await connection.rollback();
          return res.status(409).json({ error: 'Import is only available for an empty account.' });
        }
        const transactions = [];
        for (const record of validated) {
          transactions.push(await storeTransaction(req.user.id, record, connection));
        }
        await connection.commit();
        res.status(201).json({ transactions });
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    });

    app.put('/api/transactions/:id', requireAuth, requireRole('PUV Operator'), async (req, res) => {
      const data = validateTransaction(req.body || {});
      if (data.error) return res.status(400).json({ error: data.error });
      const [tripRequests] = await pool.execute(
        'SELECT id FROM trip_requests WHERE transaction_id = ?',
        [req.params.id]
      );
      if (tripRequests.length) {
        return res.status(409).json({ error: 'A commuter fare receipt cannot be edited.' });
      }
      const [result] = await pool.execute(`
        UPDATE transactions
        SET passenger_name = ?, passenger_type = ?, passenger_count = ?, fare_per_passenger = ?,
            total_fare = ?, date = ?, location = ?
        WHERE id = ? AND user_id = ?
      `, [
        data.passengerName, data.passengerType, data.passengerCount, data.farePerPassenger,
        data.totalFare, data.date, data.location, req.params.id, req.user.id
      ]);
      if (!result.affectedRows) return res.status(404).json({ error: 'Transaction could not be found.' });
      const [rows] = await pool.execute(
        'SELECT * FROM transactions WHERE id = ? AND user_id = ?',
        [req.params.id, req.user.id]
      );
      res.json({ transaction: toTransaction(rows[0]) });
    });

    app.delete('/api/transactions/:id', requireAuth, requireRole('PUV Operator'), async (req, res) => {
      const [tripRequests] = await pool.execute(
        'SELECT id FROM trip_requests WHERE transaction_id = ?',
        [req.params.id]
      );
      if (tripRequests.length) {
        return res.status(409).json({ error: 'A commuter fare receipt cannot be deleted.' });
      }
      const [result] = await pool.execute(
        'DELETE FROM transactions WHERE id = ? AND user_id = ?',
        [req.params.id, req.user.id]
      );
      if (!result.affectedRows) return res.status(404).json({ error: 'Transaction could not be found.' });
      res.json({ ok: true });
    });

    app.use((error, req, res, next) => {
      console.error('Request failed:', error);
      if (res.headersSent) return next(error);
      if (error instanceof SyntaxError && error.status === 400 && 'body' in error) {
        return res.status(400).json({ error: 'Request body must be valid JSON.' });
      }
      res.status(500).json({ error: 'An unexpected server error occurred.' });
    });

    return app;
  })();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createApp()
    .then(app => {
      const port = Number(process.env.PORT) || 3000;
      app.listen(port, () => console.log(`Mati Fare Management System running at http://localhost:${port}`));
    })
    .catch(error => {
      console.error(`Unable to start the application: ${error.message}`);
      process.exitCode = 1;
    });
}

export { createApp };
